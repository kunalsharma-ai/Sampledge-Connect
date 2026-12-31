import { Inject, Injectable } from '@nestjs/common';
import type { Db } from 'mongodb';
import type { PartnerProduct } from '@sampledge/contracts';
import { MONGO_DB } from '../database/database.module.js';
import { partnerLinks } from '../partner/partner-links.js';

const TTL_MS = 30_000;
type People = ReadonlyMap<string, readonly PartnerProduct[]>;
const NOBODY: People = new Map();

interface LinkRow {
  tenantId: string;
  userId: string;
  module: string;
  partnerStatus?: string;
}

/**
 * Who uses which Samp app in one organization, for the chats that belong to an app (docs/app-chats.md). Only people
 * the app itself linked and still has active count. The map behind the chat list is kept for half a minute; anything
 * that decides whether a chat may be made or written in asks the database.
 */
@Injectable()
export class AppLinksService {
  private readonly cache = new Map<string, { at: number; people: Promise<People> }>();

  constructor(@Inject(MONGO_DB) private readonly raw: Db) {}

  private get links() {
    return this.raw.collection<LinkRow>('identity_links');
  }

  private async liveApps(tenantId: string): Promise<PartnerProduct[]> {
    const links = await partnerLinks(this.raw, tenantId);
    return [...new Set(links.filter((l) => l.status !== 'suspended').map((l) => l.product))];
  }

  private async load(tenantId: string): Promise<People> {
    const apps = await this.liveApps(tenantId);
    if (!apps.length) return NOBODY;
    const rows = await this.links
      .find(
        { tenantId, module: { $in: apps }, partnerStatus: { $ne: 'inactive' } },
        { projection: { userId: 1, module: 1 } },
      )
      .toArray();
    const people = new Map<string, PartnerProduct[]>();
    for (const app of apps)
      for (const r of rows)
        if (r.module === app) {
          const mine = people.get(r.userId);
          if (!mine) people.set(r.userId, [app]);
          else if (!mine.includes(app)) mine.push(app);
        }
    return people;
  }

  private people(tenantId: string) {
    const known = this.cache.get(tenantId);
    if (known && Date.now() - known.at < TTL_MS) return known.people;
    const people = this.load(tenantId);
    this.cache.set(tenantId, { at: Date.now(), people });
    people.catch(() => this.cache.delete(tenantId));
    if (this.cache.size > 5_000) this.cache.delete(this.cache.keys().next().value!);
    return people;
  }

  /** A partner changed this organization's people or apps. */
  forget(tenantId: string) {
    this.cache.delete(tenantId);
  }

  /** The apps both people have an account in (for lists; up to half a minute old). */
  async shared(tenantId: string, ids: readonly string[]): Promise<PartnerProduct[]> {
    if (ids.length !== 2) return [];
    const people = await this.people(tenantId);
    const b = people.get(ids[1]!);
    return b ? (people.get(ids[0]!) ?? []).filter((a) => b.includes(a)) : [];
  }

  /** The apps both people have an account in, read now. */
  async sharedNow(tenantId: string, a: string, b: string): Promise<PartnerProduct[]> {
    const apps = await this.liveApps(tenantId);
    if (!apps.length) return [];
    const rows = await this.links
      .find(
        {
          tenantId,
          userId: { $in: [a, b] },
          module: { $in: apps },
          partnerStatus: { $ne: 'inactive' },
        },
        { projection: { userId: 1, module: 1 } },
      )
      .toArray();
    const has = (id: string, app: string) => rows.some((r) => r.userId === id && r.module === app);
    return apps.filter((app) => has(a, app) && has(b, app));
  }
}
