import { photoOf } from '../common/shown-user.js';
import { toPerson } from '../network/discovery-index.js';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import { MongoServerError, type Filter } from 'mongodb';
import {
  CelebrationImageSchema,
  CelebrationPolicySchema,
  CreateWishSchema,
  DEFAULT_CELEBRATION_POLICY,
  DEFAULT_CELEBRATION_PREFS,
  DEFAULT_PROFILE_PRIVACY,
  DEFAULT_PROFILE_VISIBILITY,
  MAX_CELEBRATION_IMAGE_BYTES,
  NOTIFICATION_PREVIEW_LENGTH,
  RemindSchema,
  ReportWishSchema,
  ResolveWishReportSchema,
  SetWishReactionSchema,
  UpdateCelebrationPrefsSchema,
  birthdayNotificationText,
  birthdayWindow,
  daysUntilBirthdayIn,
  defaultBirthdayTheme,
  lastLocalHour,
  safeTimeZone,
  tenantCan,
  zonedParts,
  type BirthdayCelebration,
  type BirthdayPerson,
  type BirthdayWish,
  type BirthdayWindow,
  type CelebrationActivity,
  type CelebrationChangedEvent,
  type CelebrationPolicy,
  type CelebrationPrefs,
  type CelebrationState,
  type MyBirthdayToday,
  type NotificationKind,
  type UpcomingBirthdays,
  type WishReport,
  audienceSees,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type {
  BirthdayWishDoc,
  NetworkProfileDoc,
  NotificationDoc,
  UserDoc,
} from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NotificationsService, toNotification } from '../notifications/notifications.service.js';
import { sniffImage } from '../directory/rich-profile.controller.js';
import { runJob } from '../health/jobs.js';

const SWEEP_MS = 5 * 60_000;
const DAY = 86_400_000;
/** Wishes can still be posted this long after a celebration ends ("belated"). */
const BELATED_MS = 3 * DAY;
/** birthday_notices kind: you sent them a birthday greeting card in a chat (counts as a wish). */
const CHAT_WISH = 'chat-wish';
const MAX_WISHES_PER_AUTHOR = 5;
const MAX_RECIPIENTS = 5000;

export interface Relation {
  self: boolean;
  /** A Network connection, or a full member of the same organization. */
  connection: boolean;
  /** Follows the person (Network). */
  follower: boolean;
  blocked: boolean;
}

/** A person as celebrations show them: their name and photo in this space. */
interface Person {
  user: UserDoc;
  displayName: string;
  avatarUrl: string | null;
  headline: string | null;
}

export const prefsOf = (u: Pick<UserDoc, 'celebrationPrefs'>): CelebrationPrefs => ({
  ...DEFAULT_CELEBRATION_PREFS,
  ...(u.celebrationPrefs ?? {}),
});
export const tzOf = (u: Pick<UserDoc, 'timeZone' | 'detectedTimeZone'>) =>
  safeTimeZone(u.timeZone || u.detectedTimeZone || null);

/** YYYY-MM-DD of an instant in a time zone. */
export function localDate(at: Date, tz: string): string {
  const p = zonedParts(at, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * Birthdays (docs/celebrations.md): who may see whose birthday, the reminder sweep, the
 * birthday page and its wishes wall, "remind me later", reports and the organization's rules.
 *
 * Privacy: a birthday is shown only to people the profile's birthday audience allows (and
 * whom the profile itself isn't limited for), only when the person celebrates it, and never
 * with the year. Reminders are idempotent per (recipient, person, year, kind), so a sweep that
 * runs twice, or on two replicas, never tells anyone twice.
 */
@Injectable()
export class CelebrationsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Celebrations');
  private timer: NodeJS.Timeout | null = null;
  /** Called when a birthday starts (the achievements service records it). */
  onBirthdayStarted:
    ((tenantId: string, user: UserDoc, w: BirthdayWindow) => Promise<void>) | null = null;
  /** Called after a wish is posted (milestones). */
  onWishPosted: ((tenantId: string, ownerId: string, authorId: string) => Promise<void>) | null =
    null;

  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly networkTenant: NetworkTenant,
    private readonly notifications: NotificationsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    this.timer = setInterval(() => void runJob('celebrations.sweep', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
    setTimeout(() => void this.sweep().catch(() => undefined), 20_000).unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── rules and settings ────────────────────────────────────────────────────

  async policy(tenantId: string): Promise<CelebrationPolicy> {
    const t = await this.db.tenants.findOne(
      { _id: tenantId },
      { projection: { celebrationPolicy: 1 } },
    );
    const r = CelebrationPolicySchema.safeParse(t?.celebrationPolicy ?? {});
    return r.success ? r.data : DEFAULT_CELEBRATION_POLICY;
  }

  async state(ctx: TenantContext): Promise<CelebrationState> {
    const u = await this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId });
    if (!u) throw notFound('Person');
    return { policy: await this.policy(ctx.tenantId), prefs: prefsOf(u), timeZone: tzOf(u) };
  }

  async setPrefs(ctx: TenantContext, body: unknown): Promise<CelebrationState> {
    const patch = parse(UpdateCelebrationPrefsSchema, body);
    const t = this.db.for(ctx.tenantId);
    const set: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch)) set[`celebrationPrefs.${k}`] = v;
    if (patch.mutedUserIds) set['celebrationPrefs.mutedUserIds'] = [...new Set(patch.mutedUserIds)];
    if (Object.keys(set).length) await t.users.updateOne({ _id: ctx.userId }, { $set: set });
    this.emit(ctx.tenantId, [ctx.userId], { scope: 'prefs' });
    // Your wall's audience or your celebration switch changed what others see.
    if (
      patch.celebrateMine !== undefined ||
      patch.wallVisibility !== undefined ||
      patch.wallPosting !== undefined ||
      patch.theme !== undefined
    )
      void this.emitWall(ctx.tenantId, ctx.userId, [], 'birthdays');
    return this.state(ctx);
  }

  async setPolicy(ctx: TenantContext, body: unknown): Promise<CelebrationState> {
    if (!tenantCan(ctx, 'themes.manage'))
      throw forbidden('You can’t change celebration settings in this organization');
    const p = parse(CelebrationPolicySchema, body);
    const ids = new Set<string>();
    for (const x of [...p.customCategories, ...p.customTemplates]) {
      if (ids.has(x.id)) throw new AppError('VALIDATION_FAILED', `Two items share the id ${x.id}`);
      ids.add(x.id);
    }
    await this.db.tenants.updateOne({ _id: ctx.tenantId }, { $set: { celebrationPolicy: p } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'tenant.celebrations_updated',
      metadata: {
        birthdaysEnabled: p.birthdaysEnabled,
        achievementsEnabled: p.achievementsEnabled,
        notifyHour: p.notifyHour,
        celebrationHours: p.celebrationHours,
      },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'celebrations' });
    return this.state(ctx);
  }

  /**
   * A wall changed: everyone who may be looking at it refreshes. In an organization that is
   * everyone; in the Network the person, their connections and whoever acted.
   */
  async emitWall(
    tenantId: string,
    ownerId: string,
    also: string[],
    scope: CelebrationChangedEvent['scope'] = 'wishes',
  ): Promise<void> {
    const e: CelebrationChangedEvent = { scope, userId: ownerId };
    if (!(await this.isNetwork(tenantId))) {
      this.realtime.toTenant(tenantId, 'celebration:changed', e);
      return;
    }
    const conns = await this.db
      .for(tenantId)
      .network_connections.find(
        { userId: ownerId },
        { projection: { otherUserId: 1 }, limit: MAX_RECIPIENTS },
      )
      .toArray();
    this.emit(tenantId, [ownerId, ...also, ...conns.map((c) => c.otherUserId)], e);
  }

  emit(tenantId: string, userIds: string[], e: CelebrationChangedEvent) {
    for (const id of new Set(userIds)) this.realtime.toUser(tenantId, id, 'celebration:changed', e);
  }

  // ─── people and privacy ────────────────────────────────────────────────────

  isNetwork(tenantId: string) {
    return this.networkTenant.isNetwork(tenantId);
  }

  async people(tenantId: string, ids: string[]): Promise<Map<string, Person>> {
    if (!ids.length) return new Map();
    const t = this.db.for(tenantId);
    const network = await this.isNetwork(tenantId);
    const [users, nets] = await Promise.all([
      t.users.find({ _id: { $in: [...new Set(ids)] }, status: 'active' }).toArray(),
      network
        ? t.network_profiles.find({ userId: { $in: [...new Set(ids)] } }).toArray()
        : Promise.resolve([] as NetworkProfileDoc[]),
    ]);
    const netBy = new Map(nets.map((n) => [n.userId, n]));
    const out = new Map<string, Person>();
    for (const u of users) {
      const n = netBy.get(u._id);
      if (network && (!n || n.suspendedAt)) continue;
      const seen = n ? toPerson(n) : null;
      const avatarUrl = photoOf(u) ?? seen?.avatarUrl ?? null;
      out.set(u._id, {
        user: u,
        displayName: seen?.displayName ?? u.displayName,
        avatarUrl,
        headline: (seen ? seen.headline || null : (u.headline ?? u.title)) ?? null,
      });
    }
    return out;
  }

  async relation(tenantId: string, viewerId: string, ownerId: string): Promise<Relation> {
    if (viewerId === ownerId)
      return { self: true, connection: true, follower: false, blocked: false };
    const t = this.db.for(tenantId);
    if (await this.isNetwork(tenantId)) {
      const [conn, follow, block] = await Promise.all([
        t.network_connections.findOne({ userId: ownerId, otherUserId: viewerId }),
        t.network_follows.findOne({ followerId: viewerId, targetType: 'user', targetId: ownerId }),
        t.network_blocks.findOne({
          $or: [
            { userId: ownerId, blockedUserId: viewerId },
            { userId: viewerId, blockedUserId: ownerId },
          ],
        }),
      ]);
      return { self: false, connection: !!conn, follower: !!follow, blocked: !!block };
    }
    const m = await t.memberships.findOne({ userId: viewerId }, { projection: { role: 1 } });
    return { self: false, connection: !!m && m.role !== 'guest', follower: false, blocked: false };
  }

  /** The profile is limited for this viewer (private to them), as on the profile page. */
  limitedFor(owner: UserDoc, viewerId: string, rel: Relation): boolean {
    if (rel.self) return false;
    if (rel.blocked) return true;
    const vis = { ...DEFAULT_PROFILE_VISIBILITY, ...(owner.profileVisibility ?? {}) };
    if (vis.hiddenFromUserIds.includes(viewerId)) return true;
    if (vis.audience === 'connections') return !rel.connection;
    if (vis.audience === 'selected') return !vis.selectedUserIds.includes(viewerId);
    return false;
  }

  /** Whether `viewerId` may know about `owner`'s birthday at all. */
  birthdayVisible(
    owner: UserDoc,
    viewerId: string,
    rel: Relation,
    policy: CelebrationPolicy,
  ): boolean {
    if (!owner.birthday) return false;
    if (rel.self) return true;
    if (!policy.birthdaysEnabled || !prefsOf(owner).celebrateMine) return false;
    if (this.limitedFor(owner, viewerId, rel)) return false;
    const audience = { ...DEFAULT_PROFILE_PRIVACY, ...(owner.profilePrivacy ?? {}) }.birthday;
    const picked = owner.profileVisibility?.selectedUserIds?.includes(viewerId) ?? false;
    return audienceSees(audience, { ...rel, following: rel.follower, selected: picked });
  }

  /**
   * Who hears about someone's birthday: Network connections (and followers when the birthday
   * is public), or full members of the organization (optionally the same department).
   */
  async recipients(tenantId: string, owner: UserDoc, policy: CelebrationPolicy): Promise<string[]> {
    const audience = { ...DEFAULT_PROFILE_PRIVACY, ...(owner.profilePrivacy ?? {}) }.birthday;
    if (audience === 'nobody' || audience === 'hidden') return [];
    const t = this.db.for(tenantId);
    const vis = { ...DEFAULT_PROFILE_VISIBILITY, ...(owner.profileVisibility ?? {}) };
    let ids: string[];
    if (await this.isNetwork(tenantId)) {
      const conns = await t.network_connections
        .find({ userId: owner._id }, { projection: { otherUserId: 1 }, limit: MAX_RECIPIENTS })
        .toArray();
      const set = new Set(conns.map((c) => c.otherUserId));
      const connected = new Set(set);
      if (audience === 'everyone' || audience === 'members') {
        const fol = await t.network_follows
          .find(
            { targetType: 'user', targetId: owner._id },
            { projection: { followerId: 1 }, limit: MAX_RECIPIENTS },
          )
          .toArray();
        for (const f of fol) set.add(f.followerId);
      }
      const blocks = await t.network_blocks
        .find({ $or: [{ userId: owner._id }, { blockedUserId: owner._id }] })
        .toArray();
      for (const b of blocks) set.delete(b.userId === owner._id ? b.blockedUserId : b.userId);
      ids = [...set].filter((id) =>
        vis.audience === 'connections'
          ? connected.has(id)
          : vis.audience === 'selected'
            ? vis.selectedUserIds.includes(id)
            : true,
      );
    } else {
      const members = await t.memberships
        .find({ role: { $ne: 'guest' } }, { projection: { userId: 1 }, limit: MAX_RECIPIENTS })
        .toArray();
      ids = members.map((m) => m.userId);
      if (vis.audience === 'selected') ids = ids.filter((id) => vis.selectedUserIds.includes(id));
      if (policy.workAudience === 'department') {
        const dept = owner.department?.trim();
        if (!dept) return [];
        const same = await t.users
          .find({ _id: { $in: ids }, department: dept }, { projection: { _id: 1 } })
          .toArray();
        ids = same.map((u) => u._id);
      }
    }
    return ids.filter((id) => id !== owner._id && !vis.hiddenFromUserIds.includes(id));
  }

  /**
   * The celebration a page is about: the one running now or that ended under three days ago
   * (belated wishes), else the next one.
   */
  current(owner: UserDoc, policy: CelebrationPolicy, now = new Date()) {
    const b = owner.birthday!;
    const tz = tzOf(owner);
    const recent = birthdayWindow(
      b,
      tz,
      new Date(now.getTime() - BELATED_MS),
      policy.celebrationHours,
    );
    const w = recent.start <= now ? recent : birthdayWindow(b, tz, now, policy.celebrationHours);
    return { window: w, celebrating: w.start <= now && now < w.end, started: w.start <= now };
  }

  private async personOut(
    tenantId: string,
    p: Person,
    viewer: UserDoc,
    policy: CelebrationPolicy,
    extra: { wished: Set<string>; remind: Map<string, Date> },
    now: Date,
  ): Promise<BirthdayPerson> {
    const b = p.user.birthday!;
    const { celebrating } = this.current(p.user, policy, now);
    return {
      userId: p.user._id,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      headline: p.headline,
      day: b.day,
      month: b.month,
      daysUntil: daysUntilBirthdayIn(b, tzOf(viewer), now),
      celebrating,
      wishedByMe: extra.wished.has(p.user._id),
      remindAt: extra.remind.get(p.user._id)?.toISOString() ?? null,
    };
  }

  // ─── upcoming birthdays ────────────────────────────────────────────────────

  async upcoming(ctx: TenantContext, now = new Date()): Promise<UpcomingBirthdays> {
    const t = this.db.for(ctx.tenantId);
    const policy = await this.policy(ctx.tenantId);
    const empty: UpcomingBirthdays = { today: [], tomorrow: [], soon: [], later: [] };
    const viewer = await t.users.findOne({ _id: ctx.userId });
    if (!viewer || !policy.birthdaysEnabled) return empty;
    let candidates: string[];
    if (await this.isNetwork(ctx.tenantId)) {
      const [conns, follows] = await Promise.all([
        t.network_connections
          .find({ userId: ctx.userId }, { projection: { otherUserId: 1 } })
          .toArray(),
        t.network_follows
          .find({ followerId: ctx.userId, targetType: 'user' }, { projection: { targetId: 1 } })
          .toArray(),
      ]);
      candidates = [...conns.map((c) => c.otherUserId), ...follows.map((f) => f.targetId)];
    } else {
      const ms = await t.memberships.find({}, { projection: { userId: 1 }, limit: 5000 }).toArray();
      candidates = ms.map((m) => m.userId);
    }
    const ids = [...new Set(candidates)].filter((id) => id !== ctx.userId);
    const withBirthday = await t.users
      .find(
        { _id: { $in: ids }, status: 'active', 'birthday.month': { $exists: true } },
        { projection: { _id: 1 } },
      )
      .toArray();
    const people = await this.people(
      ctx.tenantId,
      withBirthday.map((u) => u._id),
    );
    const muted = new Set(prefsOf(viewer).mutedUserIds);
    const visible: Person[] = [];
    for (const p of people.values()) {
      const rel = await this.relation(ctx.tenantId, ctx.userId, p.user._id);
      if (this.birthdayVisible(p.user, ctx.userId, rel, policy)) visible.push(p);
    }
    const extra = await this.viewerExtras(ctx, visible, policy, now);
    const out: BirthdayPerson[] = [];
    for (const p of visible)
      out.push(await this.personOut(ctx.tenantId, p, viewer, policy, extra, now));
    out.sort(
      (a, b) =>
        Number(b.celebrating) - Number(a.celebrating) ||
        a.daysUntil - b.daysUntil ||
        a.displayName.localeCompare(b.displayName),
    );
    for (const p of out) {
      if (p.celebrating || p.daysUntil === 0) empty.today.push(p);
      else if (p.daysUntil === 1) empty.tomorrow.push(p);
      else if (p.daysUntil <= 30) empty.soon.push(p);
      else empty.later.push(p);
    }
    void muted; // muted people still show in the list; they only get no reminders
    return empty;
  }

  /** Which of these people you already wished this year, and your pending reminders. */
  private async viewerExtras(
    ctx: TenantContext,
    people: Person[],
    policy: CelebrationPolicy,
    now: Date,
  ) {
    const t = this.db.for(ctx.tenantId);
    const ids = people.map((p) => p.user._id);
    const [wishes, reminders, chatWishes] = await Promise.all([
      t.birthday_wishes
        .find(
          { authorId: ctx.userId, userId: { $in: ids }, removedAt: null },
          { projection: { userId: 1, year: 1 } },
        )
        .toArray(),
      t.birthday_notices
        .find(
          { recipientId: ctx.userId, birthdayUserId: { $in: ids }, sentAt: null },
          { projection: { birthdayUserId: 1, remindAt: 1 } },
        )
        .toArray(),
      // Birthday greeting cards you sent them in a chat count as wishing them.
      t.birthday_notices
        .find(
          { recipientId: ctx.userId, birthdayUserId: { $in: ids }, kind: CHAT_WISH },
          { projection: { birthdayUserId: 1, year: 1 } },
        )
        .toArray(),
    ]);
    const yearOf = new Map(
      people.map((p) => [p.user._id, this.current(p.user, policy, now).window.year]),
    );
    const wished = new Set(
      [
        ...wishes.map((w) => ({ userId: w.userId, year: w.year })),
        ...chatWishes.map((n) => ({ userId: n.birthdayUserId, year: n.year })),
      ]
        .filter((w) => yearOf.get(w.userId) === w.year)
        .map((w) => w.userId),
    );
    const remind = new Map<string, Date>();
    for (const r of reminders) if (r.remindAt) remind.set(r.birthdayUserId, r.remindAt);
    return { wished, remind };
  }

  // ─── birthday page and wall ────────────────────────────────────────────────

  private async loadVisible(ctx: TenantContext, userId: string) {
    if (!/^[a-f0-9]{24}$/.test(userId)) throw notFound('Birthday');
    const policy = await this.policy(ctx.tenantId);
    const people = await this.people(ctx.tenantId, [userId]);
    const p = people.get(userId);
    if (!p || !p.user.birthday) throw notFound('Birthday');
    const rel = await this.relation(ctx.tenantId, ctx.userId, userId);
    if (!this.birthdayVisible(p.user, ctx.userId, rel, policy)) throw notFound('Birthday');
    return { policy, p, rel };
  }

  private wallVisible(owner: UserDoc, rel: Relation, policy: CelebrationPolicy) {
    if (rel.self) return true;
    if (!policy.wallEnabled) return false;
    const v = prefsOf(owner).wallVisibility;
    return v === 'everyone' || (v === 'connections' && rel.connection);
  }

  private postBlocked(
    owner: UserDoc,
    rel: Relation,
    policy: CelebrationPolicy,
    started: boolean,
    windowEnd: Date,
    now: Date,
  ): string | null {
    if (rel.self) return 'This is your own birthday';
    if (!policy.wallEnabled) return 'Birthday wishes are turned off in this space';
    const posting = prefsOf(owner).wallPosting;
    if (posting === 'nobody') return 'They aren’t taking wishes on their wall';
    if (posting === 'connections' && !rel.connection) return 'Only their connections can wish them';
    if (!started) return 'You can send wishes once their birthday starts';
    if (now.getTime() > windowEnd.getTime() + BELATED_MS) return 'Their birthday has passed';
    return null;
  }

  async page(ctx: TenantContext, userId: string, now = new Date()): Promise<BirthdayCelebration> {
    const { policy, p, rel } = await this.loadVisible(ctx, userId);
    return this.buildPage(ctx, p, rel, policy, now);
  }

  private async buildPage(
    ctx: TenantContext,
    p: Person,
    rel: Relation,
    policy: CelebrationPolicy,
    now: Date,
  ): Promise<BirthdayCelebration> {
    const t = this.db.for(ctx.tenantId);
    const viewer = rel.self ? p.user : await t.users.findOne({ _id: ctx.userId });
    const { window: w, started } = this.current(p.user, policy, now);
    const wallVisible = this.wallVisible(p.user, rel, policy);
    const all = await t.birthday_wishes
      .find(
        { userId: p.user._id, year: w.year, removedAt: null },
        { sort: { _id: -1 }, limit: 500 },
      )
      .toArray();
    const authors = await this.people(
      ctx.tenantId,
      all.map((x) => x.authorId),
    );
    const seen = all.filter(
      (x) => x.authorId === ctx.userId || rel.self || (wallVisible && !x.hidden),
    );
    const wishers: BirthdayCelebration['wishers'] = [];
    const done = new Set<string>();
    for (const x of all) {
      if (done.has(x.authorId)) continue;
      done.add(x.authorId);
      const a = authors.get(x.authorId);
      if (a && wishers.length < 24)
        wishers.push({ userId: a.user._id, displayName: a.displayName, avatarUrl: a.avatarUrl });
    }
    const extra = await this.viewerExtras(ctx, [p], policy, now);
    const prefs = prefsOf(p.user);
    const enabledThemes = policy.themes;
    const theme =
      prefs.theme && (!enabledThemes.length || enabledThemes.includes(prefs.theme))
        ? prefs.theme
        : defaultBirthdayTheme(p.user._id, w.year, enabledThemes);
    const blocked = this.postBlocked(p.user, rel, policy, started, w.end, now);
    return {
      person: await this.personOut(ctx.tenantId, p, viewer ?? p.user, policy, extra, now),
      isSelf: rel.self,
      year: w.year,
      startsAt: w.start.toISOString(),
      endsAt: w.end.toISOString(),
      theme,
      wishCount: done.size,
      wishers: wallVisible ? wishers : [],
      wishes: seen.map((x) => this.wishOut(x, authors, ctx.userId, rel.self)),
      wallHidden: !wallVisible,
      canPost: blocked === null,
      postBlockedReason: blocked,
      policy: {
        wallEnabled: policy.wallEnabled,
        videoWishesEnabled: policy.videoWishesEnabled,
        takeoverEnabled: policy.takeoverEnabled,
        rewardsNote: policy.rewardsNote,
      },
    };
  }

  wishOut(
    x: BirthdayWishDoc,
    authors: Map<string, Person>,
    viewerId: string,
    viewerIsOwner: boolean,
  ): BirthdayWish {
    const a = authors.get(x.authorId);
    const canRead = !x.private || viewerIsOwner || x.authorId === viewerId;
    return {
      wishId: x._id,
      userId: x.userId,
      year: x.year,
      authorId: x.authorId,
      authorName: a?.displayName ?? 'Someone',
      authorAvatarUrl: a?.avatarUrl ?? null,
      kind: x.kind,
      text: canRead ? x.text : '',
      card: canRead ? x.card : null,
      private: x.private,
      reactions: Object.entries(x.reactions ?? {})
        .filter(([, ids]) => ids.length > 0)
        .map(([emoji, ids]) => ({ emoji, count: ids.length, mine: ids.includes(viewerId) })),
      hidden: x.hidden,
      createdAt: x.createdAt.toISOString(),
    };
  }

  async myToday(
    ctx: TenantContext,
    tz: string | undefined,
    now = new Date(),
  ): Promise<MyBirthdayToday> {
    const t = this.db.for(ctx.tenantId);
    let me = await t.users.findOne({ _id: ctx.userId });
    if (!me) throw notFound('Person');
    // Learn the device's time zone, so a birthday starts at the person's own midnight.
    if (tz && safeTimeZone(tz) === tz && me.detectedTimeZone !== tz) {
      await t.users.updateOne({ _id: ctx.userId }, { $set: { detectedTimeZone: tz } });
      me = { ...me, detectedTimeZone: tz };
    }
    if (!me.birthday)
      return { celebrating: false, celebration: null, daysUntil: null, hasBirthday: false };
    const policy = await this.policy(ctx.tenantId);
    const daysUntil = daysUntilBirthdayIn(me.birthday, tzOf(me), now);
    const { celebrating } = this.current(me, policy, now);
    if (!celebrating || !policy.birthdaysEnabled || !prefsOf(me).celebrateMine)
      return { celebrating: false, celebration: null, daysUntil, hasBirthday: true };
    const people = await this.people(ctx.tenantId, [ctx.userId]);
    const p = people.get(ctx.userId)!;
    const celebration = await this.buildPage(
      ctx,
      p,
      { self: true, connection: true, follower: false, blocked: false },
      policy,
      now,
    );
    return { celebrating: true, celebration, daysUntil, hasBirthday: true };
  }

  async wish(
    ctx: TenantContext,
    userId: string,
    body: unknown,
    now = new Date(),
  ): Promise<BirthdayWish> {
    const req = parse(CreateWishSchema, body);
    const t = this.db.for(ctx.tenantId);
    const existing = await t.birthday_wishes.findOne({
      authorId: ctx.userId,
      clientId: req.clientId,
    });
    const { policy, p, rel } = await this.loadVisible(ctx, userId);
    const authors = await this.people(ctx.tenantId, [ctx.userId]);
    if (existing) return this.wishOut(existing, authors, ctx.userId, false);
    const { window: w, started } = this.current(p.user, policy, now);
    const blocked = this.postBlocked(p.user, rel, policy, started, w.end, now);
    if (blocked) throw new AppError('FORBIDDEN', blocked);
    if (req.kind === 'video' && !policy.videoWishesEnabled)
      throw new AppError('FORBIDDEN', 'Video wishes are turned off in this space');
    if (req.card && req.card.templateId.startsWith('custom-')) {
      if (!policy.customTemplates.some((c) => c.id === req.card!.templateId))
        throw new AppError('VALIDATION_FAILED', 'That card template is no longer offered');
    } else if (req.card && policy.hiddenTemplates.includes(req.card.templateId as never)) {
      throw new AppError('VALIDATION_FAILED', 'That card template is turned off');
    }
    const mine = await t.birthday_wishes.countDocuments({
      userId,
      year: w.year,
      authorId: ctx.userId,
      removedAt: null,
    });
    if (mine >= MAX_WISHES_PER_AUTHOR)
      throw new AppError('VALIDATION_FAILED', `You can post up to ${MAX_WISHES_PER_AUTHOR} wishes`);
    let doc: BirthdayWishDoc;
    try {
      doc = await t.birthday_wishes.insertOne({
        userId,
        year: w.year,
        authorId: ctx.userId,
        clientId: req.clientId,
        kind: req.kind,
        text: req.text,
        card: req.card,
        private: req.kind === 'video' || req.privateNote,
        reactions: {},
        hidden: false,
        removedAt: null,
        createdAt: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const winner = await t.birthday_wishes.findOne({
          authorId: ctx.userId,
          clientId: req.clientId,
        });
        if (winner) return this.wishOut(winner, authors, ctx.userId, false);
      }
      throw e;
    }
    // Tell the birthday person once per person who wishes them (more wishes show on the wall).
    const author = authors.get(ctx.userId);
    const first = await this.claimNotice(
      ctx.tenantId,
      userId,
      userId,
      w.year,
      `wish:${ctx.userId}`,
      now,
    );
    if (first && author) {
      const verb =
        req.kind === 'card'
          ? 'sent you a birthday card'
          : req.kind === 'video'
            ? 'sent you a birthday video message'
            : 'wished you a happy birthday';
      await this.notify(
        ctx.tenantId,
        userId,
        'birthday_wish',
        doc._id,
        { userId: ctx.userId, displayName: author.displayName, avatarUrl: author.avatarUrl },
        req.text ? `🎂 ${req.text}` : `🎂 ${author.displayName} ${verb}`,
        `🎂 ${verb[0]!.toUpperCase()}${verb.slice(1)}`,
        policy,
        { userId },
      );
    }
    // You wished them: "It's X's birthday" no longer waits on you (Home, bell, every device).
    await this.notifications
      .complete(ctx.tenantId, {
        userId: ctx.userId,
        actorId: userId,
        kind: { $in: ['birthday_today', 'birthday_tomorrow'] },
      })
      .catch(() => undefined);
    // Everyone looking at the wall refreshes it; the author's other devices too.
    void this.emitWall(ctx.tenantId, userId, [ctx.userId]);
    void this.onWishPosted?.(ctx.tenantId, userId, ctx.userId).catch(() => undefined);
    return this.wishOut(doc, authors, ctx.userId, false);
  }

  /**
   * A birthday greeting card sent in a direct chat during their celebration counts as wishing
   * them: "It's X's birthday" leaves the sender's Home and bell on every device. It is not
   * posted on their wall (the card stays private in the chat). Best effort, never throws.
   */
  async greetedInChat(
    tenantId: string,
    authorId: string,
    userId: string,
    now = new Date(),
  ): Promise<boolean> {
    if (authorId === userId) return false;
    const policy = await this.policy(tenantId);
    if (!policy.birthdaysEnabled) return false;
    const p = (await this.people(tenantId, [userId])).get(userId);
    if (!p?.user.birthday) return false;
    const { window: w, started } = this.current(p.user, policy, now);
    if (!started || now.getTime() > w.end.getTime() + BELATED_MS) return false;
    await this.claimNotice(tenantId, authorId, userId, w.year, CHAT_WISH, now);
    await this.notifications
      .complete(tenantId, {
        userId: authorId,
        actorId: userId,
        kind: { $in: ['birthday_today', 'birthday_tomorrow'] },
      })
      .catch(() => undefined);
    this.emit(tenantId, [authorId], { scope: 'birthdays' });
    return true;
  }

  private async wishFor(ctx: TenantContext, wishId: string) {
    if (!/^[a-f0-9]{24}$/.test(wishId)) throw notFound('Wish');
    const t = this.db.for(ctx.tenantId);
    const w = await t.birthday_wishes.findOne({ _id: wishId, removedAt: null });
    if (!w) throw notFound('Wish');
    return w;
  }

  async react(ctx: TenantContext, wishId: string, body: unknown): Promise<BirthdayWish> {
    const { emoji } = parse(SetWishReactionSchema, body);
    const t = this.db.for(ctx.tenantId);
    const w = await this.wishFor(ctx, wishId);
    const { policy, p, rel } = await this.loadVisible(ctx, w.userId);
    const canSee =
      rel.self || w.authorId === ctx.userId || (this.wallVisible(p.user, rel, policy) && !w.hidden);
    if (!canSee) throw notFound('Wish');
    const pull: Record<string, string> = {};
    for (const k of Object.keys(w.reactions ?? {})) pull[`reactions.${k}`] = ctx.userId;
    if (Object.keys(pull).length)
      await t.birthday_wishes.updateOne({ _id: wishId }, { $pull: pull } as never);
    if (emoji)
      await t.birthday_wishes.updateOne({ _id: wishId }, {
        $addToSet: { [`reactions.${emoji}`]: ctx.userId },
      } as never);
    const after = (await t.birthday_wishes.findOne({ _id: wishId }))!;
    void this.emitWall(ctx.tenantId, w.userId, [ctx.userId]);
    const authors = await this.people(ctx.tenantId, [after.authorId]);
    return this.wishOut(after, authors, ctx.userId, rel.self);
  }

  /** The birthday person hides a wish from their wall (or shows it again). */
  async hide(ctx: TenantContext, wishId: string, hidden: boolean): Promise<{ ok: true }> {
    const w = await this.wishFor(ctx, wishId);
    if (w.userId !== ctx.userId) throw forbidden('Only the birthday person can hide wishes');
    await this.db
      .for(ctx.tenantId)
      .birthday_wishes.updateOne({ _id: wishId }, { $set: { hidden } });
    void this.emitWall(ctx.tenantId, w.userId, [ctx.userId]);
    return { ok: true };
  }

  /** The author takes a wish back, or the birthday person removes it. Idempotent. */
  async remove(ctx: TenantContext, wishId: string): Promise<{ ok: true }> {
    const t = this.db.for(ctx.tenantId);
    if (!/^[a-f0-9]{24}$/.test(wishId)) throw notFound('Wish');
    const w = await t.birthday_wishes.findOne({ _id: wishId });
    if (!w || w.removedAt) return { ok: true };
    if (w.authorId !== ctx.userId && w.userId !== ctx.userId)
      throw forbidden('You can only remove your own wishes');
    await t.birthday_wishes.updateOne({ _id: wishId }, { $set: { removedAt: new Date() } });
    await t.notifications.deleteMany({ messageId: wishId });
    void this.emitWall(ctx.tenantId, w.userId, [ctx.userId]);
    return { ok: true };
  }

  async report(ctx: TenantContext, wishId: string, body: unknown): Promise<{ ok: true }> {
    const req = parse(ReportWishSchema, body);
    const w = await this.wishFor(ctx, wishId);
    await this.loadVisible(ctx, w.userId);
    try {
      await this.db.for(ctx.tenantId).wish_reports.insertOne({
        wishId,
        reporterId: ctx.userId,
        reason: req.reason,
        details: req.details,
        status: 'open',
        createdAt: new Date(),
        resolvedBy: null,
        resolvedAt: null,
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
    }
    this.realtime.toTenant(ctx.tenantId, 'celebration:changed', { scope: 'reports' });
    return { ok: true };
  }

  async reports(ctx: TenantContext): Promise<{ items: WishReport[] }> {
    if (!tenantCan(ctx, 'members.manage')) throw forbidden();
    const t = this.db.for(ctx.tenantId);
    const rows = await t.wish_reports.find({}, { sort: { _id: -1 }, limit: 200 }).toArray();
    const wishes = await t.birthday_wishes
      .find({ _id: { $in: rows.map((r) => r.wishId) } })
      .toArray();
    const byId = new Map(wishes.map((w) => [w._id, w]));
    const people = await this.people(ctx.tenantId, [
      ...rows.map((r) => r.reporterId),
      ...wishes.map((w) => w.authorId),
    ]);
    return {
      items: rows.flatMap((r) => {
        const w = byId.get(r.wishId);
        if (!w) return [];
        return [
          {
            reportId: r._id,
            // Moderators read what was reported, even a private wish.
            wish: this.wishOut(w, people, ctx.userId, true),
            reporterId: r.reporterId,
            reporterName: people.get(r.reporterId)?.displayName ?? 'Someone',
            reason: r.reason,
            details: r.details,
            status: r.status,
            createdAt: r.createdAt.toISOString(),
          },
        ];
      }),
    };
  }

  async resolveReport(ctx: TenantContext, reportId: string, body: unknown): Promise<{ ok: true }> {
    if (!tenantCan(ctx, 'members.manage')) throw forbidden();
    const { action } = parse(ResolveWishReportSchema, body);
    const t = this.db.for(ctx.tenantId);
    const r = await t.wish_reports.findOne({ _id: reportId });
    if (!r) throw notFound('Report');
    const status = action === 'remove' ? 'removed' : 'dismissed';
    await t.wish_reports.updateMany(
      { wishId: r.wishId, status: 'open' },
      { $set: { status, resolvedBy: ctx.userId, resolvedAt: new Date() } },
    );
    if (action === 'remove') {
      const w = await t.birthday_wishes.findOne({ _id: r.wishId });
      await t.birthday_wishes.updateOne({ _id: r.wishId }, { $set: { removedAt: new Date() } });
      await t.notifications.deleteMany({ messageId: r.wishId });
      if (w) void this.emitWall(ctx.tenantId, w.userId, [ctx.userId]);
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'celebrations.wish_report_resolved',
      target: { type: 'birthday_wish', id: r.wishId },
      metadata: { action },
    });
    this.realtime.toTenant(ctx.tenantId, 'celebration:changed', { scope: 'reports' });
    return { ok: true };
  }

  /** "Remind me later" (3 hours) or at a chosen time in the next 8 days. */
  async remind(
    ctx: TenantContext,
    userId: string,
    body: unknown,
    now = new Date(),
  ): Promise<{ remindAt: string }> {
    const { at } = parse(RemindSchema, body);
    const { policy, p } = await this.loadVisible(ctx, userId);
    const when = at === 'later' ? new Date(now.getTime() + 3 * 3_600_000) : new Date(at);
    if (when.getTime() < now.getTime() + 60_000 || when.getTime() > now.getTime() + 8 * DAY)
      throw new AppError('VALIDATION_FAILED', 'Pick a time in the next 8 days');
    const { window: w } = this.current(p.user, policy, now);
    const t = this.db.for(ctx.tenantId);
    // One pending reminder per person: a new time replaces the old one.
    await t.birthday_notices.deleteMany({
      recipientId: ctx.userId,
      birthdayUserId: userId,
      sentAt: null,
    });
    await t.birthday_notices.insertOne({
      recipientId: ctx.userId,
      birthdayUserId: userId,
      year: w.year,
      kind: `later:${when.getTime()}`,
      remindAt: when,
      sentAt: null,
      createdAt: now,
    });
    this.emit(ctx.tenantId, [ctx.userId], { scope: 'birthdays' });
    return { remindAt: when.toISOString() };
  }

  async activity(
    ctx: TenantContext,
    now = new Date(),
  ): Promise<Omit<CelebrationActivity, 'recentAchievements' | 'achievementCount' | 'badgeCount'>> {
    const t = this.db.for(ctx.tenantId);
    const me = await t.users.findOne({ _id: ctx.userId });
    if (!me) throw notFound('Person');
    const policy = await this.policy(ctx.tenantId);
    const thisYear = me.birthday ? this.current(me, policy, now).window.year : null;
    const [received, sent, recent, years] = await Promise.all([
      t.birthday_wishes.countDocuments({ userId: ctx.userId, removedAt: null }),
      t.birthday_wishes.countDocuments({ authorId: ctx.userId, removedAt: null }),
      t.birthday_wishes
        .find({ userId: ctx.userId, removedAt: null }, { sort: { _id: -1 }, limit: 12 })
        .toArray(),
      t.birthday_wishes
        .aggregate<{ _id: number; n: number }>([
          { $match: { userId: ctx.userId, removedAt: null } },
          { $group: { _id: '$year', n: { $sum: 1 } } },
          { $sort: { _id: -1 } },
        ])
        .toArray(),
    ]);
    const authors = await this.people(
      ctx.tenantId,
      recent.map((w) => w.authorId),
    );
    return {
      birthday: me.birthday ? { day: me.birthday.day, month: me.birthday.month } : null,
      daysUntilBirthday: me.birthday ? daysUntilBirthdayIn(me.birthday, tzOf(me), now) : null,
      wishesReceivedThisYear: years.find((y) => y._id === thisYear)?.n ?? 0,
      wishesReceivedAllTime: received,
      wishesSent: sent,
      recentWishes: recent.map((w) => this.wishOut(w, authors, ctx.userId, true)),
      years: years.map((y) => ({ year: y._id, wishCount: y.n })),
    };
  }

  async saveImage(ctx: TenantContext, body: unknown): Promise<{ url: string }> {
    const { image } = parse(CelebrationImageSchema, body);
    const data = Buffer.from(image.slice(image.indexOf(',') + 1), 'base64');
    if (data.length > MAX_CELEBRATION_IMAGE_BYTES)
      throw new AppError('VALIDATION_FAILED', 'The picture must be 900 KB or smaller');
    const mimeType = sniffImage(data);
    if (!mimeType) throw new AppError('VALIDATION_FAILED', 'Use a PNG, JPEG or WebP image');
    const key = randomBytes(16).toString('hex');
    await this.db.for(ctx.tenantId).user_avatars.insertOne({
      _id: key,
      userId: ctx.userId,
      mimeType,
      data,
      size: data.length,
      createdAt: new Date(),
    });
    return { url: `/v1/avatars/${ctx.tenantId}/${key}` };
  }

  // ─── notifications ─────────────────────────────────────────────────────────

  /** Records that a reminder went out; false when it already had (never tell anyone twice). */
  private async claimNotice(
    tenantId: string,
    recipientId: string,
    birthdayUserId: string,
    year: number,
    kind: string,
    now: Date,
  ): Promise<string | null> {
    try {
      const d = await this.db.for(tenantId).birthday_notices.insertOne({
        recipientId,
        birthdayUserId,
        year,
        kind,
        remindAt: null,
        sentAt: now,
        createdAt: now,
      });
      return d._id;
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return null;
      throw e;
    }
  }

  async notify(
    tenantId: string,
    userId: string,
    kind: Extract<NotificationKind, `birthday_${string}` | 'achievement'>,
    targetId: string,
    actor: { userId: string; displayName: string; avatarUrl: string | null },
    preview: string,
    pushBody: string,
    policy: CelebrationPolicy,
    pushData: Record<string, unknown>,
  ): Promise<void> {
    const t = this.db.for(tenantId);
    let d: NotificationDoc;
    try {
      d = await t.notifications.insertOne({
        userId,
        kind,
        conversationId: null,
        messageId: targetId,
        actorId: actor.userId,
        actorName: actor.displayName,
        actorAvatarUrl: actor.avatarUrl,
        preview: preview.slice(0, NOTIFICATION_PREVIEW_LENGTH),
        createdAt: new Date(),
        readAt: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return;
      throw e;
    }
    this.realtime.toUser(tenantId, userId, 'notification:new', toNotification(d));
    if (!policy.pushEnabled) return;
    const u = await t.users.findOne({ _id: userId }, { projection: { celebrationPrefs: 1 } });
    if (u && !prefsOf(u).push) return;
    void this.notifications
      .pushToUsers(tenantId, [userId], actor.displayName, pushBody, {
        type: 'celebration',
        kind,
        notificationId: d._id,
        messageId: targetId,
        actorId: actor.userId,
        ...pushData,
      })
      .catch((e) => this.log.warn(`celebration push failed: ${String(e)}`));
  }

  /**
   * Every few minutes (one replica at a time): start celebrations, send today's and
   * tomorrow's reminders at each recipient's local reminder hour, and due "remind me later"s.
   */
  async sweep(now = new Date()): Promise<{ sent: number }> {
    const token = randomBytes(8).toString('hex');
    const key = 'celebrations:sweep';
    if ((await this.redis.set(key, token, 'PX', 4 * 60_000, 'NX')) !== 'OK') return { sent: 0 };
    let sent = 0;
    try {
      sent += await this.sweepBirthdays(now);
      sent += await this.sweepLater(now);
    } finally {
      if ((await this.redis.get(key)) === token) await this.redis.del(key);
    }
    return { sent };
  }

  private async sweepBirthdays(now: Date): Promise<number> {
    // Every time zone is within a day of UTC: look at birthdays from yesterday to two days out.
    const pairs: { 'birthday.month': number; 'birthday.day': number }[] = [];
    for (let d = -1; d <= 2; d++) {
      const x = new Date(now.getTime() + d * DAY);
      pairs.push({ 'birthday.month': x.getUTCMonth() + 1, 'birthday.day': x.getUTCDate() });
      if (x.getUTCMonth() === 1 && x.getUTCDate() === 28)
        pairs.push({ 'birthday.month': 2, 'birthday.day': 29 });
    }
    const users = this.db.raw.collection<UserDoc>('users');
    const cursor = users.find({ status: 'active', $or: pairs } as Filter<UserDoc>);
    const policies = new Map<string, CelebrationPolicy>();
    let sent = 0;
    for await (const owner of cursor) {
      try {
        let policy = policies.get(owner.tenantId);
        if (!policy) {
          policy = await this.policy(owner.tenantId);
          policies.set(owner.tenantId, policy);
        }
        sent += await this.sweepOne(owner, policy, now);
      } catch (e) {
        this.log.warn(`birthday sweep failed for ${owner._id}: ${String(e)}`);
      }
    }
    return sent;
  }

  private async sweepOne(owner: UserDoc, policy: CelebrationPolicy, now: Date): Promise<number> {
    if (!policy.birthdaysEnabled || !owner.birthday || !prefsOf(owner).celebrateMine) return 0;
    const tenantId = owner.tenantId;
    const w = birthdayWindow(owner.birthday, tzOf(owner), now, policy.celebrationHours);
    const dayBefore = new Date(w.start.getTime() - DAY);
    let phase: 'today' | 'tomorrow';
    if (now >= w.start) phase = 'today';
    else if (now >= dayBefore) phase = 'tomorrow';
    else return 0;
    const people = await this.people(tenantId, [owner._id]);
    const p = people.get(owner._id);
    if (!p) return 0;
    let sent = 0;
    if (phase === 'today') {
      // The birthday person: their own greeting, and the birthday on their achievements.
      if (await this.claimNotice(tenantId, owner._id, owner._id, w.year, 'self', now)) {
        await this.onBirthdayStarted?.(tenantId, owner, w).catch(() => undefined);
        await this.notify(
          tenantId,
          owner._id,
          'birthday_today',
          newId(),
          { userId: owner._id, displayName: p.displayName, avatarUrl: p.avatarUrl },
          `🎂 Happy Birthday, ${p.displayName.split(' ')[0]}! Today is all about celebrating you.`,
          'Happy Birthday! 🎂 Today is all about celebrating you.',
          policy,
          { userId: owner._id },
        );
        this.emit(tenantId, [owner._id], { scope: 'birthdays', userId: owner._id });
        sent++;
      }
    }
    const from = phase === 'today' ? w.start : dayBefore;
    const to = phase === 'today' ? w.end : w.start;
    const recipientIds = await this.recipients(tenantId, owner, policy);
    if (!recipientIds.length) return sent;
    const t = this.db.for(tenantId);
    const recips = await t.users
      .find(
        { _id: { $in: recipientIds }, status: 'active' },
        { projection: { celebrationPrefs: 1, timeZone: 1, detectedTimeZone: 1 } },
      )
      .toArray();
    for (const r of recips) {
      const rp = prefsOf(r);
      if (!rp.reminders || rp.mutedUserIds.includes(owner._id)) continue;
      if (phase === 'tomorrow' && (!policy.notifyDayBefore || !rp.dayBefore)) continue;
      const at = lastLocalHour(now, tzOf(r), policy.notifyHour);
      if (at < from || at >= to) continue;
      const noticeId = await this.claimNotice(tenantId, r._id, owner._id, w.year, phase, now);
      if (!noticeId) continue;
      const first = p.displayName;
      await this.notify(
        tenantId,
        r._id,
        phase === 'today' ? 'birthday_today' : 'birthday_tomorrow',
        noticeId,
        { userId: owner._id, displayName: p.displayName, avatarUrl: p.avatarUrl },
        birthdayNotificationText(first, phase),
        phase === 'today'
          ? `🎉 It’s ${first}’s birthday today! Make their day special by sending a birthday wish.`
          : `🎂 ${first}’s birthday is coming up tomorrow. Get ready to celebrate!`,
        policy,
        { userId: owner._id },
      );
      this.emit(tenantId, [r._id], { scope: 'birthdays', userId: owner._id });
      sent++;
    }
    return sent;
  }

  private async sweepLater(now: Date): Promise<number> {
    const col =
      this.db.raw.collection<import('../database/documents.js').BirthdayNoticeDoc>(
        'birthday_notices',
      );
    let sent = 0;
    for await (const n of col.find({ sentAt: null, remindAt: { $lte: now } }).limit(1000)) {
      const claimed = await col.updateOne({ _id: n._id, sentAt: null }, { $set: { sentAt: now } });
      if (!claimed.modifiedCount) continue;
      const policy = await this.policy(n.tenantId);
      const people = await this.people(n.tenantId, [n.birthdayUserId]);
      const p = people.get(n.birthdayUserId);
      if (!p) continue;
      const rel = await this.relation(n.tenantId, n.recipientId, n.birthdayUserId);
      if (!this.birthdayVisible(p.user, n.recipientId, rel, policy)) continue;
      const { celebrating } = this.current(p.user, policy, now);
      await this.notify(
        n.tenantId,
        n.recipientId,
        celebrating ? 'birthday_today' : 'birthday_tomorrow',
        n._id,
        { userId: p.user._id, displayName: p.displayName, avatarUrl: p.avatarUrl },
        celebrating
          ? `⏰ Reminder: it’s ${p.displayName}’s birthday today. Send them your wishes!`
          : `⏰ Reminder: ${p.displayName}’s birthday is coming up.`,
        celebrating
          ? `⏰ It’s ${p.displayName}’s birthday today. Send them your wishes!`
          : `⏰ ${p.displayName}’s birthday is coming up.`,
        policy,
        { userId: p.user._id },
      );
      this.emit(n.tenantId, [n.recipientId], { scope: 'birthdays', userId: p.user._id });
      sent++;
    }
    return sent;
  }
}
