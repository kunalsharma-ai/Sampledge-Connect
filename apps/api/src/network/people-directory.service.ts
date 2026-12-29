import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  ConnectPeopleQuerySchema,
  type ConnectPeoplePage,
  type ConnectPeopleQuery,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkProfileDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { plainWords, visibleCard } from './discovery-index.js';
import { NetworkSettingsService } from './network-settings.service.js';
import { PresenceService } from '../presence/presence.service.js';
import { NetworkService } from './network.service.js';
import { RateLimitService } from '../redis/redis.module.js';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const POLICY_TTL_MS = 15_000;
const ACTIVE_MS = 2 * 86_400_000;

/**
 * Everyone in the Network (docs/discovery.md → Everyone): people with a personal account, people
 * from every organization that allows it and members of MADP's panels, in one list, page by page
 * without an upper limit, or only who matches. Every condition is answered by an index, and a page
 * starts where the last one ended, so page 200 costs the same as page 1.
 */
@Injectable()
export class PeopleDirectoryService {
  constructor(
    private readonly network: NetworkService,
    private readonly rateLimit: RateLimitService,
    private readonly db: TenantDb,
    private readonly console: NetworkSettingsService,
    private readonly presence: PresenceService,
  ) {}
  private off: { at: number; ids: string[] } | null = null;

  /** Organizations that turned SampConnect Network off: their members are not listed. */
  private async closedOrganizations(): Promise<string[]> {
    if (this.off && Date.now() - this.off.at < POLICY_TTL_MS) return this.off.ids;
    const rows = await this.db.raw
      .collection<{ tenantId: string }>('tenant_settings')
      .find({ 'networkPolicy.enabled': false }, { projection: { tenantId: 1 } })
      .toArray();
    this.off = { at: Date.now(), ids: rows.map((r) => r.tenantId) };
    return this.off.ids;
  }

  async people(ctx: TenantContext, query: unknown): Promise<ConnectPeoplePage> {
    const q = parse(ConnectPeopleQuerySchema, query as ConnectPeopleQuery);
    await this.console.assertPart(ctx.userId, 'discovery');
    await this.rateLimit.consume('network_typeahead', ctx.userId);
    const net = await this.network.assertNetwork(ctx);
    const [blocks, closed] = await Promise.all([
      net.network_blocks
        .find({ $or: [{ userId: ctx.userId }, { blockedUserId: ctx.userId }] })
        .toArray(),
      this.closedOrganizations(),
    ]);
    const hidden = blocks.map((b) => (b.userId === ctx.userId ? b.blockedUserId : b.userId));

    const wanted = [
      ...plainWords(q.q),
      ...plainWords(q.title).map((w) => `t:${w}`),
      ...plainWords(q.company).map((w) => `c:${w}`),
      ...plainWords(q.interest).map((w) => `i:${w}`),
      ...plainWords(q.city).map((w) => `p:${w}`),
    ].slice(0, 8);
    const base = [
      // Suspended, closed, waiting to join and under 18 all have `suspendedAt`.
      { suspendedAt: null, userId: { $nin: [ctx.userId, ...hidden] } },
      { colleaguesOnly: { $ne: true } },
      ...(closed.length ? [{ homeTenantId: { $nin: closed } }] : []),
      // Listing everyone shows who may be found by name and in search; who turned one of them off
      // is only found by the other (discovery-index.ts → directoryWords).
      ...(wanted.length
        ? []
        : [
            {
              'privacy.discoverableInSearch': { $ne: false },
              'privacy.discoverableByName': { $ne: false },
            },
          ]),
      ...(q.letter
        ? [
            {
              'directory.sort': q.letter === '#' ? { $not: /^[a-z]/ } : new RegExp(`^${q.letter}`),
            },
          ]
        : []),
      ...wanted.map((w) => ({ 'directory.words': new RegExp(`^${escapeRe(w)}`) })),
    ];
    const newest = q.sort === 'newest';
    const and = [...base, ...(q.cursor ? [this.after(q.cursor, newest)] : [])];
    const where = (list: object[]) => ({ $and: list }) as Filter<NetworkProfileDoc>;
    const [rows, total] = await Promise.all([
      net.network_profiles
        .find(where(and), {
          sort: newest ? { 'directory.since': -1, userId: 1 } : { 'directory.sort': 1, userId: 1 },
          limit: q.limit + 1,
        })
        .toArray(),
      q.cursor ? null : net.network_profiles.countDocuments(where(base)),
    ]);
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return {
      items: await this.cards(ctx.userId, page),
      total,
      next:
        rows.length > q.limit && last
          ? Buffer.from(
              JSON.stringify([
                newest ? (last.directory?.since?.getTime() ?? 0) : (last.directory?.sort ?? ''),
                last.userId,
              ]),
            ).toString('base64url')
          : null,
    };
  }

  private async cards(
    meId: string,
    page: NetworkProfileDoc[],
  ): Promise<ConnectPeoplePage['items']> {
    const rel = await this.network.withRelationships(meId, page);
    return page.map((p, i) => {
      const r = rel[i]!.relationship;
      return {
        ...rel[i]!,
        card: visibleCard(p, meId, {
          self: false,
          connection: r.connection === 'connected',
          following: r.following,
        }),
        mutual: r.mutualConnections ?? 0,
      };
    });
  }

  /**
   * GET /v1/network/active: people who were here in the last two days, as far as they show it
   * (docs/presence.md). Somebody who hides being online and last seen never comes up.
   */
  async active(ctx: TenantContext): Promise<ConnectPeoplePage['items']> {
    const net = await this.network.assertNetwork(ctx);
    await this.console.assertPart(ctx.userId, 'recentlyActive');
    const since = new Date(Date.now() - ACTIVE_MS);
    const [devices, hidden, closed] = await Promise.all([
      net.devices
        .find(
          { lastSeenAt: { $gt: since }, revokedAt: null, userId: { $ne: ctx.userId } } as never,
          { sort: { lastSeenAt: -1 }, limit: 200, projection: { userId: 1 } },
        )
        .toArray(),
      this.network.hiddenFor(ctx.userId),
      this.closedOrganizations(),
    ]);
    const ids = [...new Set(devices.map((d) => d.userId))].filter((id) => !hidden.has(id));
    if (!ids.length) return [];
    const [profiles, views] = await Promise.all([
      net.network_profiles
        .find({
          userId: { $in: ids },
          suspendedAt: null,
          colleaguesOnly: { $ne: true },
          'privacy.discoverableInSearch': { $ne: false },
          'privacy.discoverableByName': { $ne: false },
          ...(closed.length ? { homeTenantId: { $nin: closed } } : {}),
        } as never)
        .toArray(),
      this.presence.viewsFor(ctx, ids),
    ]);
    const by = new Map(profiles.map((p) => [p.userId, p]));
    const seen = ids.filter((id) => {
      const v = views.get(id);
      return !!v && ((!!v.status && v.status !== 'offline') || !!v.lastSeenAt);
    });
    return this.cards(ctx.userId, seen.flatMap((id) => by.get(id) ?? []).slice(0, 24));
  }

  private after(cursor: string, newest: boolean): object {
    try {
      const [value, userId] = JSON.parse(Buffer.from(cursor, 'base64url').toString()) as unknown[];
      if (typeof userId === 'string' && typeof value === (newest ? 'number' : 'string')) {
        const [key, v, op] = newest
          ? ['directory.since', new Date(value as number), '$lt']
          : ['directory.sort', value, '$gt'];
        return {
          $or: [
            { [key as string]: { [op as string]: v } },
            { [key as string]: v, userId: { $gt: userId } },
          ],
        };
      }
    } catch {
      // Falls through.
    }
    throw new AppError('VALIDATION_FAILED', 'Start again from the first page');
  }
}
