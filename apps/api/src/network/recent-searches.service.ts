import { Injectable } from '@nestjs/common';
import {
  AddRecentSearchSchema,
  MAX_RECENT_PEOPLE_SEARCHES,
  recentSearchKey,
  type RecentPeopleSearch,
} from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkRecentSearchDoc } from '../database/documents.js';
import { NetworkService, toPerson } from './network.service.js';

/**
 * "Recent" under the People search bar (docs/discovery.md → Search bar): the words you searched
 * for and the people you opened from the results. Private to you, at most
 * {@link MAX_RECENT_PEOPLE_SEARCHES}, synced to all your devices with the `recentSearches` scope.
 * People who are now hidden from you (blocked either way, suspended) drop out on read.
 */
@Injectable()
export class RecentSearchesService {
  constructor(private readonly network: NetworkService) {}

  async list(ctx: TenantContext): Promise<RecentPeopleSearch[]> {
    const net = await this.network.assertNetwork(ctx);
    const rows = await net.network_recent_searches
      .find({ userId: ctx.userId }, { sort: { at: -1 }, limit: MAX_RECENT_PEOPLE_SEARCHES })
      .toArray();
    return this.toRecent(rows, ctx.userId);
  }

  private async toRecent(
    rows: NetworkRecentSearchDoc[],
    meId: string,
  ): Promise<RecentPeopleSearch[]> {
    const net = await this.network.net();
    const ids = rows.map((r) => r.personId).filter((x): x is string => !!x);
    const [hidden, people] = await Promise.all([
      this.network.hiddenFor(meId),
      ids.length
        ? net.network_profiles.find({ userId: { $in: ids } }).toArray()
        : Promise.resolve([]),
    ]);
    const byId = new Map(people.map((p) => [p.userId, p]));
    const out: RecentPeopleSearch[] = [];
    for (const r of rows) {
      if (r.personId) {
        const p = byId.get(r.personId);
        if (!p || hidden.has(p.userId) || p.suspendedAt) continue;
        out.push({
          id: r._id,
          kind: 'person',
          query: null,
          person: toPerson(p),
          at: r.at.toISOString(),
        });
      } else
        out.push({
          id: r._id,
          kind: 'query',
          query: r.query,
          person: null,
          at: r.at.toISOString(),
        });
    }
    return out;
  }

  /** Remember a search (or a person opened from it). The same one again moves to the top. */
  async add(ctx: TenantContext, input: unknown): Promise<RecentPeopleSearch[]> {
    const net = await this.network.assertNetwork(ctx);
    const req = parse(AddRecentSearchSchema, input);
    if (req.userId === ctx.userId) return this.list(ctx);
    if (req.userId && !(await net.network_profiles.findOne({ userId: req.userId })))
      throw notFound('Person');
    const key = recentSearchKey(req);
    await net.network_recent_searches.updateOne(
      { userId: ctx.userId, key },
      {
        $set: {
          at: new Date(),
          query: req.query ?? null,
          personId: req.userId ?? null,
          clientActionId: req.clientActionId,
        },
      },
      { upsert: true },
    );
    // Keep the newest few.
    const old = await net.network_recent_searches
      .find(
        { userId: ctx.userId },
        { sort: { at: -1 }, skip: MAX_RECENT_PEOPLE_SEARCHES, projection: { _id: 1 } },
      )
      .toArray();
    if (old.length)
      await net.network_recent_searches.deleteMany({ _id: { $in: old.map((o) => o._id) } });
    await this.network.changed([ctx.userId], { scope: 'recentSearches' });
    return this.list(ctx);
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const net = await this.network.assertNetwork(ctx);
    if (!/^[a-f0-9]{24}$/.test(id)) return;
    const r = await net.network_recent_searches.deleteMany({ _id: id, userId: ctx.userId });
    if (r.deletedCount) await this.network.changed([ctx.userId], { scope: 'recentSearches' });
  }

  async clear(ctx: TenantContext): Promise<void> {
    const net = await this.network.assertNetwork(ctx);
    const r = await net.network_recent_searches.deleteMany({ userId: ctx.userId });
    if (r.deletedCount) await this.network.changed([ctx.userId], { scope: 'recentSearches' });
  }
}
