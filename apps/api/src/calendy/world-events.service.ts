import { Injectable, Logger } from '@nestjs/common';
import {
  CancelWorldEventSchema,
  CreateWorldEventSchema,
  DEFAULT_WORLD_OPTIONS,
  OPEN_REGISTRATION,
  UpdateWorldEventSchema,
  WORLD_MAX_INVITED,
  WorldCommentSchema,
  WorldDiscoverSchema,
  WorldInviteSchema,
  WorldMineSchema,
  WorldReportSchema,
  addDaysYmd,
  calendyDate,
  calendyInstant,
  calendyOccurrences,
  countriesOfRegion,
  countryName,
  nextCalendyReminder,
  nextWorldOccurrence,
  safeTimeZone,
  worldCategory,
  worldSpan,
  COUNTRY_CODES,
  type CalendySchedule,
  type PublicWorldEvent,
  type WorldAnswer,
  type WorldAudience,
  type WorldComment,
  type WorldEvent,
  type WorldHome,
  type WorldOptions,
  type WorldPage,
  type WorldParticipant,
  type WorldPerson,
} from '@sampledge/contracts';
import type { Filter } from 'mongodb';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { CelebrationsService } from '../celebrations/celebrations.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  CalendarFileDoc,
  MemberGroupDoc,
  NetworkBlockDoc,
  NetworkProfileDoc,
  UserDoc,
  WorldEventDoc,
  WorldEventPersonDoc,
} from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { GuestLinksService } from '../meetings/guest-links.service.js';
import { MeetingsService } from '../meetings/meetings.service.js';
import { LinkedIdentity, type Identity } from '../network/linked-identity.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PanelAccess } from '../panel-network/panel-access.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { MAX_TIME_MS, allTerms } from '../search/terms.js';
import { CalendarFilesService } from './calendar-files.service.js';
import { CalendarPolicyService } from './calendar-policy.service.js';
import { CalendyService } from './calendy.service.js';
import { WorldNotices } from './world-notices.service.js';
import { toPerson } from '../network/discovery-index.js';
import { photoOf } from '../common/shown-user.js';

const DAY = 86_400_000;
/** One screen of a calendar never needs more; the most popular public ones come first. */
const FEED_OURS = 500;
const FEED_PUBLIC = 300;
const HOME_TTL_MS = 60_000;
/** Above this many answers the organizer is told about new ones now and then, not each time. */
const BUSY = 20;
const SEEN: WorldEventDoc['status'][] = ['live', 'cancelled'];

type Input = z.output<typeof CreateWorldEventSchema>;
type Patch = z.output<typeof UpdateWorldEventSchema>;
type AudienceValue = Input['audience'];

/** The person asking, and all that decides what they may see. */
export interface WorldViewer {
  /** This sign-in first unless the account is linked: then the work account. */
  me: Identity;
  ids: string[];
  tenantId: string;
  /** Signed in as an organization's member (not a guest, not a personal account). */
  member: boolean;
  admin: boolean;
  groupIds: string[];
  department: string | null;
  /** A member of MADP's panels: nobody's public events are shown to them (docs/panel-network.md). */
  closed: boolean;
  /** Organizers hidden because one of you blocked the other. */
  blocked: string[];
}

const lower = (s: string) => s.trim().toLowerCase();

/**
 * Shared events (docs/global-calendar.md): one record each, read by everyone it is for. Every
 * read goes through `visible`, which is the only place that decides who may see an event;
 * `manages` is the only one that decides who may change it.
 */
@Injectable()
export class WorldEventsService {
  private readonly log = new Logger('GlobalCalendar');
  private homeCache: { at: number; total: number; countries: WorldHome['countries'] } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    private readonly linked: LinkedIdentity,
    private readonly network: NetworkTenant,
    private readonly panel: PanelAccess,
    private readonly audit: AuditService,
    private readonly safety: SafetyService,
    private readonly people: CelebrationsService,
    private readonly policy: CalendarPolicyService,
    private readonly calendy: CalendyService,
    private readonly files: CalendarFilesService,
    private readonly notices: WorldNotices,
    private readonly meetings: MeetingsService,
    private readonly guestLinks: GuestLinksService,
  ) {}

  private get col() {
    return this.db.world;
  }

  // ── Who may see and change what ──

  async viewer(ctx: Identity & { role?: TenantContext['role'] }): Promise<WorldViewer> {
    const t = this.db.for(ctx.tenantId);
    const [identities, isNetwork] = await Promise.all([
      this.linked.of(ctx),
      this.network.isNetwork(ctx.tenantId),
    ]);
    const role =
      ctx.role ??
      (await t.memberships.findOne({ userId: ctx.userId }, { projection: { role: 1 } }))?.role;
    const member = !isNetwork && !!role && role !== 'guest';
    const [groups, user, blocked, closed] = await Promise.all([
      member
        ? t.member_groups.find({ memberIds: ctx.userId }, { projection: { _id: 1 } }).toArray()
        : [],
      member ? t.users.findOne({ _id: ctx.userId }, { projection: { department: 1 } }) : null,
      this.blockedFor(identities),
      isNetwork && this.panel.isMember(ctx.userId),
    ]);
    return {
      me: identities[0] ?? { tenantId: ctx.tenantId, userId: ctx.userId },
      ids: identities.map((i) => i.userId),
      tenantId: ctx.tenantId,
      member,
      admin: member && (role === 'owner' || role === 'admin'),
      groupIds: groups.map((g) => g._id),
      department: user?.department ? lower(user.department) : null,
      closed,
      blocked,
    };
  }

  /** Blocks are kept between Social identities; both sides, with their work accounts. */
  private async blockedFor(identities: Identity[]): Promise<string[]> {
    const ids = identities.map((i) => i.userId);
    const rows = await this.db.raw
      .collection<NetworkBlockDoc>('network_blocks')
      .find({ $or: [{ userId: { $in: ids } }, { blockedUserId: { $in: ids } }] })
      .limit(5000)
      .toArray();
    if (!rows.length) return [];
    const other = rows.map((r) => (ids.includes(r.userId) ? r.blockedUserId : r.userId));
    const homes = await this.db.raw
      .collection<NetworkProfileDoc>('network_profiles')
      .find(
        { userId: { $in: other }, homeUserId: { $ne: null } },
        { projection: { homeUserId: 1 } },
      )
      .toArray();
    return [...other, ...homes.map((h) => h.homeUserId!)];
  }

  private visible(v: WorldViewer): Filter<WorldEventDoc> {
    if (v.closed) return { ownerId: { $in: v.ids } };
    const seen = { status: { $in: SEEN } };
    return {
      $or: [
        { ownerId: { $in: v.ids } },
        {
          scope: 'public',
          ...seen,
          ...(v.blocked.length ? { ownerId: { $nin: v.blocked } } : {}),
        },
        { userIds: { $in: v.ids }, ...seen },
        ...this.ours(v, undefined, v.admin).map((f) => ({ ...f, ...seen })),
      ],
    } as Filter<WorldEventDoc>;
  }

  /**
   * What my organization shares with me; `all` for its admins, who manage every team's events
   * (their own calendar still shows only what is for them).
   */
  private ours(v: WorldViewer, kinds?: WorldAudience[], every = false): Filter<WorldEventDoc>[] {
    if (!v.member) return [];
    const { tenantId } = v;
    const all: Filter<WorldEventDoc>[] = [{ tenantId, scope: 'organization' }];
    if (every) all.push({ tenantId, scope: 'groups' }, { tenantId, scope: 'departments' });
    else {
      if (v.groupIds.length) all.push({ tenantId, scope: 'groups', groupIds: { $in: v.groupIds } });
      if (v.department) all.push({ tenantId, scope: 'departments', departments: v.department });
    }
    return kinds ? all.filter((f) => kinds.includes(f.scope as WorldAudience)) : all;
  }

  /** The organizer; and an organization's admins for what is shared inside it. */
  private manages(v: WorldViewer, e: WorldEventDoc): boolean {
    return (
      v.ids.includes(e.ownerId) ||
      (v.admin &&
        e.tenantId === v.tenantId &&
        (e.scope === 'organization' || e.scope === 'groups' || e.scope === 'departments'))
    );
  }

  private async seen(v: WorldViewer, id: string): Promise<WorldEventDoc> {
    const e = await this.col.events.findOne({ $and: [{ _id: id }, this.visible(v)] });
    if (!e) throw notFound('Event');
    return e;
  }

  private async managed(v: WorldViewer, id: string): Promise<WorldEventDoc> {
    const e = await this.seen(v, id);
    if (!this.manages(v, e)) throw forbidden('Only the organizer can change this event');
    return e;
  }

  /** Whether this person still has access (they may have left a team since they answered). */
  async canSee(who: Identity, e: WorldEventDoc): Promise<boolean> {
    if (e.scope === 'public' && SEEN.includes(e.status)) return true;
    const v = await this.viewer(who);
    return !!(await this.col.events.findOne(
      { $and: [{ _id: e._id }, this.visible(v)] },
      { projection: { _id: 1 } },
    ));
  }

  // ── Reading ──

  /** The calendar between two moments: what is ours, and what is public. */
  async feed(ctx: TenantContext, q: { from?: unknown; to?: unknown }): Promise<WorldEvent[]> {
    const from = new Date(String(q.from));
    const to = new Date(String(q.to));
    if (!(to > from) || to.getTime() - from.getTime() > 400 * DAY)
      throw new AppError('VALIDATION_FAILED', 'Choose a period of up to a year');
    const [v, prefs] = await Promise.all([this.viewer(ctx), this.calendy.prefs(ctx)]);
    const span = { firstAt: { $lt: to }, lastAt: { $gt: from } };
    const mine = await this.col.people
      .find(
        { userId: { $in: v.ids }, hidden: { $ne: true } },
        { projection: { eventId: 1 }, sort: { updatedAt: -1 }, limit: 2000 },
      )
      .toArray();
    const closed = v.blocked.length ? { ownerId: { $nin: v.blocked } } : {};
    const where = prefs.worldCountries.length
      ? { $or: [{ countries: { $size: 0 } }, { countries: { $in: prefs.worldCountries } }] }
      : {};
    const [ours, open] = await Promise.all([
      this.col.events
        .find({
          $and: [
            span,
            this.visible(v),
            {
              $or: [
                { ownerId: { $in: v.ids } },
                { _id: { $in: mine.map((m) => m.eventId) } },
                { userIds: { $in: v.ids } },
                ...this.ours(v),
              ],
            },
          ],
        } as Filter<WorldEventDoc>)
        .sort({ firstAt: -1 })
        .limit(FEED_OURS)
        .toArray(),
      this.col.events
        .find({
          $and: [
            { scope: 'public', status: 'live', ...span, ...closed, ...where },
            this.visible(v),
          ],
        } as Filter<WorldEventDoc>)
        .sort({ score: -1 })
        .limit(FEED_PUBLIC)
        .toArray(),
    ]);
    const all = new Map([...ours, ...open].map((e) => [e._id, e]));
    return this.out(v, [...all.values()]);
  }

  async get(ctx: TenantContext, id: string): Promise<WorldEvent> {
    const v = await this.viewer(ctx);
    return this.one(v, await this.seen(v, id));
  }

  /** Those of these events the caller can see, for posts that show them. */
  async some(ctx: TenantContext, ids: string[]): Promise<Map<string, WorldEvent>> {
    if (!ids.length) return new Map();
    const v = await this.viewer(ctx);
    const rows = await this.col.events
      .find({ $and: [{ _id: { $in: ids } }, this.visible(v)] })
      .toArray();
    return new Map((await this.out(v, rows)).map((e) => [e.eventId, e]));
  }

  private async one(v: WorldViewer, e: WorldEventDoc): Promise<WorldEvent> {
    const out = (await this.out(v, [e]))[0];
    if (!out) throw notFound('Event');
    return out;
  }

  /** Names and photos, whichever organization they are in; people who left are absent. */
  private async persons(ids: string[]): Promise<Map<string, WorldPerson>> {
    if (!ids.length) return new Map();
    const unique = [...new Set(ids)];
    const [users, nets] = await Promise.all([
      this.db.raw
        .collection<UserDoc>('users')
        .find(
          { _id: { $in: unique }, status: 'active' },
          {
            projection: { displayName: 1, avatarKey: 1, tenantId: 1, linkedAvatarUrl: 1, shown: 1 },
          },
        )
        .toArray(),
      this.db.raw
        .collection<NetworkProfileDoc>('network_profiles')
        .find(
          { userId: { $in: unique } },
          {
            projection: {
              userId: 1,
              displayName: 1,
              avatarUrl: 1,
              suspendedAt: 1,
              privacy: 1,
              discovery: 1,
            },
          },
        )
        .toArray(),
    ]);
    const net = new Map(nets.map((n) => [n.userId, n]));
    const networkId = await this.network.id().catch(() => null);
    const tenants = await this.db.tenants
      .find(
        {
          _id: { $in: [...new Set(users.map((u) => u.tenantId))].filter((t) => t !== networkId) },
        },
        { projection: { name: 1 } },
      )
      .toArray();
    const orgs = new Map(tenants.map((t) => [t._id, t.name]));
    const out = new Map<string, WorldPerson>();
    for (const u of users) {
      const n = net.get(u._id);
      if (n && (n as { suspendedAt?: Date | null }).suspendedAt) continue;
      out.set(u._id, {
        userId: u._id,
        name: n ? toPerson(n).displayName : u.displayName,
        avatarUrl: photoOf(u) ?? (n ? (toPerson(n).avatarUrl ?? null) : null),
        organization: orgs.get(u.tenantId) ?? null,
      });
    }
    return out;
  }

  async out(v: WorldViewer, rows: WorldEventDoc[]): Promise<WorldEvent[]> {
    const ids = rows.map((r) => r._id);
    const groupIds = [...new Set(rows.flatMap((r) => r.groupIds))];
    const [mine, owners, files, follows, groups, platform] = await Promise.all([
      this.col.people.find({ eventId: { $in: ids }, userId: v.me.userId }).toArray(),
      this.persons(rows.map((r) => r.ownerId)),
      this.files.of(rows.filter((r) => r.fileIds.length).map((r) => r._id)),
      this.col.follows
        .find({ userId: v.me.userId, organizerId: { $in: rows.map((r) => r.ownerId) } })
        .toArray(),
      groupIds.length
        ? this.db.raw
            .collection<MemberGroupDoc>('member_groups')
            .find({ _id: { $in: groupIds } }, { projection: { name: 1 } })
            .toArray()
        : [],
      this.policy.platform(),
    ]);
    const my = new Map(mine.map((m) => [m.eventId, m]));
    const following = new Set(follows.map((f) => f.organizerId));
    const groupName = new Map(groups.map((g) => [g._id, g.name]));
    return rows.flatMap((r) => {
      const canEdit = this.manages(v, r);
      const organizer = owners.get(r.ownerId);
      // The organizer's account is closed: their public events go with it.
      if (!organizer && r.scope === 'public' && !canEdit) return [];
      const m = my.get(r._id);
      const options =
        r.scope === 'public' && !platform.publicComments
          ? { ...r.options, comments: false }
          : r.options;
      return [
        {
          eventId: r._id,
          title: r.title,
          description: r.description,
          category: r.category,
          color: r.color,
          cover: r.cover,
          coverUrl: r.coverUrl,
          location: r.location,
          city: r.city,
          countries: r.countries,
          link: r.link,
          meetingId: v.ids.includes(r.ownerId) ? r.meetingId : null,
          allDay: r.allDay,
          date: r.date,
          time: r.time,
          durationMinutes: r.durationMinutes,
          days: r.days,
          timeZone: r.timeZone,
          repeat: r.repeat,
          skipped: r.skipped,
          reminders: r.reminders,
          files: files.get(r._id) ?? [],
          audience: {
            kind: r.scope,
            names:
              r.scope === 'groups'
                ? r.groupIds.map((g) => groupName.get(g)).filter((n): n is string => !!n)
                : r.scope === 'departments'
                  ? r.departmentNames
                  : [],
            ...(canEdit
              ? { groupIds: r.groupIds, departments: r.departmentNames, userIds: r.userIds }
              : {}),
          },
          registration: r.registration,
          options,
          organizer: organizer ?? {
            userId: r.ownerId,
            name: r.ownerName,
            avatarUrl: null,
            organization: r.organizationName,
          },
          following: following.has(r.ownerId),
          status: r.status,
          note: r.note,
          featured: r.featured,
          counts: {
            ...r.counts,
            going: r.options.participants || canEdit ? r.counts.going : 0,
            interested: r.options.participants || canEdit ? r.counts.interested : 0,
            rating: r.ratings?.people
              ? {
                  average: Math.round((r.ratings.sum / r.ratings.people) * 10) / 10,
                  people: r.ratings.people,
                }
              : null,
          },
          mine: {
            answer: m?.answer ?? null,
            saved: !!m?.saved,
            reaction: m?.reaction ?? null,
            rating: m?.rating ?? null,
            canRate: this.canRate(r, m),
            reminders: m?.reminders ?? r.reminders,
            hidden: !!m?.hidden,
            invitedBy: m?.invitedBy ?? null,
          },
          own: v.ids.includes(r.ownerId),
          canEdit,
          nextDate: r.nextDate,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        },
      ];
    });
  }

  // ── What's happening worldwide ──

  async discover(ctx: TenantContext, query: unknown): Promise<WorldPage<WorldEvent>> {
    const q = parse(WorldDiscoverSchema, query);
    const v = await this.viewer(ctx);
    const now = new Date();
    const zone = safeTimeZone(q.tz ?? 'UTC');
    const and: Filter<WorldEventDoc>[] = [this.visible(v)];
    const interacted = async (f: Filter<WorldEventPersonDoc>) =>
      (
        await this.col.people
          .find(
            { userId: { $in: v.ids }, ...f },
            { projection: { eventId: 1 }, sort: { updatedAt: -1 }, limit: 2000 },
          )
          .toArray()
      ).map((p) => p.eventId);
    const none = { _id: { $in: [] as string[] } };
    const scoped = (kinds: WorldAudience[]) => {
      const own = this.ours(v, kinds, v.admin);
      return own.length ? ({ $or: own } as Filter<WorldEventDoc>) : none;
    };
    switch (q.list) {
      case 'public':
        and.push({ scope: 'public' });
        break;
      case 'organization':
        and.push(scoped(['organization']));
        break;
      case 'team':
        and.push(scoped(['groups', 'departments']));
        break;
      case 'work': {
        const own = this.ours(v, undefined, v.admin);
        and.push(
          v.member
            ? ({
                $or: [...own, { tenantId: v.tenantId, scope: 'people' }],
              } as Filter<WorldEventDoc>)
            : none,
        );
        break;
      }
      case 'shared':
        and.push({ scope: 'people' });
        break;
      case 'mine':
        and.push({ ownerId: { $in: v.ids } });
        break;
      case 'invited':
        and.push({
          _id: { $in: await interacted({ invitedBy: { $ne: null }, answer: null }) },
        });
        break;
      case 'going':
        and.push({ _id: { $in: await interacted({ answer: { $in: ['going', 'interested'] } }) } });
        break;
      case 'saved':
        and.push({ _id: { $in: await interacted({ saved: true }) } });
        break;
      case 'following': {
        const f = await this.col.follows
          .find({ userId: v.me.userId }, { projection: { organizerId: 1 }, limit: 1000 })
          .toArray();
        and.push({ ownerId: { $in: f.map((x) => x.organizerId) } });
      }
    }
    // Yours are listed whatever became of them; elsewhere only what is on.
    if (!['mine', 'invited', 'going', 'saved'].includes(q.list)) and.push({ status: 'live' });
    if (q.organizer) and.push({ ownerId: q.organizer });
    if (q.category) and.push({ category: q.category });
    if (q.country) and.push({ countries: q.country });
    else if (q.region) and.push({ countries: { $in: countriesOfRegion(q.region) } });
    if (q.q) {
      const terms = q.q.split(/\s+/).filter(Boolean).slice(0, 6);
      const named = COUNTRY_CODES.filter((c) => lower(countryName(c)).startsWith(lower(q.q)));
      and.push({
        $or: [
          allTerms<WorldEventDoc>(terms, [
            'title',
            'description',
            'location',
            'city',
            'ownerName',
            'organizationName',
            'category',
          ]),
          ...(named.length ? [{ countries: { $in: named } }] : []),
        ],
      } as Filter<WorldEventDoc>);
    }
    const until = (d: Date) => ({ nextStart: { $ne: null, $lt: d }, nextEnd: { $gt: now } });
    const midnight = calendyInstant(addDaysYmd(calendyDate(now, zone), 1), null, zone);
    if (!q.date)
      switch (q.when) {
        case 'now':
          and.push(until(now));
          break;
        case 'today':
          and.push(until(midnight));
          break;
        case 'week':
          and.push(until(new Date(midnight.getTime() + 6 * DAY)));
          break;
        case 'month':
          and.push(until(new Date(midnight.getTime() + 30 * DAY)));
          break;
        case 'upcoming':
          and.push({ nextStart: { $ne: null } });
          break;
        case 'past':
          and.push({ nextStart: null });
      }
    const sort: Record<string, 1 | -1> =
      q.sort === 'trending'
        ? { score: -1, nextStart: 1, _id: 1 }
        : q.sort === 'new'
          ? { createdAt: -1, _id: 1 }
          : q.when === 'past' || q.when === 'any'
            ? { lastAt: -1, _id: 1 }
            : { nextStart: 1, _id: 1 };
    if (q.date) {
      // A day of the reader's own calendar; repeating events need their dates worked out.
      const from = calendyInstant(q.date, null, zone);
      const to = calendyInstant(addDaysYmd(q.date, 1), null, zone);
      and.push({ firstAt: { $lt: to }, lastAt: { $gt: from } });
      const rows = (
        await this.col.events
          .find({ $and: and }, { maxTimeMS: MAX_TIME_MS })
          .sort(sort)
          .limit(1000)
          .toArray()
      ).filter((e) => calendyOccurrences(e, from, to, zone).length > 0);
      return this.page(v, rows.slice(q.cursor), q.cursor, q.limit);
    }
    const rows = await this.col.events
      .find({ $and: and }, { maxTimeMS: MAX_TIME_MS })
      .sort(sort)
      .skip(q.cursor)
      .limit(q.limit + 1)
      .toArray();
    return this.page(v, rows, q.cursor, q.limit);
  }

  private async page(v: WorldViewer, rows: WorldEventDoc[], cursor: number, limit: number) {
    return {
      items: await this.out(v, rows.slice(0, limit)),
      next: rows.length > limit ? String(cursor + limit) : null,
    };
  }

  async home(ctx: TenantContext): Promise<WorldHome> {
    const v = await this.viewer(ctx);
    if (v.closed) return { now: [], featured: [], trending: [], soon: [], total: 0, countries: [] };
    const now = new Date();
    const open: Filter<WorldEventDoc> = {
      scope: 'public',
      status: 'live',
      nextStart: { $ne: null },
      ...(v.blocked.length ? { ownerId: { $nin: v.blocked } } : {}),
    };
    const list = (f: Filter<WorldEventDoc>, sort: Record<string, 1 | -1>, limit: number) =>
      this.col.events
        .find({ $and: [open, f] }, { maxTimeMS: MAX_TIME_MS })
        .sort(sort)
        .limit(limit)
        .toArray();
    const [on, featured, trending, soon, sums] = await Promise.all([
      list({ nextStart: { $lte: now }, nextEnd: { $gt: now } }, { score: -1 }, 8),
      list({ featured: true }, { nextStart: 1 }, 6),
      list({ score: { $gt: 0 } }, { score: -1 }, 8),
      list({ nextStart: { $gt: now } }, { nextStart: 1 }, 10),
      this.sums(),
    ]);
    const all = new Map([...on, ...featured, ...trending, ...soon].map((e) => [e._id, e]));
    const ready = new Map((await this.out(v, [...all.values()])).map((e) => [e.eventId, e]));
    const pick = (l: WorldEventDoc[]) => l.flatMap((e) => ready.get(e._id) ?? []);
    return {
      now: pick(on),
      featured: pick(featured),
      trending: pick(trending),
      soon: pick(soon),
      ...sums,
    };
  }

  private async sums() {
    const hit = this.homeCache;
    if (hit && Date.now() - hit.at < HOME_TTL_MS)
      return { total: hit.total, countries: hit.countries };
    const open = { scope: 'public' as const, status: 'live' as const, nextStart: { $ne: null } };
    const [total, by] = await Promise.all([
      this.col.events.countDocuments(open, { limit: 10_000 }),
      this.col.events
        .aggregate<{ _id: string; n: number }>([
          { $match: open },
          { $limit: 10_000 },
          { $unwind: '$countries' },
          { $group: { _id: '$countries', n: { $sum: 1 } } },
          { $sort: { n: -1, _id: 1 } },
        ])
        .toArray(),
    ]);
    const countries = by.map((c) => ({ code: c._id, count: c.n }));
    this.homeCache = { at: Date.now(), total, countries };
    return { total, countries };
  }

  /** Without signing in: public events only, and nothing about who is coming. */
  async publicCard(id: string): Promise<PublicWorldEvent> {
    const e = await this.col.events.findOne({ _id: id, scope: 'public', status: { $in: SEEN } });
    const who = e ? (await this.persons([e.ownerId])).get(e.ownerId) : null;
    if (!e || !who) throw notFound('Event');
    return {
      eventId: e._id,
      title: e.title,
      description: e.description,
      category: e.category,
      color: e.color,
      cover: e.cover,
      coverUrl: e.coverUrl,
      location: e.location,
      city: e.city,
      countries: e.countries,
      allDay: e.allDay,
      date: e.date,
      time: e.time,
      durationMinutes: e.durationMinutes,
      days: e.days,
      timeZone: e.timeZone,
      repeat: e.repeat,
      skipped: e.skipped,
      status: e.status,
      nextDate: e.nextDate,
      organizer: { name: who.name, organization: who.organization },
      going: e.options.participants ? e.counts.going : 0,
    };
  }

  async options(ctx: TenantContext): Promise<WorldOptions> {
    const t = this.db.for(ctx.tenantId);
    const [v, pub, organization, policy, canSetPolicy] = await Promise.all([
      this.viewer(ctx),
      this.policy.publicRight(ctx),
      this.policy.canPublishToOrganization(ctx),
      this.policy.organization(ctx.tenantId),
      this.policy.canSetOrganization(ctx),
    ]);
    const teams = v.admin || (v.member && policy.teams === 'members');
    const [groups, departments, tenant] = await Promise.all([
      teams
        ? t.member_groups
            .find(v.admin ? {} : { memberIds: ctx.userId })
            .sort({ name: 1 })
            .limit(200)
            .toArray()
        : [],
      teams ? this.departments(ctx, v) : [],
      v.member ? this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { name: 1 } }) : null,
    ]);
    return {
      public: pub,
      organization,
      groups: groups.map((g) => ({
        groupId: g._id,
        name: g.name,
        color: g.color,
        members: g.memberIds.length,
      })),
      departments,
      videoCall: v.member,
      organizationName: tenant?.name ?? null,
      policy,
      canSetPolicy,
    };
  }

  private async departments(ctx: TenantContext, v: WorldViewer): Promise<string[]> {
    const t = this.db.for(ctx.tenantId);
    if (!v.admin) {
      const u = await t.users.findOne({ _id: ctx.userId }, { projection: { department: 1 } });
      return u?.department?.trim() ? [u.department.trim()] : [];
    }
    const seen = new Map<string, string>();
    for (const d of (await t.users.distinct('department', { status: 'active' })) as unknown[])
      if (typeof d === 'string' && d.trim() && !seen.has(lower(d))) seen.set(lower(d), d.trim());
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }

  // ── Publishing ──

  /** Checks the right to reach this audience, and answers with it as it is stored. */
  private async audience(ctx: TenantContext, v: WorldViewer, a: AudienceValue, had: string[] = []) {
    const base = { scope: a.kind, groupIds: [], departments: [], departmentNames: [], userIds: [] };
    if (a.kind === 'people')
      return {
        ...base,
        userIds: await this.calendy.invitable(ctx, [...new Set(a.userIds)], had),
      };
    if (a.kind === 'public') return base;
    if (a.kind === 'organization') {
      if (!(await this.policy.canPublishToOrganization(ctx)))
        throw forbidden('Only admins can publish events to the whole organization');
      return base;
    }
    const allowed = await this.options(ctx);
    if (a.kind === 'groups') {
      const ok = new Set(allowed.groups.map((g) => g.groupId));
      const groupIds = [...new Set(a.groupIds)];
      if (!groupIds.length || groupIds.some((g) => !ok.has(g)))
        throw forbidden('You can publish only to your own teams');
      return { ...base, groupIds };
    }
    const ok = new Map(allowed.departments.map((d) => [lower(d), d]));
    const departments = [...new Set(a.departments.map(lower))];
    if (!departments.length || departments.some((d) => !ok.has(d)))
      throw forbidden('You can publish only to your own department');
    return { ...base, departments, departmentNames: departments.map((d) => ok.get(d)!) };
  }

  private async assertPublic(ctx: TenantContext) {
    const right = await this.policy.publicRight(ctx);
    if (right === 'off') throw forbidden('You can’t publish events to everyone on SampConnect');
    return right;
  }

  private dates(e: CalendySchedule, now: Date) {
    if (e.repeat?.endsOn && e.repeat.endsOn < e.date)
      throw new AppError('VALIDATION_FAILED', 'It can’t stop repeating before it starts');
    const span = worldSpan(e);
    const next = nextWorldOccurrence(e, now);
    return {
      firstAt: span.from,
      lastAt: span.to,
      nextDate: next?.date ?? null,
      nextStart: next?.start ?? null,
      nextEnd: next?.end ?? null,
    };
  }

  private async checkCover(url: string | null | undefined, ctx: TenantContext) {
    if (!url) return;
    const [, , , tenantId, key] = url.split('/');
    const pic =
      tenantId === ctx.tenantId &&
      (await this.db.for(tenantId).user_avatars.findOne({ _id: key }, { projection: { _id: 1 } }));
    if (!pic) throw new AppError('VALIDATION_FAILED', 'Upload the picture again');
  }

  async create(ctx: TenantContext, body: unknown): Promise<WorldEvent> {
    const r = parse(CreateWorldEventSchema, body);
    const v = await this.viewer(ctx);
    const again = await this.col.events.findOne({ _id: r.eventId });
    if (again) {
      if (again.ownerId !== ctx.userId) throw new AppError('CONFLICT', 'Try publishing it again');
      return this.one(v, again);
    }
    await this.rateLimit.consume('calendar_publish', ctx.userId);
    const right = r.audience.kind === 'public' ? await this.assertPublic(ctx) : 'direct';
    const to = await this.audience(ctx, v, r.audience);
    const now = new Date();
    if (r.audience.kind === 'public') {
      const { perDay } = await this.policy.platform();
      const today = await this.col.events.countDocuments({
        ownerId: ctx.userId,
        scope: 'public',
        createdAt: { $gt: new Date(now.getTime() - DAY) },
      });
      if (today >= perDay)
        throw new AppError(
          'RATE_LIMITED',
          `You can publish ${perDay} public events a day. Try again tomorrow.`,
        );
    }
    await this.safety.check(ctx, {
      surface: 'broadcast',
      texts: [r.title, r.description, r.location, r.link],
      target: { type: 'submission', id: r.eventId },
    });
    await this.checkCover(r.coverUrl, ctx);
    const time: CalendySchedule = {
      allDay: r.allDay,
      date: r.date,
      time: r.allDay ? null : (r.time ?? null),
      durationMinutes: r.durationMinutes ?? 60,
      days: r.allDay ? (r.days ?? 1) : 1,
      timeZone: r.timeZone,
      repeat: r.repeat ?? null,
      skipped: [],
    };
    const when = this.dates(time, now);
    const [me, tenant] = await Promise.all([
      this.persons([ctx.userId]).then((p) => p.get(ctx.userId)),
      v.member ? this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { name: 1 } }) : null,
    ]);
    const doc: WorldEventDoc = {
      ...time,
      ...to,
      ...when,
      _id: r.eventId,
      tenantId: ctx.tenantId,
      ownerId: ctx.userId,
      ownerName: me?.name ?? 'Someone',
      organizationName: tenant?.name ?? null,
      title: r.title,
      description: r.description ?? '',
      category: r.category,
      color: r.color ?? worldCategory(r.category).color,
      cover: r.cover ?? 'aurora',
      coverUrl: r.coverUrl ?? null,
      location: r.location ?? '',
      city: r.city ?? '',
      countries: r.countries ?? [],
      link: r.link ?? null,
      meetingId: null,
      reminders: r.reminders ?? [],
      fileIds: r.fileIds ?? [],
      registration: r.registration ?? OPEN_REGISTRATION,
      options: r.options ?? DEFAULT_WORLD_OPTIONS,
      announce: r.announce,
      announcedAt: null,
      status: right === 'review' ? 'review' : 'live',
      note: '',
      featured: false,
      counts: { going: 0, interested: 0, comments: 0, reactions: {} },
      score: 0,
      createdAt: now,
      updatedAt: now,
    };
    if (doc.fileIds.length) await this.files.attach(ctx, doc._id, doc.fileIds);
    if (r.videoCall) Object.assign(doc, await this.videoCall(ctx, v, doc));
    try {
      await this.col.events.insertOne(doc);
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
      return this.get(ctx, r.eventId);
    }
    await this.touch(doc, v.me, {}, now);
    await this.record(ctx, 'calendar.event_published', doc, { audience: doc.scope });
    if (doc.status === 'live') this.publish(doc);
    else this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.changed(doc);
    return this.one(v, doc);
  }

  /** A SampConnect meeting for the event, joined through its guest link so anyone invited can. */
  private async videoCall(ctx: TenantContext, v: WorldViewer, e: WorldEventDoc) {
    if (!v.member)
      throw new AppError('VALIDATION_FAILED', 'Video meetings are made from a work account');
    if (e.allDay || e.repeat)
      throw new AppError(
        'VALIDATION_FAILED',
        'A video meeting needs a start time and can’t repeat. Paste a meeting link instead.',
      );
    const start = calendyInstant(e.date, e.time, e.timeZone);
    const m = await this.meetings.create(
      ctx,
      {
        title: e.title,
        agenda: e.description.slice(0, 4000),
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + e.durationMinutes * 60_000).toISOString(),
        timeZone: e.timeZone,
        media: 'video',
        remindMinutes: [],
      },
      { allowSolo: true },
    );
    const { url } = await this.guestLinks.get(ctx, m.meetingId);
    return { meetingId: m.meetingId, link: url };
  }

  /** The meeting behind it follows the event. It belongs to the organizer, whoever edits. */
  private async syncMeeting(ctx: TenantContext, e: WorldEventDoc, cancelled = false) {
    if (!e.meetingId) return;
    const owner: TenantContext = {
      ...ctx,
      tenantId: e.tenantId,
      userId: e.ownerId,
      role: 'member',
    };
    try {
      if (cancelled) await this.meetings.cancel(owner, e.meetingId);
      else {
        const start = calendyInstant(e.date, e.time, e.timeZone);
        await this.meetings.update(owner, e.meetingId, {
          title: e.title,
          startsAt: start.toISOString(),
          endsAt: new Date(start.getTime() + e.durationMinutes * 60_000).toISOString(),
          timeZone: e.timeZone,
        });
      }
    } catch (err) {
      this.log.warn(`meeting of event ${e._id}: ${(err as Error).message}`);
    }
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<WorldEvent> {
    const r: Patch = parse(UpdateWorldEventSchema, body);
    const v = await this.viewer(ctx);
    const e = await this.managed(v, id);
    if (e.status === 'removed' || e.status === 'cancelled')
      throw new AppError('CONFLICT', 'This event is no longer on. Duplicate it to publish again.');
    const now = new Date();
    const { audience, ...fields } = r;
    const next: WorldEventDoc = { ...e, ...fields, updatedAt: now };
    if (next.allDay) next.time = null;
    else {
      next.days = 1;
      if (!next.time) throw new AppError('VALIDATION_FAILED', 'Pick a start time');
    }
    if (r.repeat !== undefined && !next.repeat) next.skipped = [];
    if (next.meetingId && (next.allDay || next.repeat))
      throw new AppError(
        'VALIDATION_FAILED',
        'An event with a video meeting needs a start time and can’t repeat',
      );
    if (next.meetingId && r.link !== undefined && r.link !== e.link) next.link = e.link;
    if (audience) Object.assign(next, await this.audience(ctx, v, audience, e.userIds));
    Object.assign(next, this.dates(next, now));
    if (r.coverUrl && r.coverUrl !== e.coverUrl) await this.checkCover(r.coverUrl, ctx);
    const words =
      next.title !== e.title ||
      next.description !== e.description ||
      next.link !== e.link ||
      next.location !== e.location ||
      next.coverUrl !== e.coverUrl ||
      next.fileIds.join() !== e.fileIds.join();
    if (words)
      await this.safety.check(ctx, {
        surface: 'broadcast',
        texts: [next.title, next.description, next.location, next.link],
        target: { type: 'submission', id },
      });
    if (next.scope === 'public' && (words || e.scope !== 'public')) {
      const right = await this.assertPublic(ctx);
      // What SampConnect approved is what stays public: new words are looked at again.
      next.status = right === 'review' ? 'review' : 'live';
    } else if (next.scope !== 'public') next.status = 'live';
    if (next.status !== e.status) next.note = '';
    if (r.fileIds) await this.files.attach(ctx, id, r.fileIds);
    // The counts belong to the people answering meanwhile.
    const { _id, counts, score, ...set } = next;
    void _id;
    void counts;
    void score;
    const saved = await this.col.events.findOneAndUpdate(
      { _id: id, status: e.status },
      { $set: set },
      { returnDocument: 'after' },
    );
    if (!saved) throw new AppError('CONFLICT', 'The event changed meanwhile. Open it again.');
    const moved =
      e.allDay !== saved.allDay ||
      e.date !== saved.date ||
      e.time !== saved.time ||
      e.days !== saved.days ||
      e.durationMinutes !== saved.durationMinutes ||
      e.timeZone !== saved.timeZone ||
      JSON.stringify(e.repeat) !== JSON.stringify(saved.repeat);
    const place = e.location !== saved.location || e.link !== saved.link;
    if (moved || e.title !== saved.title) await this.syncMeeting(ctx, saved);
    await this.record(ctx, 'calendar.event_changed', saved, {
      changed: Object.keys(r),
      ...(ctx.userId === e.ownerId ? {} : { organizer: e.ownerId }),
    });
    this.changed(saved, e);
    if (saved.status === 'live')
      void this.after(async () => {
        if (moved || r.reminders) await this.reschedule(saved);
        if (!saved.announcedAt) return this.publish(saved);
        const fresh = saved.userIds.filter((u) => !e.userIds.includes(u));
        if (saved.scope === 'people' && fresh.length)
          await this.invited(saved, await this.organizer(saved), fresh);
        if ((moved || place) && saved.nextDate)
          await this.notices.tell(
            await this.involved(saved),
            'calendar_update',
            await this.organizer(saved),
            saved,
            (when) =>
              moved ? `Now ${when}` : `New place: ${saved.location || saved.link || 'no place'}`,
          );
      });
    else this.realtime.toPlatform('platform:changed', { area: 'content' });
    return this.one(v, saved);
  }

  async cancel(ctx: TenantContext, id: string, body: unknown): Promise<WorldEvent> {
    const { reason } = parse(CancelWorldEventSchema, body ?? {});
    const v = await this.viewer(ctx);
    const e = await this.managed(v, id);
    if (e.status === 'cancelled') return this.one(v, e);
    if (reason)
      await this.safety.check(ctx, {
        surface: 'broadcast',
        texts: [reason],
        target: { type: 'submission', id },
      });
    const saved = await this.col.events.findOneAndUpdate(
      { _id: id, status: { $in: ['live', 'review'] } },
      { $set: { status: 'cancelled', note: reason, featured: false, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!saved) throw new AppError('CONFLICT', 'This event is no longer on');
    await this.syncMeeting(ctx, saved, true);
    await this.col.people.updateMany(
      { eventId: id, nextRemindAt: { $ne: null } },
      { $set: { nextRemindAt: null } },
    );
    await this.record(ctx, 'calendar.event_cancelled', saved, { reason });
    this.changed(saved);
    if (e.status === 'live') this.tellCancelled(e, reason);
    return this.one(v, saved);
  }

  private tellCancelled(e: WorldEventDoc, reason = '') {
    void this.after(async () => {
      if (!e.nextDate) return;
      await this.notices.tell(
        await this.involved(e),
        'calendar_update',
        await this.organizer(e),
        e,
        (when) => `Cancelled: ${when}${reason ? `. ${reason}` : ''}`,
      );
    });
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const v = await this.viewer(ctx);
    const e = await this.col.events.findOne({ $and: [{ _id: id }, this.visible(v)] });
    if (!e) return;
    if (!this.manages(v, e)) throw forbidden('Only the organizer can delete this event');
    const told = e.status === 'live' && e.nextDate ? await this.involved(e) : [];
    await this.col.events.deleteOne({ _id: id });
    await Promise.all([
      this.col.people.deleteMany({ eventId: id }),
      this.col.comments.deleteMany({ eventId: id }),
      this.col.reports.deleteMany({ eventId: id }),
      this.files.removeAll(id),
    ]);
    if (e.status !== 'cancelled') await this.syncMeeting(ctx, e, true);
    await this.record(ctx, 'calendar.event_deleted', e, {});
    this.changed(e);
    void this.after(async () => {
      for (const t of new Set([e.tenantId, ...told.map((x) => x.tenantId)]))
        await this.notices.close(t, id);
      await this.notices.tell(
        told,
        'calendar_update',
        await this.organizer(e),
        e,
        (when) => `Cancelled: ${when}`,
      );
    });
  }

  private record(ctx: TenantContext, action: string, e: WorldEventDoc, metadata: object) {
    // What people shared privately stays out of the organization's log: only that it happened.
    const open = e.scope !== 'people';
    return this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action,
      target: { type: 'calendar_event', id: e._id },
      metadata: { ...(open ? { title: e.title, ...metadata } : {}), audience: e.scope },
    } as Parameters<AuditService['record']>[0]);
  }

  // ── Telling people ──

  /** Work that must not keep the person waiting; it never fails their request. */
  private after(fn: () => Promise<unknown>) {
    return fn().catch((e) => this.log.warn(`global calendar: ${(e as Error).message}`));
  }

  async organizer(e: WorldEventDoc) {
    const p = (await this.persons([e.ownerId])).get(e.ownerId);
    return { userId: e.ownerId, name: p?.name ?? e.ownerName, avatarUrl: p?.avatarUrl ?? null };
  }

  /** Once, when it goes live: whoever it was published to, or a public organizer's followers. */
  publish(e: WorldEventDoc): void {
    void this.after(async () => {
      const claimed = await this.col.events.updateOne(
        { _id: e._id, announcedAt: null },
        { $set: { announcedAt: new Date() } },
      );
      if (!claimed.modifiedCount) return;
      const from = await this.organizer(e);
      if (e.scope === 'people') return this.invited(e, from, e.userIds);
      if (!e.announce) return;
      await this.notices.tell(await this.audienceOf(e), 'calendar_event', from, e, (when) =>
        e.scope === 'public' ? `New event, ${when}` : `Shared an event with you, ${when}`,
      );
    });
  }

  private async audienceOf(e: WorldEventDoc): Promise<Identity[]> {
    if (e.scope === 'public')
      return (
        await this.col.follows
          .find({ organizerId: e.ownerId }, { projection: { userId: 1, tenantId: 1 } })
          .toArray()
      ).map(({ userId, tenantId }) => ({ userId, tenantId }));
    const t = this.db.for(e.tenantId);
    const active = async (f: object) =>
      (await t.users.find({ ...f, status: 'active' }, { projection: { _id: 1 } }).toArray()).map(
        (u) => u._id,
      );
    const members = async (ids?: string[]) =>
      (
        await t.memberships
          .find(
            { role: { $ne: 'guest' }, ...(ids ? { userId: { $in: ids } } : {}) },
            { projection: { userId: 1 } },
          )
          .toArray()
      ).map((m) => m.userId);
    let ids: string[] = [];
    if (e.scope === 'organization') ids = await active({ _id: { $in: await members() } });
    else if (e.scope === 'groups') {
      const gs = await t.member_groups.find({ _id: { $in: e.groupIds } }).toArray();
      ids = await active({
        _id: { $in: await members([...new Set(gs.flatMap((g) => g.memberIds))]) },
      });
    } else if (e.scope === 'departments') {
      const users = await t.users
        .find(
          { department: { $nin: [null, ''] }, status: 'active' },
          { projection: { department: 1 } },
        )
        .toArray();
      ids = await members(
        users
          .filter((u) => u.department && e.departments.includes(lower(u.department)))
          .map((u) => u._id),
      );
    }
    return ids.map((userId) => ({ tenantId: e.tenantId, userId }));
  }

  /** Everyone who answered, saved or was asked, except those who said no. */
  private async involved(e: WorldEventDoc): Promise<Identity[]> {
    return (
      await this.col.people
        .find(
          {
            eventId: e._id,
            answer: { $ne: 'declined' },
            hidden: { $ne: true },
            $or: [
              { answer: { $in: ['going', 'interested'] } },
              { saved: true },
              { invitedBy: { $ne: null } },
            ],
          },
          { projection: { tenantId: 1, userId: 1 } },
        )
        .toArray()
    ).map(({ tenantId, userId }) => ({ tenantId, userId }));
  }

  /** The account whose My Calendar somebody uses: a personal account's work one, if linked. */
  private async homes(tenantId: string, userIds: string[]): Promise<Identity[]> {
    if (!(await this.network.isNetwork(tenantId)))
      return userIds.map((userId) => ({ tenantId, userId }));
    const rows = await (
      await this.network.scoped()
    ).network_profiles
      .find(
        { userId: { $in: userIds } },
        { projection: { userId: 1, homeTenantId: 1, homeUserId: 1 } },
      )
      .toArray();
    const by = new Map(rows.map((r) => [r.userId, r]));
    return userIds.map((userId) => {
      const p = by.get(userId);
      return p?.homeTenantId && p.homeUserId
        ? { tenantId: p.homeTenantId, userId: p.homeUserId }
        : { tenantId, userId };
    });
  }

  private async invited(
    e: WorldEventDoc,
    from: { userId: string; name: string; avatarUrl: string | null },
    userIds: string[],
  ) {
    const now = new Date();
    const fresh: Identity[] = [];
    for (const who of await this.homes(e.tenantId, userIds)) {
      const r = await this.col.people.updateOne(
        { eventId: e._id, userId: who.userId },
        {
          $setOnInsert: this.blank(e._id, who, now, from.name),
        },
        { upsert: true },
      );
      if (r.upsertedCount) fresh.push(who);
    }
    for (const w of fresh)
      this.realtime.toUser(w.tenantId, w.userId, 'calendy:changed', {
        scope: 'world',
        eventId: e._id,
      });
    await this.notices.tell(fresh, 'calendar_invite', from, e, (when) => `Invited you, ${when}`);
  }

  private blank(
    eventId: string,
    who: Identity,
    now: Date,
    invitedBy: string | null = null,
  ): WorldEventPersonDoc {
    return {
      _id: newId(),
      tenantId: who.tenantId,
      eventId,
      userId: who.userId,
      answer: null,
      saved: false,
      reaction: null,
      reminders: null,
      hidden: false,
      invitedBy,
      nextRemindAt: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  /** Every open calendar it is on refreshes; for public events apps spread that over seconds. */
  changed(e: WorldEventDoc, before?: WorldEventDoc) {
    const msg = { scope: 'world' as const, eventId: e._id };
    const scopes = new Set([e.scope, ...(before ? [before.scope] : [])]);
    if (scopes.has('public') && e.status !== 'review') {
      this.homeCache = null;
      this.realtime.toEveryone('calendy:changed', msg);
      return;
    }
    if (scopes.has('organization') || scopes.has('groups') || scopes.has('departments'))
      this.realtime.toTenant(e.tenantId, 'calendy:changed', msg);
    void this.after(async () => {
      const who = [
        { tenantId: e.tenantId, userId: e.ownerId },
        ...(await this.homes(e.tenantId, [...new Set([...e.userIds, ...(before?.userIds ?? [])])])),
      ];
      for (const w of who) this.realtime.toUser(w.tenantId, w.userId, 'calendy:changed', msg);
    });
  }

  // ── What I do with it ──

  remindAt(
    e: WorldEventDoc,
    p: Pick<WorldEventPersonDoc, 'answer' | 'saved' | 'reminders' | 'hidden' | 'userId'>,
    zone: string,
    after: Date,
  ) {
    const wants =
      !p.hidden &&
      p.answer !== 'declined' &&
      (p.answer || p.saved || p.reminders?.length || p.userId === e.ownerId);
    if (!wants || e.status !== 'live') return null;
    // An all-day event begins with the person's own day; other times are the same everywhere.
    return nextCalendyReminder(
      {
        ...e,
        reminders: p.reminders ?? e.reminders,
        timeZone: e.allDay ? zone : e.timeZone,
      },
      after,
    );
  }

  /** Changes my row and answers with how it was before. */
  private async touch(
    e: WorldEventDoc,
    who: Identity,
    set: Partial<WorldEventPersonDoc>,
    now: Date,
  ): Promise<WorldEventPersonDoc | null> {
    const zone = (await this.notices.zones([who.userId])).get(who.userId) ?? e.timeZone;
    for (let tries = 0; ; tries++) {
      const was = await this.col.people.findOne({ eventId: e._id, userId: who.userId });
      const next = { ...(was ?? this.blank(e._id, who, now)), ...set, updatedAt: now };
      next.nextRemindAt = this.remindAt(e, next, zone, now)?.at ?? null;
      if (!was) {
        try {
          await this.col.people.insertOne(next);
          return null;
        } catch (err) {
          if ((err as { code?: number }).code !== 11000 || tries > 3) throw err;
          continue;
        }
      }
      const { _id, ...rest } = next;
      const done = await this.col.people.updateOne(
        { _id, answer: was.answer, reaction: was.reaction, rating: was.rating ?? null },
        { $set: rest },
      );
      if (done.matchedCount) return was;
      if (tries > 3) throw new AppError('CONFLICT', 'Try again');
    }
  }

  /** Only people who said they would be there, once it has begun. */
  private canRate(e: WorldEventDoc, p: WorldEventPersonDoc | undefined | null): boolean {
    return e.status === 'live' && p?.answer === 'going' && e.firstAt.getTime() <= Date.now();
  }

  async setMine(ctx: TenantContext, id: string, body: unknown): Promise<WorldEvent> {
    const r = parse(WorldMineSchema, body);
    const v = await this.viewer(ctx);
    const e = await this.seen(v, id);
    const now = new Date();
    if (r.reaction && !e.options.reactions)
      throw forbidden('The organizer turned reactions off for this event');
    if ((r.answer === 'going' || r.answer === 'interested') && e.status !== 'live')
      throw new AppError('CONFLICT', 'This event is no longer on');
    if (r.rating) {
      const mine = await this.col.people.findOne({ eventId: id, userId: v.me.userId });
      if (!this.canRate(e, mine))
        throw forbidden('You can say how it was once it has started, if you said you would go');
    }
    let reserved = false;
    if (r.answer === 'going') {
      const was = await this.col.people.findOne({ eventId: id, userId: v.me.userId });
      if (was?.answer !== 'going') {
        if (!e.nextDate) throw new AppError('CONFLICT', 'This event is over');
        const { closesOn, capacity } = e.registration;
        if (closesOn && calendyDate(now, e.timeZone) > closesOn)
          throw new AppError('CONFLICT', 'Registration is closed');
        // The seat is taken in one step, so two people can't both get the last one.
        const seat = await this.col.events.updateOne(
          { _id: id, ...(capacity ? { 'counts.going': { $lt: capacity } } : {}) },
          { $inc: { 'counts.going': 1, score: 3 } },
        );
        if (!seat.modifiedCount) throw new AppError('CONFLICT', 'This event is full');
        reserved = true;
      }
    }
    let was: WorldEventPersonDoc | null;
    try {
      was = await this.touch(e, v.me, r, now);
    } catch (err) {
      if (reserved)
        await this.col.events.updateOne({ _id: id }, { $inc: { 'counts.going': -1, score: -3 } });
      throw err;
    }
    const inc: Record<string, number> = {};
    const add = (k: string, n: number, points: number) => {
      inc[k] = (inc[k] ?? 0) + n;
      inc.score = (inc.score ?? 0) + n * points;
    };
    if (r.answer !== undefined && r.answer !== (was?.answer ?? null)) {
      if (was?.answer === 'going') add('counts.going', -1, 3);
      if (was?.answer === 'interested') add('counts.interested', -1, 2);
      if (r.answer === 'going' && !reserved) add('counts.going', 1, 3);
      if (r.answer === 'interested') add('counts.interested', 1, 2);
    } else if (reserved) add('counts.going', -1, 3);
    const rated = was?.rating ?? null;
    if (r.rating !== undefined && r.rating !== rated) {
      inc['ratings.sum'] = (r.rating ?? 0) - (rated ?? 0);
      inc['ratings.people'] = Number(!!r.rating) - Number(!!rated);
    }
    if (r.reaction !== undefined && r.reaction !== (was?.reaction ?? null)) {
      if (was?.reaction) add(`counts.reactions.${was.reaction}`, -1, 1);
      if (r.reaction) add(`counts.reactions.${r.reaction}`, 1, 1);
    }
    const saved =
      (await this.col.events.findOneAndUpdate(
        { _id: id },
        Object.keys(inc).length ? { $inc: inc } : { $set: { status: e.status } },
        { returnDocument: 'after' },
      )) ?? e;
    if (r.answer !== undefined) {
      await this.notices.close(v.me.tenantId, id, v.me.userId);
      if (r.answer && r.answer !== was?.answer) this.tellAnswer(v, saved, r.answer, !was?.answer);
    }
    const msg = { scope: 'world' as const, eventId: id };
    for (const w of [v.me, { tenantId: ctx.tenantId, userId: ctx.userId }])
      this.realtime.toUser(w.tenantId, w.userId, 'calendy:changed', msg);
    if (!v.ids.includes(e.ownerId))
      this.realtime.toUser(e.tenantId, e.ownerId, 'calendy:changed', msg);
    return this.one(v, saved);
  }

  private tellAnswer(v: WorldViewer, e: WorldEventDoc, answer: string, first: boolean) {
    if (v.ids.includes(e.ownerId)) return;
    void this.after(async () => {
      const busy = e.counts.going + e.counts.interested > BUSY;
      if (busy && (!first || !(await this.now(`answers:${e._id}`)))) return;
      const total = e.counts.going;
      await this.tellOrganizer(
        v,
        e,
        busy
          ? `${total} people are going`
          : answer === 'going'
            ? 'Is going'
            : answer === 'interested'
              ? 'Is interested'
              : 'Can’t come',
      );
    });
  }

  /** Not more than once in ten minutes for this key. */
  private now(key: string): Promise<boolean> {
    return this.rateLimit.consume('calendar_notice', key).then(
      () => true,
      () => false,
    );
  }

  private async tellOrganizer(v: WorldViewer, e: WorldEventDoc, text: string) {
    const p = (await this.persons([v.me.userId])).get(v.me.userId);
    await this.notices.tell(
      [{ tenantId: e.tenantId, userId: e.ownerId }],
      'calendar_update',
      { userId: v.me.userId, name: p?.name ?? 'Someone', avatarUrl: p?.avatarUrl ?? null },
      e,
      () => text,
    );
  }

  /** After a change of time: everyone's own reminder moves with it. */
  async reschedule(e: WorldEventDoc) {
    const now = new Date();
    let batch: WorldEventPersonDoc[] = [];
    const flush = async () => {
      if (!batch.length) return;
      const zones = await this.notices.zones(batch.map((p) => p.userId));
      await this.col.people.bulkWrite(
        batch.map((p) => ({
          updateOne: {
            filter: { _id: p._id },
            update: {
              $set: {
                nextRemindAt:
                  this.remindAt(e, p, zones.get(p.userId) ?? e.timeZone, now)?.at ?? null,
              },
            },
          },
        })),
        { ordered: false },
      );
      batch = [];
    };
    for await (const p of this.col.people.find({ eventId: e._id })) {
      batch.push(p);
      if (batch.length >= 500) await flush();
    }
    await flush();
  }

  async participants(
    ctx: TenantContext,
    id: string,
    q: { answer?: unknown; cursor?: unknown },
  ): Promise<WorldPage<WorldParticipant>> {
    const v = await this.viewer(ctx);
    const e = await this.seen(v, id);
    const manager = this.manages(v, e);
    if (!manager && !e.options.participants)
      throw forbidden('Only the organizer can see who is coming');
    // Who said no is between them and the organizer.
    const wanted: WorldAnswer[] =
      q.answer === 'going' || q.answer === 'interested' ? [q.answer] : [];
    const answers: WorldAnswer[] = wanted.length
      ? wanted
      : manager && q.answer === 'declined'
        ? ['declined']
        : ['going', 'interested'];
    const skip = Math.max(0, Math.min(100_000, Number(q.cursor) || 0));
    const rows = await this.col.people
      .find({
        eventId: id,
        answer: { $in: answers },
        ...(v.blocked.length ? { userId: { $nin: v.blocked } } : {}),
      })
      .sort({ updatedAt: 1, _id: 1 })
      .skip(skip)
      .limit(51)
      .toArray();
    const who = await this.persons(rows.map((r) => r.userId));
    return {
      items: rows.slice(0, 50).flatMap((r) => {
        const p = who.get(r.userId);
        return p ? [{ ...p, answer: r.answer! }] : [];
      }),
      next: rows.length > 50 ? String(skip + 50) : null,
    };
  }

  async invite(ctx: TenantContext, id: string, body: unknown): Promise<{ invited: number }> {
    const { userIds } = parse(WorldInviteSchema, body);
    const v = await this.viewer(ctx);
    const e = await this.seen(v, id);
    const manager = this.manages(v, e);
    if (e.status !== 'live') throw new AppError('CONFLICT', 'This event is not on');
    if (!manager && !e.options.sharing)
      throw forbidden('Only the organizer can invite people to this event');
    // Somebody else's invitation never opens an event to a person it wasn't published to.
    const open = e.scope === 'public' || (e.scope === 'organization' && v.member);
    if (!manager && !open) throw forbidden('Only the organizer can invite people to this event');
    await this.rateLimit.consume('calendar_publish', `invite:${ctx.userId}`);
    const ids = await this.calendy.invitable(ctx, [...new Set(userIds)], []);
    if (!open) {
      if (e.tenantId !== ctx.tenantId)
        throw forbidden('Open the event in the account it was made with');
      const all = [...new Set([...e.userIds, ...ids])];
      if (all.length > WORLD_MAX_INVITED)
        throw new AppError(
          'VALIDATION_FAILED',
          `Up to ${WORLD_MAX_INVITED} people can be invited by name. Publish it to a team instead.`,
        );
      await this.col.events.updateOne({ _id: id }, { $addToSet: { userIds: { $each: ids } } });
    }
    const p = (await this.persons([ctx.userId])).get(ctx.userId);
    const homes = await this.homes(ctx.tenantId, ids);
    const from = {
      userId: ctx.userId,
      name: p?.name ?? 'Someone',
      avatarUrl: p?.avatarUrl ?? null,
    };
    const now = new Date();
    const fresh: Identity[] = [];
    for (const w of homes) {
      const had = await this.col.people.findOne({ eventId: id, userId: w.userId });
      if (had?.invitedBy || had?.answer) continue;
      if (had)
        await this.col.people.updateOne({ _id: had._id }, { $set: { invitedBy: from.name } });
      else
        await this.col.people.updateOne(
          { eventId: id, userId: w.userId },
          { $setOnInsert: this.blank(id, w, now, from.name) },
          { upsert: true },
        );
      fresh.push(w);
      this.realtime.toUser(w.tenantId, w.userId, 'calendy:changed', {
        scope: 'world',
        eventId: id,
      });
    }
    void this.after(() =>
      this.notices.tell(fresh, 'calendar_invite', from, e, (when) => `Invited you, ${when}`),
    );
    return { invited: fresh.length };
  }

  // ── Comments ──

  private async commentsOpen(e: WorldEventDoc): Promise<boolean> {
    return (
      e.options.comments && (e.scope !== 'public' || (await this.policy.platform()).publicComments)
    );
  }

  async comments(
    ctx: TenantContext,
    id: string,
    cursor?: unknown,
  ): Promise<WorldPage<WorldComment>> {
    const v = await this.viewer(ctx);
    const e = await this.seen(v, id);
    if (!(await this.commentsOpen(e))) return { items: [], next: null };
    const before = typeof cursor === 'string' ? new Date(cursor) : null;
    const rows = await this.col.comments
      .find({
        eventId: id,
        ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { $lt: before } } : {}),
        ...(v.blocked.length ? { userId: { $nin: v.blocked } } : {}),
      })
      .sort({ createdAt: -1 })
      .limit(31)
      .toArray();
    const who = await this.persons(rows.map((r) => r.userId));
    const manager = this.manages(v, e);
    const page = rows.slice(0, 30);
    return {
      items: page.map((c) => {
        const mine = v.ids.includes(c.userId);
        return {
          commentId: c._id,
          author: who.get(c.userId) ?? {
            userId: c.userId,
            name: 'Someone',
            avatarUrl: null,
            organization: null,
          },
          text: c.text,
          mine,
          canDelete: mine || manager,
          createdAt: c.createdAt.toISOString(),
        };
      }),
      next: rows.length > 30 ? page[29]!.createdAt.toISOString() : null,
    };
  }

  async comment(ctx: TenantContext, id: string, body: unknown): Promise<WorldComment> {
    const { commentId, text } = parse(WorldCommentSchema, body);
    const v = await this.viewer(ctx);
    const e = await this.seen(v, id);
    if (!(await this.commentsOpen(e))) throw forbidden('Comments are off for this event');
    await this.rateLimit.consume('calendar_comment', ctx.userId);
    await this.safety.check(ctx, {
      surface: 'comment',
      texts: [text],
      target: { type: 'submission', id: commentId },
    });
    const doc = {
      _id: commentId,
      tenantId: v.me.tenantId,
      eventId: id,
      userId: v.me.userId,
      text,
      createdAt: new Date(),
    };
    try {
      await this.col.comments.insertOne(doc);
      await this.col.events.updateOne({ _id: id }, { $inc: { 'counts.comments': 1, score: 2 } });
      this.touched(e);
      if (!v.ids.includes(e.ownerId))
        void this.after(async () => {
          if (e.counts.comments > BUSY && !(await this.now(`comments:${id}`))) return;
          await this.tellOrganizer(v, e, `Commented: ${text}`);
        });
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      const had = await this.col.comments.findOne({ _id: commentId, userId: v.me.userId });
      if (!had) throw new AppError('CONFLICT', 'Try sending it again');
    }
    const author = (await this.persons([v.me.userId])).get(v.me.userId);
    return {
      commentId,
      author: author ?? { userId: v.me.userId, name: 'You', avatarUrl: null, organization: null },
      text,
      mine: true,
      canDelete: true,
      createdAt: doc.createdAt.toISOString(),
    };
  }

  async removeComment(ctx: TenantContext, id: string, commentId: string): Promise<void> {
    const v = await this.viewer(ctx);
    const e = await this.seen(v, id);
    const c = await this.col.comments.findOne({ _id: commentId, eventId: id });
    if (!c) return;
    const mine = v.ids.includes(c.userId);
    if (!mine && !this.manages(v, e)) throw forbidden('You can delete only your own comments');
    const gone = await this.col.comments.deleteOne({ _id: commentId });
    if (gone.deletedCount)
      await this.col.events.updateOne({ _id: id }, { $inc: { 'counts.comments': -1, score: -2 } });
    if (!mine) await this.record(ctx, 'calendar.comment_removed', e, { author: c.userId });
    this.touched(e);
  }

  /** Numbers moved. Public events aren't worth waking everybody for: open pages ask again. */
  private touched(e: WorldEventDoc) {
    if (e.scope === 'public')
      this.realtime.toUser(e.tenantId, e.ownerId, 'calendy:changed', {
        scope: 'world',
        eventId: e._id,
      });
    else this.changed(e);
  }

  // ── Following and reporting ──

  async follow(ctx: TenantContext, organizerId: string, on: boolean): Promise<void> {
    const v = await this.viewer(ctx);
    if (!on) {
      await this.col.follows.deleteMany({ userId: { $in: v.ids }, organizerId });
    } else {
      if (v.ids.includes(organizerId))
        throw new AppError('VALIDATION_FAILED', 'You can’t follow yourself');
      if (v.blocked.includes(organizerId) || !(await this.persons([organizerId])).size)
        throw notFound('Organizer');
      // Only organizers you can see: someone who published something to you.
      const known = await this.col.events.findOne(
        { $and: [{ ownerId: organizerId }, this.visible(v)] },
        { projection: { _id: 1 } },
      );
      if (!known) throw notFound('Organizer');
      await this.col.follows.updateOne(
        { userId: v.me.userId, organizerId },
        { $setOnInsert: { _id: newId(), tenantId: v.me.tenantId, createdAt: new Date() } },
        { upsert: true },
      );
    }
    this.realtime.toUser(v.me.tenantId, v.me.userId, 'calendy:changed', { scope: 'world' });
  }

  async report(ctx: TenantContext, id: string, body: unknown): Promise<void> {
    const { reason } = parse(WorldReportSchema, body);
    const v = await this.viewer(ctx);
    const e = await this.seen(v, id);
    if (e.scope !== 'public')
      throw new AppError(
        'VALIDATION_FAILED',
        'Only public events are reported to SampConnect. Tell your admin about this one.',
      );
    await this.rateLimit.consume('calendar_comment', `report:${ctx.userId}`);
    const now = new Date();
    await this.col.reports.updateOne(
      { eventId: id, userId: v.me.userId },
      {
        $set: { reason, openAt: now },
        $setOnInsert: { _id: newId(), tenantId: v.me.tenantId, createdAt: now },
      },
      { upsert: true },
    );
    this.realtime.toPlatform('platform:changed', { area: 'content' });
  }

  // ── Files ──

  /** A document opens for whoever can open the event it is on. */
  async file(ctx: TenantContext, fileId: string): Promise<CalendarFileDoc> {
    const f = await this.files.find(fileId);
    if (!f.eventId) {
      if (f.userId !== ctx.userId) throw notFound('File');
      return f;
    }
    if (f.tenantId === ctx.tenantId && (await this.calendy.canOpen(ctx, f.eventId))) return f;
    const v = await this.viewer(ctx);
    const e = await this.col.events.findOne(
      { $and: [{ _id: f.eventId }, this.visible(v)] },
      { projection: { _id: 1 } },
    );
    if (!e) throw notFound('File');
    return f;
  }
}
