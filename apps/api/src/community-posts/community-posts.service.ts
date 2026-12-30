import { createHash, randomUUID } from 'node:crypto';
import { Transform, Readable } from 'node:stream';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  CP_FIRST,
  CP_MY_PINS_MAX,
  CP_PIECE_BYTES,
  CP_STATES,
  ChangeCpPostSchema,
  CommunityOrderSchema,
  CpAdminQuerySchema,
  CpCommentSchema,
  CpFollowSchema,
  CpMineSchema,
  CpQuerySchema,
  CpReachSchema,
  CpReactSchema,
  CpSeenSchema,
  CpSettingsSchema,
  CpShareSchema,
  DEFAULT_CP_SETTINGS,
  DeleteCpPostsSchema,
  SaveCommunitySchema,
  SaveCpPostSchema,
  StartCpMediaSchema,
  UpdateCpSettingsSchema,
  cpMediaType,
  singular,
  withoutContact,
  type CpAdminComment,
  type CpAdminCommunity,
  type CpAdminPage,
  type CpAdminPost,
  type CpComments,
  type CpCommunity,
  type CpMedia,
  type CpMediaStarted,
  type CpPage,
  type CpPost,
  type CpReaction,
  type CpSettings,
  type CpSetup,
  type CpState,
  type NetworkPerson,
} from '@sampledge/contracts';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type {
  CpCommunityDoc,
  CpMarkDoc,
  CpMediaDoc,
  CpMemberDoc,
  CpPostDoc,
  NetworkProfileDoc,
} from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { STRANGER, plainWords } from '../network/discovery-index.js';
import { NetworkSettingsService } from '../network/network-settings.service.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PanelAccess } from '../panel-network/panel-access.js';
import { SafetyService } from '../safety/safety.service.js';
import { SecurityGate } from '../security/security-gate.service.js';

const MB = 1024 * 1024;
const DAY = 86_400_000;
const HOUR = 3_600_000;
const SETTINGS_TTL_MS = 10_000;
const TICK_MS = 20_000;
const COMMENTS_PAGE = 20;
/** Members told in one go. */
const TELL_LOT = 200;
const SECTION = 'community-posts';
const ID = /^[a-f0-9]{24}$/;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const low = (v: string) => v.trim().toLowerCase();

/**
 * Community Posts (docs/community-posts.md): MADP writes, members read, react, comment, save, pin
 * and pass on. No route lets a member post or add a file. Which community somebody follows or was
 * put in is told to nobody, and MADP gets numbers only.
 */
@Injectable()
export class CommunityPostsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(CommunityPostsService.name);
  private cached: { at: number; value: CpSettings } | null = null;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly network: NetworkService,
    private readonly console: NetworkSettingsService,
    private readonly notifications: NotificationsService,
    private readonly panel: PanelAccess,
    private readonly audit: AuditService,
    private readonly safety: SafetyService,
    private readonly gate: SecurityGate,
    private readonly attachments: AttachmentsService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call tick() themselves
    this.timer = setInterval(() => void runJob('communityPosts.tick', () => this.tick()), TICK_MS);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  /** Scheduled posts whose moment came, members to tell, files nobody used. */
  async tick(now = new Date()) {
    await this.publishDue(now);
    await this.tellDue();
    await this.sweep(now);
  }

  // ─── what MADP decides ──────────────────────────────────────────────────────

  async settings(): Promise<CpSettings> {
    if (this.cached && Date.now() - this.cached.at < SETTINGS_TTL_MS) return this.cached.value;
    const net = await this.network.net();
    const doc = await net.cp_settings.findOne({});
    const value = CpSettingsSchema.parse({ ...DEFAULT_CP_SETTINGS, ...(doc?.settings ?? {}) });
    this.cached = { at: Date.now(), value };
    return value;
  }
  async saveSettings(body: unknown, by: string): Promise<CpSettings> {
    const patch = parse(UpdateCpSettingsSchema, body);
    const net = await this.network.net();
    const settings = { ...(await this.settings()), ...patch };
    await net.cp_settings.updateOne({}, { $set: { settings } }, { upsert: true });
    this.cached = null;
    await this.record('settings_updated', 'settings', { by, ...patch });
    return this.settings();
  }
  private async record(action: string, id: string, metadata: Record<string, unknown>) {
    const { tenantId } = await this.network.ids();
    await this.audit.record({
      tenantId,
      actorId: null,
      action: `community_posts.${action}`,
      target: { type: 'community_post', id },
      metadata,
    });
  }

  // ─── communities ────────────────────────────────────────────────────────────

  /** In MADP's order; the first five are made the first time somebody looks. */
  private async communities(net: ScopedDb): Promise<CpCommunityDoc[]> {
    const all = await net.cp_communities.find({}, { sort: { order: 1, _id: 1 } }).toArray();
    if (all.length || (await net.cp_settings.findOne({ startedAt: { $exists: true } }))) return all;
    for (const [order, c] of CP_FIRST.entries())
      await net.cp_communities
        .insertOne({ ...c, nameKey: low(c.name), order, createdAt: new Date() })
        .catch((e) => {
          // Another server was faster.
          if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        });
    await net.cp_settings.updateOne({}, { $set: { startedAt: new Date() } }, { upsert: true });
    return net.cp_communities.find({}, { sort: { order: 1, _id: 1 } }).toArray();
  }
  private card(c: CpCommunityDoc): CpCommunity {
    const { name, description, icon, color, careful } = c;
    return { communityId: c._id, name, description, icon, color, careful };
  }

  async adminCommunities(): Promise<CpAdminCommunity[]> {
    const net = await this.network.net();
    const [all, counts] = await Promise.all([
      this.communities(net),
      net.cp_posts
        .aggregate<{ _id: string; n: number }>([
          { $unwind: '$communityIds' },
          { $group: { _id: '$communityIds', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const n = new Map(counts.map((c) => [c._id, c.n]));
    return all.map((c) => ({
      ...this.card(c),
      groups: c.groups,
      on: c.on,
      posts: n.get(c._id) ?? 0,
    }));
  }
  async saveCommunity(id: string | null, body: unknown, by: string): Promise<CpAdminCommunity[]> {
    const v = parse(SaveCommunitySchema, body);
    const net = await this.network.net();
    const all = await this.communities(net);
    const doc = { ...v, nameKey: low(v.name) };
    try {
      if (id) {
        if (!all.some((c) => c._id === id)) throw notFound('Community');
        await net.cp_communities.updateOne({ _id: id }, { $set: doc });
      } else {
        if (all.length >= 100) throw new AppError('VALIDATION_FAILED', '100 communities at most');
        const order = Math.max(-1, ...all.map((c) => c.order)) + 1;
        id = (await net.cp_communities.insertOne({ ...doc, order, createdAt: new Date() }))._id;
      }
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError('VALIDATION_FAILED', 'There is a community with this name already', {
          fieldErrors: { name: ['There is a community with this name already'] },
        });
      throw e;
    }
    await this.record('community_saved', id, { by, ...v });
    return this.adminCommunities();
  }
  async orderCommunities(body: unknown, by: string): Promise<CpAdminCommunity[]> {
    const { ids } = parse(CommunityOrderSchema, body);
    const net = await this.network.net();
    const all = await this.communities(net);
    const place = (c: CpCommunityDoc) => {
      const at = ids.indexOf(c._id);
      return at < 0 ? ids.length + c.order : at;
    };
    for (const [order, c] of [...all].sort((a, b) => place(a) - place(b)).entries())
      await net.cp_communities.updateOne({ _id: c._id }, { $set: { order } });
    await this.record('communities_ordered', 'communities', { by });
    return this.adminCommunities();
  }
  /** Only an empty one goes for good; one with posts is switched off instead. */
  async dropCommunity(id: string, by: string): Promise<CpAdminCommunity[]> {
    const net = await this.network.net();
    const c = ID.test(id) ? await net.cp_communities.findOne({ _id: id }) : null;
    if (!c) throw notFound('Community');
    if (await net.cp_posts.findOne({ communityIds: id }))
      throw new AppError(
        'VALIDATION_FAILED',
        'There are posts in this community. Delete them first, or switch the community off.',
      );
    await net.cp_communities.deleteMany({ _id: id });
    await net.cp_members.updateMany({}, { $pull: { yes: id, no: id } } as never);
    await this.record('community_deleted', id, { by, name: c.name });
    return this.adminCommunities();
  }

  // ─── who may look ───────────────────────────────────────────────────────────

  /** The section is on for this person; the panels' own switch is checked at the door. */
  private async open(ctx: TenantContext): Promise<{ net: ScopedDb; s: CpSettings }> {
    const [net, s] = await Promise.all([
      this.network.assertNetwork(ctx),
      this.settings(),
      this.console.assertPart(ctx.userId),
    ]);
    if (!s.enabled) throw forbidden('Community Posts are switched off');
    return { net, s };
  }

  private async memberOf(net: ScopedDb, userId: string) {
    const [m, p] = await Promise.all([
      net.cp_members.findOne({ userId }),
      net.network_profiles.findOne({ userId }, { projection: { 'panel.groups': 1 } }),
    ]);
    return { m, groups: p?.panel?.groups ?? [] };
  }
  /** Followed by the person, or a community MADP told about without following. */
  private follows(
    c: Pick<CpCommunityDoc, '_id' | 'careful' | 'groups'>,
    m: Pick<CpMemberDoc, 'yes' | 'no'> | null | undefined,
    groups: string[],
  ): boolean {
    if (m?.yes?.includes(c._id)) return true;
    if (c.careful || m?.no?.includes(c._id)) return false;
    return c.groups.some((g) => groups.includes(g));
  }

  /**
   * Hears of a new post: every adult, except who stopped following the community. Of a careful one (Patient,
   * Caregiver) only who follows it (Kunal, 30 December 2026).
   */
  private hears(
    c: Pick<CpCommunityDoc, '_id' | 'careful' | 'groups'>,
    m: Pick<CpMemberDoc, 'yes' | 'no'> | null | undefined,
    groups: string[],
  ): boolean {
    return c.careful ? this.follows(c, m, groups) : !m?.no?.includes(c._id);
  }

  async setup(ctx: TenantContext): Promise<CpSetup> {
    const net = await this.network.assertNetwork(ctx);
    const s = await this.settings();
    const on =
      s.enabled &&
      (await this.console.assertPart(ctx.userId).then(
        () => true,
        () => false,
      ));
    const { reactions, comments, sharing, alerts } = s;
    const out = { enabled: on, reactions, comments, sharing, alerts };
    if (!on) return { ...out, communities: [] };
    const [all, me, counts, inAll] = await Promise.all([
      this.communities(net),
      this.memberOf(net, ctx.userId),
      net.cp_posts
        .aggregate<{ _id: string; n: number }>([
          { $match: { state: 'published', everyone: false } },
          { $unwind: '$communityIds' },
          { $group: { _id: '$communityIds', n: { $sum: 1 } } },
        ])
        .toArray(),
      net.cp_posts.countDocuments({ state: 'published', everyone: true }),
    ]);
    const n = new Map(counts.map((c) => [c._id, c.n]));
    return {
      ...out,
      communities: all
        .filter((c) => c.on)
        .map((c) => ({
          ...this.card(c),
          following: this.follows(c, me.m, me.groups),
          posts: (n.get(c._id) ?? 0) + inAll,
        })),
    };
  }
  async follow(ctx: TenantContext, id: string, body: unknown): Promise<CpSetup> {
    const { on } = parse(CpFollowSchema, body);
    const { net } = await this.open(ctx);
    if (!(await this.communities(net)).some((c) => c._id === id && c.on))
      throw notFound('Community');
    const [add, take] = on ? ['yes', 'no'] : ['no', 'yes'];
    await net.cp_members.updateOne(
      { userId: ctx.userId },
      { $addToSet: { [add!]: id }, $pull: { [take!]: id } } as never,
      { upsert: true },
    );
    return this.setup(ctx);
  }

  private inSight(all: CpCommunityDoc[]): Filter<CpPostDoc> {
    const on = all.filter((c) => c.on).map((c) => c._id);
    return {
      state: 'published',
      $or: [{ everyone: true }, { communityIds: { $in: on } }],
    } as Filter<CpPostDoc>;
  }
  private async visible(ctx: TenantContext, id: string) {
    const { net, s } = await this.open(ctx);
    const all = await this.communities(net);
    const p = ID.test(id)
      ? await net.cp_posts.findOne({ $and: [{ _id: id }, this.inSight(all)] } as never)
      : null;
    if (!p) throw notFound('Post');
    return { net, s, p, all };
  }

  // ─── reading ────────────────────────────────────────────────────────────────

  async list(ctx: TenantContext, query: unknown): Promise<CpPage> {
    const q = parse(CpQuerySchema, query);
    const { net, s } = await this.open(ctx);
    const all = await this.communities(net);
    const inIt = q.community && all.find((c) => c._id === q.community && c.on);
    if (q.community && !inIt) throw notFound('Community');
    const saved =
      q.view === 'saved'
        ? await net.cp_marks
            .find(
              { userId: ctx.userId, savedAt: { $ne: null } },
              { sort: { savedAt: -1 }, limit: 500 },
            )
            .toArray()
        : null;
    const words = plainWords(q.q).map(singular);
    const scope = [
      this.inSight(all),
      ...(inIt ? [{ $or: [{ everyone: true }, { communityIds: inIt._id }] }] : []),
      ...(q.view === 'reels' ? [{ format: 'reel' }] : []),
      ...(saved ? [{ _id: { $in: saved.map((m) => m.postId) } }] : []),
      ...words.map((w) => ({ words: new RegExp(`^${escapeRe(w)}`) })),
    ] as Filter<CpPostDoc>[];
    // Pinned ones stand on top of the plain list only.
    const plain = !saved && !words.length;
    const own = plain
      ? (
          await net.cp_marks
            .find(
              { userId: ctx.userId, pinnedAt: { $ne: null } },
              { sort: { pinnedAt: -1 }, limit: CP_MY_PINS_MAX },
            )
            .toArray()
        ).map((m) => m.postId)
      : [];
    const top: CpPostDoc[] = [];
    if (plain && !q.cursor) {
      const found = await net.cp_posts
        .find(
          {
            $and: [...scope, { $or: [{ pinned: true }, { _id: { $in: own } }] }],
          } as never,
          { sort: { publishedAt: -1, _id: -1 }, limit: 20 + own.length },
        )
        .toArray();
      const at = (p: CpPostDoc) => (p.pinned ? -1 : own.indexOf(p._id));
      top.push(...found.sort((a, b) => at(a) - at(b)));
    }
    const [ms, last] = q.cursor?.split('.') ?? [];
    const rows = await net.cp_posts
      .find(
        {
          $and: [
            ...scope,
            ...(plain ? [{ pinned: { $ne: true }, _id: { $nin: own } }] : []),
            ...(ms
              ? [
                  {
                    $or: [
                      { publishedAt: { $lt: new Date(Number(ms)) } },
                      { publishedAt: new Date(Number(ms)), _id: { $lt: last } },
                    ],
                  },
                ]
              : []),
          ],
        } as never,
        { sort: { publishedAt: -1, _id: -1 }, limit: q.limit + 1 },
      )
      .toArray();
    const page = rows.slice(0, q.limit);
    const end = page.at(-1);
    return {
      items: await this.posts(net, s, ctx.userId, [...top, ...page], all),
      next: rows.length > q.limit && end ? `${end.publishedAt!.getTime()}.${end._id}` : null,
    };
  }

  async get(ctx: TenantContext, id: string): Promise<CpPost> {
    const { net, s, p, all } = await this.visible(ctx, id);
    return (await this.posts(net, s, ctx.userId, [p], all))[0]!;
  }

  private async posts(
    net: ScopedDb,
    s: CpSettings,
    meId: string,
    rows: CpPostDoc[],
    all: CpCommunityDoc[],
  ): Promise<CpPost[]> {
    if (!rows.length) return [];
    const [marks, media] = await Promise.all([
      net.cp_marks.find({ userId: meId, postId: { $in: rows.map((p) => p._id) } }).toArray(),
      this.mediaOf(net, rows),
    ]);
    const mark = new Map(marks.map((m) => [m.postId, m]));
    return rows.map((p) => {
      const m = mark.get(p._id);
      const inThem = all.filter((c) => c.on && p.communityIds.includes(c._id));
      return {
        postId: p._id,
        format: p.format,
        everyone: p.everyone,
        communities: p.everyone ? [] : inThem.map((c) => this.card(c)),
        title: p.title,
        text: p.text,
        media: this.mediaView(p, media, (id) => this.link(id, meId)),
        links: p.links,
        publishedAt: p.publishedAt!.toISOString(),
        editedAt: p.editedAt?.toISOString() ?? null,
        pinned: p.pinned,
        commentsOn: s.comments && p.commentsOn,
        canShare: s.sharing,
        careful: this.isCareful(p, all),
        reactions: p.reactions,
        comments: p.commentCount,
        shares: p.shares,
        mine: {
          reaction: m?.reaction ?? null,
          saved: !!m?.savedAt,
          pinned: !!m?.pinnedAt,
          seen: !!m,
        },
      };
    });
  }
  private isCareful = (p: CpPostDoc, all: CpCommunityDoc[]) =>
    !p.everyone && all.some((c) => c.careful && p.communityIds.includes(c._id));

  // ─── files ──────────────────────────────────────────────────────────────────

  private async mediaOf(net: ScopedDb, rows: CpPostDoc[]) {
    const ids = rows.flatMap((p) => p.media.flatMap((m) => [m.mediaId, m.posterId ?? '']));
    if (!ids.length) return new Map<string, CpMediaDoc>();
    const docs = await net.cp_media.find({ _id: { $in: ids.filter(Boolean) } }).toArray();
    return new Map(docs.map((d) => [d._id, d]));
  }
  private mediaView(
    p: CpPostDoc,
    docs: Map<string, CpMediaDoc>,
    url: (id: string) => string | null,
  ): CpMedia[] {
    return p.media.flatMap((m): CpMedia[] => {
      const d = docs.get(m.mediaId);
      if (!d || d.kind === 'poster') return [];
      return [
        {
          mediaId: d._id,
          kind: d.kind,
          mimeType: d.mimeType,
          width: d.width,
          height: d.height,
          seconds: d.seconds,
          alt: m.alt,
          url: url(d._id),
          posterId: m.posterId,
          posterUrl: m.posterId ? url(m.posterId) : null,
        },
      ];
    });
  }
  /** The same address for up to an hour, so a picture is loaded once. */
  private link(mediaId: string, userId: string): string {
    const exp = (Math.floor(Date.now() / HOUR) + 2) * 3600;
    const sig = this.attachments.signPayload(`cp.${mediaId}.${userId}.${exp}`);
    const u = encodeURIComponent(userId);
    return `${this.cfg.PUBLIC_API_URL ?? ''}/v1/community-posts/media/${mediaId}?u=${u}&exp=${exp}&sig=${sig}`;
  }
  /** A link works for the person it was made for, while the post is there and they may see it. */
  async openLink(mediaId: string, q: Record<string, unknown>): Promise<CpMediaDoc> {
    const gone = () => new AppError('NOT_FOUND', 'This link no longer works');
    const [u, exp, sig] = [q.u, q.exp, q.sig].map((x) => (typeof x === 'string' ? x : ''));
    if (
      !ID.test(mediaId) ||
      !/^\d{10}$/.test(exp!) ||
      Number(exp) * 1000 < Date.now() ||
      sig !== this.attachments.signPayload(`cp.${mediaId}.${u}.${exp}`)
    )
      throw gone();
    const net = await this.network.net();
    const d = await net.cp_media.findOne({ _id: mediaId });
    if (!d?.postId || !d.storageKey) throw gone();
    const [s, who, all] = await Promise.all([
      this.settings(),
      net.network_profiles.findOne({ userId: u! }, { projection: { suspendedAt: 1 } }),
      this.communities(net),
    ]);
    const there = await net.cp_posts.findOne({
      $and: [{ _id: d.postId }, this.inSight(all)],
    } as never);
    if (!s.enabled || !who || who.suspendedAt || !there) throw gone();
    return d;
  }
  stream(d: CpMediaDoc, range?: { start: number; end: number }): Readable {
    return this.storage.get(d.storageKey!, range);
  }

  private async keyOf(name: string) {
    const { tenantId } = await this.network.ids();
    return this.storage.primary === 'disk'
      ? `fs:${tenantId}/Community Posts/${name}`
      : `${tenantId}/community-posts/${name}`;
  }
  private pieceKey = (d: CpMediaDoc, n: number) => this.keyOf(`${d._id}-${n}`);

  async startMedia(body: unknown): Promise<CpMediaStarted> {
    const v = parse(StartCpMediaSchema, body);
    const s = await this.settings();
    const most = v.kind === 'video' ? s.videoMaxMb : s.imageMaxMb;
    if (v.size > most * MB)
      throw new AppError(
        'VALIDATION_FAILED',
        v.kind === 'video'
          ? `A video can be up to ${most} MB`
          : `A picture can be up to ${most} MB`,
      );
    const net = await this.network.net();
    const pieces = Math.ceil(v.size / CP_PIECE_BYTES);
    const d = await net.cp_media.insertOne({
      ...v,
      postId: null,
      pieces,
      got: [],
      storageKey: null,
      createdAt: new Date(),
    });
    return { mediaId: d._id, pieces };
  }
  private async waiting(net: ScopedDb, id: string): Promise<CpMediaDoc> {
    const d = ID.test(id) ? await net.cp_media.findOne({ _id: id }) : null;
    if (!d) throw notFound('File');
    return d;
  }
  async putPiece(id: string, piece: string, bytes: Buffer): Promise<void> {
    const net = await this.network.net();
    const d = await this.waiting(net, id);
    const n = /^\d{1,4}$/.test(piece) ? Number(piece) : -1;
    if (d.storageKey || n < 0 || n >= d.pieces)
      throw new AppError('VALIDATION_FAILED', 'This part does not belong to the file');
    const size = n === d.pieces - 1 ? d.size - n * CP_PIECE_BYTES : CP_PIECE_BYTES;
    if (bytes.length !== size) throw new AppError('VALIDATION_FAILED', 'This part is not whole');
    if (!n && cpMediaType(bytes) !== d.mimeType)
      throw new AppError('VALIDATION_FAILED', 'This file is not what its name says');
    const { tenantId } = await this.network.ids();
    await this.storage.put(await this.pieceKey(d, n), Readable.from(bytes), {
      tenantId,
      contentType: 'application/octet-stream',
    });
    await net.cp_media.updateOne({ _id: id }, { $addToSet: { got: n } } as never);
  }
  /** All parts are here: one file, looked at by the security gate like every upload. */
  async finishMedia(id: string): Promise<{ mediaId: string }> {
    const net = await this.network.net();
    const d = await this.waiting(net, id);
    if (d.storageKey) return { mediaId: id };
    if (d.got.length !== d.pieces)
      throw new AppError('VALIDATION_FAILED', 'Some parts of the file are missing');
    const keys = await Promise.all([...Array(d.pieces).keys()].map((n) => this.pieceKey(d, n)));
    const { storage } = this;
    const whole = async function* () {
      for (const k of keys) yield* storage.get(k) as AsyncIterable<Buffer>;
    };
    const { tenantId } = await this.network.ids();
    // A name of its own, so two requests at once never write into one file.
    const key = await this.keyOf(`${id}-${randomUUID().slice(0, 8)}`);
    let size = 0;
    const count = new Transform({
      transform(chunk: Buffer, _e, done) {
        size += chunk.length;
        done(null, chunk);
      },
    });
    const hash = createHash('sha256');
    count.on('data', (c: Buffer) => hash.update(c));
    await this.storage.put(key, Readable.from(whole()), { tenantId, contentType: d.mimeType }, [
      count,
    ]);
    try {
      if (size !== d.size) throw new AppError('VALIDATION_FAILED', 'The file did not come whole');
      await this.gate.file(
        { tenantId, userId: null },
        {
          fileName: `${d.kind}.${d.mimeType.split('/')[1]}`,
          mimeType: d.mimeType,
          size,
          sha256: hash.digest('hex'),
        },
        { open: (r) => this.storage.get(key, r) },
        { surface: 'file' },
      );
    } catch (e) {
      await this.storage.delete(key).catch(() => undefined);
      throw e;
    }
    const won = await net.cp_media.updateOne(
      { _id: id, storageKey: null },
      { $set: { storageKey: key } },
    );
    if (!won.modifiedCount) await this.storage.delete(key).catch(() => undefined);
    await Promise.all(keys.map((k) => this.storage.delete(k).catch(() => undefined)));
    return { mediaId: id };
  }
  async adminMedia(id: string): Promise<CpMediaDoc> {
    const d = await this.waiting(await this.network.net(), id);
    if (!d.storageKey) throw notFound('File');
    return d;
  }
  private async eraseMedia(net: ScopedDb, where: Filter<CpMediaDoc>) {
    for (const d of await net.cp_media.find(where, { limit: 1000 }).toArray()) {
      const keys = d.storageKey
        ? [d.storageKey]
        : await Promise.all(d.got.map((n) => this.pieceKey(d, n)));
      for (const k of keys) await this.storage.delete(k);
      await net.cp_media.deleteMany({ _id: d._id });
    }
  }
  /** Files that were put up and never became part of a post. */
  private async sweep(now: Date) {
    const net = await this.network.net();
    await this.eraseMedia(net, {
      postId: null,
      createdAt: { $lt: new Date(now.getTime() - DAY) },
    } as never);
  }

  // ─── writing, in MADP ───────────────────────────────────────────────────────

  async save(id: string | null, body: unknown, by: string): Promise<CpAdminPost> {
    const v = parse(SaveCpPostSchema, body);
    const net = await this.network.net();
    const s = await this.settings();
    const before = id ? (ID.test(id) ? await net.cp_posts.findOne({ _id: id }) : null) : null;
    if (id && !before) throw notFound('Post');
    if (!id && v.clientActionId) {
      const same = await net.cp_posts.findOne({ clientActionId: v.clientActionId });
      if (same) return this.adminGet(same._id);
    }
    const all = await this.communities(net);
    if (v.communityIds.some((c) => !all.some((x) => x._id === c)))
      throw new AppError('VALIDATION_FAILED', 'One of the communities is gone. Choose again.');
    await this.checkMedia(net, s, id, v);
    const at = v.when === 'draft' ? null : v.when === 'now' ? new Date() : new Date(v.when);
    if (at && v.when !== 'now' && at.getTime() > Date.now() + 366 * DAY)
      throw new AppError('VALIDATION_FAILED', 'Choose a time within a year');
    const was = before?.publishedAt ?? null;
    const now = at !== null && at.getTime() <= Date.now() + 1000;
    // One that is out stays out, at its own time, and nobody is told twice.
    const out = before && ['published', 'hidden'].includes(before.state) && v.when !== 'draft';
    const state: CpState = out
      ? before.state
      : v.when === 'draft'
        ? 'draft'
        : now
          ? 'published'
          : 'scheduled';
    const publishedAt = out ? was : state === 'published' ? (was ?? new Date()) : was;
    const doc = {
      format: v.format,
      state,
      everyone: v.everyone,
      communityIds: v.everyone ? [] : [...new Set(v.communityIds)],
      title: v.title,
      text: v.text,
      media: v.media,
      links: v.links,
      pinned: v.pinned,
      commentsOn: v.comments,
      alert: v.alert,
      words: [...new Set([v.title, v.text, ...v.links.map((l) => l.label)].flatMap(plainWords))]
        .map(singular)
        .slice(0, 400),
      publishAt: state === 'scheduled' ? at : null,
      publishedAt,
      tell:
        before?.tell ??
        (state === 'published' && v.alert
          ? { state: 'waiting' as const, after: '', busyUntil: null, told: 0 }
          : null),
    };
    if (before) {
      await net.cp_posts.updateOne(
        { _id: id! },
        { $set: { ...doc, ...(was ? { editedAt: new Date() } : {}) } },
      );
    } else {
      const made = await net.cp_posts.insertOne({
        ...doc,
        ...(v.clientActionId ? { clientActionId: v.clientActionId } : {}),
        editedAt: null,
        createdAt: new Date(),
        createdBy: by.slice(0, 120),
        reactions: {},
        views: 0,
        saves: 0,
        shares: 0,
        commentCount: 0,
      });
      id = made._id;
    }
    const used = v.media.flatMap((m) => [m.mediaId, ...(m.posterId ? [m.posterId] : [])]);
    await net.cp_media.updateMany({ _id: { $in: used } }, { $set: { postId: id } });
    await this.eraseMedia(net, { postId: id, _id: { $nin: used } } as never);
    await this.record(before ? 'post_edited' : 'post_created', id!, {
      by,
      state,
      everyone: v.everyone,
      communities: doc.communityIds,
      title: v.title.slice(0, 80),
    });
    this.tellSoon();
    return this.adminGet(id!);
  }
  private async checkMedia(
    net: ScopedDb,
    s: CpSettings,
    postId: string | null,
    v: ReturnType<typeof SaveCpPostSchema.parse>,
  ) {
    const wrong = (message: string) => new AppError('VALIDATION_FAILED', message);
    const ids = v.media.flatMap((m) => [m.mediaId, ...(m.posterId ? [m.posterId] : [])]);
    if (!ids.length) return;
    const docs = new Map(
      (await net.cp_media.find({ _id: { $in: ids } }).toArray()).map((d) => [d._id, d]),
    );
    for (const m of v.media) {
      const d = docs.get(m.mediaId);
      const p = m.posterId ? docs.get(m.posterId) : null;
      for (const x of [d, ...(m.posterId ? [p] : [])])
        if (!x?.storageKey || (x.postId && x.postId !== postId))
          throw wrong('A file is no longer there. Add it again.');
      if (d!.kind === 'poster' || (p && p.kind !== 'poster')) throw wrong('Add this file again.');
    }
    const videos = v.media.map((m) => docs.get(m.mediaId)!).filter((d) => d.kind === 'video');
    if (videos.length > 1) throw wrong('A post has one video at most');
    if (v.format === 'reel') {
      const d = videos[0];
      if (!d) throw wrong('A reel is one video');
      if (d.height <= d.width) throw wrong('A reel is an upright video. Post this one as a video.');
      if (!d.seconds || d.seconds > s.reelMaxSeconds + 1)
        throw wrong(`A reel can be up to ${s.reelMaxSeconds} seconds long`);
    }
  }

  async change(id: string, body: unknown, by: string): Promise<CpAdminPost> {
    const v = parse(ChangeCpPostSchema, body);
    const net = await this.network.net();
    const p = ID.test(id) ? await net.cp_posts.findOne({ _id: id }) : null;
    if (!p) throw notFound('Post');
    const set: Partial<CpPostDoc> = {};
    if (v.pinned !== undefined) set.pinned = v.pinned;
    if (v.comments !== undefined) set.commentsOn = v.comments;
    if (v.hidden !== undefined) {
      if (!['published', 'hidden'].includes(p.state))
        throw new AppError('VALIDATION_FAILED', 'This post is not out yet');
      set.state = v.hidden ? 'hidden' : 'published';
    }
    if (Object.keys(set).length) await net.cp_posts.updateOne({ _id: id }, { $set: set });
    if (v.hidden) await this.untell(net, id);
    await this.record('post_changed', id, { by, ...v });
    this.tellSoon();
    return this.adminGet(id);
  }

  /** Gone for good, new or old: the files, the comments, what members did, and the bell. */
  async remove(body: unknown, by: string): Promise<{ deleted: number }> {
    const { ids } = parse(DeleteCpPostsSchema, body);
    const net = await this.network.net();
    let deleted = 0;
    for (const id of new Set(ids)) {
      const p = await net.cp_posts.findOne({ _id: id });
      if (!p) continue;
      // First out of sight; the rest can be done again if something breaks in between.
      await net.cp_posts.updateOne({ _id: id }, { $set: { state: 'hidden' } });
      await this.eraseMedia(net, { postId: id } as never);
      await Promise.all([
        net.cp_marks.deleteMany({ postId: id }),
        net.cp_comments.deleteMany({ postId: id }),
        this.untell(net, id),
      ]);
      await net.cp_posts.deleteMany({ _id: id });
      deleted++;
      await this.record('post_deleted', id, {
        by,
        title: p.title.slice(0, 80),
        publishedAt: p.publishedAt?.toISOString() ?? null,
      });
    }
    return { deleted };
  }
  private async untell(net: ScopedDb, postId: string) {
    await net.notifications.deleteMany({
      messageId: { $in: [`cpost:${postId}`, `cpshare:${postId}`] },
    } as never);
  }

  private adminView(p: CpPostDoc, media: Map<string, CpMediaDoc>): CpAdminPost {
    const iso = (d: Date | null) => d?.toISOString() ?? null;
    return {
      postId: p._id,
      format: p.format,
      state: p.state,
      everyone: p.everyone,
      communityIds: p.communityIds,
      title: p.title,
      text: p.text,
      media: this.mediaView(p, media, () => null),
      links: p.links,
      pinned: p.pinned,
      commentsOn: p.commentsOn,
      alert: p.alert,
      publishAt: iso(p.publishAt),
      publishedAt: iso(p.publishedAt),
      editedAt: iso(p.editedAt),
      createdAt: p.createdAt.toISOString(),
      reactions: p.reactions,
      comments: p.commentCount,
      shares: p.shares,
      views: p.views,
      saves: p.saves,
      told: p.tell?.told ?? 0,
      telling: p.tell?.state === 'waiting' && p.state === 'published',
    };
  }
  async adminGet(id: string): Promise<CpAdminPost> {
    const net = await this.network.net();
    const p = ID.test(id) ? await net.cp_posts.findOne({ _id: id }) : null;
    if (!p) throw notFound('Post');
    return this.adminView(p, await this.mediaOf(net, [p]));
  }
  async adminList(query: unknown): Promise<CpAdminPage> {
    const q = parse(CpAdminQuerySchema, query);
    const net = await this.network.net();
    const scope = {
      $and: [
        {},
        ...(q.community ? [{ $or: [{ everyone: true }, { communityIds: q.community }] }] : []),
        ...plainWords(q.q).map((w) => ({ words: new RegExp(`^${escapeRe(singular(w))}`) })),
      ],
    } as Filter<CpPostDoc>;
    const where = (q.state === 'all' ? scope : { ...scope, state: q.state }) as Filter<CpPostDoc>;
    const size = 20;
    const dir = q.sort === 'oldest' ? 1 : -1;
    const [rows, n, by] = await Promise.all([
      net.cp_posts
        .find(where, { sort: { createdAt: dir, _id: dir }, skip: (q.page - 1) * size, limit: size })
        .toArray(),
      net.cp_posts.countDocuments(where),
      net.cp_posts
        .aggregate<{ _id: CpState; n: number }>([
          { $match: scope },
          { $group: { _id: '$state', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const media = await this.mediaOf(net, rows);
    const counts = { all: 0 } as CpAdminPage['counts'];
    for (const st of CP_STATES) {
      counts[st] = by.find((x) => x._id === st)?.n ?? 0;
      counts.all += counts[st];
    }
    return {
      items: rows.map((p) => this.adminView(p, media)),
      total: n,
      pages: Math.max(1, Math.ceil(n / size)),
      counts,
    };
  }
  async adminComments(
    id: string,
    before?: string,
  ): Promise<{
    items: CpAdminComment[];
    next: string | null;
  }> {
    const net = await this.network.net();
    const rows = await net.cp_comments
      .find(
        { postId: id, ...(before && ID.test(before) ? { _id: { $lt: before } } : {}) } as never,
        { sort: { _id: -1 }, limit: 51 },
      )
      .toArray();
    const page = rows.slice(0, 50);
    const names = new Map(
      (
        await net.network_profiles.find({ userId: { $in: page.map((c) => c.authorId) } }).toArray()
      ).map((p) => [p.userId, p.displayName]),
    );
    return {
      items: page.map((c) => ({
        commentId: c._id,
        userId: c.authorId,
        name: names.get(c.authorId) ?? 'Deleted account',
        text: c.text,
        at: c.createdAt.toISOString(),
      })),
      next: rows.length > 50 ? page.at(-1)!._id : null,
    };
  }
  async adminDropComment(id: string, by: string): Promise<void> {
    const net = await this.network.net();
    if (!(await this.takeComment(net, id))) throw notFound('Comment');
    await this.record('comment_removed', id, { by });
  }

  // ─── what members do ────────────────────────────────────────────────────────

  /** The line of this person for this post, as it was before; the first one is a view. */
  private async mark(
    net: ScopedDb,
    postId: string,
    userId: string,
    set: Partial<Pick<CpMarkDoc, 'reaction' | 'savedAt' | 'pinnedAt'>> = {},
  ): Promise<CpMarkDoc | null> {
    const fresh = { seenAt: new Date(), reaction: null, savedAt: null, pinnedAt: null };
    const r = await net.cp_marks
      .updateOne({ postId, userId }, { $setOnInsert: fresh }, { upsert: true })
      .catch((e) => {
        if (e instanceof MongoServerError && e.code === 11000) return null;
        throw e;
      });
    if (r?.upsertedCount) await net.cp_posts.updateOne({ _id: postId }, { $inc: { views: 1 } });
    return Object.keys(set).length
      ? net.cp_marks.findOneAndUpdate(
          { postId, userId },
          { $set: set },
          { returnDocument: 'before' },
        )
      : null;
  }
  async seen(ctx: TenantContext, body: unknown): Promise<void> {
    const { ids } = parse(CpSeenSchema, body);
    const { net } = await this.open(ctx);
    const rows = await net.cp_posts
      .find({ $and: [{ _id: { $in: ids } }, this.inSight(await this.communities(net))] } as never, {
        projection: { _id: 1 },
      })
      .toArray();
    for (const p of rows) await this.mark(net, p._id, ctx.userId);
  }
  async react(ctx: TenantContext, id: string, body: unknown): Promise<CpPost> {
    const { reaction } = parse(CpReactSchema, body);
    const { net, s } = await this.visible(ctx, id);
    if (!s.reactions) throw forbidden('Reactions are switched off');
    const was = (await this.mark(net, id, ctx.userId, { reaction }))?.reaction ?? null;
    if (was !== reaction) await this.count(net, id, was, reaction);
    return this.get(ctx, id);
  }
  private async count(net: ScopedDb, id: string, was: CpReaction | null, is: CpReaction | null) {
    await net.cp_posts.updateOne({ _id: id }, {
      $inc: {
        ...(was ? { [`reactions.${was}`]: -1 } : {}),
        ...(is ? { [`reactions.${is}`]: 1 } : {}),
      },
    } as never);
  }
  /** Saved for later, or on top of the person's own list. Nobody else sees either. */
  async keep(ctx: TenantContext, id: string, body: unknown): Promise<CpPost> {
    const v = parse(CpMineSchema, body);
    const { net } = await this.visible(ctx, id);
    if (v.pinned) {
      const pins = await net.cp_marks
        .find({ userId: ctx.userId, pinnedAt: { $ne: null }, postId: { $ne: id } })
        .toArray();
      const there = await net.cp_posts.countDocuments({
        _id: { $in: pins.map((m) => m.postId) },
        state: 'published',
      } as never);
      if (there >= CP_MY_PINS_MAX)
        throw new AppError(
          'VALIDATION_FAILED',
          `You can pin ${CP_MY_PINS_MAX} posts. Unpin one first.`,
        );
    }
    const now = new Date();
    const was = await this.mark(net, id, ctx.userId, {
      ...(v.saved === undefined ? {} : { savedAt: v.saved ? now : null }),
      ...(v.pinned === undefined ? {} : { pinnedAt: v.pinned ? now : null }),
    });
    if (was && v.saved !== undefined && !!was.savedAt !== v.saved)
      await net.cp_posts.updateOne({ _id: id }, { $inc: { saves: v.saved ? 1 : -1 } });
    return this.get(ctx, id);
  }

  async comments(ctx: TenantContext, id: string, before?: string): Promise<CpComments> {
    const { net, s, p, all } = await this.visible(ctx, id);
    if (!s.comments || !p.commentsOn) return { items: [], total: 0, next: null, askName: false };
    const [hidden, rows, me] = await Promise.all([
      this.network.hiddenFor(ctx.userId),
      net.cp_comments
        .find(
          { postId: id, ...(before && ID.test(before) ? { _id: { $lt: before } } : {}) } as never,
          { sort: { _id: -1 }, limit: COMMENTS_PAGE + 1 },
        )
        .toArray(),
      net.cp_members.findOne({ userId: ctx.userId }),
    ]);
    const page = rows.slice(0, COMMENTS_PAGE);
    const people = await this.people(
      net,
      ctx.userId,
      page.map((c) => c.authorId),
    );
    return {
      items: page.flatMap((c) => {
        const person = people.get(c.authorId);
        if (!person || hidden.has(c.authorId)) return [];
        return [
          {
            commentId: c._id,
            person,
            text: c.text,
            at: c.createdAt.toISOString(),
            mine: c.authorId === ctx.userId,
          },
        ];
      }),
      total: p.commentCount,
      next: rows.length > COMMENTS_PAGE ? page.at(-1)!._id : null,
      askName: this.isCareful(p, all) && !me?.nameOkAt,
    };
  }
  private async people(net: ScopedDb, meId: string, ids: string[]) {
    const [rows, links] = await Promise.all([
      net.network_profiles.find({ userId: { $in: [...new Set(ids)] } }).toArray(),
      net.network_connections.find({ userId: meId, otherUserId: { $in: ids } }).toArray(),
    ]);
    const near = new Set(links.map((l) => l.otherUserId));
    const map = new Map<string, NetworkPerson>();
    for (const p of rows)
      if (!p.suspendedAt || p.userId === meId)
        map.set(
          p.userId,
          toPerson(
            p,
            { ...STRANGER, self: p.userId === meId, connection: near.has(p.userId) },
            meId,
          ),
        );
    return map;
  }
  /** Words only. The body has no place for a file, and nothing else is read from it. */
  async comment(ctx: TenantContext, id: string, body: unknown): Promise<CpComments> {
    const v = parse(CpCommentSchema, body);
    const { net, s, p, all } = await this.visible(ctx, id);
    if (!s.comments || !p.commentsOn) throw forbidden('Comments are switched off here');
    if (this.isCareful(p, all)) {
      const me = await net.cp_members.findOne({ userId: ctx.userId });
      if (!me?.nameOkAt) {
        if (!v.nameOk)
          throw new AppError('VALIDATION_FAILED', 'Your name shows with your comment', {
            reason: 'name_shows',
          });
        await net.cp_members.updateOne(
          { userId: ctx.userId },
          { $set: { nameOkAt: new Date() } },
          { upsert: true },
        );
      }
    }
    const make = async () => {
      const recent = await net.cp_comments
        .find(
          { authorId: ctx.userId, createdAt: { $gt: new Date(Date.now() - HOUR) } },
          { sort: { _id: -1 }, limit: s.commentsPerHour },
        )
        .toArray();
      if (recent.length >= s.commentsPerHour)
        throw new AppError('RATE_LIMITED', 'That is a lot of comments. Try again later.');
      if (recent.some((c) => c.postId === id && low(c.text) === low(v.text)))
        throw new AppError('VALIDATION_FAILED', 'You already wrote this');
      await this.safety.check(ctx, { surface: 'comment', texts: [v.text] });
      const c = await net.cp_comments.insertOne({
        postId: id,
        authorId: ctx.userId,
        text: v.text,
        createdAt: new Date(),
      });
      await net.cp_posts.updateOne({ _id: id }, { $inc: { commentCount: 1 } });
      return c._id;
    };
    if (v.clientActionId) await this.network.once(ctx, v.clientActionId, make);
    else await make();
    return this.comments(ctx, id);
  }
  async dropComment(ctx: TenantContext, commentId: string): Promise<void> {
    const { net } = await this.open(ctx);
    const c = ID.test(commentId) ? await net.cp_comments.findOne({ _id: commentId }) : null;
    if (!c) return;
    if (c.authorId !== ctx.userId) throw notFound('Comment');
    await this.takeComment(net, commentId);
  }
  private async takeComment(net: ScopedDb, id: string): Promise<boolean> {
    const c = ID.test(id) ? await net.cp_comments.findOne({ _id: id }) : null;
    if (!c || !(await net.cp_comments.deleteMany({ _id: id })).deletedCount) return false;
    await net.cp_posts.updateOne({ _id: c.postId }, { $inc: { commentCount: -1 } });
    return true;
  }

  /** To one's own connections and nowhere else: they get a line in the bell that opens the post. */
  async share(ctx: TenantContext, id: string, body: unknown): Promise<{ sent: number }> {
    const { to } = parse(CpShareSchema, body);
    const { net, s, p } = await this.visible(ctx, id);
    if (!s.sharing) throw forbidden('Sharing is switched off');
    const [links, hidden, me] = await Promise.all([
      net.network_connections.find({ userId: ctx.userId, otherUserId: { $in: to } }).toArray(),
      this.network.hiddenFor(ctx.userId),
      this.network.requireProfile(ctx.userId),
    ]);
    const ids = links.map((l) => l.otherUserId).filter((x) => !hidden.has(x));
    if (ids.length !== new Set(to).size)
      throw forbidden('You can share with your connections only');
    const today = await net.notifications.countDocuments({
      actorId: ctx.userId,
      kind: 'cpost_share',
      createdAt: { $gt: new Date(Date.now() - DAY) },
    } as never);
    if (today + ids.length > s.sharesPerDay)
      throw new AppError('RATE_LIMITED', `You can share ${s.sharesPerDay} times a day`);
    const by = toPerson(me, { ...STRANGER, connection: true });
    const said = this.said(p);
    const { tenantId } = await this.network.ids();
    const key = `cpshare:${id}`;
    await this.notifications.notifyEvent(tenantId, ids, {
      kind: 'cpost_share',
      key,
      actorId: ctx.userId,
      actorName: by.displayName,
      actorAvatarUrl: by.avatarUrl ?? null,
      preview: said,
      push: {
        title: by.displayName,
        body: `Shared a post with you: ${said}`,
        data: { type: 'network', space: 'network', kind: 'cpost_share', messageId: key },
      },
    });
    await net.cp_posts.updateOne({ _id: id }, { $inc: { shares: ids.length } });
    return { sent: ids.length };
  }
  private said = (p: CpPostDoc) =>
    p.title ||
    p.text.replace(/\s+/g, ' ').slice(0, 100) ||
    (p.format === 'reel' ? 'A reel' : 'A new post');

  // ─── the clock ──────────────────────────────────────────────────────────────

  async publishDue(now = new Date()): Promise<number> {
    const net = await this.network.net();
    for (let n = 0; ; n++) {
      // One at a time and by one server only.
      const p = await net.cp_posts.findOneAndUpdate(
        { state: 'scheduled', publishAt: { $lte: now } },
        [
          {
            $set: {
              state: 'published',
              publishedAt: { $ifNull: ['$publishedAt', '$publishAt'] },
              publishAt: null,
              tell: {
                $cond: [
                  { $and: ['$alert', { $eq: ['$tell', null] }] },
                  { state: 'waiting', after: '', busyUntil: null, told: 0 },
                  '$tell',
                ],
              },
            },
          },
        ] as never,
      );
      if (!p) return n;
      await this.record('post_published', p._id, { scheduled: true });
    }
  }

  private tellSoon() {
    if (this.cfg.NODE_ENV === 'test') return;
    void runJob('communityPosts.tell', () => this.tellDue());
  }
  /**
   * Tells members about new posts, lot by lot. The place is written down before a lot goes out:
   * after a break nobody hears twice.
   */
  async tellDue(): Promise<void> {
    const net = await this.network.net();
    for (;;) {
      const lock = () => new Date(Date.now() + 5 * 60_000);
      const p = await net.cp_posts.findOneAndUpdate(
        {
          state: 'published',
          'tell.state': 'waiting',
          $or: [{ 'tell.busyUntil': null }, { 'tell.busyUntil': { $lt: new Date() } }],
        } as never,
        { $set: { 'tell.busyUntil': lock() } } as never,
        { returnDocument: 'after' },
      );
      if (!p) return;
      const s = await this.settings();
      const all = await this.communities(net);
      const inThem = all.filter((c) => c.on && p.communityIds.includes(c._id));
      const from = p.everyone || inThem.length !== 1 ? null : inThem[0]!;
      const { tenantId } = await this.network.ids();
      const key = `cpost:${p._id}`;
      const said = this.said(p);
      // Its own words could say more about somebody than they want on a screen.
      const careful = !inThem.some((c) => c.careful)
        ? null
        : inThem.every((c) => c.careful)
          ? 'New post in a community you follow'
          : 'There is a new post for you';
      if (s.enabled && s.alerts && (p.everyone || inThem.length))
        for await (const lot of this.recipients(net, p.everyone, inThem, p.tell!.after)) {
          const still = await net.cp_posts.updateOne(
            { _id: p._id, state: 'published', 'tell.state': 'waiting' } as never,
            {
              $set: { 'tell.after': lot.last, 'tell.busyUntil': lock() },
              $inc: { 'tell.told': lot.ids.length },
            } as never,
          );
          if (!still.matchedCount) break;
          if (!lot.ids.length) continue;
          await this.notifications
            .notifyEvent(tenantId, lot.ids, {
              kind: 'cpost_new',
              key,
              actorId: 'community-posts',
              // Which community it is stays inside: a lock screen is seen by others.
              actorName: from && !from.careful ? from.name : 'Community Posts',
              actorAvatarUrl: null,
              preview: careful ?? said,
              push: {
                title: 'New Community Post',
                body: careful ?? said,
                data: { type: 'network', space: 'network', kind: 'cpost_new', messageId: key },
              },
            })
            .catch((e) => this.log.warn(`cpost_new: ${String(e)}`));
        }
      await net.cp_posts.updateOne(
        { _id: p._id, 'tell.state': 'waiting' } as never,
        { $set: { 'tell.state': 'done', 'tell.busyUntil': null } } as never,
      );
    }
  }
  /** Adults who can open the section and hear of a post in one of these communities, or for everyone. */
  private async *recipients(
    net: ScopedDb,
    everyone: boolean,
    inThem: CpCommunityDoc[],
    after = '',
  ): AsyncGenerator<{ ids: string[]; last: string }> {
    const panel = await this.panel.settings();
    const offFor = Object.entries(panel.sectionsOffFor)
      .filter(([, list]) => list.includes(SECTION))
      .map(([g]) => g);
    const members =
      panel.enabled && !panel.sectionsOff.includes(SECTION)
        ? [
            {
              'panel.audience': 'adult',
              'panel.state': 'listed',
              'panel.groups': { $nin: offFor },
            },
          ]
        : [];
    for (;;) {
      const rows: Pick<NetworkProfileDoc, 'userId' | 'panel'>[] = await net.network_profiles
        .find(
          {
            userId: { $gt: after },
            suspendedAt: null,
            accountOff: { $ne: true },
            $or: [{ panel: null }, ...members],
          } as never,
          { sort: { userId: 1 }, limit: TELL_LOT, projection: { userId: 1, 'panel.groups': 1 } },
        )
        .toArray();
      if (!rows.length) return;
      after = rows.at(-1)!.userId;
      let ids = rows.map((r) => r.userId);
      if (!everyone) {
        const own = new Map(
          (await net.cp_members.find({ userId: { $in: ids } }).toArray()).map((m) => [m.userId, m]),
        );
        ids = rows
          .filter((r) =>
            inThem.some((c) => this.hears(c, own.get(r.userId), r.panel?.groups ?? [])),
          )
          .map((r) => r.userId);
      }
      yield { ids, last: after };
    }
  }
  /** How many members would hear of a post, before it is sent. A number, never who. */
  async reach(body: unknown): Promise<{ members: number }> {
    const v = parse(CpReachSchema, body);
    const net = await this.network.net();
    const inThem = (await this.communities(net)).filter(
      (c) => c.on && v.communityIds.includes(c._id),
    );
    let members = 0;
    if (v.everyone || inThem.length)
      for await (const lot of this.recipients(net, v.everyone, inThem)) members += lot.ids.length;
    return { members };
  }

  // ─── reports, and an account that goes ──────────────────────────────────────

  async reported(ctx: TenantContext, id: string) {
    const { net } = await this.open(ctx);
    const c = ID.test(id) ? await net.cp_comments.findOne({ _id: id }) : null;
    if (!c) throw notFound('Comment');
    await this.visible(ctx, c.postId);
    return { subjectUserId: c.authorId, snapshot: withoutContact(c.text) };
  }
  async alive(net: ScopedDb, ids: string[]): Promise<Set<string>> {
    const rows = await net.cp_comments
      .find({ _id: { $in: ids } }, { projection: { _id: 1 } })
      .toArray();
    return new Set(rows.map((c) => c._id));
  }
  async takeDown(net: ScopedDb, id: string) {
    await this.takeComment(net, id);
  }
  /** Before somebody's lines are erased: the numbers under the posts go down with them. */
  async forget(net: ScopedDb, userId: string): Promise<void> {
    for (const m of await net.cp_marks.find({ userId }).toArray()) {
      if (!(await net.cp_marks.deleteMany({ _id: m._id })).deletedCount) continue;
      if (m.reaction) await this.count(net, m.postId, m.reaction, null);
      if (m.savedAt) await net.cp_posts.updateOne({ _id: m.postId }, { $inc: { saves: -1 } });
    }
    for (const c of await net.cp_comments.find({ authorId: userId }).toArray())
      await this.takeComment(net, c._id);
    await net.cp_members.deleteMany({ userId });
  }
}
