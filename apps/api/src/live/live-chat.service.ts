import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import {
  LIVE_REACT_BURST,
  LiveCommentRequestSchema,
  liveBlockedWord,
  type LiveComment,
  type LiveCommentPage,
  type LiveReaction,
  type LiveReactionCounts,
  type LiveView,
} from '@sampledge/contracts';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { LiveCommentDoc, LiveSessionDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { NetworkService } from '../network/network.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { LiveService, mutedOut } from './live.service.js';

const COMMENTS_EVERY_MS = 250;
const REACTIONS_EVERY_MS = 1_000;
const PAGE = 50;

/**
 * Comments and reactions of broadcasts (docs/vibelive.md). Both are gathered for a moment and
 * sent together, so a busy broadcast costs a few messages a second and not one for every tap.
 */
@Injectable()
export class LiveChatService implements OnApplicationShutdown {
  private readonly log = new Logger('VibeLiveChat');
  private readonly comments = new Map<string, { t: NodeJS.Timeout; list: LiveComment[] }>();
  private readonly reactions = new Map<string, { t: NodeJS.Timeout; counts: LiveReactionCounts }>();
  /** Taps of each person this second, so one device can't inflate the numbers. */
  private readonly taps = new Map<string, { until: number; n: number }>();

  constructor(
    private readonly live: LiveService,
    private readonly network: NetworkService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    private readonly safety: SafetyService,
    private readonly notifications: NotificationsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    live.onBeforeEnd((liveId) => this.flushReactions(liveId));
  }

  async onApplicationShutdown() {
    for (const c of this.comments.values()) clearTimeout(c.t);
    for (const id of [...this.reactions.keys()])
      await this.flushReactions(id).catch(() => undefined);
  }

  enter(ctx: TenantContext, liveId: string): Promise<LiveView> {
    return this.live.view(ctx, liveId);
  }

  // ─── comments ─────────────────────────────────────────────────────────────

  async page(ctx: TenantContext, liveId: string, before?: string): Promise<LiveCommentPage> {
    const { net, live, isHost } = await this.live.access(ctx, liveId);
    if (live.state === 'ended' && !isHost) return { comments: [], next: null };
    const hidden = isHost ? [] : [...(await this.network.hiddenFor(ctx.userId))];
    const rows = await net.live_comments
      .find(
        {
          liveId,
          deletedAt: null,
          ...(before ? { _id: { $lt: before } } : {}),
          ...(hidden.length ? { userId: { $nin: hidden } } : {}),
        } as never,
        { sort: { _id: -1 }, limit: PAGE + 1 },
      )
      .toArray();
    const page = rows.slice(0, PAGE).reverse();
    return {
      comments: await this.live.toComments(net, live, page),
      next: rows.length > PAGE ? page[0]!._id : null,
    };
  }

  async add(ctx: TenantContext, liveId: string, body: unknown): Promise<LiveComment> {
    const { net, me, live, isHost, mine } = await this.live.access(ctx, liveId);
    const req = parse(LiveCommentRequestSchema, body);
    const again = await net.live_comments.findOne({
      liveId,
      userId: ctx.userId,
      clientCommentId: req.clientCommentId,
    });
    if (again) return (await this.live.toComments(net, live, [again]))[0]!;
    if (live.state !== 'live') throw new AppError('CONFLICT', 'This broadcast isn’t on air');
    if (!live.allow.comments && !isHost) throw forbidden('The host turned comments off');
    if (!(await this.live.allowed(ctx, me, 'live.comments')))
      throw forbidden('Live comments aren’t included for your account');
    if (mutedOut(mine?.mutedUntil)) throw forbidden('The host stopped your comments for now');
    if (!isHost && liveBlockedWord(req.text, live.blockedWords))
      throw new AppError('CONTENT_BLOCKED', 'The host doesn’t allow a word in this comment');
    await this.rateLimit.consume('live_comment', ctx.userId);
    await this.safety.check(ctx, { surface: 'comment', texts: [req.text] });
    if (!isHost && live.slowModeSeconds) {
      const key = `live:slow:${liveId}:${ctx.userId}`;
      if (!(await this.redis.set(key, '1', 'EX', live.slowModeSeconds, 'NX'))) {
        const ms = Math.max(await this.redis.pttl(key), 1000);
        throw new AppError(
          'RATE_LIMITED',
          `Slow mode is on. You can comment again in ${Math.ceil(ms / 1000)} seconds.`,
          undefined,
          ms,
        );
      }
    }
    let replyTo: LiveCommentDoc['replyTo'] = null;
    if (req.replyTo) {
      const to = await net.live_comments.findOne({ _id: req.replyTo, liveId, deletedAt: null });
      const [dto] = to ? await this.live.toComments(net, live, [to]) : [];
      if (dto)
        replyTo = {
          commentId: dto.commentId,
          userId: dto.author.userId,
          name: dto.author.displayName,
          text: dto.text.slice(0, 120),
        };
    }
    let doc: LiveCommentDoc;
    try {
      doc = await net.live_comments.insertOne({
        liveId,
        userId: ctx.userId,
        clientCommentId: req.clientCommentId,
        text: req.text,
        replyTo,
        createdAt: new Date(),
        deletedAt: null,
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      return this.add(ctx, liveId, body);
    }
    await net.live_sessions.updateOne({ _id: liveId }, { $inc: { comments: 1 } });
    const [dto] = await this.live.toComments(net, live, [doc]);
    this.send(ctx.tenantId, dto!);
    if (isHost) await this.mentioned(live, me.displayName, me.avatarUrl ?? null, req.text);
    return dto!;
  }

  /** "@name" by the host reaches that person, if they may watch. Viewers can't ping people. */
  private async mentioned(
    live: LiveSessionDoc,
    hostName: string,
    hostAvatar: string | null,
    text: string,
  ) {
    const handles = [...text.matchAll(/(?:^|\s)@([\p{L}\p{N}._-]{2,40})/gu)].map((m) =>
      m[1]!.toLowerCase().replace(/[._-]+$/, ''),
    );
    if (!handles.length) return;
    const net = await this.network.net();
    const people = await net.network_profiles
      .find({ handle: { $in: handles.slice(0, 5) }, userId: { $ne: live.hostId } })
      .toArray();
    const host = await this.network.requireProfile(live.hostId);
    const ids: string[] = [];
    for (const p of people)
      if (this.live.mayWatch(live, host, await this.live.eyes(net, p))) ids.push(p.userId);
    await this.notifications.notifyEvent(live.tenantId, ids, {
      kind: 'live_mention',
      key: `live_mention:${live._id}`,
      actorId: live.hostId,
      actorName: hostName,
      actorAvatarUrl: hostAvatar,
      liveId: live._id,
      preview: text,
      push: {
        title: hostName,
        body: `Mentioned you live: ${text}`,
        data: { type: 'network', kind: 'live_mention', liveId: live._id, actorId: live.hostId },
      },
    });
  }

  private send(tenantId: string, c: LiveComment) {
    const waiting = this.comments.get(c.liveId);
    if (waiting) return void waiting.list.push(c);
    const list = [c];
    const t = setTimeout(() => {
      this.comments.delete(c.liveId);
      this.realtime.toLive(tenantId, c.liveId, 'live:comments', {
        liveId: c.liveId,
        comments: list,
      });
    }, COMMENTS_EVERY_MS);
    this.comments.set(c.liveId, { t, list });
  }

  /** Your own, or any comment on your broadcast. */
  async remove(ctx: TenantContext, liveId: string, commentId: string): Promise<void> {
    const { net, rights } = await this.live.access(ctx, liveId);
    const c = await net.live_comments.findOne({ _id: commentId, liveId });
    if (!c || c.deletedAt) return;
    if (!rights.includes('comments') && c.userId !== ctx.userId) throw forbidden();
    await this.drop(net, c);
  }

  async removeAsModerator(net: ScopedDb, commentId: string): Promise<void> {
    const c = await net.live_comments.findOne({ _id: commentId, deletedAt: null });
    if (c) await this.drop(net, c);
  }

  private async drop(net: ScopedDb, c: LiveCommentDoc) {
    const r = await net.live_comments.updateOne(
      { _id: c._id, deletedAt: null },
      { $set: { deletedAt: new Date(), text: '' } },
    );
    if (!r.modifiedCount) return;
    await net.live_sessions.updateOne({ _id: c.liveId }, { $inc: { comments: -1 } });
    const waiting = this.comments.get(c.liveId);
    if (waiting) {
      const i = waiting.list.findIndex((x) => x.commentId === c._id);
      if (i >= 0) waiting.list.splice(i, 1);
    }
    this.realtime.toLive(c.tenantId, c.liveId, 'live:comment_removed', {
      liveId: c.liveId,
      commentIds: [c._id],
    });
    const unpinned = await net.live_sessions.updateOne(
      { _id: c.liveId, pinnedCommentId: c._id },
      { $set: { pinnedCommentId: null } },
    );
    if (unpinned.modifiedCount) await this.live.tellStatus(net, c.liveId);
  }

  async visibleTo(ctx: TenantContext, commentId: string): Promise<LiveCommentDoc> {
    const net = await this.network.assertNetwork(ctx);
    const c = await net.live_comments.findOne({ _id: commentId, deletedAt: null });
    if (!c) throw notFound('Comment');
    await this.live.access(ctx, c.liveId);
    return c;
  }

  // ─── reactions ────────────────────────────────────────────────────────────

  private readonly gate = new Map<string, { until: number; ok: boolean }>();
  /** Whether this person may react here, asked again every five seconds. */
  private async mayReact(ctx: TenantContext, liveId: string): Promise<boolean> {
    const key = `${liveId}:${ctx.userId}`;
    const hit = this.gate.get(key);
    if (hit && hit.until > Date.now()) return hit.ok;
    let ok = false;
    try {
      const { live, me } = await this.live.access(ctx, liveId);
      ok =
        live.state === 'live' &&
        live.allow.reactions &&
        (await this.live.allowed(ctx, me, 'live.reactions'));
    } catch {
      ok = false;
    }
    if (this.gate.size > 5_000) this.gate.clear();
    this.gate.set(key, { until: Date.now() + 5_000, ok });
    return ok;
  }

  async react(ctx: TenantContext, liveId: string, kind: LiveReaction, n: number): Promise<void> {
    if (!(await this.mayReact(ctx, liveId))) return;
    const now = Date.now();
    const tap = this.taps.get(ctx.userId);
    const used = tap && tap.until > now ? tap.n : 0;
    const add = Math.min(n, LIVE_REACT_BURST - used);
    if (add <= 0) return;
    if (this.taps.size > 5_000) this.taps.clear();
    this.taps.set(ctx.userId, { until: used ? tap!.until : now + 1_000, n: used + add });
    let b = this.reactions.get(liveId);
    if (!b) {
      const t = setTimeout(
        () =>
          void this.flushReactions(liveId).catch((e) =>
            this.log.warn(`reactions of ${liveId}: ${String(e)}`),
          ),
        REACTIONS_EVERY_MS,
      );
      b = { t, counts: {} };
      this.reactions.set(liveId, b);
    }
    b.counts[kind] = (b.counts[kind] ?? 0) + add;
  }

  private async flushReactions(liveId: string): Promise<void> {
    const b = this.reactions.get(liveId);
    if (!b) return;
    this.reactions.delete(liveId);
    clearTimeout(b.t);
    const net = await this.network.net();
    this.realtime.toLive(await this.live.tenantId(), liveId, 'live:reactions', {
      liveId,
      counts: b.counts,
    });
    await net.live_sessions.updateOne({ _id: liveId, state: 'live' }, {
      $inc: Object.fromEntries(Object.entries(b.counts).map(([k, n]) => [`reactions.${k}`, n])),
    } as never);
  }
}
