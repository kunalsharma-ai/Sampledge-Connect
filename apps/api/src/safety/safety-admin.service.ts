import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  SAFETY_ACCOUNT_STATUSES,
  SAFETY_APPEAL_OPEN,
  SAFETY_CATEGORIES,
  SafetyAccountQuerySchema,
  SafetyActionSchema,
  SafetyAllowInputSchema,
  SafetyAppealDecisionSchema,
  SafetyAuditQuerySchema,
  SafetyCaseQuerySchema,
  SafetyImportSchema,
  SafetyRuleInputSchema,
  SafetyRulePatchSchema,
  SafetySettingsSchema,
  SafetyTermInputSchema,
  SafetyTermPatchSchema,
  SafetyTermQuerySchema,
  SafetyTestSchema,
  type PlatformPermission,
  type SafetyAccountDetail,
  type SafetyAccountPage,
  type SafetyAccountRow,
  type SafetyAccountStatus,
  type SafetyAllowEntry,
  type SafetyAppealRow,
  type SafetyAuditPage,
  type SafetyCaseDetail,
  type SafetyCasePage,
  type SafetyCaseSummary,
  type SafetyImportResult,
  type SafetyOverview,
  type SafetyPerson,
  type SafetyPolicyVersion,
  type SafetyRule,
  type SafetySettingsView,
  type SafetyTerm,
  type SafetyTermPage,
  NETWORK_TENANT_SLUG,
  SECURITY_ANNOUNCEMENT_TITLE,
  SafetyAnnouncementSchema,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { decryptSecret } from '../integration-settings/cipher.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { withSafetyDefaults } from './engine/defaults.js';
import { safePattern } from './engine/matcher.js';
import type { Identity } from '../network/linked-identity.js';
import {
  SafetyService,
  OPEN_CASE,
  restrictionsOf,
  statusOf,
  type Actor,
} from './safety.service.js';
import { lockDue, lockView } from './enforcement.js';
import { AccountStatusService } from './account-status.service.js';
import { SystemNoticesService } from '../system/system-notices.service.js';
import { SafetyNotices } from './safety-notices.service.js';
import { MediaScreener } from './media/media-screener.service.js';
import { mediaTools } from './media/tools.js';
import {
  accountId,
  type SafetyAccountDoc,
  type SafetyAppealDoc,
  type SafetyCaseDoc,
  type SafetyLockDoc,
  type SafetyRuleDoc,
  type SafetyTermDoc,
} from './store.js';

const PAGE = 50;
const DAY = 86_400_000;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Console → Platform safety (docs/safety.md → Console). Every write is checked against the
 * operator's platform role on the server, recorded in the safety audit and the platform audit,
 * and bumps the policy version so every server rebuilds its engine.
 */
@Injectable()
export class SafetyAdminService {
  constructor(
    private readonly db: TenantDb,
    private readonly safety: SafetyService,
    private readonly admins: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
    private readonly notices: SafetyNotices,
    private readonly screener: MediaScreener,
    private readonly statuses: AccountStatusService,
    private readonly announcements: SystemNoticesService,
  ) {}

  private get col() {
    return this.safety.collections;
  }

  private async actor(ctx: TenantContext, p: PlatformPermission): Promise<Actor> {
    await this.admins.assert(ctx, p);
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    return {
      kind: 'console',
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      name: `${u?.displayName ?? 'Console Admin'} (Console)`,
    };
  }

  /** A new policy version: engines everywhere rebuild, the change is listed in version history. */
  private async bump(
    ctx: TenantContext,
    actor: Actor,
    summary: string,
    action = 'platform.moderation_safety_dictionary',
  ) {
    const s = await this.db.platformSettings.findOneAndUpdate(
      { _id: 'safety' },
      { $inc: { version: 1 }, $set: { updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true, returnDocument: 'after' },
    );
    const version = s?.version ?? 1;
    await this.col.versions.updateOne(
      { _id: version },
      { $set: { at: new Date(), by: actor.name, summary } },
      { upsert: true },
    );
    this.safety.invalidate();
    await this.platformAudit.record({ ctx, action, metadata: { summary, version } });
    await this.safety.audit({ action: 'safety.policy_changed', actor, note: summary });
    this.realtime.toPlatform('platform:changed', { area: 'safety' });
  }

  // ─── overview ─────────────────────────────────────────────────────────────

  async overview(ctx: TenantContext): Promise<SafetyOverview> {
    await this.admins.assert(ctx, 'safety.review');
    const now = Date.now();
    const since = (d: number) => new Date(now - d * DAY);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const blocked = { decision: { $in: ['block', 'block_review', 'hold'] } } as const;
    const [
      { version },
      terms,
      langs,
      rules,
      allow,
      b1,
      b7,
      b30,
      excused,
      support,
      open,
      urgent,
      child,
      appeals,
      accounts,
      held,
      byCat,
      bySurface,
      daily,
      people,
      strikes7,
      reports,
    ] = await Promise.all([
      this.safety.settings(),
      this.col.terms.countDocuments({ tenantId: null }),
      this.col.terms.distinct('language', { tenantId: null }),
      this.col.rules.countDocuments({ tenantId: null }),
      this.col.allow.countDocuments({}),
      this.col.violations.countDocuments({ ...blocked, at: { $gte: today } }),
      this.col.violations.countDocuments({ ...blocked, at: { $gte: since(7) } }),
      this.col.violations.countDocuments({ ...blocked, at: { $gte: since(30) } }),
      this.col.violations.countDocuments({ decision: 'allow_flag', at: { $gte: since(30) } }),
      this.col.violations.countDocuments({ decision: 'support', at: { $gte: since(30) } }),
      this.col.cases.countDocuments({ status: { $in: ['open', 'in_review', 'escalated'] } }),
      this.col.cases.countDocuments({
        status: { $in: ['open', 'in_review', 'escalated'] },
        priority: 'urgent',
      }),
      this.col.cases.countDocuments({
        status: { $in: ['open', 'in_review', 'escalated'] },
        category: 'child_safety',
      }),
      this.col.appeals.countDocuments({ status: { $in: SAFETY_APPEAL_OPEN } }),
      this.col.accounts.find({}).toArray(),
      this.col.cases.countDocuments({ source: 'held', status: { $in: OPEN_CASE } }),
      this.col.violations
        .aggregate<{ _id: string; n: number }>([
          { $match: { ...blocked, at: { $gte: since(30) } } },
          { $group: { _id: '$category', n: { $sum: 1 } } },
          { $sort: { n: -1 } },
        ])
        .toArray(),
      this.col.violations
        .aggregate<{ _id: string; n: number }>([
          { $match: { ...blocked, at: { $gte: since(30) } } },
          { $group: { _id: '$surface', n: { $sum: 1 } } },
          { $sort: { n: -1 } },
        ])
        .toArray(),
      this.col.violations
        .aggregate<{ _id: string; n: number }>([
          { $match: { ...blocked, at: { $gte: since(30) } } },
          {
            $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at' } }, n: { $sum: 1 } },
          },
        ])
        .toArray(),
      this.db.raw.collection('users').countDocuments({ status: 'active' }),
      this.col.violations.countDocuments({ strike: true, at: { $gte: since(7) } }),
      this.col.cases.countDocuments({ source: 'report', status: { $in: OPEN_CASE } }),
    ]);
    const counts = Object.fromEntries(SAFETY_ACCOUNT_STATUSES.map((s) => [s, 0])) as Record<
      SafetyAccountStatus,
      number
    >;
    for (const a of accounts) counts[statusOf(a)]++;
    const locked = accounts.filter((a) => statusOf(a) === 'suspended');
    const days: { day: string; blocked: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now - i * DAY).toISOString().slice(0, 10);
      days.push({ day: d, blocked: daily.find((x) => x._id === d)?.n ?? 0 });
    }
    return {
      engine: { native: true, aiUsed: false, externalServices: false, policyVersion: version },
      dictionary: { terms, languages: langs.length, rules, allowList: allow },
      blocked: { today: b1, last7Days: b7, last30Days: b30 },
      excusedByContext30Days: excused,
      supportCases30Days: support,
      openCases: { total: open, urgent, childSafety: child },
      pendingAppeals: appeals,
      accounts: counts,
      locks: {
        active: locked.length,
        first: locked.filter((a) => (a.suspendedAt?.length ?? 0) <= 1).length,
        extended: locked.filter((a) => (a.suspendedAt?.length ?? 0) > 1).length,
        due: locked.filter((a) => lockDue(a.lock) || (!!a.lock && !a.lock.until)).length,
        permanent: counts.banned,
      },
      held,
      people: {
        total: people,
        warned: accounts.filter((a) => a.points > 0).length,
        repeat: accounts.filter((a) => (a.suspendedAt?.length ?? 0) > 1).length,
        endingSoon: locked.filter((a) => endsSoon(a.lock, now)).length,
        violations7Days: strikes7,
        reports,
      },
      media: await mediaTools(),
      byCategory30Days: byCat.map((c) => ({ category: c._id as never, count: c.n })),
      bySurface30Days: bySurface.map((c) => ({ surface: c._id as never, count: c.n })),
      daily: days,
    };
  }

  // ─── settings ─────────────────────────────────────────────────────────────

  async getSettings(ctx: TenantContext): Promise<SafetySettingsView> {
    await this.admins.assert(ctx, 'safety.review');
    const s = await this.db.platformSettings.findOne({ _id: 'safety' });
    const last = await this.col.versions.findOne({ _id: s?.version ?? 0 });
    return {
      settings: withSafetyDefaults(s?.safety),
      version: s?.version ?? 0,
      updatedAt: s?.updatedAt?.toISOString() ?? null,
      updatedBy: last?.by ?? null,
    };
  }

  async setSettings(ctx: TenantContext, body: unknown): Promise<SafetySettingsView> {
    const actor = await this.actor(ctx, 'safety.manage');
    const settings = parse(SafetySettingsSchema, body);
    const before = withSafetyDefaults(
      (await this.db.platformSettings.findOne({ _id: 'safety' }))?.safety,
    );
    await this.db.platformSettings.updateOne(
      { _id: 'safety' },
      { $set: { safety: settings } },
      { upsert: true },
    );
    const off = Object.entries(settings.surfaces)
      .filter(([, v]) => v === false)
      .map(([k]) => k);
    await this.bump(
      ctx,
      actor,
      `Settings changed${!settings.enabled ? ' (engine switched OFF)' : ''}${off.length ? `; not checked: ${off.join(', ')}` : ''}`,
      'platform.moderation_safety_settings',
    );
    await this.platformAudit.record({
      ctx,
      action: 'platform.moderation_safety_settings',
      metadata: { before, after: settings },
    });
    return this.getSettings(ctx);
  }

  async versions(ctx: TenantContext): Promise<SafetyPolicyVersion[]> {
    await this.admins.assert(ctx, 'safety.review');
    const rows = await this.col.versions.find({}).sort({ _id: -1 }).limit(200).toArray();
    return rows.map((v) => ({
      version: v._id,
      at: v.at.toISOString(),
      by: v.by,
      summary: v.summary,
    }));
  }

  // ─── dictionary ───────────────────────────────────────────────────────────

  async terms(ctx: TenantContext, query: unknown): Promise<SafetyTermPage> {
    await this.admins.assert(ctx, 'safety.review');
    const q = parse(SafetyTermQuerySchema, query);
    const f: Filter<SafetyTermDoc> = { tenantId: null };
    if (q.q) f.key = { $regex: escapeRe(q.q.toLowerCase()) };
    if (q.language) f.language = q.language;
    if (q.category) f.category = q.category;
    if (q.severity) f.severity = q.severity as never;
    if (q.enabled) f.enabled = q.enabled === 'true';
    const [items, total, byLang, byCat] = await Promise.all([
      this.col.terms
        .find(f)
        .sort({ category: 1, language: 1, key: 1 })
        .skip((q.page - 1) * q.pageSize)
        .limit(q.pageSize)
        .toArray(),
      this.col.terms.countDocuments(f),
      this.col.terms
        .aggregate<{ _id: string; n: number }>([
          { $match: { tenantId: null } },
          { $group: { _id: '$language', n: { $sum: 1 } } },
        ])
        .toArray(),
      this.col.terms
        .aggregate<{ _id: string; n: number }>([
          { $match: { tenantId: null } },
          { $group: { _id: '$category', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    return {
      items: items.map(toTerm),
      total,
      page: q.page,
      pageSize: q.pageSize,
      byLanguage: Object.fromEntries(byLang.map((x) => [x._id, x.n])),
      byCategory: Object.fromEntries(byCat.map((x) => [x._id, x.n])),
    };
  }

  async addTerm(
    ctx: TenantContext,
    body: unknown,
    tenantId: string | null = null,
  ): Promise<SafetyTerm> {
    const actor = await this.actor(ctx, 'safety.manage');
    const t = parse(SafetyTermInputSchema, body);
    const key = t.term.normalize('NFC').toLowerCase();
    if (await this.col.terms.findOne({ tenantId, language: t.language, key }))
      throw new AppError('CONFLICT', 'That word is already in this language’s dictionary');
    const doc: SafetyTermDoc = {
      _id: newId(),
      ...t,
      source: tenantId ? 'workspace' : 'console',
      tenantId,
      key,
      updatedAt: new Date(),
      updatedBy: actor.name,
    };
    await this.col.terms.insertOne(doc);
    await this.bump(
      ctx,
      actor,
      `Added “${t.term}” (${t.language}, ${t.category}, severity ${t.severity})`,
    );
    return toTerm(doc);
  }

  async editTerm(ctx: TenantContext, id: string, body: unknown): Promise<SafetyTerm> {
    const actor = await this.actor(ctx, 'safety.manage');
    const patch = parse(SafetyTermPatchSchema, body);
    const cur = await this.col.terms.findOne({ _id: id, tenantId: null });
    if (!cur) throw notFound('Term');
    const set: Partial<SafetyTermDoc> = { ...patch, updatedAt: new Date(), updatedBy: actor.name };
    if (patch.term) set.key = patch.term.normalize('NFC').toLowerCase();
    await this.col.terms.updateOne({ _id: id }, { $set: set });
    await this.bump(
      ctx,
      actor,
      `Edited “${cur.term}”${patch.enabled === false ? ' (switched off)' : patch.enabled === true ? ' (switched on)' : ''}`,
    );
    return toTerm((await this.col.terms.findOne({ _id: id }))!);
  }

  async deleteTerm(ctx: TenantContext, id: string): Promise<void> {
    const actor = await this.actor(ctx, 'safety.manage');
    const cur = await this.col.terms.findOne({ _id: id, tenantId: null });
    if (!cur) throw notFound('Term');
    await this.col.terms.deleteOne({ _id: id });
    if (cur.source === 'seed')
      await this.col.tombstones.updateOne(
        { _id: id },
        { $set: { at: new Date() } },
        { upsert: true },
      );
    await this.bump(ctx, actor, `Deleted “${cur.term}” (${cur.language})`);
  }

  async importTerms(ctx: TenantContext, body: unknown): Promise<SafetyImportResult> {
    const actor = await this.actor(ctx, 'safety.manage');
    const req = parse(SafetyImportSchema, body);
    const rows: { line: number; data: unknown }[] = [];
    const errors: SafetyImportResult['errors'] = [];
    if (req.format === 'json') {
      let arr: unknown;
      try {
        arr = JSON.parse(req.data);
      } catch {
        throw new AppError('VALIDATION_FAILED', 'That isn’t valid JSON');
      }
      if (!Array.isArray(arr))
        throw new AppError('VALIDATION_FAILED', 'Expected a JSON array of terms');
      arr.forEach((d, i) => rows.push({ line: i + 1, data: d }));
    } else {
      const lines = req.data.split(/\r?\n/).filter((l) => l.trim());
      const header = parseCsvLine(lines.shift() ?? '').map((h) => h.trim());
      if (!header.includes('term') || !header.includes('category'))
        throw new AppError(
          'VALIDATION_FAILED',
          'The first CSV row must name the columns, with at least term and category',
        );
      lines.forEach((l, i) => {
        const cells = parseCsvLine(l);
        const o: Record<string, unknown> = {};
        header.forEach((h, x) => {
          const v = (cells[x] ?? '').trim();
          if (v === '') return;
          if (
            ['contextSensitive', 'targeted', 'exact', 'support', 'ambiguous', 'enabled'].includes(h)
          )
            o[h] = /^(true|yes|1)$/i.test(v);
          else if (h === 'severity') o[h] = Number(v);
          else if (h === 'variants')
            o[h] = v
              .split(';')
              .map((x) => x.trim())
              .filter(Boolean);
          else o[h] = v;
        });
        rows.push({ line: i + 2, data: o });
      });
    }
    if (rows.length > 50_000)
      throw new AppError('VALIDATION_FAILED', 'Import at most 50,000 terms at a time');
    let added = 0;
    let updated = 0;
    let skipped = 0;
    const now = new Date();
    for (const r of rows) {
      const p = SafetyTermInputSchema.safeParse(r.data);
      if (!p.success) {
        if (errors.length < 200)
          errors.push({
            line: r.line,
            message: p.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
          });
        continue;
      }
      const t = p.data;
      const key = t.term.normalize('NFC').toLowerCase();
      const cur = await this.col.terms.findOne({ tenantId: null, language: t.language, key });
      if (cur) {
        if (req.mode === 'skip_existing') {
          skipped++;
          continue;
        }
        await this.col.terms.updateOne(
          { _id: cur._id },
          { $set: { ...t, key, updatedAt: now, updatedBy: actor.name } },
        );
        updated++;
      } else {
        await this.col.terms.insertOne({
          _id: newId(),
          ...t,
          key,
          source: 'console',
          tenantId: null,
          updatedAt: now,
          updatedBy: actor.name,
        });
        added++;
      }
    }
    if (added || updated)
      await this.bump(
        ctx,
        actor,
        `Imported ${added} new and ${updated} updated terms (${req.format.toUpperCase()})`,
      );
    return { added, updated, skipped, errors };
  }

  async exportTerms(ctx: TenantContext, format: 'csv' | 'json'): Promise<string> {
    const actor = await this.actor(ctx, 'safety.review');
    const rows = await this.col.terms
      .find({ tenantId: null })
      .sort({ category: 1, language: 1, key: 1 })
      .toArray();
    await this.safety.audit({
      action: 'safety.dictionary_exported',
      actor,
      note: `${rows.length} terms as ${format}`,
    });
    const items = rows.map((t) => ({
      term: t.term,
      language: t.language,
      category: t.category,
      severity: t.severity,
      contextSensitive: t.contextSensitive,
      targeted: t.targeted,
      exact: t.exact,
      support: t.support,
      ambiguous: t.ambiguous ?? false,
      variants: t.variants ?? [],
      enabled: t.enabled,
      note: t.note ?? '',
    }));
    if (format === 'json') return JSON.stringify(items, null, 1);
    const cols = [
      'term',
      'language',
      'category',
      'severity',
      'contextSensitive',
      'targeted',
      'exact',
      'support',
      'ambiguous',
      'variants',
      'enabled',
      'note',
    ] as const;
    const cell = (v: unknown) => {
      const s = Array.isArray(v) ? v.join(';') : String(v);
      // Spreadsheet formula injection: a leading = + - @ is quoted.
      const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    return [cols.join(','), ...items.map((i) => cols.map((c) => cell(i[c])).join(','))].join('\n');
  }

  // ─── rules and allow list ─────────────────────────────────────────────────

  async rules(ctx: TenantContext): Promise<SafetyRule[]> {
    await this.admins.assert(ctx, 'safety.review');
    return (
      await this.col.rules.find({ tenantId: null }).sort({ category: 1, name: 1 }).toArray()
    ).map(toRule);
  }

  private validRule(r: { kind: string; pattern?: string; groups?: string[][] }) {
    if (r.kind === 'pattern' && !safePattern(r.pattern ?? ''))
      throw new AppError(
        'VALIDATION_FAILED',
        'That pattern isn’t valid, or could be slow (no repeats inside repeats, no back-references)',
      );
    if (r.kind === 'combo' && (r.groups ?? []).length < 1)
      throw new AppError('VALIDATION_FAILED', 'Add at least one group of words');
  }

  async addRule(ctx: TenantContext, body: unknown): Promise<SafetyRule> {
    const actor = await this.actor(ctx, 'safety.manage');
    const r = parse(SafetyRuleInputSchema, body);
    this.validRule(r);
    const doc = {
      _id: newId(),
      ...r,
      source: 'console' as const,
      tenantId: null,
      updatedAt: new Date(),
      updatedBy: actor.name,
    } as SafetyRuleDoc;
    await this.col.rules.insertOne(doc);
    await this.bump(ctx, actor, `Added rule “${r.name}”`);
    return toRule(doc);
  }

  async editRule(ctx: TenantContext, id: string, body: unknown): Promise<SafetyRule> {
    const actor = await this.actor(ctx, 'safety.manage');
    const patch = parse(SafetyRulePatchSchema, body);
    const cur = await this.col.rules.findOne({ _id: id, tenantId: null });
    if (!cur) throw notFound('Rule');
    this.validRule({ ...cur, ...patch });
    await this.col.rules.updateOne(
      { _id: id },
      { $set: { ...patch, updatedAt: new Date(), updatedBy: actor.name } as never },
    );
    await this.bump(ctx, actor, `Edited rule “${cur.name}”`);
    return toRule((await this.col.rules.findOne({ _id: id }))!);
  }

  async deleteRule(ctx: TenantContext, id: string): Promise<void> {
    const actor = await this.actor(ctx, 'safety.manage');
    const cur = await this.col.rules.findOne({ _id: id, tenantId: null });
    if (!cur) throw notFound('Rule');
    await this.col.rules.deleteOne({ _id: id });
    if (cur.source === 'seed')
      await this.col.tombstones.updateOne(
        { _id: id },
        { $set: { at: new Date() } },
        { upsert: true },
      );
    await this.bump(ctx, actor, `Deleted rule “${cur.name}”`);
  }

  async allowList(ctx: TenantContext): Promise<SafetyAllowEntry[]> {
    await this.admins.assert(ctx, 'safety.review');
    return (await this.col.allow.find({}).sort({ phrase: 1 }).toArray()).map((a) => ({
      id: a._id,
      phrase: a.phrase,
      language: a.language as never,
      note: a.note,
      updatedAt: a.updatedAt.toISOString(),
      updatedBy: a.updatedBy,
    }));
  }

  async addAllow(ctx: TenantContext, body: unknown): Promise<void> {
    const actor = await this.actor(ctx, 'safety.manage');
    const a = parse(SafetyAllowInputSchema, body);
    await this.col.allow.insertOne({
      _id: newId(),
      ...a,
      updatedAt: new Date(),
      updatedBy: actor.name,
    });
    await this.bump(ctx, actor, `Always allowed: “${a.phrase}”`);
  }

  async deleteAllow(ctx: TenantContext, id: string): Promise<void> {
    const actor = await this.actor(ctx, 'safety.manage');
    const a = await this.col.allow.findOneAndDelete({ _id: id });
    if (!a) throw notFound('Exception');
    await this.bump(ctx, actor, `Removed exception “${a.phrase}”`);
  }

  async test(ctx: TenantContext, body: unknown) {
    await this.admins.assert(ctx, 'safety.review');
    const t = parse(SafetyTestSchema, body);
    return this.safety.test(t.text, t.surface, t.previous);
  }

  // ─── people ───────────────────────────────────────────────────────────────

  private async personRow(who: Identity, acct?: SafetyAccountDoc | null): Promise<SafetyPerson> {
    const p = await this.safety.personOf(who);
    const a =
      acct === undefined
        ? await this.col.accounts.findOne({ _id: accountId(who.tenantId, who.userId) })
        : acct;
    return {
      ...who,
      name: p.name,
      email: p.email,
      workspace: p.workspace,
      status: a ? statusOf(a) : 'active',
    };
  }

  // ─── cases ────────────────────────────────────────────────────────────────

  private async summary(c: SafetyCaseDoc): Promise<SafetyCaseSummary> {
    const reporter = c.reporters[0] ? await this.personRow(c.reporters[0]) : null;
    return {
      caseId: c._id,
      caseNo: c.caseNo,
      source: c.source,
      status: c.status,
      priority: c.priority,
      category: c.category,
      severity: c.severity,
      surface: c.surface,
      subject: c.subject ? await this.personRow(c.subject) : null,
      reporter,
      reports: c.reporters.length,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    };
  }

  async cases(ctx: TenantContext, query: unknown): Promise<SafetyCasePage> {
    await this.admins.assert(ctx, 'safety.review');
    const q = parse(SafetyCaseQuerySchema, query);
    const f: Filter<SafetyCaseDoc> = {};
    if (q.status !== 'all') f.status = q.status;
    if (q.category) f.category = q.category;
    if (q.priority) f.priority = q.priority;
    if (q.source) f.source = q.source;
    if (q.q) f.caseNo = { $regex: escapeRe(q.q.toUpperCase()) };
    const pri = { urgent: 0, high: 1, normal: 2, low: 3 };
    const [rows, total] = await Promise.all([
      this.col.cases.find(f).sort({ createdAt: -1 }).limit(1000).toArray(),
      this.col.cases.countDocuments(f),
    ]);
    rows.sort(
      (a, b) => pri[a.priority] - pri[b.priority] || b.createdAt.getTime() - a.createdAt.getTime(),
    );
    const page = rows.slice((q.page - 1) * PAGE, q.page * PAGE);
    return {
      items: await Promise.all(page.map((c) => this.summary(c))),
      total,
      page: q.page,
      pageSize: PAGE,
    };
  }

  async caseDetail(ctx: TenantContext, id: string): Promise<SafetyCaseDetail> {
    await this.admins.assert(ctx, 'safety.review');
    const c = await this.col.cases.findOne({ $or: [{ _id: id }, { caseNo: id.toUpperCase() }] });
    if (!c) throw notFound('Case');
    const subj = c.subject
      ? await this.col.accounts.findOne({ _id: accountId(c.subject.tenantId, c.subject.userId) })
      : null;
    return {
      ...(await this.summary(c)),
      target: c.target,
      matches: c.matches,
      contexts: c.contexts,
      reason: c.reason,
      details: c.details,
      evidenceHash: c.evidenceHash,
      evidenceKept: !!c.evidence,
      files: c.files,
      media: await this.caseMedia(c),
      history: c.history.map((h) => ({
        at: h.at.toISOString(),
        by: h.by,
        action: h.action,
        note: h.note,
      })),
      subjectStanding: subj
        ? { status: statusOf(subj), points: subj.points, restrictions: restrictionsOf(subj) }
        : null,
      legalHold: c.legalHold,
    };
  }

  private async caseMedia(c: SafetyCaseDoc): Promise<SafetyCaseDetail['media']> {
    if (!c.media) return null;
    const a = await this.db
      .for(c.media.tenantId)
      .attachments.findOne({ _id: c.media.attachmentId });
    return {
      type: c.files[0]?.type ?? '',
      name: c.files[0]?.name ?? '',
      why: c.media.why,
      state: a?.screen?.status ?? null,
      kept: !!(a?.storageKey ?? a?.screen?.key),
    };
  }

  /** The file behind a case. Every look is audited, like the text. */
  async openCaseMedia(ctx: TenantContext, id: string) {
    const actor = await this.actor(ctx, 'safety.review');
    const c = await this.col.cases.findOne({ _id: id });
    if (!c?.media) throw notFound('File');
    const out = await this.screener.open(c);
    await this.safety.audit({
      action: 'safety.file_viewed',
      actor,
      subject: c.subject,
      caseNo: c.caseNo,
      category: c.category,
    });
    return out;
  }

  /** Shows the preserved text. Every look is audited. */
  async revealEvidence(ctx: TenantContext, id: string): Promise<{ text: string }> {
    const actor = await this.actor(ctx, 'safety.review');
    const c = await this.col.cases.findOne({ _id: id });
    if (!c) throw notFound('Case');
    if (!c.evidence)
      throw new AppError('NOT_FOUND', 'The evidence for this case is no longer kept');
    await this.col.cases.updateOne(
      { _id: id },
      {
        $push: { history: { at: new Date(), by: actor.name, action: 'evidence_viewed', note: '' } },
      },
    );
    await this.safety.audit({
      action: 'safety.evidence_viewed',
      actor,
      subject: c.subject,
      caseNo: c.caseNo,
      evidenceRef: c.evidenceHash,
    });
    await this.platformAudit.record({
      ctx,
      action: 'platform.moderation_safety_evidence',
      metadata: { caseNo: c.caseNo },
    });
    return { text: decryptSecret(c.evidence) };
  }

  async actOnCase(ctx: TenantContext, id: string, body: unknown): Promise<SafetyCaseDetail> {
    await this.actor(ctx, 'safety.review');
    const req = parse(SafetyActionSchema, body);
    const actor = await this.actor(ctx, permissionFor(req.action));
    const c = await this.col.cases.findOne({ _id: id });
    if (!c) throw notFound('Case');
    // Someone who asked for help is never punished from their support case (docs/safety.md).
    if (
      c.source === 'support' &&
      ['warn', 'restrict_publishing', 'restrict_messaging', 'suspend', 'ban'].includes(req.action)
    )
      throw new AppError(
        'VALIDATION_FAILED',
        'This person asked for help: a support case can’t be used to restrict them',
      );
    let status: SafetyCaseDoc['status'] = 'actioned';
    let legalHold = c.legalHold;
    if (req.action === 'dismiss') status = 'dismissed';
    else if (req.action === 'approve_content') {
      if (c.media) await this.safety.decideMedia(c, true);
      else await this.safety.allowHeld(c);
      status = 'dismissed';
    } else if (req.action === 'block_file') {
      await this.safety.decideMedia(c, false);
    } else if (req.action === 'escalate') status = 'escalated';
    else if (req.action === 'legal_hold') {
      legalHold = !c.legalHold;
      status = c.status;
    } else if (req.action === 'remove_content') {
      if (c.target.type !== 'message' || !c.target.id || !c.subject)
        throw new AppError(
          'VALIDATION_FAILED',
          'Only reported messages can be removed here. Network posts and statuses are removed under Network reports.',
        );
      await this.safety.removeMessage(c.subject.tenantId, c.target.id, ctx.userId);
      await this.safety.audit({
        action: 'safety.content_removed',
        actor,
        subject: c.subject,
        caseNo: c.caseNo,
        note: req.note,
      });
    } else {
      if (!c.subject) throw new AppError('VALIDATION_FAILED', 'This case has no person to act on');
      if (req.action === 'suspend') await this.mayShorten(ctx, c.subject, req.hours);
      await this.safety.enforce(c.subject, req.action, {
        hours: req.hours,
        note: req.note,
        actor,
        caseNo: c.caseNo,
        clearRecord: req.clearRecord,
        violationId: req.violationId,
      });
      if (req.action === 'lift' || req.action === 'reactivate')
        await this.closeAppeals(c.subject, actor.name);
    }
    const closing = status === 'actioned' || status === 'dismissed';
    const { settings } = await this.safety.settings();
    await this.col.cases.updateOne(
      { _id: id },
      {
        $set: {
          status,
          legalHold,
          updatedAt: new Date(),
          evidenceExpiresAt:
            closing && !legalHold
              ? new Date(Date.now() + settings.retention.evidenceDays * DAY)
              : null,
          ...(req.action === 'escalate' ? { priority: 'urgent' as const } : {}),
        },
        $push: { history: { at: new Date(), by: actor.name, action: req.action, note: req.note } },
      },
    );
    await this.platformAudit.record({
      ctx,
      action:
        req.action === 'ban'
          ? 'platform.moderation_safety_ban'
          : req.action === 'reactivate'
            ? 'platform.moderation_safety_reactivate'
            : 'platform.moderation_safety_action',
      metadata: { caseNo: c.caseNo, action: req.action, note: req.note },
    });
    this.realtime.toPlatform('platform:changed', { area: 'safety' });
    return this.caseDetail(ctx, id);
  }

  // ─── accounts ─────────────────────────────────────────────────────────────

  private async row(a: SafetyAccountDoc): Promise<SafetyAccountRow> {
    const u = await this.db
      .for(a.tenantId)
      .users.findOne({ _id: a.userId }, { projection: { department: 1 } });
    return {
      department: u?.department ?? null,
      person: await this.personRow({ tenantId: a.tenantId, userId: a.userId }, a),
      points: a.points,
      restrictions: restrictionsOf(a),
      violations: a.violations,
      lastViolationAt: a.lastViolationAt?.toISOString() ?? null,
      bannedAt: a.banned?.at.toISOString() ?? null,
      bannedBy: a.banned?.by ?? null,
      openCases: await this.col.cases.countDocuments({
        'subject.tenantId': a.tenantId,
        'subject.userId': a.userId,
        status: { $in: OPEN_CASE },
      }),
      suspensions: a.suspendedAt?.length ?? 0,
      lock: lockView(a.lock),
      shown: await this.statuses.card(a),
    };
  }

  async accounts(ctx: TenantContext, query: unknown): Promise<SafetyAccountPage> {
    await this.admins.assert(ctx, 'safety.review');
    const q = parse(SafetyAccountQuerySchema, query);
    const f: Filter<SafetyAccountDoc> = {};
    if (q.q) f._id = { $in: await this.search(q.q) };
    let rows = await this.col.accounts.find(f).sort({ updatedAt: -1 }).limit(2000).toArray();
    // People without a record yet: found by a search, so they can be acted on too.
    if (q.q && (q.status === 'all' || q.status === 'active')) {
      const have = new Set(rows.map((a) => a._id));
      for (const id of (f._id as { $in: string[] }).$in) {
        if (have.has(id) || rows.length >= 200) continue;
        const [tenantId, userId] = id.split(':') as [string, string];
        rows.push(await this.safety.accountPreview({ tenantId, userId }));
      }
    }
    if (q.status === 'locked') rows = rows.filter((a) => statusOf(a) === 'suspended');
    else if (q.status === 'due')
      rows = rows.filter(
        (a) => statusOf(a) === 'suspended' && (lockDue(a.lock) || (!!a.lock && !a.lock.until)),
      );
    else if (q.status === 'ending')
      rows = rows.filter((a) => statusOf(a) === 'suspended' && endsSoon(a.lock));
    else if (q.status === 'repeat') rows = rows.filter((a) => (a.suspendedAt?.length ?? 0) > 1);
    else if (q.status === 'strikes') rows = rows.filter((a) => a.points > 0);
    else if (q.status === 'extended')
      rows = rows.filter((a) => statusOf(a) === 'suspended' && (a.suspendedAt?.length ?? 0) > 1);
    else if (q.status !== 'all') rows = rows.filter((a) => statusOf(a) === q.status);
    const page = rows.slice((q.page - 1) * PAGE, q.page * PAGE);
    return {
      items: await Promise.all(page.map((a) => this.row(a))),
      total: rows.length,
      page: q.page,
      pageSize: PAGE,
    };
  }

  /** Account ids matching a name, email, user ID, workspace or department. */
  private async search(text: string): Promise<string[]> {
    const re = { $regex: escapeRe(text), $options: 'i' };
    const tenants = await this.db.tenants
      .find({ $or: [{ name: re }, { _id: text }] }, { projection: { _id: 1 } })
      .limit(20)
      .toArray();
    const users = await this.db.raw
      .collection<{ _id: string; tenantId: string }>('users')
      .find(
        {
          $or: [
            { _id: text },
            { email: re },
            { displayName: re },
            { department: re },
            { tenantId: { $in: tenants.map((t) => t._id) } },
          ],
        },
        { projection: { _id: 1, tenantId: 1 } },
      )
      .limit(500)
      .toArray();
    return users.map((u) => accountId(u.tenantId, u._id));
  }

  /** Find someone by email across every workspace (to act before anything was reported). */
  async findByEmail(ctx: TenantContext, email: string): Promise<SafetyPerson[]> {
    await this.admins.assert(ctx, 'safety.review');
    const e = email.trim().toLowerCase();
    if (!e) return [];
    const users = await this.db.raw
      .collection<{ _id: string; tenantId: string; email: string }>('users')
      .find({ email: e }, { projection: { _id: 1, tenantId: 1 } })
      .limit(20)
      .toArray();
    return Promise.all(users.map((u) => this.personRow({ tenantId: u.tenantId, userId: u._id })));
  }

  async accountDetail(
    ctx: TenantContext,
    tenantId: string,
    userId: string,
  ): Promise<SafetyAccountDetail> {
    await this.admins.assert(ctx, 'safety.review');
    const who = { tenantId, userId };
    const a =
      (await this.col.accounts.findOne({ _id: accountId(tenantId, userId) })) ??
      (await this.safety.account(who));
    const [standing, history, cases] = await Promise.all([
      this.safety.standing(who),
      this.col.audit
        .find({ 'subject.tenantId': tenantId, 'subject.userId': userId })
        .sort({ at: -1 })
        .limit(100)
        .toArray(),
      this.col.cases
        .find({ 'subject.tenantId': tenantId, 'subject.userId': userId })
        .sort({ createdAt: -1 })
        .limit(50)
        .toArray(),
    ]);
    return {
      ...(await this.row(a)),
      standing,
      history: history.map((h) => ({
        at: h.at.toISOString(),
        by: h.actor.name,
        action: h.action,
        prevStatus: h.prevStatus ?? '',
        newStatus: h.newStatus ?? '',
        note: h.note,
        caseNo: h.caseNo,
      })),
      cases: await Promise.all(cases.map((c) => this.summary(c))),
    };
  }

  /** Ending a suspension sooner gives access back, so it needs the same right as unblocking. */
  private async mayShorten(ctx: TenantContext, who: Identity, hours?: number) {
    const a = await this.col.accounts.findOne({ _id: accountId(who.tenantId, who.userId) });
    if (!a?.lock || statusOf(a) !== 'suspended') return;
    const { lock } = a;
    const end = Date.now() + (hours ?? 0) * 3_600_000;
    if (!lock.until || end < lock.until.getTime()) await this.admins.assert(ctx, 'safety.ban');
  }

  async actOnAccount(
    ctx: TenantContext,
    tenantId: string,
    userId: string,
    body: unknown,
  ): Promise<SafetyAccountDetail> {
    await this.actor(ctx, 'safety.review');
    const req = parse(SafetyActionSchema, body);
    if (
      [
        'dismiss',
        'approve_content',
        'escalate',
        'legal_hold',
        'remove_content',
        'block_file',
      ].includes(req.action)
    )
      throw new AppError('VALIDATION_FAILED', 'That action is for cases');
    const actor = await this.actor(ctx, permissionFor(req.action));
    const user = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { _id: 1 } });
    if (!user) throw notFound('Person');
    if (tenantId === ctx.tenantId && userId === ctx.userId)
      throw forbidden('You can’t act on your own account');
    if (req.action === 'suspend' && !req.noEnd)
      await this.mayShorten(ctx, { tenantId, userId }, req.hours);
    await this.safety.enforce({ tenantId, userId }, req.action, {
      hours: req.hours,
      note: req.note,
      actor,
      clearRecord: req.clearRecord,
      violationId: req.violationId,
      noEnd: req.noEnd,
      category: req.category,
      notify: req.notify,
    });
    if (req.action === 'lift' || req.action === 'reactivate')
      await this.closeAppeals({ tenantId, userId }, actor.name);
    await this.platformAudit.record({
      ctx,
      action:
        req.action === 'ban'
          ? 'platform.moderation_safety_ban'
          : req.action === 'reactivate'
            ? 'platform.moderation_safety_reactivate'
            : 'platform.moderation_safety_action',
      tenantId,
      metadata: { userId, action: req.action, note: req.note },
    });
    this.realtime.toPlatform('platform:changed', { area: 'safety' });
    return this.accountDetail(ctx, tenantId, userId);
  }

  /**
   * "SampConnect Security Announcement": names a restricted account to a whole workspace or to
   * everyone. Never automatic: a Console Admin decides, writes the words and confirms.
   */
  async announce(
    ctx: TenantContext,
    tenantId: string,
    userId: string,
    body: unknown,
    ip: string | null,
  ): Promise<{ ok: true }> {
    const actor = await this.actor(ctx, 'safety.ban');
    const req = parse(SafetyAnnouncementSchema, body);
    const who = { tenantId, userId };
    const a = await this.col.accounts.findOne({ _id: accountId(tenantId, userId) });
    const shown = a && (await this.statuses.card(a));
    if (!shown)
      throw new AppError('VALIDATION_FAILED', 'Only a restricted account can be announced');
    const accounts = await this.safety.identities(who);
    const network = await this.db.tenants.findOne(
      { slug: NETWORK_TENANT_SLUG },
      { projection: { _id: 1 } },
    );
    const tenantIds = accounts.map((x) => x.tenantId).filter((id) => id !== network?._id);
    if (req.audience === 'workspace' && !tenantIds.length)
      throw new AppError('VALIDATION_FAILED', 'This person isn’t in a workspace');
    const id = newId();
    // Never longer than the restriction itself.
    const end = Math.min(
      Date.now() + req.days * DAY,
      shown.until ? Date.parse(shown.until) : Infinity,
    );
    await this.announcements.saveAnnouncement(
      ctx,
      null,
      {
        title: SECURITY_ANNOUNCEMENT_TITLE,
        text: req.text,
        tone: shown.status === 'lifted' ? 'success' : 'warning',
        link: null,
        audience: req.audience === 'everyone' ? 'everyone' : 'workspaces',
        tenantIds: req.audience === 'everyone' ? [] : tenantIds,
        planIds: [],
        startsAt: null,
        endsAt: new Date(end).toISOString(),
        dismissible: true,
      },
      ip,
      id,
    );
    if (shown.status !== 'lifted')
      await this.col.accounts.updateOne({ _id: a!._id }, { $push: { announced: id } });
    await this.safety.audit({
      action: 'safety.announced',
      actor,
      subject: who,
      caseNo: a!.lock?.caseNo ?? a!.banned?.caseNo ?? null,
      note: `${req.audience === 'everyone' ? 'To everyone' : 'To the workspace'}: ${req.text}`,
    });
    return { ok: true };
  }

  // ─── appeals ──────────────────────────────────────────────────────────────

  private async appealRows(rows: SafetyAppealDoc[]): Promise<SafetyAppealRow[]> {
    const views = await this.safety.appealViews(rows);
    return Promise.all(
      rows.map(async (a, i) => ({
        ...views[i]!,
        person: await this.personRow({ tenantId: a.tenantId, userId: a.userId }),
        enforcement: a.enforcement,
        category: a.category ?? null,
        decidedBy: a.decidedBy,
      })),
    );
  }

  async appeals(ctx: TenantContext, status: string): Promise<SafetyAppealRow[]> {
    await this.admins.assert(ctx, 'safety.review');
    const f: Filter<SafetyAppealDoc> =
      status === 'all'
        ? {}
        : status === 'decided'
          ? { status: { $nin: SAFETY_APPEAL_OPEN } }
          : { status: { $in: SAFETY_APPEAL_OPEN } };
    return this.appealRows(
      await this.col.appeals.find(f).sort({ createdAt: -1 }).limit(200).toArray(),
    );
  }

  /** The account was given back directly: its open appeal has nothing left to decide. */
  private async closeAppeals(who: Identity, by: string) {
    const ids = await this.safety.identities(who);
    await this.col.appeals.updateMany(
      {
        status: { $in: SAFETY_APPEAL_OPEN },
        $or: ids.map((i) => ({ tenantId: i.tenantId, userId: i.userId })),
      },
      {
        $set: {
          status: 'closed',
          decisionNote: 'Your account was restored.',
          decidedBy: by,
          decidedAt: new Date(),
          updatedAt: new Date(),
        },
      },
    );
  }

  async decideAppeal(ctx: TenantContext, id: string, body: unknown): Promise<SafetyAppealRow> {
    await this.actor(ctx, 'safety.review');
    const req = parse(SafetyAppealDecisionSchema, body);
    const final = req.decision !== 'review' && req.decision !== 'ask';
    // Reviewers may read and ask. Only a Console Admin decides.
    const actor = await this.actor(ctx, final ? 'safety.ban' : 'safety.review');
    if (req.decision !== 'review' && req.note.length < 3)
      throw new AppError('VALIDATION_FAILED', 'Write a few words: the person reads them');
    const now = new Date();
    const status = (
      {
        review: 'under_review',
        ask: 'info_required',
        accept: 'approved',
        reject: 'rejected',
        close: 'closed',
      } as const
    )[req.decision];
    // Two people deciding at once: the first one wins.
    const appeal = await this.col.appeals.findOneAndUpdate(
      { _id: id, status: { $in: SAFETY_APPEAL_OPEN } },
      {
        $set: {
          status,
          updatedAt: now,
          ...(final ? { decisionNote: req.note, decidedBy: actor.name, decidedAt: now } : {}),
        },
        ...(req.note
          ? {
              $push: {
                thread: {
                  at: now,
                  from: 'console' as const,
                  by: actor.name,
                  text: req.note,
                  files: [],
                },
              },
            }
          : {}),
      },
      { returnDocument: 'after' },
    );
    if (!appeal) {
      if (!(await this.col.appeals.findOne({ _id: id }))) throw notFound('Appeal');
      throw new AppError('CONFLICT', 'This appeal was already decided');
    }
    const who = { tenantId: appeal.tenantId, userId: appeal.userId };
    if (req.decision === 'accept') {
      const acct = await this.safety.account(who);
      await this.safety.enforce(who, acct.banned ? 'reactivate' : 'lift', {
        note: `Appeal ${appeal.appealNo} approved: ${req.note}`,
        actor,
        caseNo: appeal.caseNo,
        clearRecord: req.clearRecord,
      });
    } else if (final) await this.safety.setAppealPending(who, false);
    await this.safety.audit({
      action: final ? 'safety.appeal_decided' : 'safety.appeal_updated',
      actor,
      subject: who,
      caseNo: appeal.caseNo,
      category: appeal.category ?? null,
      appealStatus: status,
      note: req.note,
    });
    await this.platformAudit.record({
      ctx,
      action: 'platform.moderation_safety_appeal',
      metadata: { appealNo: appeal.appealNo, decision: req.decision },
    });
    const { settings } = await this.safety.settings();
    this.notices.appeal(who, settings, { appealNo: appeal.appealNo, status, note: req.note });
    this.realtime.toUser(who.tenantId, who.userId, 'safety:changed', { kind: 'standing' });
    this.realtime.toPlatform('platform:changed', { area: 'safety' });
    return (await this.appealRows([appeal]))[0]!;
  }

  // ─── audit ────────────────────────────────────────────────────────────────

  async auditPage(ctx: TenantContext, query: unknown): Promise<SafetyAuditPage> {
    await this.admins.assert(ctx, 'safety.review');
    const q = parse(SafetyAuditQuerySchema, query);
    const f: Filter<import('./store.js').SafetyAuditDoc> = {};
    if (q.action) f.action = q.action;
    if (q.q) {
      const re = { $regex: escapeRe(q.q), $options: 'i' };
      f.$or = [{ caseNo: re }, { 'subject.name': re }, { 'actor.name': re }, { note: re }];
    }
    const [rows, total] = await Promise.all([
      this.col.audit
        .find(f)
        .sort({ at: -1 })
        .skip((q.page - 1) * PAGE)
        .limit(PAGE)
        .toArray(),
      this.col.audit.countDocuments(f),
    ]);
    return {
      items: rows.map((r) => ({
        id: r._id,
        at: r.at.toISOString(),
        action: r.action,
        actor: { kind: r.actor.kind, name: r.actor.name },
        subject: r.subject,
        workspaceId: r.workspaceId,
        caseNo: r.caseNo,
        reportId: r.reportId,
        category: r.category,
        ruleId: r.ruleId,
        prevStatus: r.prevStatus,
        newStatus: r.newStatus,
        note: r.note,
        evidenceRef: r.evidenceRef,
        appealStatus: r.appealStatus,
      })),
      total,
      page: q.page,
      pageSize: PAGE,
    };
  }
}

function toTerm(t: SafetyTermDoc): SafetyTerm {
  return {
    id: t._id,
    term: t.term,
    language: t.language as never,
    category: t.category,
    severity: t.severity,
    contextSensitive: t.contextSensitive,
    targeted: t.targeted,
    exact: t.exact,
    support: t.support,
    ambiguous: t.ambiguous ?? false,
    variants: t.variants ?? [],
    enabled: t.enabled,
    note: t.note ?? '',
    source: t.source,
    tenantId: t.tenantId,
    updatedAt: t.updatedAt.toISOString(),
    updatedBy: t.updatedBy,
  };
}

function toRule(r: SafetyRuleDoc): SafetyRule {
  return {
    id: r._id,
    name: r.name,
    kind: r.kind,
    category: r.category,
    severity: r.severity,
    groups: r.groups,
    within: r.within,
    pattern: r.pattern,
    surfaces: r.surfaces,
    contextSensitive: r.contextSensitive,
    targeted: r.targeted,
    support: r.support,
    ambiguous: r.ambiguous ?? false,
    enabled: r.enabled,
    note: r.note,
    source: r.source,
    tenantId: r.tenantId,
    updatedAt: r.updatedAt.toISOString(),
    updatedBy: r.updatedBy,
  };
}

/** One CSV line with quoted cells ("a, b" and "" escapes). */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export const SAFETY_CATEGORY_IDS = SAFETY_CATEGORIES;

/** Taking access away for good, and giving it back, is for Console Admins. */
/** What gives an account back or changes its record is for Console Admins. */
const permissionFor = (action: string): PlatformPermission =>
  ['ban', 'reactivate', 'lift', 'reset_strikes', 'dismiss_violation', 'disclose'].includes(action)
    ? 'safety.ban'
    : 'safety.review';

/** Opens by itself within a day. */
const endsSoon = (l: SafetyLockDoc | null | undefined, now = Date.now()) =>
  !!l?.until && l.until.getTime() > now && l.until.getTime() - now < DAY;
