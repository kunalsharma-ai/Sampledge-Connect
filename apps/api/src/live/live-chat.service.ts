import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import {
  LIVE_REACTION_KINDS_MAX,
  LIVE_REACTION_OTHER,
  LIVE_REACT_BURST,
  LiveCommentReactSchema,
  LiveCommentRequestSchema,
  liveBlockedWord,
  liveCommentText,
  liveMentions,
  type LiveComment,
  type LiveCommentMedia,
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
import { CreativeService } from '../creative/creative.service.js';
import { GifsService } from '../gifs/gifs.service.js';
import { PanelAccess } from '../panel-network/panel-access.js';
import { SafetyService } from '../safety/safety.service.js';
import { LiveService, countReacts, mutedOut } from './live.service.js';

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
  private readonly reactions = new Map<
    string,
    { t: NodeJS.Timeout; counts: LiveReactionCounts; by: Map<string, number> }
  >();
  private readonly reacted = new Map<string, { t: NodeJS.Timeout; ids: Set<string> }>();
  /** Taps of each person this second, so one device can't inflate the numbers. */
  private readonly taps = new Map<string, { until: number; n: number }>();

  constructor(
    private readonly live: LiveService,
    private readonly network: NetworkService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    private readonly safety: SafetyService,
    private readonly notifications: NotificationsService,
    private readonly creative: CreativeService,
    private readonly gifs: GifsService,
    private readonly panel: PanelAccess,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    live.onBeforeEnd((liveId) => this.flushReactions(liveId));
  }

  async onApplicationShutdown() {
    for (const c of [...this.comments.values(), ...this.reacted.values()]) clearTimeout(c.t);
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
      comments: await this.live.toComments(net, live, page, ctx.userId),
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
    // Panel members (docs/panel-network.md): words only, also for a request made by hand.
    if (req.media && (await this.panel.isMember(ctx.userId)))
      throw forbidden('Comments are words only here');
    if (req.media && !isHost && live.allow.media === false)
      throw forbidden('The host doesn’t allow stickers and pictures in comments');
    const words = [
      req.text,
      req.media?.kind === 'sticker' ? req.media.spec.caption : '',
      req.media?.kind === 'gif' ? req.media.gif.title : '',
    ].join(' ');
    if (!isHost && liveBlockedWord(words, live.blockedWords))
      throw new AppError('CONTENT_BLOCKED', 'The host doesn’t allow a word in this comment');
    await this.rateLimit.consume('live_comment', ctx.userId);
    await this.safety.check(ctx, { surface: 'comment', texts: [words] });
    const media = await this.prepared(ctx, req.media);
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
          text: liveCommentText(dto).slice(0, 120),
        };
    }
    const picture =
      media?.kind === 'picture'
        ? { _id: media.pictureId, liveId, userId: ctx.userId, commentId: null }
        : null;
    if (picture && !(await net.live_pictures.findOne(picture))) throw notFound('Picture');
    let doc: LiveCommentDoc;
    try {
      doc = await net.live_comments.insertOne({
        liveId,
        userId: ctx.userId,
        clientCommentId: req.clientCommentId,
        text: req.text,
        media,
        replyTo,
        createdAt: new Date(),
        deletedAt: null,
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      return this.add(ctx, liveId, body);
    }
    if (picture) await net.live_pictures.updateOne(picture, { $set: { commentId: doc._id } });
    await net.live_sessions.updateOne({ _id: liveId }, { $inc: { comments: 1 } });
    const [dto] = await this.live.toComments(net, live, [doc]);
    this.send(ctx.tenantId, dto!);
    if (isHost) await this.mentioned(live, me.displayName, me.avatarUrl ?? null, req.text);
    return dto!;
  }

  /** A sticker or GIF as it may be shown to others: only our own pictures and signed links. */
  private async prepared(
    ctx: TenantContext,
    m: LiveCommentMedia | null,
  ): Promise<LiveCommentMedia | null> {
    if (m?.kind === 'sticker') {
      const c = await this.creative.prepareSend(ctx, { kind: 'sticker', spec: m.spec });
      return c.kind === 'sticker' ? { kind: 'sticker', spec: c.spec } : null;
    }
    if (m?.kind === 'gif') {
      if (m.gif.source !== 'giphy' && m.gif.source !== 'klipy')
        throw new AppError('VALIDATION_FAILED', 'Only GIFs from the search can be used here');
      return { kind: 'gif', gif: (await this.gifs.prepareSend(ctx, m.gif, '', [])).metadata };
    }
    return m;
  }

  /** One emoji from each person under a comment; another one replaces it. */
  async reactTo(ctx: TenantContext, liveId: string, commentId: string, body: unknown) {
    const { kind } = parse(LiveCommentReactSchema, body);
    const { net, me, live, isHost } = await this.live.access(ctx, liveId);
    if (live.state !== 'live') throw new AppError('CONFLICT', 'This broadcast isn’t on air');
    if (!live.allow.reactions && !isHost) throw forbidden('The host turned reactions off');
    if (!(await this.live.allowed(ctx, me, 'live.reactions')))
      throw forbidden('Reactions aren’t included for your account');
    await this.rateLimit.consume('live_comment_react', ctx.userId);
    const at = `reacts.${ctx.userId}`;
    const r = await net.live_comments.updateOne(
      { _id: commentId, liveId, deletedAt: null },
      (kind ? { $set: { [at]: kind } } : { $unset: { [at]: '' } }) as never,
    );
    if (!r.matchedCount) throw notFound('Comment');
    this.reactsSoon(live.tenantId, liveId, commentId);
  }
  private reactsSoon(tenantId: string, liveId: string, commentId: string) {
    const waiting = this.reacted.get(liveId);
    if (waiting) return void waiting.ids.add(commentId);
    const ids = new Set([commentId]);
    const t = setTimeout(() => {
      this.reacted.delete(liveId);
      void (async () => {
        const net = await this.network.net();
        const rows = await net.live_comments
          .find({ _id: { $in: [...ids] }, deletedAt: null }, { projection: { reacts: 1 } })
          .toArray();
        this.realtime.toLive(tenantId, liveId, 'live:comment_reacts', {
          liveId,
          reacts: rows.map((c) => ({ commentId: c._id, counts: countReacts(c.reacts) })),
        });
      })().catch((e) => this.log.warn(`reactions to comments of ${liveId}: ${String(e)}`));
    }, COMMENTS_EVERY_MS);
    this.reacted.set(liveId, { t, ids });
  }

  /** "@name" by the host reaches that person, if they may watch. Viewers can't ping people. */
  private async mentioned(
    live: LiveSessionDoc,
    hostName: string,
    hostAvatar: string | null,
    text: string,
  ) {
    const handles = liveMentions(text);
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
    const r = await net.live_comments.updateOne({ _id: c._id, deletedAt: null }, {
      $set: { deletedAt: new Date(), text: '', media: null },
      $unset: { reacts: '' },
    } as never);
    if (!r.modifiedCount) return;
    await this.live.dropPictures(net, { commentId: c._id });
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
      b = { t, counts: {}, by: new Map() };
      this.reactions.set(liveId, b);
    }
    b.counts[kind] = (b.counts[kind] ?? 0) + add;
    b.by.set(ctx.userId, (b.by.get(ctx.userId) ?? 0) + add);
  }

  private async flushReactions(liveId: string): Promise<void> {
    const b = this.reactions.get(liveId);
    if (!b) return;
    this.reactions.delete(liveId);
    clearTimeout(b.t);
    const net = await this.network.net();
    const tenantId = await this.live.tenantId();
    this.realtime.toLive(tenantId, liveId, 'live:reactions', { liveId, counts: b.counts });
    const row = await net.live_sessions.findOne({ _id: liveId }, { projection: { reactions: 1 } });
    const kinds = new Set(Object.keys(row?.reactions ?? {}));
    const add: LiveReactionCounts = {};
    for (const [k, n] of Object.entries(b.counts)) {
      const as = kinds.has(k) || kinds.size < LIVE_REACTION_KINDS_MAX ? k : LIVE_REACTION_OTHER;
      kinds.add(as);
      add[as] = (add[as] ?? 0) + n;
    }
    await net.live_sessions.updateOne({ _id: liveId, state: 'live' }, {
      $inc: Object.fromEntries(Object.entries(add).map(([k, n]) => [`reactions.${k}`, n])),
    } as never);
    // Who cheers most, for the host's numbers.
    await this.live.raw.collection('live_viewers').bulkWrite(
      [...b.by].map(([userId, taps]) => ({
        updateOne: { filter: { tenantId, liveId, userId }, update: { $inc: { taps } } },
      })),
      { ordered: false },
    );
  }
}
