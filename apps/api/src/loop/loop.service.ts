import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  LOOP_COMPONENTS,
  LoopOpError,
  LoopOpsRequestSchema,
  applyLoopOps,
  loopClosedAt,
  loopNextCheck,
  loopOpTexts,
  loopPlainText,
  publicLoop,
  type LoopChange,
  type LoopEvent,
  type LoopRecord,
  type Message,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { MessageDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { toMessage } from '../messages/message.mapper.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { withLock } from '../redis/lock.js';
import { SafetyService, chatSurface } from '../safety/safety.service.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { runJob } from '../health/jobs.js';

export interface LoopRevision {
  version: number;
  userId: string;
  at: string;
  changes: LoopChange[];
}

/** Minutes between two "updated" notifications to the same person about the same component. */
const UPDATE_EVERY_S = 10 * 60;
/** Ticks and status changes come a little more often. */
const TICK_EVERY_S = 2 * 60;
const SWEEP_MS = 60_000;

/**
 * Loop components (docs/loop-components.md). A component is a message carrying a LoopRecord;
 * every batch of changes runs under the conversation lock with a version check, bumps
 * changeSequence and broadcasts `message:updated`, so edits are live on every device and offline
 * devices catch up through sync. Each batch is written to `loop_revisions` (history).
 */
@Injectable()
export class LoopService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger(LoopService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly safety: SafetyService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    this.timer = setInterval(() => void runJob('loop.sweep', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private async load(
    ctx: TenantContext,
    messageId: string,
    perm: 'conversation.read' | 'message.react',
  ) {
    const m = await this.db.for(ctx.tenantId).messages.findOne({ _id: messageId });
    if (!m?.loop) throw notFound('Loop component');
    // Not readable looks like not found (private chats don't leak).
    const { conversation } = await this.conversations.authorize(ctx, m.conversationId, perm);
    if (m.deletedAt) throw new AppError('CONFLICT', 'This component was deleted');
    return { m, conversation };
  }

  /** Applies one batch of changes (all or nothing). Idempotent on opId. */
  async apply(ctx: TenantContext, messageId: string, input: unknown): Promise<Message> {
    const req = parse(LoopOpsRequestSchema, input);
    const { m, conversation } = await this.load(ctx, messageId, 'message.react');
    // A change reaches the other person like a new message: a block or a removed connection stops it.
    await this.conversations.assertCanEditTo(ctx, conversation);
    const t = this.db.for(ctx.tenantId);
    // Platform safety (docs/safety.md): the same check as any chat text.
    const surface = chatSurface(conversation);
    const texts = loopOpTexts(req.ops);
    if (surface && texts.length)
      await this.safety.check(ctx, {
        surface,
        texts,
        conversationId: m.conversationId,
        mentions: false,
        files: [],
      });
    const members = await this.conversations.memberIds(ctx.tenantId, m.conversationId);
    const result = await withLock(
      this.redis,
      this.messages.lockKey(ctx.tenantId, m.conversationId),
      async () => {
        const cur = await t.messages.findOne({ _id: messageId });
        if (!cur?.loop || cur.deletedAt)
          throw new AppError('CONFLICT', 'This component was deleted');
        let next: ReturnType<typeof applyLoopOps>;
        try {
          next = applyLoopOps(cur.loop, req.ops, ctx.userId, new Date(), {
            opId: req.opId,
            members,
          });
        } catch (e) {
          throw toAppError(e);
        }
        if (next.duplicate || !next.changes.length) return { doc: cur, next };
        const seq = await this.messages.nextSequence(ctx.tenantId, m.conversationId, false);
        const doc = await t.messages.findOneAndUpdate(
          { _id: messageId, 'loop.version': cur.loop.version },
          {
            $set: {
              loop: next.record,
              loopCheckAt: loopNextCheck(next.record),
              'content.text': loopPlainText(publicLoop(next.record)),
              changeSequence: seq,
            },
          },
          { returnDocument: 'after' },
        );
        if (!doc)
          throw new AppError('CONFLICT', 'It changed a moment ago. Have a look and try again');
        return { doc, next };
      },
    );
    const dto = toMessage(result.doc);
    if (result.next.duplicate || !result.next.changes.length) return dto;
    this.realtime.toConversation(ctx.tenantId, m.conversationId, 'message:updated', dto);
    // Anonymous votes stay anonymous in the history too.
    const secret =
      !!result.next.record.voting?.anonymous && result.next.changes.every((c) => c.op === 'vote');
    if (!secret)
      await t.loop_revisions
        .insertOne({
          messageId,
          conversationId: m.conversationId,
          componentId: result.next.record.componentId,
          version: result.next.record.version,
          userId: ctx.userId,
          at: new Date(result.next.record.updatedAt),
          changes: result.next.changes,
        })
        .catch((e) => this.log.warn(`loop revision failed for ${messageId}: ${String(e)}`));
    void this.afterOps(ctx, result.doc, result.next.events).catch((e) =>
      this.log.warn(`loop follow-up failed for ${messageId}: ${String(e)}`),
    );
    return dto;
  }

  /** Newest first. `before`: page back from this version. */
  async history(
    ctx: TenantContext,
    messageId: string,
    before?: number,
  ): Promise<{ revisions: LoopRevision[] }> {
    await this.load(ctx, messageId, 'conversation.read');
    const rows = await this.db
      .for(ctx.tenantId)
      .loop_revisions.find(
        { messageId, ...(before ? { version: { $lt: before } } : {}) },
        { sort: { version: -1 }, limit: 50 },
      )
      .toArray();
    return {
      revisions: rows.map((r) => ({
        version: r.version,
        userId: r.userId,
        at: r.at.toISOString(),
        changes: r.changes,
      })),
    };
  }

  /** My own vote and answers (anonymous votes and private forms aren't in the shared view). */
  async mine(
    ctx: TenantContext,
    messageId: string,
  ): Promise<{ vote: string[]; answers: Record<string, string> | null }> {
    const { m } = await this.load(ctx, messageId, 'conversation.read');
    const r = m.loop!;
    return {
      vote: r.votes.find((v) => v.userId === ctx.userId)?.optionIds ?? [],
      answers: r.responses.find((x) => x.userId === ctx.userId)?.answers ?? null,
    };
  }

  /** Everyone's answers to a form whose results only the creator sees. */
  async responses(ctx: TenantContext, messageId: string) {
    const { m } = await this.load(ctx, messageId, 'conversation.read');
    const r = m.loop!;
    if (!r.form) throw notFound('Form');
    if (r.createdBy !== ctx.userId && r.form.results !== 'everyone')
      throw forbidden('Only the person who made this form can see the answers');
    return { responses: r.responses };
  }

  private async firstName(tenantId: string, userId: string): Promise<string> {
    const u = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { displayName: 1 } });
    return (u?.displayName ?? '').split(' ')[0] || 'Someone';
  }

  /** True once per window per person and component (no notification floods). */
  private async due(tenantId: string, messageId: string, userId: string, seconds: number) {
    const ok = await this.redis.set(
      `loop:notify:${tenantId}:${messageId}:${userId}`,
      '1',
      'EX',
      seconds,
      'NX',
    );
    return ok === 'OK';
  }

  private async afterOps(ctx: TenantContext, doc: MessageDoc, events: LoopEvent[]) {
    const r = doc.loop!;
    if (!events.length) return;
    const name = await this.firstName(ctx.tenantId, ctx.userId);
    const title = r.title || LOOP_COMPONENTS[r.type].title;
    const base = {
      actorId: ctx.userId,
      conversationId: doc.conversationId,
      messageId: doc._id,
    };
    // Assignments: straight away, to the person assigned.
    const assigned = new Set<string>();
    for (const e of events)
      if (e.kind === 'assigned' && !assigned.has(e.userId)) {
        assigned.add(e.userId);
        await this.notifications.notifyLoop(ctx.tenantId, {
          ...base,
          userIds: [e.userId],
          kind: 'loop_assigned',
          pushTitle: `${name} assigned you a task`,
          text: `${name} assigned you “${e.subject}” in ${title}`,
        });
      }
    if (events.some((e) => e.kind === 'closed')) {
      await this.announceClosed(ctx.tenantId, doc, ctx.userId);
      return;
    }
    // Everything else goes to the people involved: the creator, people who worked on it and
    // people with something assigned, at most once per window each.
    const owners = r.items.flatMap((it) =>
      [it.cells.assignee, it.cells.owner].filter((x): x is string => typeof x === 'string'),
    );
    const voted = events.some((e) => e.kind === 'voted' || e.kind === 'responded');
    const audience = voted
      ? [r.createdBy]
      : [...new Set([r.createdBy, ...r.contributors, ...owners])].filter((u) => !assigned.has(u));
    const checked = events.find((e) => e.kind === 'checked');
    const status = events.find((e) => e.kind === 'task_status');
    const option = events.find((e) => e.kind === 'option_added');
    const text = checked
      ? `${name} completed “${checked.subject}” in ${title}`
      : status && status.kind === 'task_status'
        ? `${name} set “${status.subject}” to ${statusLabel(status.status)} in ${title}`
        : option && option.kind === 'option_added'
          ? `${name} added the option “${option.subject}” to ${title}`
          : events.some((e) => e.kind === 'voted')
            ? `${name} voted in ${title}`
            : events.some((e) => e.kind === 'responded')
              ? `${name} answered ${title}`
              : events.some((e) => e.kind === 'reopened')
                ? `${name} reopened ${title}`
                : `${name} updated ${title}`;
    const window = checked || status ? TICK_EVERY_S : UPDATE_EVERY_S;
    const targets: string[] = [];
    for (const u of audience)
      if (u !== ctx.userId && (await this.due(ctx.tenantId, doc._id, u, window))) targets.push(u);
    if (targets.length)
      await this.notifications.notifyLoop(ctx.tenantId, {
        ...base,
        userIds: targets,
        kind: 'loop_update',
        pushTitle: title,
        text,
      });
  }

  /** Voting closed: the result line in the chat and a notification to the creator and voters. */
  private async announceClosed(tenantId: string, doc: MessageDoc, actorId: string | null) {
    const r = doc.loop!;
    const title = r.title || LOOP_COMPONENTS[r.type].title;
    if (r.voting) {
      const v = publicLoop(r).voting!;
      const counts = v.counts ?? {};
      const top = Math.max(0, ...Object.values(counts));
      const winners = r.items.filter((i) => top > 0 && counts[i.id] === top);
      const label = (i: (typeof r.items)[number]) =>
        String(i.cells.text ?? '').trim() || 'an option';
      const text = !top
        ? `🗳️ Voting closed in “${title}”. Nobody voted.`
        : winners.length === 1
          ? `🗳️ Voting closed in “${title}”: “${label(winners[0]!)}” won with ${top} of ${v.totalVoters} vote${v.totalVoters === 1 ? '' : 's'}.`
          : `🗳️ Voting closed in “${title}”: a tie between ${winners.map((w) => `“${label(w)}”`).join(' and ')} (${top} each).`;
      await this.messages.postSystem(tenantId, doc.conversationId, actorId ?? r.createdBy, text, {
        loopResult: {
          messageId: doc._id,
          componentId: r.componentId,
          winners: winners.map((w) => w.id),
          total: v.totalVoters,
        },
      });
      await this.notifications.notifyLoop(tenantId, {
        actorId,
        conversationId: doc.conversationId,
        messageId: doc._id,
        userIds: [r.createdBy, ...r.votes.map((x) => x.userId)],
        kind: 'loop_closed',
        pushTitle: 'Voting closed',
        text: text.replace(/^🗳️ /, ''),
      });
    } else if (r.form) {
      await this.notifications.notifyLoop(tenantId, {
        actorId,
        conversationId: doc.conversationId,
        messageId: doc._id,
        userIds: [r.createdBy],
        kind: 'loop_closed',
        pushTitle: 'Form closed',
        text: `“${title}” closed with ${r.responses.length} answer${r.responses.length === 1 ? '' : 's'}.`,
      });
    }
  }

  /**
   * Reminders: things assigned to people that are due within a day, votes closing within the
   * hour, and votes whose deadline passed (result line). Safe to run on several servers: each
   * reminder is claimed with a version check.
   */
  async sweep(now = new Date()): Promise<number> {
    const due = await this.db.loopMessagesDue
      .find({ loopCheckAt: { $lte: now }, deletedAt: null }, { limit: 200 })
      .toArray();
    let sent = 0;
    for (const m of due) {
      try {
        sent += await this.remind(m, now);
      } catch (e) {
        this.log.warn(`loop reminder failed for ${m._id}: ${String(e)}`);
      }
    }
    return sent;
  }

  private async remind(m: MessageDoc, now: Date): Promise<number> {
    const r = m.loop;
    const t = this.db.for(m.tenantId);
    if (!r) {
      await t.messages.updateOne({ _id: m._id }, { $set: { loopCheckAt: null } });
      return 0;
    }
    const title = r.title || LOOP_COMPONENTS[r.type].title;
    const reminded = [...r.reminded];
    const jobs: (() => Promise<void>)[] = [];
    const base = { actorId: null, conversationId: m.conversationId, messageId: m._id };
    if (r.type === 'tasks' || r.type === 'actions') {
      const key = r.type === 'tasks' ? 'assignee' : 'owner';
      const primary = r.type === 'tasks' ? 'title' : 'text';
      for (const it of r.items) {
        const dueDate = it.cells.due;
        const who = it.cells[key];
        if (
          typeof dueDate !== 'string' ||
          !dueDate ||
          it.cells.done === true ||
          typeof who !== 'string'
        )
          continue;
        const tag = `due:${it.id}:${dueDate}`;
        if (reminded.includes(tag)) continue;
        if (Date.parse(`${dueDate}T23:59:59Z`) - 24 * 3600_000 > now.getTime()) continue;
        reminded.push(tag);
        const name = String(it.cells[primary] ?? '').trim() || 'A task';
        jobs.push(() =>
          this.notifications.notifyLoop(m.tenantId, {
            ...base,
            userIds: [who],
            kind: 'loop_due',
            pushTitle: 'Due soon',
            text: `“${name}” in ${title} is due ${dueLabel(dueDate, now)}`,
          }),
        );
      }
    }
    let closedNow = false;
    const s = r.voting ?? r.form;
    if (s && !s.closedAt && s.deadline) {
      const end = Date.parse(s.deadline);
      if (end <= now.getTime() && !reminded.includes('vote:closed')) {
        reminded.push('vote:closed');
        closedNow = true;
      } else if (
        r.voting &&
        end - 3600_000 <= now.getTime() &&
        end > now.getTime() &&
        !reminded.includes('vote:soon')
      ) {
        reminded.push('vote:soon');
        const members = await this.conversations.memberIds(m.tenantId, m.conversationId);
        const notYet = members.filter((u) => !r.votes.some((v) => v.userId === u));
        jobs.push(() =>
          this.notifications.notifyLoop(m.tenantId, {
            ...base,
            userIds: notYet,
            kind: 'loop_due',
            pushTitle: 'Voting closes soon',
            text: `Voting in ${title} closes within the hour. Have your say.`,
          }),
        );
      }
    }
    const next: LoopRecord = { ...r, reminded };
    // Claim: only the server whose write lands sends them.
    const res = await t.messages.updateOne(
      { _id: m._id, 'loop.version': r.version, 'loop.reminded': r.reminded },
      { $set: { 'loop.reminded': reminded, loopCheckAt: loopNextCheck(next, now) } },
    );
    if (!res.modifiedCount) return 0;
    for (const j of jobs) await j();
    if (closedNow && loopClosedAt(r, now)) {
      const fresh = await t.messages.findOne({ _id: m._id });
      if (fresh?.loop) {
        // Everyone's copy shows it closed (the view reads the deadline; this refreshes it).
        const seq = await this.messages.nextSequence(m.tenantId, m.conversationId, false);
        const doc = await t.messages.findOneAndUpdate(
          { _id: m._id },
          { $set: { changeSequence: seq } },
          { returnDocument: 'after' },
        );
        if (doc)
          this.realtime.toConversation(
            m.tenantId,
            m.conversationId,
            'message:updated',
            toMessage(doc),
          );
        await this.announceClosed(m.tenantId, fresh, null);
      }
    }
    return jobs.length + (closedNow ? 1 : 0);
  }
}

function statusLabel(v: string): string {
  return (
    LOOP_COMPONENTS.tasks.fields
      .find((f) => f.key === 'status')
      ?.options?.find((o) => o.value === v)?.label ?? v
  );
}

function dueLabel(date: string, now: Date): string {
  const today = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 86400_000).toISOString().slice(0, 10);
  return date === today
    ? 'today'
    : date === tomorrow
      ? 'tomorrow'
      : date < today
        ? `since ${date}`
        : `on ${date}`;
}

function toAppError(e: unknown): unknown {
  if (!(e instanceof LoopOpError)) return e;
  switch (e.code) {
    case 'conflict':
      return new AppError('CONFLICT', e.message, { loopConflict: e.details });
    case 'forbidden':
      return new AppError('FORBIDDEN', e.message);
    case 'gone':
    case 'closed':
      return new AppError('CONFLICT', e.message);
    case 'invalid':
      return new AppError('VALIDATION_FAILED', e.message);
  }
}
