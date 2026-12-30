import { Injectable } from '@nestjs/common';
import { MAX_SAVED_SEARCHES, SaveSearchSchema, type SavedSearch } from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkSavedSearchDoc } from '../database/documents.js';
import { NetworkService } from './network.service.js';

const toSaved = (d: NetworkSavedSearchDoc): SavedSearch => ({
  id: d._id,
  kind: d.kind,
  name: d.name,
  query: d.query,
  at: d.at.toISOString(),
});

/** Searches with their filters, kept to run again (docs/discovery.md → Search). Private to you. */
@Injectable()
export class SavedSearchesService {
  constructor(private readonly network: NetworkService) {}

  async list(ctx: TenantContext): Promise<SavedSearch[]> {
    const net = await this.network.assertNetwork(ctx);
    const rows = await net.network_saved_searches
      .find({ userId: ctx.userId }, { sort: { at: -1 }, limit: MAX_SAVED_SEARCHES })
      .toArray();
    return rows.map(toSaved);
  }

  /** The same search again only takes the new name. */
  async save(ctx: TenantContext, input: unknown): Promise<SavedSearch[]> {
    const net = await this.network.assertNetwork(ctx);
    const req = parse(SaveSearchSchema, input);
    const one = { userId: ctx.userId, kind: req.kind, query: req.query };
    const [known, count] = await Promise.all([
      net.network_saved_searches.findOne(one),
      net.network_saved_searches.countDocuments({ userId: ctx.userId }),
    ]);
    if (!known && count >= MAX_SAVED_SEARCHES)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can save ${MAX_SAVED_SEARCHES} searches. Delete one first.`,
      );
    await net.network_saved_searches.updateOne(
      one,
      { $set: { name: req.name, at: new Date() } },
      { upsert: true },
    );
    await this.network.changed([ctx.userId], { scope: 'savedSearches' });
    return this.list(ctx);
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const net = await this.network.assertNetwork(ctx);
    if (!/^[a-f0-9]{24}$/.test(id)) return;
    const r = await net.network_saved_searches.deleteMany({ _id: id, userId: ctx.userId });
    if (r.deletedCount) await this.network.changed([ctx.userId], { scope: 'savedSearches' });
  }
}
