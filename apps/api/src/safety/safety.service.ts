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
  SAFETY_REPORT_REASON_LABELS,
  SafetyReportSchema,
  findLinks,
  safetyBlockMessage,
  type SafetyAccountAction,
  type SafetyAccountStatus,
  type SafetyAppealView,
  type SafetyBlockDetails,
  type SafetyBlockKind,
  type SafetyCategory,
  type SafetyCheckResult,
  type SafetyMatch,
  type SafetyPriority,
  type SafetyReportReason,
  type SafetySettings,
  type SafetySeverity,
  type SafetyStanding,
  type SafetySurface,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { SecurityGate } from '../security/security-gate.service.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { SessionService } from '../auth/session.service.js';
import { LinkedIdentity, type Identity } from '../network/linked-identity.js';
import { decryptSecret, encryptSecret } from '../integration-settings/cipher.js';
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
import {
  lockActive,
  nextSuspension,
  recentSuspensions,
  restrictionsOf,
  statusOf,
  stepFor,
  warningsLeft,
} from './enforcement.js';
import { SafetyGate } from './gate.js';
import { TextGuard } from './text-guard.service.js';
import { SafetyNotices } from './safety-notices.service.js';
import {
  accountId,
  caseRef,
  safetyCollections,
  type SafetyAccountDoc,
  type SafetyAuditDoc,
  type SafetyAppealDoc,
  type SafetyCaseDoc,
  type SafetyLockDoc,
  type SafetyRuleDoc,
  type SafetyTermDoc,
} from './store.js';

export { restrictionsOf, statusOf } from './enforcement.js';
import { runJob } from '../health/jobs.js';
import { PlatformAdmins } from '../platform/platform-admins.js';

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
  /** The same send, tried again (a client message id): never counted twice. */
  submissionId?: string | null;
  /** Set by the check itself: several messages read together. */
  together?: string;
  targetKey?: string;
  /** Without a chat: whom it was written to, such as the author of the post (same tenant). */
  to?: string[];
  /** A job application: a phone number or e-mail address belongs in it (text-guard.ts). */
  contactAllowed?: boolean;
  /** Nobody else reads it: no check for links, numbers and codes. */
  onlyMine?: boolean;
  /** The file it was found in. */
  media?: { attachmentId: string; why: string };
}

/** A counted violation that was stopped before anyone saw it. */
export interface HiddenContent {
  who: Identity;
  input: CheckInput;
  category: SafetyCategory;
  severity: SafetySeverity;
  violationId: string;
  caseNo: string | null;
}

const FOUND_IN: Record<string, string> = {
  picture: 'Words in the picture',
  frame: 'Words in the video',
  subtitles: 'Subtitles of the video',
  details: 'Title or description of the file',
  speech: 'Speech, as recognised by the speech-to-text server',
  document: 'Text of the document',
};

/** What to tell other parts of SampConnect when an account is locked or given back. */
export interface AccountAccessChange {
  accounts: Identity[];
  access: 'suspended' | 'banned' | 'active';
  until: Date | null;
  category: SafetyCategory | null;
  caseNo: string | null;
  at: Date;
}

type Warning = NonNullable<SafetyBlockDetails['safety']['warning']>;

const stageWording = (s: SafetySettings, n: number) =>
  s.wording.stages[Math.min(Math.max(n, 1), s.wording.stages.length) - 1]!;

/** First suspension, second suspension, or disabled until the Console decides. */
export function lockWording(
  s: SafetySettings,
  a: Pick<SafetyAccountDoc, 'lock' | 'suspendedAt' | 'banned'>,
): { title: string; text: string } {
  const w = s.wording;
  const n = recentSuspensions(a, s.enforcement);
  // Decided by a person: nothing is claimed about earlier violations.
  if (a.lock?.kind === 'review')
    return {
      title: 'Account under security review',
      text: 'Your account is closed while SampConnect checks it. Nothing is decided yet. Your chats and files are kept.',
    };
  if (a.lock?.kind === 'manual')
    return {
      title: w.suspendedTitle,
      text: 'A SampConnect administrator has closed your account for now. It is closed on every device. Your chats and files are kept.',
    };
  if (a.lock?.kind === 'suspension' && !a.lock.until)
    return { title: w.disabledTitle, text: w.disabledText };
  return n > 1 && a.lock?.kind === 'suspension'
    ? { title: w.repeatTitle, text: w.repeatText }
    : { title: w.suspendedTitle, text: w.suspendedText };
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
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly accessListeners: ((c: AccountAccessChange) => Promise<void>)[] = [];

  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly gate: SafetyGate,
    private readonly sessions: SessionService,
    private readonly realtime: RealtimePublisher,
    private readonly linked: LinkedIdentity,
    private readonly rateLimit: RateLimitService,
    private readonly platformAudit: PlatformAudit,
    private readonly notices: SafetyNotices,
    private readonly operators: PlatformAdmins,
    private readonly moduleRef: ModuleRef,
    private readonly security: SecurityGate,
    private readonly guard: TextGuard,
  ) {
    this.col = safetyCollections(db);
  }

  async onModuleInit() {
    try {
      await this.seed();
    } catch (e) {
      this.log.error(`Seeding safety dictionaries failed: ${(e as Error).message}`);
    }
    const every = (ms: number, job: string, fn: () => Promise<unknown>) => {
      const t = setInterval(() => void runJob(job, fn), ms);
      t.unref?.();
      this.timers.push(t);
    };
    every(3_600_000, 'safety.retention', () => this.retention());
    every(60_000, 'safety.locks', () => this.sweepLocks());
  }
  onModuleDestroy() {
    for (const t of this.timers) clearInterval(t);
  }

  /** Connected apps hear about every account that is locked or given back (docs/safety.md). */
  onAccessChange(fn: (c: AccountAccessChange) => Promise<void>) {
    this.accessListeners.push(fn);
  }

  /** Other people see a restriction and its end (account-status.service.ts). */
  onStatusChange(fn: typeof this.statusListener) {
    this.statusListener = fn;
  }
  private statusListener:
    ((o: { ids: Identity[]; notify?: boolean; quiet?: boolean }) => Promise<void>) | null = null;
  private tellStatus(ids: Identity[], o: { notify?: boolean; quiet?: boolean } = {}) {
    void this.statusListener?.({ ids, ...o }).catch((e: unknown) =>
      this.log.warn(`Showing the account status failed: ${(e as Error).message}`),
    );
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
    // Between members no unknown link, number or code goes out at all. File names are not writing.
    if (!input.onlyMine) {
      const files = new Set((input.files ?? []).map((f) => f.name));
      await this.guard.check(ctx, {
        ...input,
        texts: input.texts.filter((t) => !t || !files.has(t)),
      });
    }
    // Dangerous links are the security gate's (docs/security.md): never switched off with the
    // word filter, and here so that sockets and scheduled messages are covered too.
    const links = input.texts.flatMap((t) => findLinks(t));
    if (links.length)
      await this.security.links(ctx, links, {
        surface: input.surface,
        conversationId: input.conversationId,
      });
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
        result = {
          ...result,
          decision: 'block',
          category: 'spam',
          severity: 2,
          matches: [m],
          review: false,
          strike: false,
          explanation: `Blocked: ${m.label}.`,
        };
      }
    }
    if (fragKey) {
      if (result.decision.startsWith('block') || result.decision === 'hold')
        await this.redis.del(fragKey);
      else if (text.trim().length <= 24) {
        await this.redis.rpush(fragKey, text.trim());
        await this.redis.ltrim(fragKey, -(s.splitMessages.maxParts - 1), -1);
        await this.redis.expire(fragKey, s.splitMessages.windowSeconds);
      } else await this.redis.del(fragKey);
    }
    if (result.decision === 'allow' && input.conversationId && s.conversation.enabled)
      result = await this.conversationOf(ctx, input, text, c, extra);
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
              text: input.together ?? text,
              files,
              target: input.target ?? { type: 'submission', id: null },
              targetKey: input.targetKey,
              details: result.explanation,
            })
          ).caseNo
        : null;
      await this.recordViolation(who, input.surface, result, {
        caseNo,
        action: result.decision === 'support' ? 'supported' : 'excused',
      });
      if (result.decision === 'support')
        this.realtime.toUser(ctx.tenantId, ctx.userId, 'safety:changed', {
          kind: 'support',
          message: s.supportMessage,
        });
      return result;
    }

    await this.refuse(who, input, result, text, s);
    return result; // only a held text the Console has allowed gets here
  }

  /**
   * Messages that are fine one by one but not together: an offer spread over several lines, or
   * someone who keeps writing to a person who never answers. They are delivered; a person looks.
   */
  private async conversationOf(
    ctx: Pick<TenantContext, 'tenantId' | 'userId'>,
    input: CheckInput,
    text: string,
    c: { settings: SafetySettings; base: CompiledEngine },
    extra: CompiledEngine | null,
  ): Promise<SafetyCheckResult> {
    const o = c.settings.conversation;
    const id = `${ctx.tenantId}:${input.conversationId}:${ctx.userId}`;
    const nothing: SafetyCheckResult = {
      decision: 'allow',
      category: null,
      severity: null,
      matches: [],
      contexts: [],
      strike: false,
      explanation: 'Nothing found.',
      review: false,
    };
    const flag = (m: SafetyMatch, together: string[]): SafetyCheckResult => {
      input.together = together.join('\n');
      input.targetKey = `talk:${id}:${m.ruleId}`;
      return {
        ...nothing,
        decision: 'allow_flag',
        category: m.category,
        severity: m.severity,
        matches: [m],
        review: true,
        explanation: `Delivered, and a person looks: “${m.label}” across several messages.`,
      };
    };
    const key = `safety-talk:${id}`;
    const before = await this.redis.lrange(key, 0, -1);
    await this.redis.rpush(key, text.slice(0, 600));
    await this.redis.ltrim(key, -(o.messages - 1), -1);
    await this.redis.expire(key, o.windowMinutes * 60);
    if (before.length) {
      const all = [...before, text];
      const r = c.base.check({ text: all.join('\n'), surface: input.surface, extra });
      const m = r.matches.find((x) => x.kind === 'rule' && !x.excused && !x.support);
      if (m) {
        await this.redis.del(key);
        return flag({ ...m, via: [...m.via, 'several messages'] }, all);
      }
    }
    if (o.unanswered && input.surface === 'chat_direct') {
      // The last writer and how many they sent in a row this hour.
      const run = `safety-run:${ctx.tenantId}:${input.conversationId}`;
      const last = await this.redis.hget(run, 'by');
      if (last !== ctx.userId) {
        await this.redis.del(run);
        await this.redis.hset(run, 'by', ctx.userId);
        await this.redis.expire(run, 3600);
      }
      if ((await this.redis.hincrby(run, 'n', 1)) === o.unanswered)
        return flag(
          {
            ruleId: 'builtin:unanswered',
            kind: 'builtin',
            label: `${o.unanswered} messages in an hour without an answer`,
            category: 'harassment',
            severity: 1,
            language: 'any',
            via: ['repeated messages'],
            excused: null,
            support: false,
          },
          [...before, text],
        );
    }
    return nothing;
  }

  /**
   * Text that may not go out: records it, moves the account through the stages, and throws what
   * the warning shows. The same send tried again gets the same answer without counting twice.
   */
  private async refuse(
    who: Identity,
    input: CheckInput,
    result: SafetyCheckResult,
    text: string,
    s: SafetySettings,
  ): Promise<void> {
    const category = result.category as SafetyCategory;
    const severity = result.severity as SafetySeverity;
    const textId = `${who.tenantId}:${who.userId}:${sha256(compact(text))}`;
    const target = input.target ?? { type: 'submission' as const, id: null };
    const files = input.files ?? [];
    const media = input.media ? { tenantId: who.tenantId, ...input.media } : null;

    if (result.decision === 'hold') {
      if (await this.col.releases.findOne({ _id: textId, expiresAt: { $gt: new Date() } })) return;
      const targetKey = `held:${textId}`;
      const again = await this.col.cases.findOne({ targetKey, status: { $in: OPEN_CASE } });
      const held =
        again ??
        (await this.openCase({
          source: 'held',
          priority: severity >= 4 ? 'high' : 'normal',
          result,
          subject: who,
          surface: input.surface,
          text,
          files,
          target,
          targetKey,
          releaseId: textId,
          details: result.explanation,
          media,
        }));
      if (!again)
        await this.recordViolation(who, input.surface, result, {
          caseNo: held.caseNo,
          action: 'held',
        });
      return this.throwBlock('held', who, input.surface, result, s, held.caseNo);
    }

    const live = result.matches.filter((m) => !m.excused && !m.support);
    const uncertain = !live.some((m) => !m.uncertain);
    const once = await this.redis.set(
      `safety-once:${textId}:${input.submissionId ?? input.surface}`,
      '1',
      'EX',
      input.submissionId ? 7 * 86_400 : 60,
      'NX',
    );
    if (!once)
      return this.throwBlock(
        uncertain ? 'reword' : result.strike ? 'strike' : 'mild',
        who,
        input.surface,
        result,
        s,
        null,
      );

    const mild = !uncertain && !result.strike && live.some((m) => m.kind !== 'builtin');
    const strike = result.strike || (mild && (await this.mildAddsUp(who, s)));
    const critical = strike && severity === 5;
    let theCase =
      result.decision === 'block_review' || (media && !uncertain)
        ? await this.openCase({
            source: 'auto',
            priority:
              critical || category === 'child_safety'
                ? 'urgent'
                : severity >= 4
                  ? 'high'
                  : 'normal',
            result,
            subject: who,
            surface: input.surface,
            text,
            files,
            target,
            details: result.explanation,
            media,
          })
        : null;
    const violationId = await this.recordViolation(who, input.surface, result, {
      caseNo: theCase?.caseNo ?? null,
      action: uncertain ? 'reworded' : 'blocked',
      strike,
      mild: mild && !strike,
      evidence: strike ? text : null,
    });

    let kind: SafetyBlockKind = uncertain ? 'reword' : strike ? 'strike' : 'mild';
    let warning: Warning | undefined;
    if (strike) {
      const ids = await this.identities(who);
      const acct = await this.account(who);
      const e = s.enforcement;
      const strikes = await this.strikes(ids, acct, e.windowDays);
      const before = recentSuspensions(acct, e);
      const step = stepFor(strikes, before, e);
      await this.writeAll(ids, { points: strikes, lastViolationAt: new Date() }, { violations: 1 });
      // The Console's own accounts can't be locked by a rule: nobody could undo it.
      const operator = who.tenantId === (await this.operators.consoleId());
      const due = (critical && e.criticalLock) || step.action === 'suspend';
      const lockNow = due && e.automatic;
      if (lockNow && !operator) {
        theCase ??= await this.openCase({
          source: 'suspension',
          priority: 'high',
          result,
          subject: who,
          surface: input.surface,
          text,
          files,
          target,
          details: result.explanation,
          media,
        });
        const hours = critical && e.criticalLock ? null : step.hours;
        const locked = await this.lock(ids, who, {
          kind: critical && e.criticalLock ? 'critical' : 'suspension',
          at: new Date(),
          until: hours ? new Date(Date.now() + hours * 3_600_000) : null,
          restore: hours ? e.restore : 'console',
          category,
          severity,
          caseNo: theCase.caseNo,
          by: SYSTEM.name,
        });
        if (locked) {
          kind = 'suspended';
          const fresh = await this.account(who);
          this.notices.alert(critical ? 'critical' : hours ? 'suspended' : 'review', s, fresh, {
            category,
            severity,
            surface: input.surface,
            caseNo: theCase.caseNo,
          });
        }
      } else {
        if (severity >= 4 || due) {
          theCase ??= await this.openCase({
            source: due ? 'suspension' : 'auto',
            priority: critical ? 'urgent' : 'high',
            result,
            subject: who,
            surface: input.surface,
            text,
            files,
            target,
            details: result.explanation,
            media,
          });
          if (critical)
            this.notices.alert('critical', s, await this.account(who), {
              category,
              severity,
              surface: input.surface,
              caseNo: theCase.caseNo,
            });
        }
        if (before === 0) {
          warning = {
            id: violationId,
            number: strikes,
            of: Math.max(e.warnings, strikes),
            mustAcknowledge: e.acknowledge,
          };
          await this.col.violations.updateOne(
            { _id: violationId },
            { $set: { warning: strikes, action: `warning_${strikes}` } },
          );
        }
        this.notices.warned(who, s, {
          number: strikes,
          title: stageWording(s, strikes).title,
          category,
          surface: input.surface,
          left: warningsLeft(strikes, before, e),
          nextHours: nextSuspension(before, e),
        });
      }
    }
    if (strike)
      this.protection?.hidden({
        who,
        input,
        category,
        severity,
        violationId,
        caseNo: theCase?.caseNo ?? null,
      });
    const acct = await this.account(who);
    // Another violation locked it at the same moment.
    if (strike && statusOf(acct) === 'suspended') kind = 'suspended';
    await this.audit({
      action: strike ? 'safety.strike' : 'safety.blocked',
      actor: SYSTEM,
      subject: who,
      caseNo: theCase?.caseNo ?? null,
      category,
      ruleId: live[0]?.ruleId ?? null,
      newStatus: statusOf(acct),
      note: `${input.surface}: ${live
        .map((m) => m.label)
        .slice(0, 5)
        .join(', ')}`,
      evidenceRef: theCase?.evidenceHash ?? null,
    });
    return this.throwBlock(kind, who, input.surface, result, s, theCase?.caseNo ?? null, warning);
  }

  private async throwBlock(
    kind: SafetyBlockKind,
    who: Identity,
    surface: SafetySurface,
    result: SafetyCheckResult,
    s: SafetySettings,
    caseNo: string | null,
    warning?: Warning,
  ): Promise<never> {
    const category = result.category as SafetyCategory;
    const acct = await this.account(who);
    const before = recentSuspensions(acct, s.enforcement);
    const suspended = kind === 'suspended';
    const words =
      suspended || kind === 'held' || kind === 'reword'
        ? null
        : kind === 'strike'
          ? stageWording(s, warning?.number ?? acct.points)
          : { title: s.wording.warningTitle, text: s.wording.warningText };
    const locked = suspended ? lockWording(s, acct) : null;
    const details: SafetyBlockDetails = {
      safety: {
        kind,
        category,
        severity: result.severity as SafetySeverity,
        surface,
        caseNo,
        standing: statusOf(acct),
        restriction: restrictionsOf(acct)[0] ?? null,
        strikes: acct.points,
        warningsLeft: warningsLeft(acct.points, before, s.enforcement),
        nextSuspendHours: nextSuspension(before, s.enforcement),
        title: suspended
          ? locked!.title
          : words
            ? words.title
            : kind === 'held'
              ? 'Waiting for a check'
              : 'Content Safety Warning!',
        text: suspended
          ? locked!.text
          : words
            ? words.text
            : kind === 'held'
              ? 'It was not sent. A person checks it first, because it could be read as something our rules don’t allow. This does not count against you.'
              : 'Your message has not been delivered. Part of it could be read as something our communication guidelines don’t allow. Please review and modify it before sending. This does not count against you.',
        supportEmail: await this.notices.supportEmail(s),
        style: s.enforcement.warningStyle,
        ...(warning ? { warning } : {}),
        ...(suspended ? { appealToken: await this.gate.mintToken(who.tenantId, who.userId) } : {}),
      },
    };
    // Nothing is claimed about words that may be fine.
    const message =
      kind === 'held' || kind === 'reword'
        ? `${details.safety.title}. ${details.safety.text}`
        : safetyBlockMessage(category, surface);
    throw new AppError('CONTENT_BLOCKED', message, details);
  }

  // ─── pictures, videos and documents ───────────────────────────────────────

  private mediaDecision: ((c: SafetyCaseDoc, allow: boolean) => Promise<void>) | null = null;
  private protection: {
    hidden: (h: HiddenContent) => void;
    takenBack: (violationId: string) => Promise<void>;
  } | null = null;
  /** Tells the people it was meant for (safety-protection.service.ts). */
  onHidden(p: NonNullable<typeof this.protection>) {
    this.protection = p;
  }

  onMediaDecision(fn: (c: SafetyCaseDoc, allow: boolean) => Promise<void>) {
    this.mediaDecision = fn;
  }
  /** Decided outside the Console (a held status, by MADP): the file and its case close together. */
  async decideHeldFile(caseNo: string, allow: boolean, by: string) {
    const c = await this.col.cases.findOne({ caseNo });
    if (!c?.media || !OPEN_CASE.includes(c.status)) return;
    await this.decideMedia(c, allow);
    const { settings } = await this.settings();
    const at = new Date();
    await this.col.cases.updateOne(
      { _id: c._id },
      {
        $set: {
          status: allow ? 'dismissed' : 'actioned',
          updatedAt: at,
          evidenceExpiresAt: c.legalHold
            ? null
            : new Date(at.getTime() + settings.retention.evidenceDays * DAY),
        },
        $push: {
          history: { at, by, action: allow ? 'approve_content' : 'block_file', note: 'Status' },
        },
      },
    );
  }
  async decideMedia(c: SafetyCaseDoc, allow: boolean) {
    if (!c.media) throw new AppError('VALIDATION_FAILED', 'This case is not about a file');
    await this.mediaDecision?.(c, allow);
    if (allow && c.subject)
      this.realtime.toUser(c.subject.tenantId, c.subject.userId, 'safety:changed', {
        kind: 'released',
        message: 'Your file was checked and is fine. Everyone can open it now.',
      });
  }

  /** Is there anything in this text a closer look is worth? */
  async suspicious(): Promise<(text: string) => boolean> {
    const c = await this.compiled();
    return (text) => c.base.check({ text, surface: 'media' }).decision !== 'allow';
  }

  /** Text of a file that can't wait for a reviewer. */
  async serious(tenantId: string): Promise<(text: string) => boolean> {
    const c = await this.compiled();
    const extra = await this.extraFor(tenantId);
    return (text) => {
      const r = c.base.check({ text, surface: 'media', extra });
      return ['hold', 'block', 'block_review'].includes(r.decision) && (r.severity ?? 0) >= 3;
    };
  }

  /**
   * What was read out of a file. A few clear words on a picture or in a film count like written
   * text. Screenshots, documents and speech never do by themselves: they are often evidence,
   * quotes or work, so a person looks first.
   */
  async checkMedia(
    who: Identity,
    file: { attachmentId: string; fileName: string; mimeType: string; size: number },
    found: {
      parts: { from: string; text: string; at?: number }[];
      banned: { category: SafetyCategory; severity: SafetySeverity; caseNo: string | null } | null;
      skin: number | null;
      unchecked: string[];
    },
  ): Promise<{ caseNo: string | null }> {
    const c = await this.compiled();
    const s = c.settings;
    const extra = await this.extraFor(who.tenantId);
    const files = [{ name: file.fileName, type: file.mimeType, size: file.size }];
    const input: CheckInput = {
      surface: 'media',
      texts: [],
      files,
      target: { type: 'submission', id: file.attachmentId },
      submissionId: `file:${file.attachmentId}`,
      media: { attachmentId: file.attachmentId, why: '' },
    };
    if (found.banned) {
      const m: SafetyMatch = {
        ruleId: 'builtin:blocked-file',
        kind: 'builtin',
        label: 'A file a reviewer has blocked',
        category: found.banned.category,
        severity: found.banned.severity,
        language: 'any',
        via: ['same file'],
        excused: null,
        support: false,
      };
      await this.refuse(
        who,
        { ...input, media: { ...input.media!, why: m.label } },
        {
          decision: 'block_review',
          category: m.category,
          severity: m.severity,
          matches: [m],
          contexts: [],
          strike: m.severity >= 2,
          review: true,
          explanation: `Blocked: a copy of the file from case ${found.banned.caseNo ?? '(closed)'}.`,
        },
        `file:${file.attachmentId}`,
        s,
      );
    }
    let hold: { result: SafetyCheckResult; text: string; why: string } | null = null;
    for (const p of found.parts) {
      const r = c.base.check({ text: p.text, surface: 'media', extra });
      if (r.decision === 'allow') continue;
      const where = p.at === undefined ? FOUND_IN[p.from] : `${FOUND_IN[p.from]} at ${p.at} s`;
      const short = p.text.split(/\s+/).filter(Boolean).length <= 25;
      if (r.strike && short && (p.from === 'picture' || p.from === 'frame'))
        await this.refuse(
          who,
          { ...input, media: { ...input.media!, why: where ?? '' } },
          r,
          p.text,
          s,
        );
      const serious =
        r.decision === 'support' || r.decision === 'allow_flag' ? r.review : (r.severity ?? 0) >= 3;
      if (serious && (!hold || (r.severity ?? 0) > (hold.result.severity ?? 0)))
        hold = { result: r, text: p.text, why: where ?? '' };
    }
    if (hold)
      return {
        caseNo: await this.holdFile(
          { ...file, _id: file.attachmentId, tenantId: who.tenantId, uploaderId: who.userId },
          `${hold.why}. ${hold.result.explanation}`,
          hold,
        ),
      };
    const why =
      found.skin !== null
        ? `About ${found.skin}% of it has skin-like colours. This is only a rough sign: it can be a harmless photo.`
        : found.unchecked.length
          ? `It could not be checked: ${found.unchecked[0]}`
          : null;
    return {
      caseNo: why
        ? await this.holdFile(
            { ...file, _id: file.attachmentId, tenantId: who.tenantId, uploaderId: who.userId },
            why,
          )
        : null,
    };
  }

  /** Nobody but the sender can open the file until a person has decided. Nothing is counted. */
  async holdFile(
    a: {
      _id: string;
      tenantId: string;
      uploaderId: string;
      fileName: string;
      mimeType: string;
      sizeBytes?: number;
      size?: number;
    },
    why: string,
    words?: { result: SafetyCheckResult; text: string },
  ): Promise<string> {
    const severity = words?.result.severity ?? 2;
    const c = await this.openCase({
      source: 'held',
      priority: severity === 5 ? 'urgent' : severity >= 4 ? 'high' : 'normal',
      result: words?.result ?? null,
      category: words?.result.category ?? 'sexual_explicit',
      severity,
      subject: { tenantId: a.tenantId, userId: a.uploaderId },
      surface: 'media',
      // Documents can be long, and only the words that matter are kept.
      text: words ? words.text.slice(0, 2000) : null,
      files: [{ name: a.fileName, type: a.mimeType, size: a.sizeBytes ?? a.size ?? 0 }],
      target: { type: 'submission', id: a._id },
      targetKey: `file:${a.tenantId}:${a._id}`,
      details: why,
      media: { tenantId: a.tenantId, attachmentId: a._id, why },
    });
    return c.caseNo;
  }

  /** A check that ended after the upload: the same warning, on the person's devices. */
  tellBlocked(tenantId: string, userId: string, e: AppError) {
    this.realtime.toUser(tenantId, userId, 'safety:changed', {
      kind: 'blocked',
      message: e.message,
      details: e.details,
    });
  }

  /** Is the case still open, on legal hold, or within the time evidence is kept? */
  async evidenceNeeded(caseNo: string | null | undefined): Promise<boolean> {
    const c = caseNo ? await this.col.cases.findOne({ caseNo }) : null;
    if (!c) return false;
    const { settings } = await this.settings();
    return (
      OPEN_CASE.includes(c.status) ||
      c.legalHold ||
      c.updatedAt.getTime() > Date.now() - settings.retention.evidenceDays * DAY
    );
  }

  /** People without an account (meeting and game guests): blocked the same way, nothing counted. */
  async checkGuest(tenantId: string, surface: SafetySurface, text: string): Promise<void> {
    const c = await this.compiled();
    const s = c.settings;
    if (!s.enabled || s.surfaces[surface] === false) return;
    const result = c.base.check({ text, surface, extra: await this.extraFor(tenantId) });
    if (!['hold', 'block', 'block_review'].includes(result.decision)) return;
    const theCase =
      (result.severity ?? 0) >= 4 && result.strike
        ? await this.openCase({
            source: 'auto',
            priority: result.severity === 5 ? 'urgent' : 'high',
            result,
            subject: null,
            surface,
            text,
            files: [],
            target: { type: 'submission', id: null },
            details: `Written by a guest without an account. ${result.explanation}`,
          })
        : null;
    const category = result.category as SafetyCategory;
    const details: SafetyBlockDetails = {
      safety: {
        kind: result.strike ? 'mild' : 'reword',
        category,
        severity: result.severity as SafetySeverity,
        surface,
        caseNo: theCase?.caseNo ?? null,
        standing: 'active',
        restriction: null,
        strikes: 0,
        warningsLeft: 0,
        nextSuspendHours: null,
        title: s.wording.warningTitle,
        text: s.wording.warningText,
        supportEmail: null,
      },
    };
    throw new AppError('CONTENT_BLOCKED', safetyBlockMessage(category, surface), details);
  }

  // ─── violations and the three stages ──────────────────────────────────────

  private async recordViolation(
    who: Identity,
    surface: SafetySurface,
    r: SafetyCheckResult,
    o: {
      caseNo: string | null;
      action: string;
      strike?: boolean;
      mild?: boolean;
      evidence?: string | null;
    },
  ): Promise<string> {
    const _id = newId();
    const main =
      r.matches.find((m) => m.category === r.category && m.severity === r.severity) ?? r.matches[0];
    await this.col.violations.insertOne({
      _id,
      tenantId: who.tenantId,
      userId: who.userId,
      at: new Date(),
      surface,
      decision: r.decision as 'block',
      category: (r.category ?? 'spam') as SafetyCategory,
      severity: (r.severity ?? 1) as SafetySeverity,
      points: o.strike ? 1 : 0,
      strike: !!o.strike,
      mild: !!o.mild,
      language: main?.language ?? null,
      ruleIds: r.matches.map((m) => m.ruleId).slice(0, 20),
      excused: r.matches.find((m) => m.excused)?.excused ?? null,
      evidence: o.evidence ? encryptSecret(o.evidence) : null,
      caseNo: o.caseNo,
      action: o.action,
    });
    return _id;
  }

  /** The person pressed Acknowledge under a warning: kept with it. */
  async acknowledge(who: Identity, id: string): Promise<{ ok: true }> {
    await this.col.violations.updateOne(
      {
        _id: id,
        ...this.mine(await this.identities(who)),
        warning: { $gt: 0 },
        acknowledgedAt: null,
      },
      { $set: { acknowledgedAt: new Date() } },
    );
    return { ok: true };
  }

  private mine(ids: Identity[]) {
    return { $or: ids.map((i) => ({ tenantId: i.tenantId, userId: i.userId })) };
  }

  /** Counted violations in the window, without those a Console Admin took back. */
  private strikes(ids: Identity[], acct: SafetyAccountDoc, windowDays: number): Promise<number> {
    const since = Math.max(Date.now() - windowDays * DAY, acct.resetAt?.getTime() ?? 0);
    return this.col.violations.countDocuments({
      ...this.mine(ids),
      strike: true,
      at: { $gt: new Date(since) },
    });
  }

  /** Mild words since the last strike: is this the one that makes them count? */
  private async mildAddsUp(who: Identity, s: SafetySettings): Promise<boolean> {
    const { mildLimit, mildWindowHours } = s.enforcement;
    if (!mildLimit) return false;
    const ids = await this.identities(who);
    const [acct, last] = await Promise.all([
      this.account(who),
      this.col.violations.findOne({ ...this.mine(ids), strike: true }, { sort: { at: -1 } }),
    ]);
    const since = Math.max(
      Date.now() - mildWindowHours * 3_600_000,
      acct.resetAt?.getTime() ?? 0,
      last?.at.getTime() ?? 0,
    );
    const n = await this.col.violations.countDocuments({
      ...this.mine(ids),
      mild: true,
      at: { $gt: new Date(since) },
    });
    return n + 1 >= mildLimit;
  }

  /**
   * Locks an account and everything linked to it: devices are signed out, tokens stop working,
   * the person and the connected apps are told. False when it was locked already.
   */
  private async lock(
    ids: Identity[],
    who: Identity,
    l: Omit<SafetyLockDoc, 'owner' | 'dueToldAt'>,
    note = '',
    actor: Actor = SYSTEM,
    notify?: boolean,
  ): Promise<boolean> {
    const owner = accountId(ids[0]!.tenantId, ids[0]!.userId);
    const lock: SafetyLockDoc = { ...l, owner, dueToldAt: null };
    const prev = statusOf(await this.account(who));
    await this.account(ids[0]!);
    const current = await this.col.accounts.findOne({ _id: owner });
    if (current?.lock && !lockActive(current.lock)) await this.release(ids);
    // Two violations at the same moment: only the first one locks.
    const claimed = await this.col.accounts.updateOne(
      { _id: owner, 'lock.at': { $exists: false } },
      { $set: { lock } },
    );
    if (!claimed.modifiedCount) return false;
    for (const i of ids) {
      await this.account(i);
      await this.col.accounts.updateOne(
        { _id: accountId(i.tenantId, i.userId) },
        { $push: { suspendedAt: lock.at } },
      );
    }
    await this.writeAll(ids, { lock, disclosed: null });
    await this.signOutEverywhere(ids, 'safety_suspended');
    await this.audit({
      action: l.kind === 'manual' ? 'safety.suspend' : `safety.auto_${l.kind}`,
      actor,
      subject: who,
      caseNo: l.caseNo,
      category: l.category,
      prevStatus: prev,
      newStatus: 'suspended',
      note: note || (l.until ? `Until ${l.until.toISOString()}` : 'No end date'),
    });
    const { settings } = await this.settings();
    this.notices.suspended(who, settings, lock);
    this.tellAccess({
      accounts: ids,
      access: 'suspended',
      until: lock.until,
      category: lock.category,
      caseNo: lock.caseNo,
      at: lock.at,
    });
    this.tellStatus(ids, { notify });
    this.realtime.toPlatform('platform:changed', { area: 'safety' });
    return true;
  }

  private release(ids: Identity[]) {
    return this.col.accounts.updateMany(
      { _id: { $in: ids.map((i) => accountId(i.tenantId, i.userId)) } },
      { $set: { lock: null } },
    );
  }

  private tellAccess(c: AccountAccessChange) {
    for (const fn of this.accessListeners)
      void fn(c).catch((e: unknown) =>
        this.log.warn(`Telling connected apps failed: ${(e as Error).message}`),
      );
  }

  /** Every minute: ends the suspensions that may end by themselves, and asks for the others. */
  async sweepLocks() {
    const now = new Date();
    const over = await this.col.accounts
      .find({ 'lock.until': { $lte: now }, $expr: { $eq: ['$_id', '$lock.owner'] } } as never)
      .limit(500)
      .toArray();
    const { settings } = await this.settings();
    for (const a of over) {
      const l = a.lock!;
      const who = { tenantId: a.tenantId, userId: a.userId };
      if (l.restore === 'auto') {
        const mine = await this.col.accounts.updateOne(
          { _id: a._id, 'lock.at': l.at },
          { $set: { lock: null } },
        );
        if (mine.modifiedCount)
          await this.giveBack(who, a, { note: 'The suspension time is over', actor: SYSTEM });
        continue;
      }
      if (l.dueToldAt) continue;
      const mine = await this.col.accounts.updateOne(
        { _id: a._id, 'lock.at': l.at, 'lock.dueToldAt': null },
        { $set: { 'lock.dueToldAt': now } },
      );
      if (!mine.modifiedCount || a.banned) continue;
      this.notices.alert('due', settings, a, {
        category: l.category,
        severity: l.severity,
        caseNo: l.caseNo,
      });
      this.realtime.toPlatform('platform:changed', { area: 'safety' });
    }
  }

  /** The account works again everywhere, and everyone who has to know is told. */
  private async giveBack(
    who: Identity,
    before: SafetyAccountDoc,
    o: {
      note: string;
      actor: Actor;
      caseNo?: string | null;
      clearRecord?: boolean;
      notify?: boolean;
    },
  ) {
    const ids = await this.identities(who);
    const now = new Date();
    const wasOut = !!before.banned || statusOf(before) === 'suspended' || !!before.lock;
    const wasLimited = restrictionsOf(before).length > 0;
    const caseNo = o.caseNo ?? before.lock?.caseNo ?? before.banned?.caseNo ?? null;
    const earlier = before.suspendedAt ?? [];
    await this.writeAll(ids, {
      banned: null,
      lock: null,
      restrictions: { publishUntil: null, messageUntil: null, suspendedUntil: null },
      underReview: false,
      appealPending: false,
      reactivatedAt: now,
      disclosed: null,
      ...(wasOut || wasLimited ? { restoredAt: now } : {}),
      ...(o.clearRecord
        ? { resetAt: now, points: 0, suspendedAt: wasOut ? earlier.slice(0, -1) : earlier }
        : {}),
    });
    await this.col.cases.updateMany(
      {
        source: { $in: ['suspension', 'ban_review'] },
        status: { $in: OPEN_CASE },
        $or: ids.map((i) => ({ 'subject.tenantId': i.tenantId, 'subject.userId': i.userId })),
      },
      {
        $set: { status: 'actioned', updatedAt: now },
        $push: { history: { at: now, by: o.actor.name, action: 'reinstated', note: o.note } },
      },
    );
    if (wasOut || wasLimited) this.tellStatus(ids, { notify: o.notify });
    if (!wasOut) return;
    const { settings } = await this.settings();
    this.notices.restored(who, settings, caseNo);
    this.tellAccess({
      accounts: ids,
      access: 'active',
      until: null,
      category: null,
      caseNo,
      at: now,
    });
    if (o.actor.kind === 'system')
      await this.audit({
        action: 'safety.reinstated',
        actor: o.actor,
        subject: who,
        caseNo,
        prevStatus: 'suspended',
        newStatus: 'reactivated',
        note: o.note,
      });
    this.realtime.toPlatform('platform:changed', { area: 'safety' });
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
    const doc = await this.accountPreview(who);
    await this.col.accounts.updateOne({ _id: id }, { $setOnInsert: doc }, { upsert: true });
    return (await this.col.accounts.findOne({ _id: id }))!;
  }

  /** What the record of someone without any violation looks like. Nothing is saved. */
  async accountPreview(who: Identity): Promise<SafetyAccountDoc> {
    const p = await this.person(who);
    return {
      _id: accountId(who.tenantId, who.userId),
      tenantId: who.tenantId,
      userId: who.userId,
      name: p.name,
      email: p.email.toLowerCase(),
      points: 0,
      lock: null,
      suspendedAt: [],
      resetAt: null,
      restrictions: { publishUntil: null, messageUntil: null, suspendedUntil: null },
      banned: null,
      underReview: false,
      appealPending: false,
      reactivatedAt: null,
      lastViolationAt: null,
      violations: 0,
      updatedAt: new Date(),
    };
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

  /**
   * One enforcement action on a person, from a case, Accounts, an appeal or a workspace.
   * Bans, reinstating and reactivating are for Console Admins (the callers check `safety.ban`).
   */
  async enforce(
    who: Identity,
    action: SafetyAccountAction,
    opts: {
      hours?: number;
      note: string;
      actor: Actor;
      caseNo?: string | null;
      clearRecord?: boolean;
      violationId?: string;
      noEnd?: boolean;
      category?: SafetyCategory | null;
      notify?: boolean;
    },
  ): Promise<SafetyAccountDoc> {
    const { settings } = await this.settings();
    const ids = await this.identities(who);
    const acct = await this.account(who);
    const prev = statusOf(acct);
    const now = Date.now();
    const until = (h: number) => new Date(now + h * 3_600_000);
    const needNote = (what: string) => {
      if (opts.note.trim().length < 3) throw new AppError('VALIDATION_FAILED', what);
    };
    const consoleOnly = (what: string) => {
      if (opts.actor.kind !== 'console')
        throw forbidden(`Only the SampConnect Console can ${what}`);
    };
    let caseNo = opts.caseNo ?? null;
    switch (action) {
      case 'warn': {
        needNote('Write down why the person is warned');
        // An official warning like the automatic ones: it has a number and it counts.
        const about = caseNo ? await this.col.cases.findOne({ caseNo }) : null;
        const e = settings.enforcement;
        const number = (await this.strikes(ids, acct, e.windowDays)) + 1;
        const category = about?.category ?? 'harassment';
        const surface = about?.surface ?? 'other';
        await this.col.violations.insertOne({
          _id: newId(),
          tenantId: who.tenantId,
          userId: who.userId,
          at: new Date(),
          surface,
          decision: 'manual',
          category,
          severity: 2,
          points: 1,
          strike: true,
          ruleIds: [],
          excused: null,
          caseNo,
          action: 'warn',
          warning: number,
        });
        await this.writeAll(ids, { points: number, lastViolationAt: new Date() });
        const before = recentSuspensions(acct, e);
        this.notices.warned(who, settings, {
          number,
          title: stageWording(settings, number).title,
          category,
          surface,
          left: warningsLeft(number, before, e),
          nextHours: nextSuspension(before, e),
          manual: true,
        });
        break;
      }
      case 'note':
        needNote('Write the note');
        break;
      case 'dismiss_violation': {
        needNote('Write down why the violation is dismissed');
        const v = opts.violationId
          ? await this.col.violations.findOne({ _id: opts.violationId, ...this.mine(ids) })
          : null;
        if (!v) throw notFound('Violation');
        if (v.dismissed) break;
        // A suspension this violation started is taken back with it, so it needs the same right.
        const led = (acct.suspendedAt ?? []).find(
          (d) => v.strike && d >= v.at && d.getTime() - v.at.getTime() < 10_000,
        );
        const opens = !!led && acct.lock?.at.getTime() === led.getTime();
        if (led || v.strike) consoleOnly('take back a violation');
        await this.col.violations.updateOne(
          { _id: v._id },
          {
            $set: {
              strike: false,
              mild: false,
              points: 0,
              dismissed: { at: new Date(), by: opts.actor.name, note: opts.note },
            },
          },
        );
        await this.protection?.takenBack(v._id);
        await this.writeAll(ids, {
          points: await this.strikes(ids, acct, settings.enforcement.windowDays),
          suspendedAt: (acct.suspendedAt ?? []).filter((d) => d !== led),
        });
        caseNo ??= v.caseNo;
        if (opens) await this.giveBack(who, (await this.account(who))!, { ...opts, caseNo });
        break;
      }
      case 'restrict_publishing':
        await this.writeAll(ids, {
          restrictions: {
            ...acct.restrictions,
            publishUntil: until(opts.hours ?? 24),
          },
          restrictedAt: new Date(),
        });
        this.tellStatus(ids, opts);
        break;
      case 'restrict_messaging': {
        const u = until(opts.hours ?? 72);
        await this.writeAll(ids, {
          restrictions: { ...acct.restrictions, messageUntil: u, publishUntil: u },
          restrictedAt: new Date(),
        });
        this.tellStatus(ids, opts);
        break;
      }
      case 'review':
      case 'suspend': {
        const review = action === 'review';
        needNote(`Write down why the account is ${review ? 'under review' : 'suspended'}`);
        const kind = review ? ('review' as const) : ('manual' as const);
        // A review and "until further notice" have no end: the Console decides.
        const end =
          review || opts.noEnd ? null : until(opts.hours ?? settings.enforcement.suspendHours);
        if (lockActive(acct.lock)) {
          // Already locked: this moves the end.
          const was = acct.lock!;
          const lock: SafetyLockDoc = {
            ...was,
            kind,
            ...(opts.category ? { category: opts.category } : {}),
            until: end,
            dueToldAt: null,
            ...(end ? {} : { restore: 'console' as const }),
          };
          await this.writeAll(ids, { lock });
          this.notices.suspended(who, settings, lock, {
            extended: !review && !!was.until && (!end || end > was.until),
          });
          this.tellStatus(ids, { ...opts, quiet: was.kind === kind });
          this.tellAccess({
            accounts: ids,
            access: 'suspended',
            until: end,
            category: lock.category,
            caseNo: lock.caseNo,
            at: new Date(),
          });
          break;
        }
        const linked = caseNo ? await this.col.cases.findOne({ caseNo }) : null;
        const about =
          linked ??
          (await this.openCase({
            source: 'suspension',
            priority: 'normal',
            result: null,
            subject: who,
            surface: null,
            text: null,
            files: [],
            target: { type: 'submission', id: null },
            category: opts.category ?? 'harassment',
            severity: 3,
            details: opts.note,
          }));
        caseNo = about.caseNo;
        await this.lock(
          ids,
          who,
          {
            kind,
            at: new Date(),
            until: end,
            restore: end ? settings.enforcement.restore : 'console',
            category: about.category,
            severity: about.severity,
            caseNo,
            by: opts.actor.name,
          },
          opts.note,
          opts.actor,
          opts.notify,
        );
        return this.account(who);
      }
      case 'ban': {
        consoleOnly('ban an account');
        needNote('Write down the review behind this ban');
        const known = caseNo ? await this.col.cases.findOne({ caseNo }) : null;
        const about =
          known ??
          (acct.lock?.caseNo ? await this.col.cases.findOne({ caseNo: acct.lock.caseNo }) : null) ??
          (await this.openCase({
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
          }));
        caseNo = about.caseNo;
        await this.writeAll(ids, {
          banned: { at: new Date(), by: opts.actor.name, caseNo, reason: opts.note },
          lock: null,
          underReview: false,
          disclosed: null,
        });
        await this.signOutEverywhere(ids, 'safety_banned');
        this.tellStatus(ids, opts);
        this.notices.banned(who, settings, about.category, caseNo);
        this.tellAccess({
          accounts: ids,
          access: 'banned',
          until: null,
          category: about.category,
          caseNo,
          at: new Date(),
        });
        break;
      }
      case 'lift':
        if (acct.banned)
          throw new AppError('VALIDATION_FAILED', 'This account is banned: use Reactivate');
        if (lockActive(acct.lock)) {
          consoleOnly('end a suspension');
          needNote('Write down why the suspension ends');
        }
        await this.giveBack(who, acct, opts);
        break;
      case 'disclose':
        consoleOnly('approve the reason other people see');
        if (!acct.banned && !restrictionsOf(acct).length)
          throw new AppError('VALIDATION_FAILED', 'This account isn’t restricted');
        await this.writeAll(ids, { disclosed: opts.category ?? null });
        this.tellStatus(ids, { quiet: true });
        break;
      case 'reset_strikes':
        consoleOnly('reset someone’s strikes');
        needNote('Write down why the strikes are reset');
        // Only the count starts again. The violations, a suspension that runs and the audit log stay.
        await this.writeAll(ids, { resetAt: new Date(), points: 0, suspendedAt: [] });
        break;
      case 'reactivate':
        consoleOnly('reactivate a banned account');
        needNote('Write down why the account is reactivated');
        await this.giveBack(who, acct, opts);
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
    releaseId?: string | null;
    status?: SafetyCaseDoc['status'];
    media?: SafetyCaseDoc['media'];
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
      releaseId: o.releaseId ?? null,
      media: o.media ?? null,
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
   * Report from a "Your Safety Matters" notice. Everyone it was meant for ends up in one case,
   * which already holds what is needed; the person reporting never had to see it.
   */
  async reportHidden(o: {
    reporter: Identity;
    subject: Identity;
    reason: SafetyReportReason;
    details: string;
    reference: string;
    violationId: string | null;
    caseNo: string | null;
    surface: SafetySurface;
    category: SafetyCategory;
    severity: SafetySeverity;
  }): Promise<string> {
    await this.rateLimit.consume('safety_report', `${o.reporter.tenantId}:${o.reporter.userId}`);
    const priority = higher(
      await this.reportPriority(o.reporter, o.reason),
      o.severity === 5 ? 'urgent' : o.severity === 4 ? 'high' : 'low',
    );
    const note = `Reported from notice ${o.reference}: ${SAFETY_REPORT_REASON_LABELS[o.reason]}.${o.details ? ` ${o.details}` : ''}`;
    const now = new Date();
    let theCase = o.caseNo
      ? await this.col.cases.findOneAndUpdate(
          { caseNo: o.caseNo, status: { $in: OPEN_CASE } },
          {
            $push: {
              reporters: { ...o.reporter, at: now },
              history: { at: now, by: 'Report', action: 'reported', note },
            },
            $set: { updatedAt: now, reason: o.reason },
          },
          { returnDocument: 'after' },
        )
      : null;
    if (theCase) {
      await this.col.cases.updateOne(
        { _id: theCase._id },
        { $set: { priority: higher(theCase.priority, priority) } },
      );
      this.realtime.toPlatform('platform:changed', { area: 'safety' });
    } else {
      const v = o.violationId
        ? await this.col.violations.findOne({ _id: o.violationId }, { projection: { evidence: 1 } })
        : null;
      theCase = await this.openCase({
        source: 'report',
        priority,
        result: null,
        category: o.category,
        severity: o.severity,
        subject: o.subject,
        surface: o.surface,
        text: v?.evidence ? decryptSecret(v.evidence) : null,
        files: [],
        target: { type: 'submission', id: null },
        details: note,
        reason: o.reason,
        reporter: o.reporter,
        targetKey: `notice:${o.reference}`,
      });
    }
    await this.col.violations.insertOne({
      _id: newId(),
      tenantId: o.subject.tenantId,
      userId: o.subject.userId,
      at: now,
      surface: o.surface,
      decision: 'report',
      category: o.category,
      severity: o.severity,
      points: 0,
      ruleIds: [],
      excused: null,
      caseNo: theCase.caseNo,
      action: 'reported',
    });
    await this.audit({
      action: 'safety.reported',
      actor: { kind: 'user', ...o.reporter, name: 'Reporter' },
      subject: o.subject,
      caseNo: theCase.caseNo,
      category: o.category,
      note: `Notice ${o.reference}`,
    });
    return theCase.caseNo;
  }

  /**
   * People whose reports keep being dismissed don't jump the queue (stops report abuse);
   * child safety is always urgent.
   */
  private async reportPriority(ctx: Identity, reason: SafetyReportReason): Promise<SafetyPriority> {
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
          decision: { $in: ['block', 'block_review', 'hold', 'manual'] },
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
    const e = settings.enforcement;
    const points = a ? await this.strikes(ids, a, e.windowDays) : 0;
    const past = recentSuspensions(a, e);
    const status = a ? statusOf(a) : 'active';
    return {
      status,
      points,
      nextLevelAt: past ? null : e.warnings + 1,
      warningsLeft: warningsLeft(points, past, e),
      restrictions: a ? restrictionsOf(a) : [],
      violations: violations.map((v) => ({
        id: v._id,
        warning: v.warning ?? null,
        acknowledgedAt: v.acknowledgedAt?.toISOString() ?? null,
        dismissed: !!v.dismissed,
        at: v.at.toISOString(),
        category: v.category,
        severity: v.severity,
        surface: v.surface,
        points: v.points,
        action: v.action,
        caseNo: v.caseNo,
      })),
      appeals: await this.appealViews(appeals),
      canAppeal:
        e.appeals && !!a && status !== 'active' && status !== 'reactivated' && !a.appealPending,
    };
  }

  /** An open appeal shows on both accounts of the person. */
  async setAppealPending(who: Identity, appealPending: boolean) {
    await this.writeAll(await this.identities(who), { appealPending });
  }

  /** The Console allowed a held text: this person may send exactly that for a week. */
  async allowHeld(c: SafetyCaseDoc) {
    if (!c.releaseId || !c.subject)
      throw new AppError('VALIDATION_FAILED', 'Nothing is waiting to be allowed in this case');
    await this.col.releases.updateOne(
      { _id: c.releaseId },
      { $set: { expiresAt: new Date(Date.now() + 7 * DAY) } },
      { upsert: true },
    );
    this.realtime.toUser(c.subject.tenantId, c.subject.userId, 'safety:changed', {
      kind: 'released',
      message: 'What you wrote was checked and is fine. You can send it again now.',
    });
  }

  /** Appeals with the names of the files in them, for the person and for the Console. */
  async appealViews(rows: SafetyAppealDoc[]): Promise<SafetyAppealView[]> {
    const ids = rows.flatMap((a) => a.thread.flatMap((m) => m.files));
    const files = ids.length
      ? await this.col.appealFiles.find({ _id: { $in: ids } }).toArray()
      : [];
    return rows.map((a) => ({
      appealId: a._id,
      appealNo: a.appealNo,
      caseNo: a.caseNo,
      status: a.status,
      message: a.message,
      thread: a.thread.map((m) => ({
        at: m.at.toISOString(),
        from: m.from,
        text: m.text,
        files: files
          .filter((f) => m.files.includes(f._id))
          .map((f) => ({ fileId: f._id, name: f.name, type: f.type, size: f.size })),
      })),
      decisionNote: a.decisionNote,
      createdAt: a.createdAt.toISOString(),
      updatedAt: a.updatedAt.toISOString(),
      decidedAt: a.decidedAt?.toISOString() ?? null,
    }));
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
    await this.col.violations.updateMany(
      {
        evidence: { $type: 'string' },
        at: { $lt: new Date(now.getTime() - settings.retention.evidenceDays * DAY) },
      },
      { $set: { evidence: null } },
    );
    await this.col.incidents.deleteMany({
      at: { $lt: new Date(now.getTime() - settings.retention.recordsDays * DAY) },
    });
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

export const OPEN_CASE: SafetyCaseDoc['status'][] = ['open', 'in_review', 'escalated'];
const PRIORITY_ORDER: SafetyPriority[] = ['low', 'normal', 'high', 'urgent'];
const higher = (a: SafetyPriority, b: SafetyPriority) =>
  PRIORITY_ORDER.indexOf(a) >= PRIORITY_ORDER.indexOf(b) ? a : b;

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
