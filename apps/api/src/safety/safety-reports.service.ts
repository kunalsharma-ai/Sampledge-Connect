import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import type { z } from 'zod';
import {
  SAFETY_CATEGORY_INFO,
  SAFETY_LANGUAGE_LABELS,
  SAFETY_SEVERITY_LABELS,
  SAFETY_SURFACE_LABELS,
  SafetyRangeSchema,
  SafetyViolationQuerySchema,
  type SafetyLanguage,
  type SafetyNotificationRow,
  type SafetyPerson,
  type SafetyReport,
  type SafetySeverity,
  type SafetyViolationPage,
  type SafetyViolationRow,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { decryptSecret } from '../integration-settings/cipher.js';
import type { EmailDeliveryDoc } from '../mail/mailer.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { statusOf } from './enforcement.js';
import { OPEN_CASE, SafetyService } from './safety.service.js';
import { accountId, type SafetyViolationDoc } from './store.js';

const PAGE = 50;
const DAY = 86_400_000;
const EXPORT_ROWS = 20_000;
const STOPPED = ['block', 'block_review', 'hold'] as const;
const LOCKED = ['safety.suspend', 'safety.auto_suspension', 'safety.auto_critical'];
const GIVEN_BACK = ['safety.lift', 'safety.reactivate', 'safety.reinstated'];
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Spreadsheets run a cell that starts with one of these as a formula. */
const cell = (v: unknown) => {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const csv = (rows: unknown[][]) =>
  '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n');

/** Violation history, reports and safety emails for the Console (docs/safety.md → Console). */
@Injectable()
export class SafetyReports {
  constructor(
    private readonly db: TenantDb,
    private readonly safety: SafetyService,
    private readonly admins: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
  ) {}

  private get col() {
    return this.safety.collections;
  }

  private range(q: { from?: string; to?: string }) {
    const to = q.to ?? new Date().toISOString().slice(0, 10);
    const from = q.from ?? new Date(Date.parse(to) - 29 * DAY).toISOString().slice(0, 10);
    if (from > to) throw new AppError('VALIDATION_FAILED', 'The start is after the end');
    if (Date.parse(to) - Date.parse(from) > 731 * DAY)
      throw new AppError('VALIDATION_FAILED', 'Choose two years or less');
    return { from, to, at: { $gte: new Date(from), $lt: new Date(Date.parse(to) + DAY) } };
  }

  /** One lookup per person, however often they appear. */
  private people() {
    const seen = new Map<string, Promise<SafetyPerson>>();
    return (tenantId: string, userId: string) => {
      const id = accountId(tenantId, userId);
      let p = seen.get(id);
      if (!p)
        seen.set(
          id,
          (p = Promise.all([
            this.safety.personOf({ tenantId, userId }),
            this.col.accounts.findOne({ _id: id }),
          ]).then(([who, a]) => ({
            tenantId,
            userId,
            ...who,
            status: a ? statusOf(a) : 'active',
          }))),
        );
      return p;
    };
  }

  /** The filters the report, the history and the exports share. */
  private async scope(q: z.output<typeof SafetyRangeSchema>): Promise<Filter<SafetyViolationDoc>> {
    const f: Filter<SafetyViolationDoc> = {
      at: this.range(q).at,
      ...(q.category ? { category: q.category } : {}),
      ...(q.language ? { language: q.language } : {}),
      ...(q.surface ? { surface: q.surface } : {}),
      ...(q.severity ? { severity: q.severity as SafetySeverity } : {}),
      ...(q.workspace ? { tenantId: q.workspace } : {}),
    };
    if (q.status) {
      // "Active" is everyone without a record, so the others are left out instead.
      const active = q.status === 'active';
      const ids = (
        await this.col.accounts
          .find(q.workspace ? { tenantId: q.workspace } : {}, { sort: { updatedAt: -1 } })
          .limit(5000)
          .toArray()
      )
        .filter((a) => (active ? statusOf(a) !== 'active' : statusOf(a) === q.status))
        .map((a) => ({ tenantId: a.tenantId, userId: a.userId }));
      if (!active) f.$and = [{ $or: ids.length ? ids : [{ _id: '' }] }];
      else if (ids.length) f.$and = [{ $nor: ids }];
    }
    return f;
  }

  private async filter(query: unknown): Promise<{ f: Filter<SafetyViolationDoc>; page: number }> {
    const q = parse(SafetyViolationQuerySchema, query);
    const f = await this.scope(q);
    if (q.kind === 'strike') f.strike = true;
    if (q.kind === 'blocked') f.decision = { $in: [...STOPPED] };
    if (q.kind === 'held') f.decision = 'hold';
    if (q.kind === 'excused') f.decision = { $in: ['allow_flag', 'support'] };
    if (q.kind === 'reported') f.decision = 'report';
    if (q.q) {
      const re = { $regex: escapeRe(q.q), $options: 'i' };
      const who = await this.col.accounts
        .find({ $or: [{ name: re }, { email: re }] }, { projection: { tenantId: 1, userId: 1 } })
        .limit(200)
        .toArray();
      f.$or = [
        { caseNo: { $regex: escapeRe(q.q.toUpperCase()) } },
        ...who.map((w) => ({ tenantId: w.tenantId, userId: w.userId })),
      ];
    }
    return { f, page: q.page };
  }

  private async rows(docs: SafetyViolationDoc[]): Promise<SafetyViolationRow[]> {
    const person = this.people();
    return Promise.all(
      docs.map(async (v) => ({
        id: v._id,
        at: v.at.toISOString(),
        person: await person(v.tenantId, v.userId),
        category: v.category,
        severity: v.severity,
        surface: v.surface,
        language: (v.language as SafetyLanguage | null) ?? null,
        strike: !!v.strike,
        action: v.action,
        caseNo: v.caseNo,
        evidenceKept: !!v.evidence,
      })),
    );
  }

  async violations(ctx: TenantContext, query: unknown): Promise<SafetyViolationPage> {
    await this.admins.assert(ctx, 'safety.review');
    const { f, page } = await this.filter(query);
    const [docs, total] = await Promise.all([
      this.col.violations
        .find(f)
        .sort({ at: -1 })
        .skip((page - 1) * PAGE)
        .limit(PAGE)
        .toArray(),
      this.col.violations.countDocuments(f),
    ]);
    return { items: await this.rows(docs), total, page, pageSize: PAGE };
  }

  /** What was written in a counted violation. Every look is recorded. */
  async violationText(ctx: TenantContext, id: string): Promise<{ text: string }> {
    await this.admins.assert(ctx, 'safety.review');
    const v = await this.col.violations.findOne({ _id: id });
    if (!v) throw notFound('Violation');
    if (!v.evidence) throw new AppError('NOT_FOUND', 'The text is no longer kept');
    const who = await this.safety.personOf({ tenantId: ctx.tenantId, userId: ctx.userId });
    await this.safety.audit({
      action: 'safety.evidence_viewed',
      actor: {
        kind: 'console',
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        name: `${who.name} (Console)`,
      },
      subject: { tenantId: v.tenantId, userId: v.userId },
      caseNo: v.caseNo,
      category: v.category,
    });
    await this.platformAudit.record({
      ctx,
      action: 'platform.moderation_safety_evidence',
      metadata: { violationId: id, caseNo: v.caseNo },
    });
    return { text: decryptSecret(v.evidence) };
  }

  async report(ctx: TenantContext, query: unknown): Promise<SafetyReport> {
    await this.admins.assert(ctx, 'safety.review');
    const q = parse(SafetyRangeSchema, query);
    const { from, to, at } = this.range(q);
    const f = await this.scope(q);
    const place = q.workspace ? { tenantId: q.workspace } : {};
    const found = {
      ...(q.category ? { category: q.category } : {}),
      ...(q.severity ? { severity: q.severity as SafetySeverity } : {}),
      ...(q.surface ? { surface: q.surface } : {}),
    };
    const caseWhere = { ...found, ...(q.workspace ? { 'subject.tenantId': q.workspace } : {}) };
    const mediaCount = (type: RegExp | { $not: RegExp }) =>
      this.col.cases.countDocuments({
        ...caseWhere,
        createdAt: at,
        media: { $type: 'object' },
        'files.0.type': type,
      });
    const stopped = { ...f, decision: { $in: [...STOPPED] } };
    const group = <T extends string | number>(by: string) =>
      this.col.violations
        .aggregate<{ _id: T | null; n: number }>([
          { $match: stopped },
          { $group: { _id: `$${by}`, n: { $sum: 1 } } },
          { $sort: { n: -1 } },
        ])
        .toArray();
    const day = (field: string) => ({ $dateToString: { format: '%Y-%m-%d', date: `$${field}` } });
    const [cats, langs, surfaces, severities, perDay, locks, counts, offenders, appeals, more] =
      await Promise.all([
        group<string>('category'),
        group<string>('language'),
        group<string>('surface'),
        group<number>('severity'),
        this.col.violations
          .aggregate<{ _id: string; n: number; s: number }>([
            { $match: stopped },
            {
              $group: {
                _id: day('at'),
                n: { $sum: 1 },
                s: { $sum: { $cond: [{ $eq: ['$strike', true] }, 1, 0] } },
              },
            },
          ])
          .toArray(),
        this.col.audit
          .aggregate<{ _id: { d: string; a: string }; n: number }>([
            {
              $match: {
                at,
                action: { $in: [...LOCKED, ...GIVEN_BACK, 'safety.ban'] },
                ...(q.category ? { category: q.category } : {}),
              },
            },
            { $group: { _id: { d: day('at'), a: '$action' }, n: { $sum: 1 } } },
          ])
          .toArray(),
        Promise.all([
          this.col.violations.countDocuments(stopped),
          this.col.violations.countDocuments({ ...f, strike: true }),
          this.col.violations.countDocuments({ ...f, decision: 'hold' }),
          this.col.violations.countDocuments({
            ...f,
            decision: { $in: ['allow_flag', 'support'] },
          }),
          this.col.violations.countDocuments({ ...stopped, severity: 5 }),
        ]),
        this.col.violations
          .aggregate<{ _id: { t: string; u: string }; n: number }>([
            { $match: { ...f, strike: true } },
            { $group: { _id: { t: '$tenantId', u: '$userId' }, n: { $sum: 1 } } },
            { $sort: { n: -1 } },
          ])
          .toArray(),
        this.col.appeals
          .aggregate<{ _id: string; n: number }>([
            { $match: { createdAt: at, ...(q.category ? { category: q.category } : {}) } },
            { $group: { _id: '$status', n: { $sum: 1 } } },
          ])
          .toArray(),
        Promise.all([
          mediaCount(/^image\//),
          mediaCount(/^video\//),
          mediaCount(/^audio\//),
          mediaCount({ $not: /^(image|video|audio)\// }),
          this.col.incidents
            .aggregate<{ n: number }>([
              { $match: { ...place, ...found, at, withdrawn: false } },
              { $unwind: '$to' },
              { $group: { _id: { t: '$tenantId', u: '$to.userId' } } },
              { $count: 'n' },
            ])
            .toArray()
            .then((r) => r[0]?.n ?? 0),
          this.col.violations
            .aggregate<{ n: number }>([
              { $match: { ...f, decision: 'report' } },
              { $group: { _id: { t: '$tenantId', u: '$userId' } } },
              { $count: 'n' },
            ])
            .toArray()
            .then((r) => r[0]?.n ?? 0),
          this.db.raw
            .collection('network_blocks')
            .countDocuments({ ...place, createdAt: at, mirror: { $ne: true } }),
          this.col.cases.countDocuments({ ...caseWhere, status: { $in: OPEN_CASE } }),
          group<string>('tenantId'),
        ]),
      ]);
    const spaces = await this.db.tenants
      .find(
        { _id: { $in: more[8].slice(0, 20).map((r) => String(r._id)) } },
        { projection: { name: 1 } },
      )
      .toArray();
    const sum = (actions: string[], d?: string) =>
      locks
        .filter((l) => actions.includes(l._id.a) && (!d || l._id.d === d))
        .reduce((n, l) => n + l.n, 0);
    const appealed = (s?: string) =>
      appeals.filter((a) => !s || a._id === s).reduce((n, a) => n + a.n, 0);
    const daily: SafetyReport['daily'] = [];
    for (let t = Date.parse(from); t <= Date.parse(to); t += DAY) {
      const d = new Date(t).toISOString().slice(0, 10);
      const x = perDay.find((p) => p._id === d);
      daily.push({ day: d, blocked: x?.n ?? 0, strikes: x?.s ?? 0, suspensions: sum(LOCKED, d) });
    }
    const person = this.people();
    const list = <K extends string>(rows: { _id: unknown; n: number }[], key: K) =>
      rows
        .filter((r) => r._id !== null)
        .map((r) => ({ [key]: r._id, count: r.n }) as Record<K, never> & { count: number });
    return {
      from,
      to,
      totals: {
        violations: counts[0],
        strikes: counts[1],
        held: counts[2],
        excused: counts[3],
        critical: counts[4],
        // People whose first counted violation is in this range.
        firstWarnings: offenders.length,
        suspensions: sum(LOCKED),
        reinstated: sum(GIVEN_BACK),
        permanent: sum(['safety.ban']),
        appeals: appealed(),
        appealsApproved: appealed('approved'),
        appealsRejected: appealed('rejected'),
        images: more[0],
        videos: more[1],
        audio: more[2],
        documents: more[3],
        protectedPeople: more[4],
        reportedPeople: more[5],
        personalBlocks: more[6],
        pendingCases: more[7],
      },
      byWorkspace: more[8].slice(0, 20).map((r) => ({
        tenantId: String(r._id),
        name: spaces.find((s) => s._id === r._id)?.name ?? 'Closed workspace',
        count: r.n,
      })),
      daily,
      byCategory: list(cats, 'category'),
      byLanguage: list(langs, 'language'),
      bySurface: list(surfaces, 'surface'),
      bySeverity: list(severities, 'severity'),
      repeatOffenders: await Promise.all(
        offenders
          .filter((o) => o.n > 1)
          .slice(0, 20)
          .map(async (o) => ({
            person: await person(o._id.t, o._id.u),
            strikes: o.n,
            suspensions:
              (await this.col.accounts.findOne({ _id: accountId(o._id.t, o._id.u) }))?.suspendedAt
                ?.length ?? 0,
          })),
      ),
    };
  }

  /** A spreadsheet of the violations or of the totals. Never what anyone wrote. */
  async export(ctx: TenantContext, kind: 'violations' | 'summary', query: unknown) {
    await this.admins.assert(ctx, 'safety.review');
    await this.platformAudit.record({
      ctx,
      action: 'platform.moderation_safety_export',
      metadata: { kind, query },
    });
    if (kind === 'violations') {
      const { f } = await this.filter(query);
      const docs = await this.col.violations.find(f).sort({ at: -1 }).limit(EXPORT_ROWS).toArray();
      return csv([
        [
          'Date (UTC)',
          'Name',
          'Email',
          'Organization',
          'User ID',
          'Category',
          'Severity',
          'Where',
          'Language',
          'Counted',
          'Result',
          'Case number',
          'Account now',
        ],
        ...(await this.rows(docs)).map((v) => [
          v.at,
          v.person.name,
          v.person.email,
          v.person.workspace,
          v.person.userId,
          SAFETY_CATEGORY_INFO[v.category].label,
          SAFETY_SEVERITY_LABELS[v.severity],
          SAFETY_SURFACE_LABELS[v.surface],
          v.language ? (SAFETY_LANGUAGE_LABELS[v.language] ?? v.language) : '',
          v.strike ? 'yes' : 'no',
          v.action,
          v.caseNo,
          v.person.status,
        ]),
      ]);
    }
    const r = await this.report(ctx, query);
    const t = r.totals;
    return csv([
      ['Trust & Safety report', r.from, r.to],
      [],
      ['Blocked', t.violations],
      ['Counted violations', t.strikes],
      ['Held for a person', t.held],
      ['Delivered because of the context', t.excused],
      ['Critical', t.critical],
      ['People with a counted violation', t.firstWarnings],
      ['Suspensions', t.suspensions],
      ['Restored', t.reinstated],
      ['Permanent restrictions', t.permanent],
      ['Appeals', t.appeals],
      ['Appeals approved', t.appealsApproved],
      ['Appeals rejected', t.appealsRejected],
      ['Pictures held or blocked', t.images],
      ['Videos held or blocked', t.videos],
      ['Voice messages held or blocked', t.audio],
      ['Documents held or blocked', t.documents],
      ['People protected by a notice', t.protectedPeople],
      ['People reported', t.reportedPeople],
      ['Personal blocks', t.personalBlocks],
      ['Cases waiting now', t.pendingCases],
      [],
      ['Day', 'Blocked', 'Counted', 'Suspensions'],
      ...r.daily.map((d) => [d.day, d.blocked, d.strikes, d.suspensions]),
      [],
      ['Category', 'Blocked'],
      ...r.byCategory.map((c) => [SAFETY_CATEGORY_INFO[c.category].label, c.count]),
      [],
      ['Language', 'Blocked'],
      ...r.byLanguage.map((c) => [SAFETY_LANGUAGE_LABELS[c.language] ?? c.language, c.count]),
      [],
      ['Where', 'Blocked'],
      ...r.bySurface.map((c) => [SAFETY_SURFACE_LABELS[c.surface], c.count]),
      [],
      ['Workspace', 'Blocked'],
      ...r.byWorkspace.map((c) => [c.name, c.count]),
    ]);
  }

  /** Safety emails and whether they left. */
  async notifications(ctx: TenantContext): Promise<SafetyNotificationRow[]> {
    await this.admins.assert(ctx, 'safety.review');
    const rows = await this.db.raw
      .collection<EmailDeliveryDoc>('email_deliveries')
      .find({ category: { $in: SAFETY_MAIL } })
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();
    return rows.map((r) => ({
      id: r._id,
      at: r.createdAt.toISOString(),
      category: r.category,
      to: r.to,
      subject: r.subject,
      status: r.status,
      failureReason: r.failureReason,
    }));
  }
}

const SAFETY_MAIL: EmailDeliveryDoc['category'][] = [
  'safety_alert',
  'account_safety_warning',
  'account_safety_suspended',
  'account_safety_banned',
  'account_safety_restored',
  'account_safety_appeal',
];
