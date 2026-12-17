import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  LOGIN_MESSAGES,
  safetyRestrictionMessage,
  type SafetyRestriction,
  type SafetyRestrictedDetails,
  type SafetySurface,
} from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { accountId, safetyCollections, type SafetyAccountDoc } from './store.js';

const TTL = 30;
const key = (tenantId: string, userId: string) => `safety-acct:${tenantId}:${userId}`;

interface Cached {
  banned: { caseNo: string | null } | null;
  suspendedUntil: string | null;
  messageUntil: string | null;
  publishUntil: string | null;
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
    const a = await safetyCollections(this.db).accounts.findOne({
      _id: accountId(tenantId, userId),
    });
    const v = toCached(a);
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
  ): Promise<
    (SafetyRestrictedDetails & { reason: 'account_suspended' | 'account_banned' }) | null
  > {
    const c = await this.load(tenantId, userId);
    if (c.banned)
      return {
        reason: 'account_banned',
        restriction: { kind: 'banned', until: null },
        caseNo: c.banned.caseNo,
      };
    if (c.suspendedUntil && new Date(c.suspendedUntil) > new Date())
      return {
        reason: 'account_suspended',
        restriction: { kind: 'suspended', until: c.suspendedUntil },
        caseNo: null,
      };
    return null;
  }

  /** Sign-in: refuse a banned or suspended account with the reason the login screen shows. */
  async assertCanSignIn(tenantId: string, userId: string) {
    const b = await this.signInBlock(tenantId, userId);
    if (b) throw new AppError('FORBIDDEN', LOGIN_MESSAGES[b.reason], b);
  }

  /** Every request: a banned or suspended account's tokens stop working at once. */
  async assertActive(tenantId: string, userId: string) {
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
    suspendedUntil: a?.restrictions.suspendedUntil?.toISOString() ?? null,
    messageUntil: a?.restrictions.messageUntil?.toISOString() ?? null,
    publishUntil: a?.restrictions.publishUntil?.toISOString() ?? null,
  };
}
