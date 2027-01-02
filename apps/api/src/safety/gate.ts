import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  LOGIN_MESSAGES,
  safetyRestrictionMessage,
  type SafetyCategory,
  type SafetyRestriction,
  type SafetyRestrictedDetails,
  type SafetySurface,
} from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { lockActive } from './enforcement.js';
import {
  accountId,
  safetyCollections,
  type SafetyAccountDoc,
  type SafetyLockDoc,
} from './store.js';

const TTL = 30;
const tokenHash = (t: string) => createHash('sha256').update(t).digest('hex');
const key = (tenantId: string, userId: string) => `safety-gate:${tenantId}:${userId}`;

interface Cached {
  banned: { caseNo: string | null } | null;
  lock: {
    until: string | null;
    restore: SafetyLockDoc['restore'];
    caseNo: string | null;
    category: SafetyCategory;
  } | null;
  suspendedUntil: string | null;
  messageUntil: string | null;
  publishUntil: string | null;
  /** The person is suspended in every Samp app (docs/sampledge-account.md → Suspending). */
  person?: boolean;
}

const MESSAGING: SafetySurface[] = [
  'chat_direct',
  'chat_group',
  'channel',
  'community',
  'meeting_chat',
  'file',
  'link',
];

/**
 * The account side of platform safety (docs/safety.md → Account enforcement), kept small so
 * sign-in and every request can ask it cheaply. A ban or suspension here is the platform's:
 * no workspace setting, admin or owner can lift it. Only the Console can.
 */
@Injectable()
export class SafetyGate {
  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  private async load(tenantId: string, userId: string): Promise<Cached> {
    const hit = await this.redis.get(key(tenantId, userId));
    if (hit) return JSON.parse(hit) as Cached;
    const [a, blocked] = await Promise.all([
      safetyCollections(this.db).accounts.findOne({ _id: accountId(tenantId, userId) }),
      this.db.socialIdentities.findOne(
        { tenantId, userId, blocked: true },
        { projection: { _id: 1 } },
      ),
    ]);
    const v: Cached = { ...toCached(a), person: !!blocked };
    await this.redis.set(key(tenantId, userId), JSON.stringify(v), 'EX', TTL);
    return v;
  }

  invalidate(tenantId: string, userId: string) {
    return this.redis.del(key(tenantId, userId));
  }

  /** The platform restriction blocking sign-in, if any. */
  async signInBlock(
    tenantId: string,
    userId: string,
  ): Promise<(SafetyRestrictedDetails & { reason: 'safety_suspended' | 'account_banned' }) | null> {
    const c = await this.load(tenantId, userId);
    if (c.banned)
      return {
        reason: 'account_banned',
        restriction: { kind: 'banned', until: null },
        caseNo: c.banned.caseNo,
      };
    const l = c.lock;
    if (l && lockActive({ ...l, until: l.until ? new Date(l.until) : null } as SafetyLockDoc))
      return {
        reason: 'safety_suspended',
        restriction: {
          kind: 'suspended',
          until: l.until,
          needsApproval: l.restore === 'console' || !l.until,
        },
        caseNo: l.caseNo,
        category: l.category,
      };
    if (c.suspendedUntil && new Date(c.suspendedUntil) > new Date())
      return {
        reason: 'safety_suspended',
        restriction: { kind: 'suspended', until: c.suspendedUntil },
        caseNo: null,
      };
    return null;
  }

  /**
   * A key to the appeal page of one account and nothing else. Only given to someone who proved
   * the account is theirs (password, refresh token, the message that locked it) or by email.
   */
  async mintToken(tenantId: string, userId: string, days = 7): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await safetyCollections(this.db).tokens.insertOne({
      _id: tokenHash(token),
      tenantId,
      userId,
      expiresAt: new Date(Date.now() + days * 86_400_000),
    });
    return token;
  }

  async readToken(token: string): Promise<{ tenantId: string; userId: string } | null> {
    if (!/^[\w-]{43}$/.test(token)) return null;
    const t = await safetyCollections(this.db).tokens.findOne({
      _id: tokenHash(token),
      expiresAt: { $gt: new Date() },
    });
    return t && { tenantId: t.tenantId, userId: t.userId };
  }

  /** Sign-in: refuse a banned or suspended account, with what the suspension screen shows. */
  async assertCanSignIn(tenantId: string, userId: string) {
    await this.refuse(tenantId, userId, 'FORBIDDEN');
  }

  /** Refreshing a session: the same, for a device that was signed in when the account was locked. */
  async assertCanRefresh(tenantId: string, userId: string) {
    await this.refuse(tenantId, userId, 'UNAUTHENTICATED');
  }

  /** Suspended by Sampledge in every app: not a safety case, so there is no appeal here. */
  private async assertPerson(
    tenantId: string,
    userId: string,
    code: 'FORBIDDEN' | 'UNAUTHENTICATED',
  ) {
    // prettier-ignore
    if ((await this.load(tenantId, userId)).person)
      throw new AppError(code, LOGIN_MESSAGES.sampledge_suspended, {
        reason: 'sampledge_suspended',
      });
  }

  private async refuse(tenantId: string, userId: string, code: 'FORBIDDEN' | 'UNAUTHENTICATED') {
    await this.assertPerson(tenantId, userId, code);
    const b = await this.signInBlock(tenantId, userId);
    if (b)
      throw new AppError(code, LOGIN_MESSAGES[b.reason], {
        ...b,
        appealToken: await this.mintToken(tenantId, userId),
      });
  }

  /** Every request: a banned or suspended account's tokens stop working at once. */
  async assertActive(tenantId: string, userId: string) {
    await this.assertPerson(tenantId, userId, 'UNAUTHENTICATED');
    const b = await this.signInBlock(tenantId, userId);
    if (b) throw new AppError('UNAUTHENTICATED', LOGIN_MESSAGES[b.reason], b);
  }

  /** Before sending or publishing: a restriction from the enforcement ladder. */
  async restrictionFor(
    tenantId: string,
    userId: string,
    surface: SafetySurface,
  ): Promise<SafetyRestriction | null> {
    const c = await this.load(tenantId, userId);
    const now = new Date();
    const live = (d: string | null) => (d && new Date(d) > now ? d : null);
    const msg = live(c.messageUntil);
    if (msg) return { kind: 'messaging', until: msg };
    if (!MESSAGING.includes(surface)) {
      const pub = live(c.publishUntil);
      if (pub) return { kind: 'publishing', until: pub };
    }
    return null;
  }

  async assertCanPost(tenantId: string, userId: string, surface: SafetySurface) {
    // Also for what goes out later by itself, such as scheduled messages.
    const locked = await this.signInBlock(tenantId, userId);
    if (locked) throw new AppError('FORBIDDEN', LOGIN_MESSAGES[locked.reason], locked);
    const r = await this.restrictionFor(tenantId, userId, surface);
    if (r) {
      const details: SafetyRestrictedDetails = {
        reason: 'safety_restricted',
        restriction: r,
        caseNo: null,
      };
      throw new AppError('FORBIDDEN', safetyRestrictionMessage(r), details);
    }
  }
}

function toCached(a: SafetyAccountDoc | null): Cached {
  return {
    banned: a?.banned ? { caseNo: a.banned.caseNo } : null,
    lock: a?.lock
      ? {
          until: a.lock.until?.toISOString() ?? null,
          restore: a.lock.restore,
          caseNo: a.lock.caseNo,
          category: a.lock.category,
        }
      : null,
    suspendedUntil: a?.restrictions.suspendedUntil?.toISOString() ?? null,
    messageUntil: a?.restrictions.messageUntil?.toISOString() ?? null,
    publishUntil: a?.restrictions.publishUntil?.toISOString() ?? null,
  };
}
