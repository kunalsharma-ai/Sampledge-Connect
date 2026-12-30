import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  GUARD_KINDS,
  GUARD_KIND_LABELS,
  type GuardKind,
  type SafetySurface,
  type SecurityNotice,
  type TextGuardReport,
  type TextGuardSettings,
} from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PanelStore } from '../panel-network/panel-store.js';
import { REDIS } from '../redis/redis.module.js';
import { guardText, numberPiece, type GuardHit } from './text-guard.js';

type Who = Pick<TenantContext, 'tenantId' | 'userId'>;
export interface GuardInput {
  surface: SafetySurface;
  texts: (string | null | undefined)[];
  conversationId?: string | null;
  /** A job application: people have to be able to call each other. */
  contactAllowed?: boolean;
  linksOnly?: boolean;
}

const CACHE_MS = 5000;
const REPORT_DAYS = 30;
const PIECES_SECONDS = 180;
/** What a company does for its own customers, and files (their names say nothing about a person). */
const NOT_BETWEEN_MEMBERS = new Set<SafetySurface>(['work', 'broadcast', 'file', 'media']);

/**
 * No unknown links, numbers or codes between members (docs/safety.md → Links, numbers and codes). It
 * covers the shared network: the panels' members and everybody's personal side of the full app. A
 * company's own workspace is left alone; the support team and MADP don't write through here.
 */
@Injectable()
export class TextGuard {
  private cached: { at: number; value: TextGuardSettings } | null = null;
  private readonly own: string[];

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly panels: PanelStore,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) cfg: AppConfig,
  ) {
    // Our own address, also where it is a company's own domain.
    this.own = [cfg.PUBLIC_WEB_URL].flatMap((u) => {
      try {
        return u ? [new URL(u).hostname] : [];
      } catch {
        return [];
      }
    });
  }

  private async settings(): Promise<TextGuardSettings> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.value;
    const value = (await this.panels.settings()).textGuard;
    this.cached = { at: Date.now(), value };
    return value;
  }
  forget() {
    this.cached = null;
  }

  /** Quiet when it may go out; otherwise throws what the pop-up shows. Nothing is counted against anyone. */
  async check(who: Who, input: GuardInput): Promise<void> {
    if (NOT_BETWEEN_MEMBERS.has(input.surface)) return;
    const texts = input.texts.filter((t): t is string => !!t?.trim());
    if (!texts.length || !(await this.network.isNetwork(who.tenantId))) return;
    const s = await this.settings();
    if (!s.enabled) return;
    const rules = {
      trusted: [...s.trusted, ...this.own],
      contactAllowed: input.contactAllowed,
      linksOnly: input.linksOnly,
    };
    for (const t of texts) {
      const hit = guardText(t.slice(0, 20_000), rules);
      if (hit) await this.stop(who, input.surface, hit);
    }
    if (input.conversationId && !input.linksOnly)
      await this.pieces(who, input.surface, input.conversationId, texts.join(' '));
  }

  /** "98123" and then "45678": the message that completes the number is stopped. */
  private async pieces(who: Who, surface: SafetySurface, conversationId: string, text: string) {
    const key = `text-guard:${who.tenantId}:${conversationId}:${who.userId}`;
    const piece = numberPiece(text);
    if (!piece) return void (await this.redis.del(key));
    const before = (await this.redis.get(key)) ?? '';
    const whole = before + piece;
    const hit = before && guardText(whole, { trusted: [] });
    if (hit && hit.kind !== 'code') await this.stop(who, surface, { ...hit, piece: text.trim() });
    await this.redis.set(key, whole.slice(-20), 'EX', PIECES_SECONDS);
  }

  private async stop(who: Who, surface: SafetySurface, hit: GuardHit): Promise<never> {
    await this.db
      .for(who.tenantId)
      .text_guard_hits.insertOne({ userId: who.userId, kind: hit.kind, surface, at: new Date() });
    const notice: SecurityNotice = {
      subject: 'link',
      level: 'low',
      rule: 'members',
      title: 'This was not sent',
      text: 'For your safety, links to unknown websites, phone numbers, email addresses, payment details and codes can’t be sent here.',
      item: hit.piece.slice(0, 120),
      destination: null,
      reasons: [GUARD_KIND_LABELS[hit.kind]],
      advice: 'Take it out and send again. This does not count against you.',
      ref: null,
      ackToken: null,
    };
    throw new AppError('SECURITY_BLOCKED', `${notice.title}. ${notice.reasons[0]}.`, {
      reason: 'text_guard',
      security: notice,
    });
  }

  /** For MADP: how often, and who again and again. The words themselves are never kept. */
  async report(): Promise<TextGuardReport> {
    const net = await this.network.scoped();
    const since = new Date(Date.now() - REPORT_DAYS * 86_400_000);
    const rows = await net.text_guard_hits
      .aggregate<{ _id: { userId: string; kind: GuardKind }; n: number; last: Date }>([
        { $match: { at: { $gt: since } } },
        {
          $group: {
            _id: { userId: '$userId', kind: '$kind' },
            n: { $sum: 1 },
            last: { $max: '$at' },
          },
        },
      ])
      .toArray();
    const byKind = Object.fromEntries(GUARD_KINDS.map((k) => [k, 0])) as Record<GuardKind, number>;
    const people = new Map<
      string,
      { count: number; byKind: Partial<Record<GuardKind, number>>; last: Date }
    >();
    for (const r of rows) {
      byKind[r._id.kind] += r.n;
      const p = people.get(r._id.userId) ?? { count: 0, byKind: {}, last: r.last };
      p.count += r.n;
      p.byKind[r._id.kind] = r.n;
      if (r.last > p.last) p.last = r.last;
      people.set(r._id.userId, p);
    }
    const top = [...people].sort((a, b) => b[1].count - a[1].count).slice(0, 20);
    const ids = top.map(([id]) => id);
    const [profiles, members] = await Promise.all([
      net.network_profiles
        .find({ userId: { $in: ids } }, { projection: { userId: 1, displayName: 1 } })
        .toArray(),
      this.panels.people
        .find({ userId: { $in: ids }, mergedInto: null }, { projection: { userId: 1 } })
        .toArray(),
    ]);
    return {
      days: REPORT_DAYS,
      total: GUARD_KINDS.reduce((n, k) => n + byKind[k], 0),
      byKind,
      people: top.map(([id, p]) => ({
        personId: members.find((m) => m.userId === id)?._id ?? null,
        name: profiles.find((x) => x.userId === id)?.displayName ?? 'Deleted account',
        count: p.count,
        byKind: p.byKind,
        lastAt: p.last.toISOString(),
      })),
    };
  }
}
