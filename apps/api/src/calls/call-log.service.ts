import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  type CallVoicemail,
  CallLogQuerySchema,
  RemoveCallLogRequestSchema,
  callLogOutcome,
  callLogReason,
  type CallLogEntry,
  type CallLogPage,
  type CallLogSummary,
  type RecordingKind,
} from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { CallDoc, CallLogStateDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

/** A call's voice message as clients see it. */
export const toVoicemail = (v: NonNullable<CallDoc['voicemail']>): CallVoicemail => ({
  attachmentId: v.attachmentId,
  messageId: v.messageId,
  durationMs: v.durationMs,
  at: v.at.toISOString(),
  listenedAt: v.listenedAt?.toISOString() ?? null,
});

/** At most this many other people are listed on one entry (the count says how many in all). */
const MAX_PEOPLE = 12;

/**
 * Call history: the "Calls" section. Every call (LiveKit or Jitsi) already has a record in
 * `calls` with everyone who was invited or joined, so the log is a per-person view of it:
 * nothing extra is written while a call runs. Per person we keep only when they last opened
 * Calls (missed-call badge) and when they cleared it; removed entries are in calls.hiddenFor.
 */
@Injectable()
export class CallLogService {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly notifications: NotificationsService,
  ) {}

  /** Set by CallRecordsService: each call's recording, transcript and notes (docs/call-records.md). */
  recordSummaries?: (
    ctx: TenantContext,
    callIds: string[],
  ) => Promise<Map<string, NonNullable<CallLogEntry['record']>>>;

  async list(ctx: TenantContext, input: unknown): Promise<CallLogPage> {
    const q = parse(CallLogQuerySchema, input ?? {});
    const t = this.db.for(ctx.tenantId);
    const state = await t.call_log_state.findOne({ userId: ctx.userId });
    const filter: Filter<CallDoc> = this.baseFilter(ctx.userId, state);
    if (q.conversationId) filter.conversationId = q.conversationId;
    if (q.before) filter.startedAt = { ...(filter.startedAt as object), $lt: new Date(q.before) };
    if (q.filter === 'missed') Object.assign(filter, this.missedFilter(ctx.userId));
    if (q.filter === 'outgoing') filter.startedBy = ctx.userId;
    if (q.filter === 'incoming') filter.startedBy = { $ne: ctx.userId };
    if (q.filter === 'video') filter.media = 'video';
    if (q.filter === 'voice') filter.media = 'audio';
    // Voice messages left for you after calls you didn't answer.
    if (q.filter === 'voicemail') {
      filter.startedBy = { $ne: ctx.userId };
      filter['voicemail.messageId'] = { $exists: true };
    }
    const calls = await t.calls
      .find(filter, { sort: { startedAt: -1 }, limit: q.limit + 1 })
      .toArray();
    const page = calls.slice(0, q.limit);
    const [items, missedUnseen] = await Promise.all([
      this.toEntries(ctx, page),
      this.countMissed(ctx, state),
    ]);
    return {
      items,
      nextBefore: calls.length > q.limit ? page[page.length - 1]!.startedAt.toISOString() : null,
      missedUnseen,
    };
  }

  async summary(ctx: TenantContext): Promise<CallLogSummary> {
    const state = await this.db.for(ctx.tenantId).call_log_state.findOne({ userId: ctx.userId });
    return {
      missedUnseen: await this.countMissed(ctx, state),
      seenAt: state?.seenAt?.toISOString() ?? null,
    };
  }

  /** Opened Calls: the missed-call badge clears on every device. */
  async markSeen(ctx: TenantContext): Promise<CallLogSummary> {
    const now = new Date();
    await this.db
      .for(ctx.tenantId)
      .call_log_state.updateOne(
        { userId: ctx.userId },
        { $set: { seenAt: now, updatedAt: now }, $setOnInsert: { clearedAt: null } },
        { upsert: true },
      );
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'calllog:changed', {
      reason: 'seen',
      callIds: [],
      missedUnseen: 0,
    });
    await this.notifications.markMissedCallsRead(ctx);
    return { missedUnseen: 0, seenAt: now.toISOString() };
  }

  /** Takes calls off your own log. Everyone else keeps theirs. */
  async remove(ctx: TenantContext, input: unknown): Promise<CallLogSummary> {
    const { callIds } = parse(RemoveCallLogRequestSchema, input);
    await this.db
      .for(ctx.tenantId)
      .calls.updateMany(
        { _id: { $in: callIds }, 'participants.userId': ctx.userId },
        { $addToSet: { hiddenFor: ctx.userId } },
      );
    const s = await this.summary(ctx);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'calllog:changed', {
      reason: 'removed',
      callIds,
      missedUnseen: s.missedUnseen,
    });
    return s;
  }

  /** "Clear call log": everything up to now disappears from your log. */
  async clear(ctx: TenantContext): Promise<CallLogSummary> {
    const now = new Date();
    await this.db
      .for(ctx.tenantId)
      .call_log_state.updateOne(
        { userId: ctx.userId },
        { $set: { clearedAt: now, seenAt: now, updatedAt: now } },
        { upsert: true },
      );
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'calllog:changed', {
      reason: 'cleared',
      callIds: [],
      missedUnseen: 0,
    });
    return { missedUnseen: 0, seenAt: now.toISOString() };
  }

  /** Called by CallsService whenever a call's people change: every participant's log updates live. */
  callChanged(call: CallDoc): void {
    for (const p of call.participants)
      this.realtime.toUser(call.tenantId, p.userId, 'calllog:changed', {
        reason: 'call',
        callIds: [call._id],
      });
  }

  // ---------- internals ----------

  private baseFilter(userId: string, state: CallLogStateDoc | null): Filter<CallDoc> {
    const f: Filter<CallDoc> = {
      'participants.userId': userId,
      hiddenFor: { $ne: userId },
    } as Filter<CallDoc>;
    if (state?.clearedAt) f.startedAt = { $gt: state.clearedAt };
    return f;
  }

  /** Calls someone else started that rang for you and you never picked up. */
  private missedFilter(userId: string): Filter<CallDoc> {
    return {
      startedBy: { $ne: userId },
      status: 'ended',
      participants: { $elemMatch: { userId, joinedAt: null, state: 'missed' } },
    } as Filter<CallDoc>;
  }

  private async countMissed(ctx: TenantContext, state: CallLogStateDoc | null): Promise<number> {
    const f: Filter<CallDoc> = {
      ...this.baseFilter(ctx.userId, state),
      ...this.missedFilter(ctx.userId),
    };
    const after = [state?.seenAt, state?.clearedAt].filter((d): d is Date => !!d);
    if (after.length) f.startedAt = { $gt: new Date(Math.max(...after.map((d) => d.getTime()))) };
    return this.db.for(ctx.tenantId).calls.countDocuments(f, { limit: 100 });
  }

  private async toEntries(ctx: TenantContext, calls: CallDoc[]): Promise<CallLogEntry[]> {
    if (!calls.length) return [];
    const t = this.db.for(ctx.tenantId);
    const userIds = [...new Set(calls.flatMap((c) => c.participants.map((p) => p.userId)))];
    const [conversations, users, recordings, records] = await Promise.all([
      t.conversations
        .find(
          { _id: { $in: [...new Set(calls.map((c) => c.conversationId))] } },
          { projection: { kind: 1, name: 1 } },
        )
        .toArray(),
      t.users
        .find({ _id: { $in: userIds } }, { projection: { displayName: 1, avatarKey: 1 } })
        .toArray(),
      t.attachments
        .find(
          {
            callId: { $in: calls.map((c) => c._id) },
            recording: { $ne: null },
            // Files of Recordings & transcripts show through `record` instead.
            callRecordId: null,
            deletedAt: null,
            status: 'ready',
          },
          { projection: { callId: 1, recording: 1, durationMs: 1 }, sort: { createdAt: 1 } },
        )
        .toArray(),
      this.recordSummaries
        ? this.recordSummaries(
            ctx,
            calls.map((c) => c._id),
          ).catch(() => new Map<string, NonNullable<CallLogEntry['record']>>())
        : Promise.resolve(new Map<string, NonNullable<CallLogEntry['record']>>()),
    ]);
    // A voice message deleted from the chat disappears from Voicemail too.
    const vmIds = calls.flatMap((c) => (c.voicemail ? [c.voicemail.messageId] : []));
    const gone = new Set(
      vmIds.length
        ? (
            await t.messages
              .find({ _id: { $in: vmIds }, deletedAt: { $ne: null } }, { projection: { _id: 1 } })
              .toArray()
          ).map((m) => m._id)
        : [],
    );
    const conv = new Map(conversations.map((c) => [c._id, c]));
    const people = new Map(users.map((u) => [u._id, u]));
    const recs = new Map<string, CallLogEntry['recordings']>();
    for (const r of recordings) {
      if (!r.callId) continue;
      const list = recs.get(r.callId) ?? [];
      list.push({
        recordingId: r._id,
        kind: r.recording as RecordingKind,
        durationMs: r.durationMs ?? null,
      });
      recs.set(r.callId, list);
    }
    return calls.map((c) => {
      const c0 = conv.get(c.conversationId);
      const guestsJoined = (c.guests ?? []).filter((g) => g.joinedAt).length;
      const outcome = callLogOutcome({ ...c, guestsJoined }, ctx.userId);
      const others = c.participants
        .filter((p) => p.userId !== ctx.userId)
        // Caller first, then whoever joined, then the rest.
        .sort(
          (a, b) =>
            Number(b.userId === c.startedBy) - Number(a.userId === c.startedBy) ||
            Number(!!b.joinedAt) - Number(!!a.joinedAt),
        );
      const answeredSpan = outcome === 'answered' ? talkSeconds(c, ctx.userId) : null;
      return {
        callId: c._id,
        conversationId: c.conversationId,
        conversationKind: c0?.kind ?? 'group',
        conversationName: c0?.name ?? null,
        media: c.media,
        engine: c.engine ?? 'livekit',
        direction: c.startedBy === ctx.userId ? 'outgoing' : 'incoming',
        outcome,
        reason: callLogReason(c, ctx.userId),
        group: (c0 ? c0.kind !== 'dm' : false) || c.participants.length > 2,
        startedBy: c.startedBy,
        startedAt: c.startedAt.toISOString(),
        endedAt: c.endedAt?.toISOString() ?? null,
        durationSec: answeredSpan,
        people: others.slice(0, MAX_PEOPLE).map((p) => {
          const u = people.get(p.userId);
          return {
            userId: p.userId,
            displayName: u?.displayName ?? 'Former member',
            avatarUrl: u?.avatarKey ? `/v1/avatars/${ctx.tenantId}/${u.avatarKey}` : null,
            state: p.state,
          };
        }),
        peopleCount: others.length,
        guestCount: guestsJoined,
        recordings: recs.get(c._id) ?? [],
        record: records.get(c._id) ?? null,
        voicemail:
          c.voicemail && !gone.has(c.voicemail.messageId) ? toVoicemail(c.voicemail) : null,
      } satisfies CallLogEntry;
    });
  }
}

/**
 * How long you talked: from when you and someone else were both in (the later of your first
 * join and the first other join) until you left or the call ended.
 */
export function talkSeconds(c: CallDoc, me: string): number | null {
  if (!c.endedAt) return null;
  const mine = c.participants.find((p) => p.userId === me);
  const otherJoins = [
    ...c.participants.filter((p) => p.userId !== me && p.joinedAt).map((p) => p.joinedAt!),
    ...(c.guests ?? []).filter((g) => g.joinedAt).map((g) => g.joinedAt!),
  ].map((d) => d.getTime());
  if (!mine?.joinedAt || !otherJoins.length) return null;
  const from = Math.max(mine.joinedAt.getTime(), Math.min(...otherJoins));
  const left = mine.leftAt && mine.leftAt < c.endedAt ? mine.leftAt : c.endedAt;
  return Math.max(0, Math.round((left.getTime() - from) / 1000));
}
