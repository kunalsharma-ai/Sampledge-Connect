import { createHash } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { Redis } from 'ioredis';
import {
  REPORT_REASON_CATEGORY,
  SAFETY_CATEGORY_INFO,
  SafetyAppealSchema,
  SafetyPublicAppealSchema,
  SafetyReportSchema,
  safetyBlockMessage,
  type SafetyAccountAction,
  type SafetyAccountStatus,
  type SafetyAppealView,
  type SafetyBlockDetails,
  type SafetyCategory,
  type SafetyCheckResult,
  type SafetyMatch,
  type SafetyPriority,
  type SafetyReportReason,
  type SafetyRestriction,
  type SafetySettings,
  type SafetySeverity,
  type SafetyStanding,
  type SafetySurface,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { SessionService } from '../auth/session.service.js';
import { LinkedIdentity, type Identity } from '../network/linked-identity.js';
import { encryptSecret } from '../integration-settings/cipher.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import {
  compile,
  type CompiledEngine,
  type EngineRule,
  type EngineTerm,
} from './engine/matcher.js';
import { compact } from './engine/normalize.js';
import { withSafetyDefaults } from './engine/defaults.js';
import { SEED_ALLOW, SEED_VERSION, seedRules, seedTerms } from './seed/index.js';
import { SafetyGate } from './gate.js';
import {
  accountId,
  caseRef,
  safetyCollections,
  type SafetyAccountDoc,
  type SafetyAuditDoc,
  type SafetyCaseDoc,
  type SafetyRuleDoc,
  type SafetyTermDoc,
} from './store.js';
import { runJob } from '../health/jobs.js';

const DAY = 86_400_000;
const CHECK_EVERY_MS = 10_000;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export interface Actor {
  kind: 'system' | 'console' | 'workspace' | 'user';
  tenantId: string | null;
  userId: string | null;
  name: string;
}
export const SYSTEM: Actor = {
  kind: 'system',
  tenantId: null,
  userId: null,
  name: 'SampConnect safety engine',
};

export interface CheckInput {
  surface: SafetySurface;
  texts: (string | null | undefined)[];
  /** Chat the text goes to (split-message and duplicate checks). */
  conversationId?: string | null;
  mentions?: boolean;
  files?: { name: string; type: string; size: number }[];
  /** What it is, once saved (message, status, post id…), for the case. */
  target?: { type: 'submission'; id: string | null };
}

/** Which safety surface a chat is. My Personal Space has no audience, so it is not checked. */
export function chatSurface(c: {
  kind: string;
  communityId?: string | null;
}): SafetySurface | null {
  if (c.kind === 'personal') return null;
  if (c.communityId) return 'community';
  if (c.kind === 'dm') return 'chat_direct';
  if (c.kind === 'group') return 'chat_group';
  return 'channel';
}

/** The account status each ladder step leads to (as the console and the person see it). */
const LADDER_STATUS: Record<string, SafetyAccountStatus> = {
  warning: 'warned',
  restrict_publishing: 'restricted',
  restrict_messaging: 'restricted',
  suspend: 'suspended',
  ban_review: 'under_review',
};

const MESSAGING: SafetySurface[] = [
  'chat_direct',
  'chat_group',
  'channel',
  'community',
  'meeting_chat',
];

/**
 * Platform safety (docs/safety.md): the one pipeline every piece of user text goes through
 * before it is saved or delivered, plus account enforcement, reports, cases and appeals.
 * Native rules only: no AI, no machine learning, nothing sent to an outside service.
 */
@Injectable()
export class SafetyService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('SafetyService');
  private readonly col;
  private cache: {
    version: number;
    checkedAt: number;
    settings: SafetySettings;
    base: CompiledEngine;
    tenants: Map<string, CompiledEngine | null>;
  } | null = null;
  private building: Promise<NonNullable<typeof this.cache>> | null = null;
  private sweep: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly gate: SafetyGate,
    private readonly sessions: SessionService,
    private readonly realtime: RealtimePublisher,
    private readonly linked: LinkedIdentity,
    private readonly rateLimit: RateLimitService,
    private readonly platformAudit: PlatformAudit,
    private readonly moduleRef: ModuleRef,
  ) {
    this.col = safetyCollections(db);
  }

  async onModuleInit() {
    try {
      await this.seed();
    } catch (e) {
      this.log.error(`Seeding safety dictionaries failed: ${(e as Error).message}`);
    }
    this.sweep = setInterval(
      () => void runJob('safety.retention', () => this.retention()),
      3_600_000,
    );
    this.sweep.unref?.();
  }
  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

  // ─── dictionaries, settings, engine ───────────────────────────────────────

  /** Adds shipped terms and rules that aren't in the database yet (never re-adds deleted ones). */
  async seed(force = false) {
    const s = await this.db.platformSettings.findOne({ _id: 'safety' });
    const seeded = (s as { seedVersion?: number } | null)?.seedVersion ?? 0;
    if (!force && seeded >= SEED_VERSION) return;
    const dead = new Set(
      (await this.col.tombstones.find({}, { projection: { _id: 1 } }).toArray()).map((t) => t._id),
    );
    const now = new Date();
    const terms = seedTerms().filter((t) => !dead.has(t._id));
    for (let i = 0; i < terms.length; i += 500) {
      const ops = terms.slice(i, i + 500).map((t) => ({
        updateOne: {
          filter: { _id: t._id },
          update: {
            $setOnInsert: {
              ...t,
              variants: [],
              note: '',
              source: 'seed' as const,
              tenantId: null,
              key: t.term.normalize('NFC').toLowerCase(),
              updatedAt: now,
              updatedBy: null,
            },
          },
          upsert: true,
        },
      }));
      await this.col.terms.bulkWrite(ops as never, { ordered: false });
      // An upgrade also corrects shipped terms nobody has touched. A Console change always wins.
      if (seeded)
        await this.col.terms.bulkWrite(
          terms.slice(i, i + 500).map((t) => ({
            updateOne: {
              filter: { _id: t._id, source: 'seed' as const, updatedBy: null },
              update: {
                $set: {
                  severity: t.severity,
                  contextSensitive: t.contextSensitive,
                  targeted: t.targeted,
                  exact: t.exact,
                  ambiguous: t.ambiguous,
                  enabled: t.enabled,
                },
              },
            },
          })),
          { ordered: false },
        );
    }
    if (seeded < 2)
      for (const phrase of SEED_ALLOW)
        await this.col.allow.updateOne(
          { _id: `seed_allow_${phrase.replace(/ /g, '_')}` },
          {
            $setOnInsert: { phrase, language: 'any', note: '', updatedAt: now, updatedBy: null },
          },
          { upsert: true },
        );
    for (const r of seedRules()) {
      if (dead.has(r._id)) continue;
      const rule = {
        ...r,
        within: r.within ?? null,
        pattern: r.pattern ?? '',
        surfaces: r.surfaces ?? [],
        contextSensitive: r.contextSensitive ?? false,
        targeted: r.targeted ?? false,
        support: r.support ?? false,
        ambiguous: r.ambiguous ?? false,
        enabled: r.enabled ?? true,
        note: r.note ?? '',
        groups: r.groups ?? [],
        source: 'seed' as const,
        tenantId: null,
        updatedAt: now,
        updatedBy: null,
      };
      const { _id, ...fields } = rule;
      const done = await this.col.rules.updateOne(
        { _id, source: 'seed', updatedBy: null },
        { $set: fields as never },
      );
      if (!done.matchedCount)
        await this.col.rules.updateOne(
          { _id },
          { $setOnInsert: fields as never },
          { upsert: true },
        );
    }
    await this.db.platformSettings.updateOne(
      { _id: 'safety' },
      { $set: { seedVersion: SEED_VERSION, updatedAt: now } as never, $inc: { version: 1 } },
      { upsert: true },
    );
    this.cache = null;
  }

  async settings(): Promise<{ settings: SafetySettings; version: number }> {
    const c = await this.compiled();
    return { settings: c.settings, version: c.version };
  }

  /** Called after any Console change: rebuild here at once, other servers within 10 s. */
  invalidate() {
    this.cache = null;
  }

  private async compiled() {
    const now = Date.now();
    if (this.cache && now - this.cache.checkedAt < CHECK_EVERY_MS) return this.cache;
    const doc = await this.db.platformSettings.findOne(
      { _id: 'safety' },
      { projection: { version: 1 } },
    );
    const version = doc?.version ?? 0;
    if (this.cache && this.cache.version === version) {
      this.cache.checkedAt = now;
      return this.cache;
    }
    this.building ??= this.build().finally(() => (this.building = null));
    return this.building;
  }

  private async build() {
    const doc = await this.db.platformSettings.findOne({ _id: 'safety' });
    const settings = withSafetyDefaults(doc?.safety);
    const [terms, rules, allow] = await Promise.all([
      this.col.terms.find({ tenantId: null, enabled: true }).toArray(),
      this.col.rules.find({ tenantId: null, enabled: true }).toArray(),
      this.col.allow.find({}).toArray(),
    ]);
    const base = compile({
      terms: terms.map(toEngineTerm),
      rules: rules.map(toEngineRule),
      allow: allow.map((a) => a.phrase),
      settings,
    });
    this.cache = {
      version: doc?.version ?? 0,
      checkedAt: Date.now(),
      settings,
      base,
      tenants: new Map(),
    };
    return this.cache;
  }

  /** A workspace's own extra terms and rules (they add to the platform's, never remove). */
  private async extraFor(tenantId: string): Promise<CompiledEngine | null> {
    const c = await this.compiled();
    if (c.tenants.has(tenantId)) return c.tenants.get(tenantId)!;
    const [terms, rules] = await Promise.all([
      this.col.terms.find({ tenantId, enabled: true }).toArray(),
      this.col.rules.find({ tenantId, enabled: true }).toArray(),
    ]);
    const e =
      terms.length || rules.length
        ? compile({
            terms: terms.map(toEngineTerm),
            rules: rules.map(toEngineRule),
            allow: [],
            settings: c.settings,
          })
        : null;
    c.tenants.set(tenantId, e);
    return e;
  }

  /** The Console tester: what the engine decides, and why. */
  async test(text: string, surface: SafetySurface, previous: string[]): Promise<SafetyCheckResult> {
    const c = await this.compiled();
    return {
      ...c.base.check({ text, surface, previous }),
      normalized: compact(text).slice(0, 500),
    };
  }

  // ─── the pipeline ─────────────────────────────────────────────────────────

  /**
   * Checks text before it is saved or delivered. Returns quietly when it may go out; throws
   * CONTENT_BLOCKED (or FORBIDDEN while restricted) otherwise. Every content path calls this.
   */
  async check(
    ctx: Pick<TenantContext, 'tenantId' | 'userId'>,
    input: CheckInput,
  ): Promise<SafetyCheckResult | null> {
    const c = await this.compiled();
    const s = c.settings;
    if (!s.enabled || s.surfaces[input.surface] === false) return null;
    await this.gate.assertCanPost(ctx.tenantId, ctx.userId, input.surface);
    // Files: programs and scripts can't be shared at all (any extension in the name counts, so
    // "invoice.pdf.exe" is caught). Pictures and videos are not inspected: people report them.
    const blockedExt = new Set(s.files.blockedExtensions);
    for (const f of input.files ?? []) {
      const parts = f.name.toLowerCase().split('.').slice(1);
      const bad = parts.find((p) => blockedExt.has(p.trim()));
      if (bad)
        throw new AppError(
          'VALIDATION_FAILED',
          `.${bad} files can’t be shared on SampConnect for safety. Send it as a link or a ZIP from a trusted source.`,
        );
    }
    const names = s.files.checkFileNames ? (input.files ?? []).map((f) => f.name) : [];
    const text = [...input.texts, ...names]
      .filter((t): t is string => !!t && !!t.trim())
      .join('\n')
      .slice(0, 20_000);
    if (!text) return null;
    const extra = await this.extraFor(ctx.tenantId);
    const fragKey =
      input.conversationId && MESSAGING.includes(input.surface)
        ? `safety-frag:${ctx.tenantId}:${input.conversationId}:${ctx.userId}`
        : null;
    const previous =
      fragKey && s.splitMessages.enabled ? await this.redis.lrange(fragKey, 0, -1) : [];
    let result = c.base.check({
      text,
      surface: input.surface,
      mentions: input.mentions,
      previous,
      extra,
    });

    if (
      result.decision === 'allow' &&
      s.duplicates.enabled &&
      input.conversationId &&
      text.trim().length >= 12
    ) {
      const k = `safety-dup:${ctx.tenantId}:${ctx.userId}:${sha256(compact(text)).slice(0, 24)}`;
      await this.redis.sadd(k, input.conversationId);
      await this.redis.expire(k, s.duplicates.windowMinutes * 60);
      if ((await this.redis.scard(k)) >= s.duplicates.maxChats) {
        const m: SafetyMatch = {
          ruleId: 'builtin:duplicates',
          kind: 'builtin',
          label: `The same message to ${s.duplicates.maxChats}+ chats in ${s.duplicates.windowMinutes} min`,
          category: 'spam',
          severity: 2,
          language: 'any',
          via: ['repeated message'],
          excused: null,
          support: false,
        };
        const sev = s.severity['2'];
        result = {
          ...result,
          decision: 'block',
          category: 'spam',
          severity: 2,
          points: sev.points,
          matches: [m],
          review: false,
        };
      }
    }
    if (fragKey) {
      if (result.decision.startsWith('block')) await this.redis.del(fragKey);
      else if (text.trim().length <= 24) {
        await this.redis.rpush(fragKey, text.trim());
        await this.redis.ltrim(fragKey, -(s.splitMessages.maxParts - 1), -1);
        await this.redis.expire(fragKey, s.splitMessages.windowSeconds);
      } else await this.redis.del(fragKey);
    }
    if (result.decision === 'allow') return result;

    const who: Identity = { tenantId: ctx.tenantId, userId: ctx.userId };
    const files = input.files ?? [];
    if (result.decision === 'allow_flag' || result.decision === 'support') {
      const caseNo = result.review
        ? (
            await this.openCase({
              source: result.decision === 'support' ? 'support' : 'auto',
              priority:
                result.category === 'child_safety' ||
                (result.decision === 'support' && (result.severity ?? 0) >= 4)
                  ? 'urgent'
                  : result.decision === 'support'
                    ? 'high'
                    : 'normal',
              result,
              subject: who,
              surface: input.surface,
              text,
              files,
              target: input.target ?? { type: 'submission', id: null },
            })
          ).caseNo
        : null;
      await this.recordViolation(
        who,
        input.surface,
        result,
        0,
        caseNo,
        result.decision === 'support' ? 'supported' : 'excused',
      );
      if (result.decision === 'support')
        this.realtime.toUser(ctx.tenantId, ctx.userId, 'safety:changed', {
          kind: 'support',
          message: s.supportMessage,
        });
      return result;
    }

    // Blocked.
    const top = result.category as SafetyCategory;
    const critical = result.severity === 5;
    const theCase =
      result.decision === 'block_review'
        ? await this.openCase({
            source: 'auto',
            priority:
              critical || top === 'child_safety'
                ? 'urgent'
                : (result.severity ?? 0) >= 4
                  ? 'high'
                  : 'normal',
            result,
            subject: who,
            surface: input.surface,
            text,
            files,
            target: input.target ?? { type: 'submission', id: null },
          })
        : null;
    await this.recordViolation(
      who,
      input.surface,
      result,
      result.points,
      theCase?.caseNo ?? null,
      'blocked',
    );
    const acct = await this.afterViolation(
      who,
      critical ? s.criticalRestrictHours : 0,
      theCase?.caseNo ?? null,
      result.category ?? 'profanity',
    );
    await this.audit({
      action: 'safety.blocked',
      actor: SYSTEM,
      subject: who,
      caseNo: theCase?.caseNo ?? null,
      category: top,
      ruleId: result.matches.find((m) => !m.excused && !m.support)?.ruleId ?? null,
      newStatus: acct.status,
      note: `${input.surface}: ${result.matches
        .map((m) => m.label)
        .slice(0, 5)
        .join(', ')}`,
      evidenceRef: theCase?.evidenceHash ?? null,
    });
    const details: SafetyBlockDetails = {
      safety: {
        category: top,
        severity: result.severity as SafetySeverity,
        surface: input.surface,
        caseNo: theCase?.caseNo ?? null,
        standing: acct.status,
        restriction: acct.restriction,
      },
    };
    throw new AppError('CONTENT_BLOCKED', safetyBlockMessage(top, input.surface), details);
  }

  // ─── violations and the enforcement ladder ────────────────────────────────

  private async recordViolation(
    who: Identity,
    surface: SafetySurface,
    r: SafetyCheckResult,
    points: number,
    caseNo: string | null,
    action: string,
  ) {
    await this.col.violations.insertOne({
      _id: newId(),
      tenantId: who.tenantId,
      userId: who.userId,
      at: new Date(),
      surface,
      decision: r.decision as 'block',
      category: (r.category ?? 'spam') as SafetyCategory,
      severity: (r.severity ?? 1) as SafetySeverity,
      points,
      ruleIds: r.matches.map((m) => m.ruleId).slice(0, 20),
      excused: r.matches.find((m) => m.excused)?.excused ?? null,
      caseNo,
      action,
    });
  }

  /** Both accounts of one person (work + SampConnect Network) share their standing. */
  async identities(who: Identity): Promise<Identity[]> {
    try {
      return await this.linked.of(who);
    } catch {
      return [who];
    }
  }

  private async person(who: Identity): Promise<{ name: string; email: string; workspace: string }> {
    const [u, t] = await Promise.all([
      this.db
        .for(who.tenantId)
        .users.findOne({ _id: who.userId }, { projection: { displayName: 1, email: 1 } }),
      this.db.tenants.findOne({ _id: who.tenantId }, { projection: { name: 1 } }),
    ]);
    return {
      name: u?.displayName ?? 'Unknown person',
      email: u?.email ?? '',
      workspace: t?.name ?? '',
    };
  }

  async account(who: Identity): Promise<SafetyAccountDoc> {
    const id = accountId(who.tenantId, who.userId);
    const existing = await this.col.accounts.findOne({ _id: id });
    if (existing) return existing;
    const p = await this.person(who);
    const doc: SafetyAccountDoc = {
      _id: id,
      tenantId: who.tenantId,
      userId: who.userId,
      name: p.name,
      email: p.email.toLowerCase(),
      points: 0,
      level: 0,
      restrictions: { publishUntil: null, messageUntil: null, suspendedUntil: null },
      banned: null,
      underReview: false,
      appealPending: false,
      reactivatedAt: null,
      lastViolationAt: null,
      violations: 0,
      updatedAt: new Date(),
    };
    await this.col.accounts.updateOne({ _id: id }, { $setOnInsert: doc }, { upsert: true });
    return (await this.col.accounts.findOne({ _id: id }))!;
  }

  private async points(
    ids: Identity[],
    settings: SafetySettings,
    resetAt: Date | null,
  ): Promise<number> {
    const since = new Date(
      Math.max(Date.now() - settings.pointsWindowDays * DAY, resetAt?.getTime() ?? 0),
    );
    const rows = await this.col.violations
      .aggregate<{ p: number }>([
        {
          $match: {
            $or: ids.map((i) => ({ tenantId: i.tenantId, userId: i.userId })),
            at: { $gte: since },
          },
        },
        { $group: { _id: null, p: { $sum: '$points' } } },
      ])
      .toArray();
    return rows[0]?.p ?? 0;
  }

  /** Writes the same standing to every linked account, then refreshes caches and devices. */
  private async writeAll(
    ids: Identity[],
    set: Partial<SafetyAccountDoc>,
    inc?: Partial<Record<'violations', number>>,
  ) {
    for (const i of ids) {
      await this.account(i);
      await this.col.accounts.updateOne(
        { _id: accountId(i.tenantId, i.userId) },
        { $set: { ...set, updatedAt: new Date() }, ...(inc ? { $inc: inc } : {}) },
      );
      await this.gate.invalidate(i.tenantId, i.userId);
      this.realtime.toUser(i.tenantId, i.userId, 'safety:changed', { kind: 'standing' });
    }
  }

  private async signOutEverywhere(ids: Identity[], reason: string) {
    for (const i of ids) {
      await this.sessions.revokeAllForUser(i.tenantId, i.userId, reason);
      this.realtime.disconnectUser(i.tenantId, i.userId);
    }
  }

  /** Recounts points and climbs the ladder when a new level is reached. */
  private async afterViolation(
    who: Identity,
    criticalHours: number,
    caseNo: string | null,
    category: SafetyCategory,
  ): Promise<{ status: SafetyAccountStatus; restriction: SafetyRestriction | null }> {
    const { settings } = await this.settings();
    const ids = await this.identities(who);
    const acct = await this.account(who);
    const resetAt = (acct as { resetAt?: Date | null }).resetAt ?? null;
    const points = await this.points(ids, settings, resetAt);
    const ladder = [...settings.ladder].sort((a, b) => a.minPoints - b.minPoints);
    let level = 0;
    ladder.forEach((l, i) => {
      if (points >= l.minPoints) level = i + 1;
    });
    const r = { ...acct.restrictions };
    const now = Date.now();
    const later = (cur: Date | null, hours: number) =>
      new Date(Math.max(cur?.getTime() ?? 0, now + hours * 3_600_000));
    let underReview = acct.underReview;
    let suspended = false;
    if (level > acct.level) {
      const step = ladder[level - 1]!;
      if (step.action === 'restrict_publishing') r.publishUntil = later(r.publishUntil, step.hours);
      if (step.action === 'restrict_messaging') {
        r.messageUntil = later(r.messageUntil, step.hours);
        r.publishUntil = later(r.publishUntil, step.hours);
      }
      if (step.action === 'suspend') {
        r.suspendedUntil = later(r.suspendedUntil, step.hours);
        suspended = true;
      }
      if (step.action === 'ban_review' && !underReview) {
        underReview = true;
        await this.openCase({
          source: 'ban_review',
          priority: 'urgent',
          result: null,
          subject: who,
          surface: null,
          text: null,
          files: [],
          target: { type: 'submission', id: null },
          category,
          severity: 4,
          details: `Reached ${points} points (ban review threshold ${step.minPoints}). Permanent bans need a Console Admin.`,
        });
      }
      await this.audit({
        action: `safety.ladder_${step.action}`,
        actor: SYSTEM,
        subject: who,
        caseNo,
        prevStatus: statusOf(acct),
        newStatus: LADDER_STATUS[step.action],
        note: `Level ${level} at ${points} points`,
      });
    }
    if (criticalHours > 0) r.messageUntil = later(r.messageUntil, criticalHours);
    r.publishUntil = criticalHours > 0 ? later(r.publishUntil, criticalHours) : r.publishUntil;
    await this.writeAll(
      ids,
      {
        points,
        level: Math.max(level, 0),
        restrictions: r,
        underReview,
        lastViolationAt: new Date(),
      },
      { violations: 1 },
    );
    if (suspended) await this.signOutEverywhere(ids, 'safety_suspended');
    const fresh = (await this.col.accounts.findOne({ _id: acct._id }))!;
    return { status: statusOf(fresh), restriction: activeRestriction(fresh) };
  }

  /**
   * One enforcement action on a person, from a case, Accounts, an appeal or a workspace.
   * Permanent bans and reactivation are Console-only (the controller checks `safety.ban`).
   */
  async enforce(
    who: Identity,
    action: SafetyAccountAction,
    opts: { hours?: number; note: string; actor: Actor; caseNo?: string | null },
  ): Promise<SafetyAccountDoc> {
    const { settings } = await this.settings();
    const ids = await this.identities(who);
    const acct = await this.account(who);
    const prev = statusOf(acct);
    const now = Date.now();
    const until = (h: number) => new Date(now + h * 3_600_000);
    const ladderHours = (a: string, d: number) =>
      settings.ladder.find((l) => l.action === a)?.hours ?? d;
    let caseNo = opts.caseNo ?? null;
    switch (action) {
      case 'warn':
        await this.col.violations.insertOne({
          _id: newId(),
          tenantId: who.tenantId,
          userId: who.userId,
          at: new Date(),
          surface: 'chat_direct',
          decision: 'manual',
          category: 'harassment',
          severity: 1,
          points: 0,
          ruleIds: [],
          excused: null,
          caseNo,
          action: 'warn',
        });
        await this.writeAll(ids, { lastViolationAt: new Date() });
        break;
      case 'restrict_publishing':
        await this.writeAll(ids, {
          restrictions: {
            ...acct.restrictions,
            publishUntil: until(opts.hours ?? ladderHours(action, 24)),
          },
        });
        break;
      case 'restrict_messaging': {
        const u = until(opts.hours ?? ladderHours(action, 72));
        await this.writeAll(ids, {
          restrictions: { ...acct.restrictions, messageUntil: u, publishUntil: u },
        });
        break;
      }
      case 'suspend':
        await this.writeAll(ids, {
          restrictions: {
            ...acct.restrictions,
            suspendedUntil: until(opts.hours ?? ladderHours('suspend', 168)),
          },
        });
        await this.signOutEverywhere(ids, 'safety_suspended');
        break;
      case 'ban': {
        if (opts.actor.kind !== 'console')
          throw forbidden('Only the SampConnect Console can ban an account');
        if (opts.note.trim().length < 3)
          throw new AppError('VALIDATION_FAILED', 'Write down the review behind this ban');
        if (!caseNo) {
          const c = await this.openCase({
            source: 'ban_review',
            priority: 'high',
            result: null,
            subject: who,
            surface: null,
            text: null,
            files: [],
            target: { type: 'submission', id: null },
            category: 'harassment',
            severity: 4,
            details: opts.note,
            status: 'actioned',
          });
          caseNo = c.caseNo;
        }
        await this.writeAll(ids, {
          banned: { at: new Date(), by: opts.actor.name, caseNo, reason: opts.note },
          underReview: false,
        });
        await this.signOutEverywhere(ids, 'safety_banned');
        break;
      }
      case 'lift':
        await this.writeAll(ids, {
          restrictions: { publishUntil: null, messageUntil: null, suspendedUntil: null },
          underReview: false,
        });
        break;
      case 'reactivate':
        if (opts.actor.kind !== 'console')
          throw forbidden('Only the SampConnect Console can reactivate a banned account');
        if (opts.note.trim().length < 3)
          throw new AppError('VALIDATION_FAILED', 'Write down why the account is reactivated');
        await this.writeAll(ids, {
          banned: null,
          underReview: false,
          appealPending: false,
          reactivatedAt: new Date(),
          restrictions: { publishUntil: null, messageUntil: null, suspendedUntil: null },
          level: 0,
          points: 0,
          resetAt: new Date(),
        } as Partial<SafetyAccountDoc>);
        break;
      default:
        break;
    }
    const fresh = (await this.col.accounts.findOne({ _id: acct._id }))!;
    await this.audit({
      action: `safety.${action}`,
      actor: opts.actor,
      subject: who,
      caseNo,
      prevStatus: prev,
      newStatus: statusOf(fresh),
      note: opts.note,
    });
    return fresh;
  }

  // ─── cases ────────────────────────────────────────────────────────────────

  async openCase(o: {
    source: SafetyCaseDoc['source'];
    priority: SafetyPriority;
    result: SafetyCheckResult | null;
    subject: Identity | null;
    surface: SafetySurface | null;
    text: string | null;
    files: SafetyCaseDoc['files'];
    target: SafetyCaseDoc['target'];
    category?: SafetyCategory;
    severity?: SafetySeverity;
    details?: string;
    reason?: SafetyReportReason | null;
    reporter?: Identity | null;
    targetKey?: string | null;
    networkReportId?: string | null;
    status?: SafetyCaseDoc['status'];
  }): Promise<SafetyCaseDoc> {
    if (o.targetKey) {
      const open = await this.col.cases.findOne({
        targetKey: o.targetKey,
        status: { $in: ['open', 'in_review', 'escalated'] },
      });
      if (open) {
        if (o.reporter)
          await this.col.cases.updateOne(
            { _id: open._id },
            {
              $push: {
                reporters: { ...o.reporter, at: new Date() },
                history: {
                  at: new Date(),
                  by: 'SampConnect',
                  action: 'reported_again',
                  note: o.details ?? '',
                },
              },
              $set: { updatedAt: new Date(), priority: higher(open.priority, o.priority) },
            },
          );
        return (await this.col.cases.findOne({ _id: open._id }))!;
      }
    }
    const category = o.category ?? o.result?.category ?? 'harassment';
    const childSafety = category === 'child_safety';
    const doc: SafetyCaseDoc = {
      _id: newId(),
      caseNo: caseRef('SC'),
      source: o.source,
      status: o.status ?? 'open',
      priority: o.priority,
      category,
      severity: (o.severity ?? o.result?.severity ?? 2) as SafetySeverity,
      surface: o.surface,
      subject: o.subject,
      reporters: o.reporter ? [{ ...o.reporter, at: new Date() }] : [],
      target: o.target,
      targetKey: o.targetKey ?? null,
      matches: o.result?.matches ?? [],
      contexts: o.result?.contexts ?? [],
      reason: o.reason ?? null,
      details: o.details ?? '',
      evidence: o.text ? encryptSecret(o.text) : null,
      evidenceHash: o.text ? sha256(o.text) : null,
      files: o.files,
      legalHold: childSafety,
      evidenceExpiresAt: null,
      networkReportId: o.networkReportId ?? null,
      history: [
        {
          at: new Date(),
          by: o.reporter ? 'Report' : 'SampConnect safety engine',
          action: 'opened',
          note: '',
        },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    for (let i = 0; i < 3; i++) {
      try {
        await this.col.cases.insertOne(doc);
        break;
      } catch (e) {
        if ((e as { code?: number }).code !== 11000 || i === 2) throw e;
        doc.caseNo = caseRef('SC');
      }
    }
    this.realtime.toPlatform('platform:changed', { area: 'safety' });
    return doc;
  }

  // ─── reports (work and personal accounts) ─────────────────────────────────

  async report(ctx: TenantContext, input: unknown): Promise<{ caseNo: string }> {
    const req = parse(SafetyReportSchema, input);
    await this.rateLimit.consume('safety_report', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    let subject: Identity | null = null;
    let text = '';
    let files: SafetyCaseDoc['files'] = [];
    let surface: SafetySurface | null = null;
    if (req.targetType === 'message' || req.targetType === 'file') {
      const msg =
        req.targetType === 'message'
          ? await t.messages.findOne({ _id: req.targetId })
          : await t.messages.findOne({ attachmentIds: req.targetId });
      if (!msg || msg.deletedAt) throw notFound('Message');
      const member = await t.conversation_members.findOne({
        conversationId: msg.conversationId,
        userId: ctx.userId,
      });
      if (!member) throw notFound('Message');
      const conv = await t.conversations.findOne(
        { _id: msg.conversationId },
        { projection: { kind: 1, communityId: 1 } },
      );
      surface =
        conv?.kind === 'dm'
          ? 'chat_direct'
          : conv?.communityId
            ? 'community'
            : conv?.kind === 'group'
              ? 'chat_group'
              : 'channel';
      subject = { tenantId: ctx.tenantId, userId: msg.senderId };
      text = msg.content.text ?? '';
      files = (msg.attachments ?? []).map((a) => ({
        name: a.fileName,
        type: a.mimeType,
        size: a.sizeBytes,
      }));
    } else if (req.targetType === 'profile') {
      const u = await t.users.findOne(
        { _id: req.targetId },
        { projection: { displayName: 1, title: 1 } },
      );
      if (!u) throw notFound('Person');
      subject = { tenantId: ctx.tenantId, userId: req.targetId };
      text = [u.displayName, u.title].filter(Boolean).join(' · ');
      surface = 'profile';
    } else if (req.targetType === 'link') {
      text = req.targetId;
      surface = 'link';
    } else {
      text = req.details;
    }
    if (subject && subject.userId === ctx.userId && subject.tenantId === ctx.tenantId)
      throw new AppError('VALIDATION_FAILED', "You can't report yourself");
    const c = await this.compiled();
    const scan = text ? c.base.check({ text, surface: surface ?? 'chat_direct' }) : null;
    const category = REPORT_REASON_CATEGORY[req.reason];
    const priority = await this.reportPriority(ctx, req.reason);
    const theCase = await this.openCase({
      source: 'report',
      priority,
      result: scan,
      subject,
      surface,
      text: text || null,
      files,
      target: { type: req.targetType, id: req.targetId },
      category,
      severity: scan?.severity ?? (category === 'child_safety' ? 5 : 2),
      details: req.details,
      reason: req.reason,
      reporter: { tenantId: ctx.tenantId, userId: ctx.userId },
      targetKey:
        req.targetType === 'other' ? null : `${ctx.tenantId}:${req.targetType}:${req.targetId}`,
    });
    if (subject)
      await this.col.violations.insertOne({
        _id: newId(),
        tenantId: subject.tenantId,
        userId: subject.userId,
        at: new Date(),
        surface: surface ?? 'chat_direct',
        decision: 'report',
        category,
        severity: theCase.severity,
        points: 0,
        ruleIds: [],
        excused: null,
        caseNo: theCase.caseNo,
        action: 'reported',
      });
    await this.audit({
      action: 'safety.reported',
      actor: { kind: 'user', tenantId: ctx.tenantId, userId: ctx.userId, name: 'Reporter' },
      subject,
      caseNo: theCase.caseNo,
      category,
      note: SAFETY_CATEGORY_INFO[category].label,
    });
    return { caseNo: theCase.caseNo };
  }

  /**
   * People whose reports keep being dismissed don't jump the queue (stops report abuse);
   * child safety is always urgent.
   */
  private async reportPriority(
    ctx: TenantContext,
    reason: SafetyReportReason,
  ): Promise<SafetyPriority> {
    if (reason === 'child_safety') return 'urgent';
    const dismissed = await this.col.cases.countDocuments({
      'reporters.tenantId': ctx.tenantId,
      'reporters.userId': ctx.userId,
      status: 'dismissed',
      updatedAt: { $gte: new Date(Date.now() - 30 * DAY) },
    });
    if (dismissed >= 5) return 'low';
    return reason === 'self_harm' || reason === 'extremism' || reason === 'violence'
      ? 'high'
      : 'normal';
  }

  /** A SampConnect Network report also becomes a platform case (one queue in the Console). */
  async mirrorNetworkReport(r: {
    reportId: string;
    reporter: Identity;
    subject: Identity | null;
    targetType: string;
    targetId: string;
    reason: string;
    details: string;
    snapshot: string;
  }) {
    try {
      const reason =
        (
          {
            spam: 'spam',
            harassment: 'harassment',
            hate: 'hate',
            violence: 'violence',
            nudity: 'nudity',
            scam: 'scam',
            impersonation: 'impersonation',
            self_harm: 'self_harm',
            child_safety: 'child_safety',
          } as Record<string, SafetyReportReason>
        )[r.reason] ?? 'other';
      const c = await this.compiled();
      const scan = r.snapshot ? c.base.check({ text: r.snapshot, surface: 'post' }) : null;
      const target =
        (['message', 'status', 'post', 'comment', 'community'] as const).find(
          (x) => x === r.targetType,
        ) ?? (r.targetType === 'user' ? 'profile' : 'other');
      await this.openCase({
        source: 'report',
        priority: reason === 'child_safety' ? 'urgent' : 'normal',
        result: scan,
        subject: r.subject,
        surface:
          target === 'status'
            ? 'status'
            : target === 'post'
              ? 'post'
              : target === 'comment'
                ? 'comment'
                : target === 'profile'
                  ? 'profile'
                  : 'community',
        text: r.snapshot || null,
        files: [],
        target: { type: target, id: r.targetId },
        category: REPORT_REASON_CATEGORY[reason],
        severity: scan?.severity ?? 2,
        details: r.details,
        reason,
        reporter: r.reporter,
        targetKey: `${r.reporter.tenantId}:${target}:${r.targetId}`,
        networkReportId: r.reportId,
      });
    } catch (e) {
      this.log.warn(`Mirroring network report failed: ${(e as Error).message}`);
    }
  }

  // ─── standing and appeals (the person themselves) ─────────────────────────

  async standing(who: Identity): Promise<SafetyStanding> {
    const { settings } = await this.settings();
    const a = await this.col.accounts.findOne({ _id: accountId(who.tenantId, who.userId) });
    const ids = await this.identities(who);
    const [violations, appeals] = await Promise.all([
      this.col.violations
        .find({
          $or: ids.map((i) => ({ tenantId: i.tenantId, userId: i.userId })),
          decision: { $in: ['block', 'block_review', 'manual'] },
        })
        .sort({ at: -1 })
        .limit(50)
        .toArray(),
      this.col.appeals
        .find({ tenantId: who.tenantId, userId: who.userId })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray(),
    ]);
    const points = a?.points ?? 0;
    const ladder = [...settings.ladder].sort((x, y) => x.minPoints - y.minPoints);
    const next = ladder.find((l) => l.minPoints > points)?.minPoints ?? null;
    const status = a ? statusOf(a) : 'active';
    return {
      status,
      points,
      nextLevelAt: next,
      restrictions: a ? restrictionsOf(a) : [],
      violations: violations.map((v) => ({
        at: v.at.toISOString(),
        category: v.category,
        severity: v.severity,
        surface: v.surface,
        points: v.points,
        action: v.action,
        caseNo: v.caseNo,
      })),
      appeals: appeals.map(toAppealView),
      canAppeal: !!a && status !== 'active' && status !== 'reactivated' && !a.appealPending,
    };
  }

  async appeal(ctx: TenantContext, input: unknown): Promise<SafetyAppealView> {
    const req = parse(SafetyAppealSchema, input);
    const who = { tenantId: ctx.tenantId, userId: ctx.userId };
    const a = await this.col.accounts.findOne({ _id: accountId(who.tenantId, who.userId) });
    if (!a || statusOf(a) === 'active' || statusOf(a) === 'reactivated')
      throw new AppError('CONFLICT', 'There is nothing to appeal on your account');
    return this.fileAppeal(who, a, req.message, req.caseNo ?? a.banned?.caseNo ?? null);
  }

  /** Signed-out appeal (banned or suspended): email + case number. Same answer either way. */
  async publicAppeal(input: unknown, ip: string | null): Promise<{ ok: true }> {
    const req = parse(SafetyPublicAppealSchema, input);
    await this.rateLimit.consume('safety_appeal_ip', ip ?? 'unknown');
    const c = await this.col.cases.findOne({ caseNo: req.caseNo.toUpperCase() });
    if (c?.subject) {
      const a = await this.col.accounts.findOne({
        _id: accountId(c.subject.tenantId, c.subject.userId),
      });
      if (a && a.email && a.email === req.email && !a.appealPending && statusOf(a) !== 'active')
        await this.fileAppeal(c.subject, a, req.message, c.caseNo);
    }
    return { ok: true };
  }

  private async fileAppeal(
    who: Identity,
    a: SafetyAccountDoc,
    message: string,
    caseNo: string | null,
  ) {
    if (a.appealPending)
      throw new AppError('CONFLICT', 'You already have an appeal waiting for a decision');
    const status = statusOf(a);
    const doc = {
      _id: newId(),
      appealNo: caseRef('AP'),
      tenantId: who.tenantId,
      userId: who.userId,
      caseNo,
      enforcement: status,
      message,
      status: 'pending' as const,
      decisionNote: '',
      decidedBy: null,
      createdAt: new Date(),
      decidedAt: null,
    };
    await this.col.appeals.insertOne(doc);
    await this.writeAll(await this.identities(who), { appealPending: true });
    await this.audit({
      action: 'safety.appeal_filed',
      actor: { kind: 'user', tenantId: who.tenantId, userId: who.userId, name: a.name },
      subject: who,
      caseNo,
      appealStatus: 'pending',
      note: '',
    });
    this.realtime.toPlatform('platform:changed', { area: 'safety' });
    return toAppealView(doc);
  }

  // ─── audit and retention ──────────────────────────────────────────────────

  async audit(e: {
    action: string;
    actor: Actor;
    subject?: Identity | null;
    caseNo?: string | null;
    reportId?: string | null;
    category?: SafetyCategory | null;
    ruleId?: string | null;
    prevStatus?: string | null;
    newStatus?: string | null;
    note?: string;
    evidenceRef?: string | null;
    appealStatus?: string | null;
  }) {
    try {
      const subject = e.subject
        ? { ...e.subject, name: (await this.person(e.subject)).name }
        : null;
      const doc: SafetyAuditDoc = {
        _id: newId(),
        at: new Date(),
        action: e.action,
        actor: e.actor,
        subject,
        workspaceId: e.subject?.tenantId ?? null,
        caseNo: e.caseNo ?? null,
        reportId: e.reportId ?? null,
        category: e.category ?? null,
        ruleId: e.ruleId ?? null,
        prevStatus: e.prevStatus ?? null,
        newStatus: e.newStatus ?? null,
        note: (e.note ?? '').slice(0, 1000),
        evidenceRef: e.evidenceRef ?? null,
        appealStatus: e.appealStatus ?? null,
      };
      await this.col.audit.insertOne(doc);
    } catch (err) {
      this.log.error(`Safety audit write failed: ${(err as Error).message}`);
    }
  }

  /** Evidence and records are not kept forever (Console → Enforcement settings → Retention). */
  async retention() {
    const { settings } = await this.settings();
    const now = new Date();
    await this.col.cases.updateMany(
      { evidenceExpiresAt: { $lte: now }, legalHold: false, evidence: { $ne: null } },
      {
        $set: { evidence: null, updatedAt: now },
        $push: { history: { at: now, by: 'SampConnect', action: 'evidence_expired', note: '' } },
      },
    );
    await this.col.violations.deleteMany({
      at: { $lt: new Date(now.getTime() - settings.retention.recordsDays * DAY) },
    });
  }

  /** Lazily resolved to avoid a module cycle (messages → safety → messages). */
  async removeMessage(tenantId: string, messageId: string, byUserId: string) {
    const { MessagesService } = await import('../messages/messages.service.js');
    const messages = this.moduleRef.get(MessagesService, { strict: false });
    await messages.removeAsModerator(tenantId, messageId, byUserId);
  }

  get collections() {
    return this.col;
  }

  /** For Console lists. */
  personOf(who: Identity) {
    return this.person(who);
  }

  /** Workspace terms changed: rebuild that workspace's extra engine. */
  forgetTenant(tenantId: string) {
    this.cache?.tenants.delete(tenantId);
  }
}

// ─── helpers ────────────────────────────────────────────────────────────────

const PRIORITY_ORDER: SafetyPriority[] = ['low', 'normal', 'high', 'urgent'];
const higher = (a: SafetyPriority, b: SafetyPriority) =>
  PRIORITY_ORDER.indexOf(a) >= PRIORITY_ORDER.indexOf(b) ? a : b;

export function statusOf(a: SafetyAccountDoc): SafetyAccountStatus {
  const now = Date.now();
  if (a.banned) return 'banned';
  if (a.restrictions.suspendedUntil && a.restrictions.suspendedUntil.getTime() > now)
    return 'suspended';
  if (a.appealPending) return 'appeal_pending';
  if (a.underReview) return 'under_review';
  if (
    (a.restrictions.messageUntil && a.restrictions.messageUntil.getTime() > now) ||
    (a.restrictions.publishUntil && a.restrictions.publishUntil.getTime() > now)
  )
    return 'restricted';
  if (a.reactivatedAt && (!a.lastViolationAt || a.lastViolationAt < a.reactivatedAt))
    return 'reactivated';
  if (a.points > 0 && a.lastViolationAt) return 'warned';
  return 'active';
}

export function restrictionsOf(a: SafetyAccountDoc): SafetyRestriction[] {
  const now = Date.now();
  const out: SafetyRestriction[] = [];
  if (a.banned) out.push({ kind: 'banned', until: null });
  const r = a.restrictions;
  if (r.suspendedUntil && r.suspendedUntil.getTime() > now)
    out.push({ kind: 'suspended', until: r.suspendedUntil.toISOString() });
  if (r.messageUntil && r.messageUntil.getTime() > now)
    out.push({ kind: 'messaging', until: r.messageUntil.toISOString() });
  else if (r.publishUntil && r.publishUntil.getTime() > now)
    out.push({ kind: 'publishing', until: r.publishUntil.toISOString() });
  return out;
}

const activeRestriction = (a: SafetyAccountDoc): SafetyRestriction | null =>
  restrictionsOf(a)[0] ?? null;

export function toAppealView(a: {
  _id: string;
  appealNo: string;
  caseNo: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  message: string;
  decisionNote: string;
  createdAt: Date;
  decidedAt: Date | null;
}): SafetyAppealView {
  return {
    appealId: a._id,
    appealNo: a.appealNo,
    caseNo: a.caseNo,
    status: a.status,
    message: a.message,
    decisionNote: a.decisionNote,
    createdAt: a.createdAt.toISOString(),
    decidedAt: a.decidedAt?.toISOString() ?? null,
  };
}

function toEngineTerm(t: SafetyTermDoc): EngineTerm {
  return {
    id: t._id,
    kind: 'term',
    label: t.term,
    category: t.category,
    severity: t.severity,
    language: t.language,
    contextSensitive: t.contextSensitive,
    targeted: t.targeted,
    exact: t.exact,
    support: t.support,
    ambiguous: t.ambiguous ?? false,
    words: [t.term, ...(t.variants ?? [])],
  };
}

function toEngineRule(r: SafetyRuleDoc): EngineRule {
  return {
    id: r._id,
    kind: 'rule',
    ruleKind: r.kind,
    label: r.name,
    category: r.category,
    severity: r.severity,
    language: 'any',
    contextSensitive: r.contextSensitive,
    targeted: r.targeted,
    exact: false,
    support: r.support,
    ambiguous: r.ambiguous ?? false,
    surfaces: r.surfaces,
    groups: r.groups,
    within: r.within,
    pattern: r.pattern,
  };
}
