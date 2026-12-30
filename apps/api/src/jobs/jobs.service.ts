import { Injectable, Logger } from '@nestjs/common';
import type { Filter, Sort } from 'mongodb';
import type { z } from 'zod';
import {
  DEFAULT_JOB_SETTINGS,
  JOB_CATEGORIES,
  JOB_EXPERIENCE,
  JOB_MAX_DAYS,
  JOB_PAY_RANGE,
  JOB_TYPES,
  JobAdminQuerySchema,
  JobCompanyAdminQuerySchema,
  JobOptionsQuerySchema,
  JobQuerySchema,
  JobRemovalSchema,
  JobSettingsSchema,
  JobStateSchema,
  JobWishesSchema,
  JOB_SHARES_PER_DAY,
  ShareJobSchema,
  OnSchema,
  SENSITIVE_GROUPS,
  SaveJobSchema,
  UpdateJobSettingsSchema,
  WORK_MODES,
  countryByCode,
  jobMarks,
  jobTextPlain,
  readSearch,
  singular,
  withoutContact,
  yearlyPay,
  type Job,
  type JobAdminPage,
  type JobBrand,
  type JobCard,
  type JobCategory,
  type JobCompany,
  type JobCompanyAdminPage,
  type JobHome,
  type JobPage,
  type JobReason,
  type JobSettings,
  type JobSetup,
  type JobState,
  type JobType,
  type JobValues,
  type JobWishes,
  type JobWishesState,
  type NetworkPerson,
  type NotificationKind,
  type PeopleOption,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  JobCommentDoc,
  JobCompanyDoc,
  JobDoc,
  NetworkProfileDoc,
} from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { STRANGER, plainWords } from '../network/discovery-index.js';
import { NetworkSettingsService } from '../network/network-settings.service.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { brandOf } from './job-brand.js';

const DAY = 86_400_000;
const SETTINGS_TTL_MS = 10_000;
/** So many people at most hear of one job. */
const ALERT_MOST = 300;
/** What the start page and the suggestions choose from: the newest open jobs. */
const POOL = 400;
export const isId = (v: string) => /^[a-f0-9]{24}$/.test(v);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The end of a day everywhere on earth, so nobody is cut off early. */
const endOf = (day: string) => new Date(Date.parse(`${day}T23:59:59.999Z`) + 12 * 3_600_000);
export const stateOf = (j: JobDoc, now = new Date()): JobState =>
  j.removedAt
    ? 'removed'
    : j.archivedAt
      ? 'archived'
      : j.closedAt
        ? 'closed'
        : j.closesAt <= now
          ? 'expired'
          : j.heldAt
            ? 'review'
            : j.pausedAt
              ? 'paused'
              : 'open';
export const OPEN = () => ({
  removedAt: null,
  archivedAt: null,
  closedAt: null,
  heldAt: null,
  pausedAt: null,
  closesAt: { $gt: new Date() },
});
export const low = (v: string) => v.trim().toLowerCase();
const stems = (texts: string[]) => [
  ...new Set(
    texts
      .flatMap(plainWords)
      .map(singular)
      .filter((w) => w.length > 2),
  ),
];

/** What the search finds a job by. A company that wants no name on the job is not found by it. */
export function searchWords(
  j: Pick<
    JobDoc,
    | 'title'
    | 'companyName'
    | 'showCompany'
    | 'skills'
    | 'skillsWanted'
    | 'jobFunction'
    | 'category'
    | 'companyIndustry'
    | 'state'
    | 'city'
    | 'area'
    | 'places'
    | 'country'
    | 'type'
    | 'mode'
    | 'fresher'
  >,
): string[] {
  const words = [
    j.title,
    ...(j.showCompany ? [j.companyName, j.companyIndustry] : []),
    ...j.skills,
    ...j.skillsWanted,
    j.jobFunction,
    JOB_CATEGORIES[j.category],
    j.state,
    j.city,
    j.area,
    ...j.places,
    countryByCode(j.country)?.name ?? '',
    JOB_TYPES[j.type],
    WORK_MODES[j.mode],
    j.fresher ? 'fresher entry level' : '',
  ].flatMap(plainWords);
  return [...new Set(words)].slice(0, 140);
}
const VALUES = Object.keys(SaveJobSchema.shape).filter(
  (k) => k !== 'clientActionId' && k !== 'draftId',
) as (keyof JobValues)[];
/** As it was written in the form. */
const valuesOf = (j: JobDoc) =>
  Object.fromEntries(VALUES.map((k) => [k, j[k]])) as unknown as JobValues;

/** What a badge says somebody looks for, and the kinds of job that fit it. */
const LOOKS_FOR: Record<string, JobType[]> = {
  open_to_work: ['full_time', 'part_time', 'contract', 'temporary'],
  full_time: ['full_time'],
  part_time: ['part_time', 'temporary'],
  freelance: ['freelance', 'contract'],
  internship: ['internship'],
};

/**
 * Jobs (docs/jobs.md): post one, look through them, and what MADP decides. Applications, comments and
 * companies have their own services beside this one. Everything is checked here, for SampConnect's own app and for the panels alike; MADP holds the switches.
 */
@Injectable()
export class JobsService {
  private readonly log = new Logger(JobsService.name);
  private cached: { at: number; value: JobSettings } | null = null;

  constructor(
    private readonly network: NetworkService,
    private readonly console: NetworkSettingsService,
    private readonly notifications: NotificationsService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  // ─── what MADP decides ──────────────────────────────────────────────────────

  async settings(): Promise<JobSettings> {
    if (this.cached && Date.now() - this.cached.at < SETTINGS_TTL_MS) return this.cached.value;
    const net = await this.network.net();
    const doc = await net.job_settings.findOne({});
    const value = JobSettingsSchema.parse({ ...DEFAULT_JOB_SETTINGS, ...(doc?.settings ?? {}) });
    this.cached = { at: Date.now(), value };
    return value;
  }
  async saveSettings(body: unknown, by: string): Promise<JobSettings> {
    const patch = parse(UpdateJobSettingsSchema, body);
    const net = await this.network.net();
    const settings = { ...(await this.settings()), ...patch };
    await net.job_settings.updateOne({}, { $set: { settings } }, { upsert: true });
    this.cached = null;
    await this.record('jobs.settings_updated', 'settings', { by, ...patch });
    return this.settings();
  }
  private async record(action: string, id: string, metadata: Record<string, unknown>) {
    const { tenantId } = await this.network.ids();
    await this.audit.record({
      tenantId,
      actorId: null,
      action,
      target: { type: 'job', id },
      metadata,
    });
  }

  /** The section is on for this person; the panels' own switch is checked at the door. */
  async open(ctx: TenantContext): Promise<{ net: ScopedDb; s: JobSettings }> {
    const [net, s] = await Promise.all([
      this.network.assertNetwork(ctx),
      this.settings(),
      this.console.assertPart(ctx.userId, 'discovery'),
    ]);
    if (!s.enabled) throw forbidden('Jobs are switched off');
    return { net, s };
  }

  async setup(ctx: TenantContext): Promise<JobSetup> {
    await this.network.assertNetwork(ctx);
    const s = await this.settings();
    const on = await this.console.assertPart(ctx.userId, 'discovery').then(
      () => true,
      () => false,
    );
    const { enabled, posting, discovery, applications, comments, questions } = s;
    const { offCategories, offTypes, offExperience, offCurrencies } = s;
    return {
      enabled: enabled && on,
      posting,
      discovery,
      applications,
      comments,
      questions,
      offCategories,
      offTypes,
      offExperience,
      offCurrencies,
    };
  }

  // ─── finding ────────────────────────────────────────────────────────────────

  private async browse(ctx: TenantContext) {
    const x = await this.open(ctx);
    if (!x.s.discovery) throw forbidden('Looking through jobs is switched off');
    return x;
  }

  async list(ctx: TenantContext, query: unknown): Promise<JobPage> {
    const q = parse(JobQuerySchema, query);
    const { net } = await this.browse(ctx);
    await this.rateLimit.consume('network_typeahead', ctx.userId);
    const hidden = await this.network.hiddenFor(ctx.userId);
    const words = this.wordsOf(q.q);
    const base: Filter<JobDoc>[] = [
      OPEN(),
      ...(hidden.size ? [{ creatorId: { $nin: [...hidden] } }] : []),
      ...(q.by ? [{ creatorId: q.by }] : []),
      ...words,
      ...(q.countries.length ? [{ country: { $in: q.countries } }] : []),
      ...(q.states.length ? [{ stateKey: { $in: q.states.map(low) } }] : []),
      ...(q.cities.length ? [{ cityKey: { $in: q.cities.map(low) } }] : []),
      ...(q.types.length ? [{ type: { $in: q.types } }] : []),
      ...(q.modes.length ? [{ mode: { $in: q.modes } }] : []),
      ...(q.categories.length ? [{ category: { $in: q.categories } }] : []),
      ...(q.levels.length ? [{ level: { $in: q.levels } }] : []),
      ...(q.education.length ? [{ education: { $in: [...q.education, 'any' as const] } }] : []),
      ...(q.industries.length
        ? [{ companyIndustry: { $in: q.industries }, showCompany: true }]
        : []),
      ...(q.companies.length ? [{ companyName: { $in: q.companies }, showCompany: true }] : []),
      ...(q.company ? [{ companyId: q.company, showCompany: true }] : []),
      ...(q.functions.length ? [{ functionKey: { $in: q.functions.map(low) } }] : []),
      ...(q.skills.length ? [{ skillKeys: { $in: q.skills.map(low) } }] : []),
      ...(q.experience.length ? [{ $or: q.experience.map(this.yearsOf) }] : []),
      ...this.payOf(q),
      ...(q.days ? [{ createdAt: { $gt: new Date(Date.now() - q.days * DAY) } }] : []),
      ...(q.fresher ? [{ fresher: true }] : []),
      ...(q.immediate ? [{ immediate: true }] : []),
      ...(q.urgent ? [{ urgent: true }] : []),
      ...(q.easy ? [{ direct: true }] : []),
      ...(q.featured ? [{ featuredAt: { $ne: null } }] : []),
      ...(q.verified
        ? [
            {
              showCompany: true,
              companyId: {
                $in: await net.job_companies.distinct('_id', { verifiedAt: { $ne: null } }),
              },
            } as Filter<JobDoc>,
          ]
        : []),
      ...(q.saved
        ? [
            {
              _id: {
                $in: await net.job_marks.distinct('jobId', {
                  userId: ctx.userId,
                  savedAt: { $ne: null },
                }),
              },
            } as Filter<JobDoc>,
          ]
        : []),
    ];
    const sort: Sort =
      q.sort === 'deadline'
        ? { closesAt: 1, _id: 1 }
        : q.sort === 'pay'
          ? { payMax: -1, _id: -1 }
          : { createdAt: -1, _id: -1 };
    const at = q.cursor ? Number(/^(\d{1,5})$/.exec(q.cursor)?.[1] ?? NaN) : 0;
    if (Number.isNaN(at))
      throw new AppError('VALIDATION_FAILED', 'Start again from the first page');
    const where = { $and: base } as Filter<JobDoc>;
    const [rows, total] = await Promise.all([
      net.jobs.find(where, { sort, skip: at, limit: q.limit + 1 }).toArray(),
      at ? null : net.jobs.countDocuments(where),
    ]);
    let page = rows.slice(0, q.limit);
    // On the first page a job whose title says it stands before one that only mentions it.
    if (q.sort === 'best' && !at && q.q) {
      const said = plainWords(q.q).map(singular);
      const score = (j: JobDoc) =>
        said.filter((w) => plainWords(j.title).some((x) => x.startsWith(w))).length;
      page = page
        .map((j, i) => ({ j, i, s: score(j) }))
        .sort((a, b) => b.s - a.s || a.i - b.i)
        .map((x) => x.j);
    }
    return {
      items: await this.cards(net, ctx.userId, page),
      total,
      next: rows.length > q.limit ? String(at + q.limit) : null,
    };
  }

  private yearsOf = (k: keyof typeof JOB_EXPERIENCE): Filter<JobDoc> => {
    if (k === 'fresher') return { fresher: true };
    const { from, to } = JOB_EXPERIENCE[k];
    return {
      ...(to === null ? {} : { expMin: { $lt: to } }),
      $or: [{ expMax: null }, { expMax: { $gt: from } }, { expMin: from }],
    };
  };
  /** By the pay of a year, only between jobs in the same money. A pay that is not told stays untold. */
  private payOf(q: z.output<typeof JobQuerySchema>): Filter<JobDoc>[] {
    const between = (lo: number, hi: number | null) => ({
      'salary.currency': q.currency,
      payMax: { $gte: lo },
      ...(hi === null ? { payMin: { $ne: null } } : { payMin: { $ne: null, $lt: hi } }),
    });
    const any: Filter<JobDoc>[] = q.pay.map((k) =>
      k === 'unpaid'
        ? { unpaid: true }
        : k === 'hidden'
          ? { payMin: null, unpaid: false }
          : (between(...JOB_PAY_RANGE[k]) as Filter<JobDoc>),
    );
    if (q.payMin !== undefined || q.payMax !== undefined)
      any.push(between(q.payMin ?? 0, q.payMax ? q.payMax + 1 : null) as Filter<JobDoc>);
    return any.length ? [{ $or: any }] : [];
  }

  /** "remote designer jobs in india": every part has to be found in the job. */
  private wordsOf(text: string): Filter<JobDoc>[] {
    return readSearch(text).terms.flatMap((t): Filter<JobDoc>[] => {
      // Every job is somebody hiring.
      if (t.status === 'hiring' || t.status === 'open_to_work') return [];
      const words = t.words
        .flatMap(plainWords)
        .map(singular)
        .map((w): Filter<JobDoc> => ({ words: new RegExp(`^${escapeRe(w)}`) }));
      if (!words.length) return t.country ? [{ country: t.country }] : [];
      return [t.country ? { $or: [{ country: t.country }, { $and: words }] } : { $and: words }];
    });
  }

  async options(ctx: TenantContext, query: unknown): Promise<PeopleOption[]> {
    const q = parse(JobOptionsQuerySchema, query);
    const { net } = await this.browse(ctx);
    const hidden = await this.network.hiddenFor(ctx.userId);
    const [key, label] = (
      {
        countries: ['country', 'country'],
        states: ['stateKey', 'state'],
        cities: ['cityKey', 'city'],
        companies: ['companyName', 'companyName'],
        industries: ['companyIndustry', 'companyIndustry'],
        functions: ['functionKey', 'jobFunction'],
        skills: ['skillKeys', 'skillKeys'],
      } as const
    )[q.field];
    const rows = await net.jobs
      .aggregate<{ _id: string; label: string; n: number }>([
        {
          $match: {
            ...OPEN(),
            creatorId: { $nin: [...hidden] },
            ...(q.field === 'companies' || q.field === 'industries' ? { showCompany: true } : {}),
            ...(q.countries.length ? { country: { $in: q.countries } } : {}),
            ...(q.field === 'cities' && q.states.length
              ? { stateKey: { $in: q.states.map(low) } }
              : {}),
          },
        },
        ...(q.field === 'skills' ? [{ $unwind: '$skillKeys' }] : []),
        { $group: { _id: `$${key}`, label: { $first: `$${label}` }, n: { $sum: 1 } } },
        { $sort: { n: -1, _id: 1 } },
        { $limit: 300 },
      ])
      .toArray();
    return rows
      .filter((r) => r._id)
      .map((r) => ({
        value: r._id,
        label: q.field === 'countries' ? (countryByCode(r._id)?.name ?? r._id) : r.label,
        count: r.n,
      }));
  }

  /** How many jobs these people have open right now ("View jobs" on their card). */
  async openOf(userIds: string[]): Promise<Map<string, number>> {
    if (!userIds.length || !(await this.settings()).enabled) return new Map();
    const net = await this.network.net();
    const rows = await net.jobs
      .aggregate<{ _id: string; n: number }>([
        { $match: { creatorId: { $in: userIds }, ...OPEN() } },
        { $group: { _id: '$creatorId', n: { $sum: 1 } } },
      ])
      .toArray();
    return new Map(rows.map((r) => [r._id, r.n]));
  }

  // ─── the start page and what is suggested ───────────────────────────────────

  private async wishesOf(net: ScopedDb, userId: string): Promise<JobWishes> {
    const w = await net.job_wishes.findOne({ userId });
    return JobWishesSchema.parse(w?.wishes ?? {});
  }
  /** What the person's own profile says about their work, for themselves only. */
  private async about(net: ScopedDb, userId: string) {
    const [p, wishes] = await Promise.all([
      net.network_profiles.findOne({ userId }),
      this.wishesOf(net, userId),
    ]);
    const x = p?.discovery;
    const words = [
      ...new Set(
        [
          x?.title,
          ...(x?.attributes ?? [])
            // What somebody lives with is never a reason for a job.
            .filter((a) => !SENSITIVE_GROUPS.includes(a.group))
            .map((a) => a.label),
        ]
          .filter((v): v is string => !!v)
          .map((v) => v.trim()),
      ),
    ];
    return {
      words,
      skills: x?.skills ?? [],
      wishes,
      country: wishes.country || x?.country || '',
      city: wishes.city || x?.city || '',
      looksFor: (x?.badge?.meanings ?? []).flatMap((m) => LOOKS_FOR[m] ?? []),
    };
  }
  async wishes(ctx: TenantContext): Promise<JobWishesState> {
    const { net } = await this.open(ctx);
    const a = await this.about(net, ctx.userId);
    return {
      wishes: a.wishes,
      profile: {
        words: [...new Set([...a.words, ...a.skills])],
        place: [a.city, countryByCode(a.country)?.name].filter(Boolean).join(', '),
      },
    };
  }
  async saveWishes(ctx: TenantContext, input: unknown): Promise<JobWishesState> {
    const { net } = await this.open(ctx);
    const wishes = parse(JobWishesSchema, input);
    await net.job_wishes.updateOne({ userId: ctx.userId }, { $set: { wishes } }, { upsert: true });
    return this.wishes(ctx);
  }
  /** Plain counting, so it can be said why a job is there. */
  private scorer(a: Awaited<ReturnType<JobsService['about']>>) {
    const skills = new Set(stems([...a.wishes.skills, ...a.skills]));
    const work = new Set(stems(a.words));
    return (j: JobDoc): { n: number; why: JobReason[] } => {
      const why: JobReason[] = [];
      let n = 0;
      const fit = [...j.skills, ...j.skillsWanted].filter((x) =>
        stems([x]).some((w) => skills.has(w) || work.has(w)),
      );
      if (fit.length) {
        n += 3 * Math.min(3, fit.length);
        why.push({ kind: 'skills', words: fit.slice(0, 3) });
      }
      const title = stems([j.title, j.jobFunction]).filter((w) => work.has(w) || skills.has(w));
      if (title.length) {
        n += 4;
        why.push({ kind: 'work', words: a.words.slice(0, 1) });
      }
      if (a.wishes.categories.includes(j.category)) {
        n += 4;
        why.push({ kind: 'category', words: [JOB_CATEGORIES[j.category]] });
      }
      // Place and kind of work alone are no reason; they lift a job that fits.
      if (!n) return { n: 0, why: [] };
      if (a.city && [j.cityKey, ...j.places.map(low)].includes(low(a.city))) {
        n += 2;
        why.push({ kind: 'place', words: [j.city || a.city] });
      } else if (j.mode === 'remote') {
        n += 1;
        why.push({ kind: 'remote', words: [] });
      } else if (a.country && j.country !== a.country) n -= 3;
      if ([...a.wishes.types, ...a.looksFor].includes(j.type)) {
        n += 1;
        why.push({ kind: 'type', words: [JOB_TYPES[j.type]] });
      }
      if (a.wishes.modes.includes(j.mode)) n += 1;
      const years = a.wishes.years;
      if (years !== null && (years < j.expMin || (j.expMax !== null && years > j.expMax + 3)))
        n -= 3;
      return { n, why };
    };
  }
  async home(ctx: TenantContext): Promise<JobHome> {
    const { net } = await this.browse(ctx);
    const hidden = [...(await this.network.hiddenFor(ctx.userId))];
    const where = { ...OPEN(), creatorId: { $nin: hidden } };
    const [pool, open, groups, me, sent, seen] = await Promise.all([
      net.jobs.find(where, { sort: { createdAt: -1 }, limit: POOL }).toArray(),
      net.jobs.countDocuments(where),
      net.jobs
        .aggregate<{ _id: JobCategory; n: number }>([
          { $match: where },
          { $group: { _id: '$category', n: { $sum: 1 } } },
          { $sort: { n: -1, _id: 1 } },
        ])
        .toArray(),
      this.about(net, ctx.userId),
      net.job_applications.distinct('jobId', { applicantId: ctx.userId }),
      net.job_marks
        .find({ userId: ctx.userId, seenAt: { $ne: null } }, { sort: { seenAt: -1 }, limit: 12 })
        .toArray(),
    ]);
    const mine = new Set(sent as string[]);
    const score = this.scorer(me);
    const why = new Map<string, JobReason[]>();
    const fits = pool
      .filter((j) => j.creatorId !== ctx.userId && !mine.has(j._id))
      .map((j) => ({ j, ...score(j) }))
      .filter((x) => x.n > 2)
      .sort((a, b) => b.n - a.n);
    for (const x of fits) why.set(x.j._id, x.why);
    const few = (rows: JobDoc[], n = 8) => rows.slice(0, n);
    const byId = new Map(pool.map((j) => [j._id, j]));
    const city = low(me.city);
    const lists = {
      recommended: few(fits.map((x) => x.j)),
      skills: few(fits.filter((x) => x.why.some((w) => w.kind === 'skills')).map((x) => x.j)),
      featured: few(pool.filter((j) => j.featuredAt)),
      recent: few(pool, 12),
      near: city
        ? few(
            pool.filter(
              (j) => j.mode !== 'remote' && [j.cityKey, ...j.places.map(low)].includes(city),
            ),
          )
        : [],
      remote: few(pool.filter((j) => j.mode === 'remote')),
      urgent: few(pool.filter((j) => j.urgent)),
      fresher: few(pool.filter((j) => j.fresher)),
      viewed: few(
        seen.flatMap((m) => byId.get(m.jobId) ?? []).filter((j) => j.creatorId !== ctx.userId),
      ),
    };
    const all = [
      ...new Map(Object.values(lists).flatMap((l) => l.map((j) => [j._id, j]))).values(),
    ];
    const cards = new Map((await this.cards(net, ctx.userId, all)).map((c) => [c.jobId, c]));
    const show = (rows: JobDoc[], reasons = false) =>
      rows.flatMap((j): JobCard[] => {
        const c = cards.get(j._id);
        return c ? [reasons ? { ...c, why: why.get(j._id) ?? [] } : c] : [];
      });
    const n = new Map<string, number>();
    for (const j of pool)
      if (j.companyId && j.showCompany) n.set(j.companyId, (n.get(j.companyId) ?? 0) + 1);
    const top = [...n].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const brands = await this.brands(
      net,
      top.map(([id]) => id),
    );
    return {
      open,
      recommended: show(lists.recommended, true),
      skills: show(lists.skills, true),
      featured: show(lists.featured),
      recent: show(lists.recent),
      near: { place: me.city, items: show(lists.near) },
      remote: show(lists.remote),
      urgent: show(lists.urgent),
      fresher: show(lists.fresher),
      viewed: show(lists.viewed),
      companies: top.flatMap(([id, openJobs]) =>
        brands.has(id) ? [{ ...brandOf(brands.get(id)!), openJobs }] : [],
      ),
      categories: groups.map((g) => ({ category: g._id, open: g.n })),
    };
  }
  async recommended(ctx: TenantContext): Promise<JobPage> {
    const { net } = await this.browse(ctx);
    const hidden = [...(await this.network.hiddenFor(ctx.userId))];
    const [pool, me, sent] = await Promise.all([
      net.jobs
        .find(
          { ...OPEN(), creatorId: { $nin: [...hidden, ctx.userId] } },
          { sort: { createdAt: -1 }, limit: POOL },
        )
        .toArray(),
      this.about(net, ctx.userId),
      net.job_applications.distinct('jobId', { applicantId: ctx.userId }),
    ]);
    const score = this.scorer(me);
    const fits = pool
      .filter((j) => !(sent as string[]).includes(j._id))
      .map((j) => ({ j, ...score(j) }))
      .filter((x) => x.n > 2)
      .sort((a, b) => b.n - a.n)
      .slice(0, 40);
    const why = new Map(fits.map((x) => [x.j._id, x.why]));
    const cards = await this.cards(
      net,
      ctx.userId,
      fits.map((x) => x.j),
    );
    return {
      items: cards.map((c) => ({ ...c, why: why.get(c.jobId) ?? [] })),
      total: fits.length,
      next: null,
    };
  }
  async save(ctx: TenantContext, id: string, on: boolean): Promise<void> {
    const { net } = await this.visible(ctx, id);
    await net.job_marks.updateOne(
      { userId: ctx.userId, jobId: id },
      { $set: { savedAt: on ? new Date() : null }, $setOnInsert: { seenAt: null } },
      { upsert: true },
    );
  }

  /** To one's own connections, as a notice that opens the job. */
  async share(ctx: TenantContext, id: string, input: unknown): Promise<{ sent: number }> {
    const to = [...new Set(parse(ShareJobSchema, input).to)];
    const { net, j } = await this.visible(ctx, id);
    if (stateOf(j) !== 'open') throw forbidden('Only an open job can be shared');
    const hidden = await this.network.hiddenFor(ctx.userId);
    const links = await net.network_connections
      .find({ userId: ctx.userId, otherUserId: { $in: to } })
      .toArray();
    const ids = links.map((l) => l.otherUserId).filter((x) => !hidden.has(x));
    if (ids.length !== to.length) throw forbidden('You can share with your connections only');
    const today = await net.notifications.countDocuments({
      actorId: ctx.userId,
      kind: 'job_share',
      createdAt: { $gt: new Date(Date.now() - DAY) },
    } as never);
    if (today + ids.length > JOB_SHARES_PER_DAY)
      throw new AppError('RATE_LIMITED', 'You shared enough jobs for today');
    for (const x of ids) await this.tell(net, 'job_share', 'share', id, ctx.userId, x, j.title);
    return { sent: ids.length };
  }

  /** The job as this person may see it: open, or their own, or one they applied to. */
  async visible(ctx: TenantContext, id: string) {
    const { net, s } = await this.open(ctx);
    const j = isId(id) ? await net.jobs.findOne({ _id: id }) : null;
    if (!j) throw notFound('Job');
    if (j.creatorId === ctx.userId) return { net, s, j };
    if (j.removedAt || (await this.network.hiddenFor(ctx.userId)).has(j.creatorId))
      throw notFound('Job');
    if (stateOf(j) !== 'open') {
      const mine = await net.job_applications.findOne({ jobId: id, applicantId: ctx.userId });
      if (!mine) throw notFound('Job');
    }
    const by = await net.network_profiles.findOne({ userId: j.creatorId });
    if (!by || by.suspendedAt) throw notFound('Job');
    return { net, s, j };
  }
  async own(ctx: TenantContext, id: string) {
    const x = await this.visible(ctx, id);
    if (x.j.creatorId !== ctx.userId) throw notFound('Job');
    return x;
  }

  async get(ctx: TenantContext, id: string): Promise<Job> {
    const { net, s, j } = await this.visible(ctx, id);
    const [card] = await this.cards(net, ctx.userId, [j]);
    if (!card) throw notFound('Job');
    const mine = card.mine;
    if (!mine) {
      const before = await net.job_marks.findOneAndUpdate(
        { userId: ctx.userId, jobId: id },
        { $set: { seenAt: new Date() }, $setOnInsert: { savedAt: null } },
        { upsert: true, returnDocument: 'before' },
      );
      if (!before?.seenAt) await net.jobs.updateOne({ _id: id }, { $inc: { views: 1 } });
    }
    const [company, similar] = await Promise.all([
      j.companyId && (j.showCompany || mine)
        ? net.job_companies.findOne({ _id: j.companyId })
        : null,
      s.discovery ? this.similar(net, ctx.userId, j) : [],
    ]);
    const companyInfo: JobCompany | null = company && {
      ...brandOf(company),
      website: j.showWebsite || mine ? company.website : '',
      about: company.about,
      linkedin: company.linkedin,
      email: j.showEmail || mine ? company.email : '',
      logoId: null,
      openJobs: await net.jobs.countDocuments({
        companyId: company._id,
        showCompany: true,
        ...OPEN(),
      }),
    };
    return {
      ...card,
      jobFunction: j.jobFunction,
      department: j.department,
      reportsTo: j.reportsTo,
      area: j.area,
      address: j.address,
      remoteFrom: j.remoteFrom,
      relevantExp: j.relevantExp,
      background: j.background,
      education: j.education,
      educationWanted: j.educationWanted,
      specialization: j.specialization,
      certifications: j.certifications,
      degree: j.degree,
      sections: j.sections,
      skillsWanted: j.skillsWanted,
      payParts: j.showSalary || mine ? j.payParts : {},
      otherBenefits: j.otherBenefits,
      ask: j.ask,
      questions: j.questions,
      discussion: j.discussion,
      companyInfo,
      commentsOn: s.comments && j.comments,
      canApply:
        s.applications &&
        j.direct &&
        !mine &&
        card.status === 'open' &&
        (card.applied === null || card.applied === 'withdrawn'),
      similar,
      views: mine ? j.views : null,
      reason: mine ? j.removedReason : null,
      values: mine ? valuesOf(j) : null,
    };
  }
  private async similar(net: ScopedDb, meId: string, j: JobDoc): Promise<JobCard[]> {
    const hidden = [...(await this.network.hiddenFor(meId))];
    const rows = await net.jobs
      .find(
        {
          ...OPEN(),
          _id: { $ne: j._id },
          creatorId: { $nin: hidden },
          $or: [{ category: j.category }, { skillKeys: { $in: j.skillKeys } }],
        } as Filter<JobDoc>,
        { sort: { createdAt: -1 }, limit: 60 },
      )
      .toArray();
    const title = new Set(stems([j.title]));
    const near = (x: JobDoc) =>
      2 * x.skillKeys.filter((k) => j.skillKeys.includes(k)).length +
      3 * stems([x.title]).filter((w) => title.has(w)).length +
      (x.category === j.category && j.category !== 'other' ? 2 : 0) +
      (x.cityKey && x.cityKey === j.cityKey ? 1 : 0);
    return this.cards(
      net,
      meId,
      rows
        .map((x) => ({ x, n: near(x) }))
        .filter((x) => x.n >= 2)
        .sort((a, b) => b.n - a.n)
        .slice(0, 4)
        .map((x) => x.x),
    );
  }
  async brands(net: ScopedDb, ids: (string | null)[]): Promise<Map<string, JobCompanyDoc>> {
    const of = [...new Set(ids.filter((x): x is string => !!x))];
    if (!of.length) return new Map();
    const rows = await net.job_companies.find({ _id: { $in: of } }).toArray();
    return new Map(rows.map((c) => [c._id, c]));
  }

  async people(net: ScopedDb, meId: string, ids: string[]) {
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

  async cards(net: ScopedDb, meId: string, jobs: JobDoc[]): Promise<JobCard[]> {
    if (!jobs.length) return [];
    const ids = jobs.map((j) => j._id);
    const [people, mine, marks, brands, counts] = await Promise.all([
      this.people(
        net,
        meId,
        jobs.map((j) => j.creatorId),
      ),
      net.job_applications
        .find({ applicantId: meId, jobId: { $in: ids } }, { projection: { jobId: 1, status: 1 } })
        .toArray(),
      net.job_marks.find({ userId: meId, jobId: { $in: ids }, savedAt: { $ne: null } }).toArray(),
      this.brands(
        net,
        jobs.map((j) => j.companyId),
      ),
      net.job_applications
        .aggregate<{ _id: string; n: number }>([
          { $match: { jobId: { $in: ids }, status: { $ne: 'withdrawn' } } },
          { $group: { _id: '$jobId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const status = new Map(mine.map((a) => [a.jobId, a.status]));
    const saved = new Set(marks.map((m) => m.jobId));
    const applicants = new Map(counts.map((c) => [c._id, c.n]));
    return jobs.flatMap((j): JobCard[] => {
      const by = people.get(j.creatorId);
      if (!by) return [];
      const own = j.creatorId === meId;
      const named = j.showCompany || own;
      const company = named && j.companyId ? brands.get(j.companyId) : undefined;
      const brand: JobBrand | null = company ? brandOf(company) : null;
      return [
        {
          jobId: j._id,
          title: j.title,
          company: named ? (brand?.name ?? j.companyName) : '',
          brand,
          companyHidden: !j.showCompany && !!j.companyName,
          category: j.category,
          type: j.type,
          mode: j.mode,
          level: j.level,
          country: j.country,
          state: j.state,
          city: j.city,
          places: j.places,
          expMin: j.expMin,
          expMax: j.expMax,
          fresher: j.fresher,
          openings: j.openings,
          skills: j.skills,
          salary: j.showSalary || own ? j.salary : null,
          unpaid: j.unpaid,
          urgent: j.urgent,
          immediate: j.immediate,
          benefits: j.benefits,
          deadline: j.deadline,
          postedAt: j.createdAt.toISOString(),
          updatedAt: j.updatedAt.toISOString(),
          by,
          status: stateOf(j),
          mine: own,
          applied: status.get(j._id) ?? null,
          comments: j.commentCount,
          applicants: applicants.get(j._id) ?? 0,
          saved: saved.has(j._id),
          easyApply: j.direct,
          featured: !!j.featuredAt,
          why: [],
        },
      ];
    });
  }

  // ─── posting ────────────────────────────────────────────────────────────────

  private async fields(net: ScopedDb, s: JobSettings, ownerId: string, input: unknown) {
    const { clientActionId, draftId, ...v } = parse(SaveJobSchema, input);
    const wrong = (field: string, message: string) =>
      new AppError('VALIDATION_FAILED', message, { fieldErrors: { [field]: [message] } });
    const ends = endOf(v.deadline);
    const today = new Date().toISOString().slice(0, 10);
    if (Number.isNaN(ends.getTime())) throw wrong('deadline', 'Choose a day');
    if (v.deadline < today) throw wrong('deadline', 'This day is over');
    const last = Date.now() + (JOB_MAX_DAYS + 2) * DAY;
    if (ends.getTime() > last)
      throw wrong('deadline', `A job can be open for ${JOB_MAX_DAYS} days at most`);
    if (s.offCategories.includes(v.category))
      throw wrong('category', 'This category is switched off');
    if (s.offTypes.includes(v.type)) throw wrong('type', 'This kind of job is switched off');
    if (v.salary && s.offCurrencies.some((c) => c === v.salary!.currency))
      throw wrong('salary', 'This currency is switched off');
    if (v.questions.length && !s.questions)
      throw wrong('questions', 'Own questions are switched off');
    const company = v.companyId
      ? isId(v.companyId) && (await net.job_companies.findOne({ _id: v.companyId, ownerId }))
      : null;
    if (company === false || (v.companyId && !company))
      throw wrong('companyId', 'Choose the company again');
    const pay = v.salary && v.showSalary ? yearlyPay(v.salary) : null;
    const doc = {
      ...v,
      companyName: company?.name ?? '',
      companyIndustry: company?.industry ?? '',
      stateKey: low(v.state),
      cityKey: low(v.city),
      skillKeys: [...new Set(v.skills.map(low))],
      functionKey: low(v.jobFunction),
      payMin: pay?.min ?? null,
      payMax: pay?.max ?? null,
      closesAt: v.autoClose ? ends : new Date(last),
    };
    return { clientActionId, draftId, doc: { ...doc, words: searchWords(doc) } };
  }
  /** Plain rules mark a job; whether a marked one waits for our team is set in MADP. */
  private async marksOf(
    net: ScopedDb,
    doc: Awaited<ReturnType<JobsService['fields']>>['doc'],
    ownerId: string,
    id: string | null,
  ) {
    const marks = jobMarks(doc);
    const twin = await net.jobs.findOne({
      ...OPEN(),
      ...(id ? { _id: { $ne: id } } : {}),
      title: doc.title,
      cityKey: doc.cityKey,
      companyName: doc.companyName,
      // Without a company two people may well look for the same.
      ...(doc.companyName ? {} : { creatorId: ownerId }),
    } as Filter<JobDoc>);
    if (twin) marks.push('same');
    return marks;
  }

  async post(ctx: TenantContext, input: unknown): Promise<Job> {
    const { net, s } = await this.open(ctx);
    if (!s.posting) throw forbidden('Posting jobs is switched off');
    const { clientActionId, draftId, doc } = await this.fields(net, s, ctx.userId, input);
    const me = await this.network.requireProfile(ctx.userId);
    const make = async () => {
      const [today, open] = await Promise.all([
        net.jobs.countDocuments({
          creatorId: ctx.userId,
          createdAt: { $gt: new Date(Date.now() - DAY) },
        }),
        net.jobs.countDocuments({ creatorId: ctx.userId, ...OPEN() }),
      ]);
      if (today >= s.postsPerDay)
        throw new AppError('RATE_LIMITED', `You can post ${s.postsPerDay} jobs a day`);
      if (open >= s.openJobs)
        throw new AppError('RATE_LIMITED', `You can have ${s.openJobs} jobs open at once`);
      const now = new Date();
      const marks = await this.marksOf(net, doc, ctx.userId, null);
      const j = await net.jobs.insertOne({
        ...doc,
        creatorId: ctx.userId,
        commentCount: 0,
        views: 0,
        createdAt: now,
        updatedAt: now,
        pausedAt: null,
        closedAt: null,
        archivedAt: null,
        heldAt: s.review === 'all' || (s.review === 'marked' && marks.length) ? now : null,
        marks,
        featuredAt: null,
        removedAt: null,
        removedReason: null,
        alertedAt: null,
      });
      if (draftId && isId(draftId))
        await net.job_drafts.deleteMany({ _id: draftId, ownerId: ctx.userId });
      this.alertSoon(net, j, me, s);
      return j._id;
    };
    const id = clientActionId ? await this.network.once(ctx, clientActionId, make) : await make();
    return this.get(ctx, id);
  }

  async edit(ctx: TenantContext, id: string, input: unknown): Promise<Job> {
    const { net, s, j } = await this.own(ctx, id);
    if (j.removedAt) throw forbidden('This job was taken down');
    const { draftId, doc } = await this.fields(net, s, ctx.userId, input);
    const marks = await this.marksOf(net, doc, ctx.userId, id);
    // What our team already let through is looked at again only for something new.
    const fresh = marks.some((m) => !j.marks.includes(m));
    const heldAt =
      j.heldAt && (s.review === 'all' || (s.review === 'marked' && marks.length))
        ? j.heldAt
        : s.review !== 'none' && fresh
          ? new Date()
          : null;
    await net.jobs.updateOne(
      { _id: id },
      { $set: { ...doc, marks, heldAt, updatedAt: new Date() } },
    );
    if (draftId && isId(draftId))
      await net.job_drafts.deleteMany({ _id: draftId, ownerId: ctx.userId });
    return this.get(ctx, id);
  }

  /**
   * Paused: for a while nobody finds it. Closed: it is over. Archived: put away. Whoever applied keeps
   * seeing it in all three, and their applications stay.
   */
  async setState(ctx: TenantContext, id: string, input: unknown): Promise<Job> {
    const { to } = parse(JobStateSchema, input);
    const { net, s, j } = await this.own(ctx, id);
    if (j.removedAt) throw forbidden('This job was taken down');
    const now = new Date();
    if (to === 'open') {
      if (j.closesAt <= now)
        throw new AppError('VALIDATION_FAILED', 'Choose a later last day first');
      const open = await net.jobs.countDocuments({ creatorId: ctx.userId, ...OPEN() });
      if (stateOf(j) !== 'open' && open >= s.openJobs)
        throw new AppError('RATE_LIMITED', `You can have ${s.openJobs} jobs open at once`);
    }
    await net.jobs.updateOne(
      { _id: id },
      {
        $set: {
          pausedAt: to === 'paused' ? now : null,
          closedAt: to === 'closed' || to === 'archived' ? (j.closedAt ?? now) : null,
          archivedAt: to === 'archived' ? now : null,
        },
      },
    );
    return this.get(ctx, id);
  }

  /** For good only when nobody applied; otherwise the job is put away and the applications stay. */
  async remove(ctx: TenantContext, id: string): Promise<{ deleted: boolean }> {
    const { net } = await this.own(ctx, id);
    if (await net.job_applications.countDocuments({ jobId: id })) {
      await this.setState(ctx, id, { to: 'archived' });
      return { deleted: false };
    }
    await Promise.all([
      net.job_comments.deleteMany({ jobId: id }),
      net.job_marks.deleteMany({ jobId: id }),
    ]);
    await net.jobs.deleteMany({ _id: id });
    return { deleted: true };
  }

  /** A company got another name: its jobs are found by it. */
  async renamed(net: ScopedDb, companyId: string, name: string, industry: string) {
    for (const j of await net.jobs.find({ companyId }).toArray())
      if (j.companyName !== name || j.companyIndustry !== industry) {
        const doc = { ...j, companyName: name, companyIndustry: industry };
        await net.jobs.updateOne(
          { _id: j._id },
          { $set: { companyName: name, companyIndustry: industry, words: searchWords(doc) } },
        );
      }
  }
  async takeComment(net: ScopedDb, c: JobCommentDoc) {
    const r = await net.job_comments.deleteMany({ $or: [{ _id: c._id }, { replyTo: c._id }] });
    if (r.deletedCount)
      await net.jobs.updateOne({ _id: c.jobId }, { $inc: { commentCount: -r.deletedCount } });
  }

  // ─── telling people ─────────────────────────────────────────────────────────

  /** In the bell and as a push: that something happened, never what somebody wrote. */
  async tell(
    net: ScopedDb,
    kind: Extract<NotificationKind, `job_${string}`>,
    about: string,
    jobId: string,
    actorId: string,
    toId: string,
    title: string,
  ) {
    if (actorId === toId) return;
    const p = await net.network_profiles.findOne({ userId: actorId });
    if (!p) return;
    const by = toPerson(p, STRANGER, toId);
    const said = {
      job_match: `New job for you: ${title}`,
      job_application: `Is interested in your job: ${title}`,
      job_answer: `Answered your application: ${title}`,
      job_sent: `Your application arrived: ${title}`,
      job_share: `Shared a job with you: ${title}`,
      job_interview: `Wrote about an interview: ${title}`,
      job_comment: `Wrote about ${title}`,
    }[kind];
    const { tenantId } = await this.network.ids();
    const key = `job:${jobId}:${about}`;
    await this.notifications
      .notifyEvent(tenantId, [toId], {
        kind,
        key,
        actorId,
        actorName: by.displayName,
        actorAvatarUrl: by.avatarUrl ?? null,
        preview: title,
        push: {
          title: by.displayName,
          body: said,
          data: { type: 'network', space: 'network', kind, messageId: key, actorId },
        },
      })
      .catch((e) => this.log.warn(`${kind}: ${String(e)}`));
  }

  private alertSoon(net: ScopedDb, j: JobDoc, by: NetworkProfileDoc, s: JobSettings) {
    if (stateOf(j) === 'open' && !j.alertedAt)
      void this.alert(net, j, by, s).catch((e) => this.log.warn(`job alerts: ${String(e)}`));
  }
  /**
   * People whose badge says that they look for work hear of a new job that fits: the kind of work,
   * the country (or remote) and at least one word of what they do. A few a day at most.
   */
  private async alert(net: ScopedDb, j: JobDoc, by: NetworkProfileDoc, s: JobSettings) {
    if (!s.alerts) return;
    const wanted = Object.entries(LOOKS_FOR)
      .filter(([, types]) => types.includes(j.type))
      .map(([m]) => m);
    const words = [...new Set([j.title, ...j.skills].flatMap(plainWords).map(singular))].filter(
      (w) => w.length > 2,
    );
    if (!words.length) return;
    const now = new Date();
    const hidden = await this.network.hiddenFor(by.userId);
    const people = await net.network_profiles
      .find(
        {
          userId: { $nin: [by.userId, ...hidden] },
          suspendedAt: null,
          $and: [
            {
              // From the list, in own words, or on the work profile.
              $or: [
                { 'discovery.badge.meanings': { $in: wanted } },
                {
                  'directory.words': {
                    $in: [
                      ...wanted.map((m) => `:b:${m}`),
                      ...(wanted.includes('open_to_work') ? [':w:open_to_work'] : []),
                    ],
                  },
                },
              ],
            },
            {
              $or: [{ 'discovery.badge.until': null }, { 'discovery.badge.until': { $gt: now } }],
            },
            {
              'directory.words': {
                $in: words.slice(0, 20).flatMap((w) => [new RegExp(`^[ti]:${escapeRe(w)}`)]),
              },
            },
            ...(j.mode === 'remote'
              ? []
              : [{ $or: [{ 'discovery.country': j.country }, { 'discovery.country': null }] }]),
          ],
        } as never,
        { projection: { userId: 1 }, limit: ALERT_MOST },
      )
      .toArray();
    if (!people.length) return;
    const { tenantId } = await this.network.ids();
    const had = await net.notifications
      .aggregate<{ _id: string; n: number }>([
        {
          $match: {
            userId: { $in: people.map((p) => p.userId) },
            kind: 'job_match',
            createdAt: { $gt: new Date(Date.now() - DAY) },
          },
        },
        { $group: { _id: '$userId', n: { $sum: 1 } } },
      ])
      .toArray();
    const full = new Set(had.filter((x) => x.n >= s.alertsPerDay).map((x) => x._id));
    const to = people.map((p) => p.userId).filter((id) => !full.has(id));
    if (!to.length) return;
    const person = toPerson(by, STRANGER);
    const key = `job:${j._id}:match`;
    await this.notifications.notifyEvent(tenantId, to, {
      kind: 'job_match',
      key,
      actorId: by.userId,
      actorName: person.displayName,
      actorAvatarUrl: person.avatarUrl ?? null,
      preview: j.title,
      push: {
        title: 'New job for you',
        body: j.title,
        data: { type: 'network', space: 'network', kind: 'job_match', messageId: key },
      },
    });
    await net.jobs.updateOne({ _id: j._id }, { $set: { alertedAt: new Date() } });
  }

  // ─── reports and MADP ───────────────────────────────────────────────────────

  /** For a report: whose it is and what it said. */
  async reported(ctx: TenantContext, type: 'job' | 'job_comment', id: string) {
    const { net } = await this.open(ctx);
    if (type === 'job') {
      const { j } = await this.visible(ctx, id);
      return {
        subjectUserId: j.creatorId,
        snapshot: [j.title, j.companyName, jobTextPlain(j.sections.overview ?? [])]
          .filter(Boolean)
          .join(' · '),
      };
    }
    const c = isId(id) ? await net.job_comments.findOne({ _id: id }) : null;
    if (!c) throw notFound('Comment');
    await this.visible(ctx, c.jobId);
    return { subjectUserId: c.authorId, snapshot: withoutContact(c.text) };
  }
  /** Which of these are still there. */
  async alive(net: ScopedDb, jobs: string[], comments: string[]): Promise<Set<string>> {
    const [a, b] = await Promise.all([
      net.jobs.find({ _id: { $in: jobs }, removedAt: null }, { projection: { _id: 1 } }).toArray(),
      net.job_comments.find({ _id: { $in: comments } }, { projection: { _id: 1 } }).toArray(),
    ]);
    return new Set([...a, ...b].map((x) => x._id));
  }
  async takeDown(net: ScopedDb, type: 'job' | 'job_comment', id: string, reason: string) {
    if (type === 'job')
      await net.jobs.updateOne(
        { _id: id, removedAt: null },
        { $set: { removedAt: new Date(), removedReason: reason } },
      );
    else {
      const c = await net.job_comments.findOne({ _id: id });
      if (c) await this.takeComment(net, c);
    }
  }

  async adminList(query: unknown): Promise<JobAdminPage> {
    const q = parse(JobAdminQuerySchema, query);
    const net = await this.network.net();
    const reports = await net.network_reports
      .aggregate<{ _id: string; n: number }>([
        { $match: { targetType: 'job', status: 'open' } },
        { $group: { _id: '$targetId', n: { $sum: 1 } } },
        { $limit: 1000 },
      ])
      .toArray();
    const told = new Map(reports.map((r) => [r._id, r.n]));
    const now = new Date();
    const by: Record<z.output<typeof JobAdminQuerySchema>['status'], Filter<JobDoc>> = {
      open: OPEN(),
      review: { removedAt: null, closedAt: null, heldAt: { $ne: null } },
      closed: {
        removedAt: null,
        $or: [
          { closedAt: { $ne: null } },
          { pausedAt: { $ne: null } },
          { closesAt: { $lte: now } },
        ],
      },
      removed: { removedAt: { $ne: null } },
      reported: { removedAt: null, _id: { $in: [...told.keys()] } },
    };
    const where = {
      $and: [
        by[q.status],
        ...plainWords(q.q).map((w) => ({ words: new RegExp(`^${escapeRe(w)}`) })),
      ],
    } as Filter<JobDoc>;
    const size = 25;
    const [rows, total, open, review, closed, removed, reported] = await Promise.all([
      net.jobs
        .find(where, { sort: { createdAt: -1 }, skip: (q.page - 1) * size, limit: size })
        .toArray(),
      net.jobs.countDocuments(where),
      ...(['open', 'review', 'closed', 'removed', 'reported'] as const).map((k) =>
        net.jobs.countDocuments(by[k]),
      ),
    ]);
    const [names, counts] = await Promise.all([
      net.network_profiles
        .find(
          { userId: { $in: rows.map((j) => j.creatorId) } },
          { projection: { userId: 1, displayName: 1 } },
        )
        .toArray(),
      net.job_applications
        .aggregate<{ _id: string; n: number }>([
          { $match: { jobId: { $in: rows.map((j) => j._id) }, status: { $ne: 'withdrawn' } } },
          { $group: { _id: '$jobId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const brands = await this.brands(
      net,
      rows.map((j) => j.companyId),
    );
    const nameOf = new Map(names.map((p) => [p.userId, p.displayName]));
    const applied = new Map(counts.map((c) => [c._id, c.n]));
    return {
      items: rows.map((j) => ({
        jobId: j._id,
        title: j.title,
        company: j.companyName,
        category: j.category,
        verified: !!(j.companyId && brands.get(j.companyId)?.verifiedAt),
        marks: j.marks,
        featured: !!j.featuredAt,
        views: j.views,
        place: [j.city, j.state, countryByCode(j.country)?.name].filter(Boolean).join(', '),
        type: j.type,
        by: { userId: j.creatorId, name: nameOf.get(j.creatorId) ?? 'Somebody' },
        status: stateOf(j),
        postedAt: j.createdAt.toISOString(),
        deadline: j.deadline,
        applications: applied.get(j._id) ?? 0,
        comments: j.commentCount,
        reports: told.get(j._id) ?? 0,
        removedReason: j.removedReason,
      })),
      total,
      counts: {
        open: open!,
        review: review!,
        closed: closed!,
        removed: removed!,
        reported: reported!,
      },
    };
  }

  async adminRemove(id: string, input: unknown, by: string): Promise<void> {
    const { reason } = parse(JobRemovalSchema, input);
    const net = await this.network.net();
    const j = isId(id) ? await net.jobs.findOne({ _id: id }) : null;
    if (!j) throw notFound('Job');
    await this.takeDown(net, 'job', id, reason);
    await net.network_reports.updateMany(
      { targetType: 'job', targetId: id, status: 'open' },
      {
        $set: {
          status: 'actioned',
          resolution: { action: 'remove_content', note: reason, byName: by, at: new Date() },
        },
      },
    );
    await this.record('jobs.removed', id, { by, reason });
  }
  async adminRestore(id: string, by: string): Promise<void> {
    const net = await this.network.net();
    const r = isId(id)
      ? await net.jobs.updateOne({ _id: id }, { $set: { removedAt: null, removedReason: null } })
      : null;
    if (!r?.matchedCount) throw notFound('Job');
    await this.record('jobs.restored', id, { by });
  }
  /** Our team looked at it: it goes online, and who looks for such work hears of it. */
  async adminRelease(id: string, by: string): Promise<void> {
    const { net, j } = await this.any(id);
    if (!j.heldAt) return;
    await net.jobs.updateOne({ _id: id }, { $set: { heldAt: null } });
    const me = await net.network_profiles.findOne({ userId: j.creatorId });
    if (me) this.alertSoon(net, { ...j, heldAt: null }, me, await this.settings());
    await this.record('jobs.released', id, { by });
  }
  async adminFeature(id: string, input: unknown, by: string): Promise<void> {
    const { on } = parse(OnSchema, input);
    const { net } = await this.any(id);
    await net.jobs.updateOne({ _id: id }, { $set: { featuredAt: on ? new Date() : null } });
    await this.record(on ? 'jobs.featured' : 'jobs.unfeatured', id, { by });
  }
  private async any(id: string) {
    const net = await this.network.net();
    const j = isId(id) ? await net.jobs.findOne({ _id: id }) : null;
    if (!j) throw notFound('Job');
    return { net, j };
  }
  async adminCompanies(query: unknown): Promise<JobCompanyAdminPage> {
    const q = parse(JobCompanyAdminQuerySchema, query);
    const net = await this.network.net();
    const size = 25;
    const where = {
      ...(q.q ? { name: new RegExp(escapeRe(q.q), 'i') } : {}),
      ...(q.verified ? { verifiedAt: q.verified === 'true' ? { $ne: null } : null } : {}),
    } as Filter<JobCompanyDoc>;
    const [rows, total] = await Promise.all([
      net.job_companies
        .find(where, { sort: { createdAt: -1 }, skip: (q.page - 1) * size, limit: size })
        .toArray(),
      net.job_companies.countDocuments(where),
    ]);
    const [names, open] = await Promise.all([
      net.network_profiles
        .find(
          { userId: { $in: rows.map((c) => c.ownerId) } },
          { projection: { userId: 1, displayName: 1 } },
        )
        .toArray(),
      net.jobs
        .aggregate<{ _id: string; n: number }>([
          { $match: { companyId: { $in: rows.map((c) => c._id) }, ...OPEN() } },
          { $group: { _id: '$companyId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const nameOf = new Map(names.map((p) => [p.userId, p.displayName]));
    const n = new Map(open.map((x) => [x._id, x.n]));
    return {
      items: rows.map((c) => ({
        ...brandOf(c),
        website: c.website,
        by: { userId: c.ownerId, name: nameOf.get(c.ownerId) ?? 'Somebody' },
        openJobs: n.get(c._id) ?? 0,
        createdAt: c.createdAt.toISOString(),
      })),
      total,
    };
  }
  /** Only by hand, after somebody of our team checked the company. */
  async adminVerify(id: string, input: unknown, by: string): Promise<void> {
    const { on } = parse(OnSchema, input);
    const net = await this.network.net();
    const r = isId(id)
      ? await net.job_companies.updateOne(
          { _id: id },
          { $set: { verifiedAt: on ? new Date() : null } },
        )
      : null;
    if (!r?.matchedCount) throw notFound('Company');
    await this.record(on ? 'jobs.company_verified' : 'jobs.company_unverified', id, { by });
  }
}
