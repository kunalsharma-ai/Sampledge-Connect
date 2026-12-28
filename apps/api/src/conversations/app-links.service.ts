import { Inject, Injectable } from '@nestjs/common';
import type { Db } from 'mongodb';
import type { PartnerProduct } from '@sampledge/contracts';
import { MONGO_DB } from '../database/database.module.js';
import { partnerLinks } from '../partner/partner-links.js';

const TTL_MS = 30_000;
interface People {
  apps: ReadonlyMap<string, readonly PartnerProduct[]>;
  /** Support and Console people (docs/sampforce-partner.md → Guests): only the apps they share with someone. */
  guests: ReadonlySet<string>;
  /** `person:app` for people the app has removed. */
  left: ReadonlySet<string>;
}
const NOBODY: People = { apps: new Map(), guests: new Set(), left: new Set() };

interface LinkRow {
  tenantId: string;
  userId: string;
  module: string;
  partnerStatus?: string;
  partnerRole?: string;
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
    const all = await this.links
      .find(
        { tenantId, module: { $in: apps } },
        { projection: { userId: 1, module: 1, partnerRole: 1, partnerStatus: 1 } },
      )
      .toArray();
    const rows = all.filter((r) => r.partnerStatus !== 'inactive');
    const people = new Map<string, PartnerProduct[]>();
    for (const app of apps)
      for (const r of rows)
        if (r.module === app) {
          const mine = people.get(r.userId);
          if (!mine) people.set(r.userId, [app]);
          else if (!mine.includes(app)) mine.push(app);
        }
    const guests = new Set(rows.filter((r) => r.partnerRole === 'guest').map((r) => r.userId));
    for (const r of rows) if (r.partnerRole !== 'guest') guests.delete(r.userId);
    const left = new Set(
      all
        .filter((r) => !people.get(r.userId)?.includes(r.module as PartnerProduct))
        .map((r) => `${r.userId}:${r.module}`),
    );
    return { apps: people, guests, left };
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

  /** The apps both people use (for lists; up to half a minute old). */
  async shared(tenantId: string, ids: readonly string[]): Promise<PartnerProduct[]> {
    if (ids.length !== 2) return [];
    const { apps } = await this.people(tenantId);
    const b = apps.get(ids[1]!);
    return b ? (apps.get(ids[0]!) ?? []).filter((a) => b.includes(a)) : [];
  }

  /**
   * The apps `me` can write to `other` in (docs/app-chats.md): the ones that person uses, whether or not `me` uses them
   * too. Guests are the exception, both ways. For lists; up to half a minute old.
   */
  async reachable(tenantId: string, me: string, other: string): Promise<PartnerProduct[]> {
    const { apps, guests } = await this.people(tenantId);
    const theirs = [...(apps.get(other) ?? [])];
    if (!guests.has(me) && !guests.has(other)) return theirs;
    return theirs.filter((a) => apps.get(me)?.includes(a));
  }

  /**
   * Can `me` answer `other` in a chat of an app that only `me` uses? Yes: that person wrote from SampConnect and reads
   * it there. Not when the app has removed them.
   */
  async answerable(tenantId: string, me: string, other: string, app: PartnerProduct) {
    const { left } = await this.people(tenantId);
    return (
      !left.has(`${other}:${app}`) && (await this.reachable(tenantId, other, me)).includes(app)
    );
  }

  /** The apps both people use, read now. */
  async sharedNow(tenantId: string, a: string, b: string): Promise<PartnerProduct[]> {
    const { mine, theirs } = await this.usedNow(tenantId, a, b);
    return mine.filter((app) => theirs.includes(app));
  }

  /**
   * The apps each of two people uses, read now; `open` = the ones `a` can write to `b` in, `answer` = the ones only `a`
   * uses, where `b` can be answered.
   */
  async usedNow(tenantId: string, a: string, b: string) {
    const apps = await this.liveApps(tenantId);
    const all = apps.length
      ? await this.links
          .find(
            { tenantId, userId: { $in: [a, b] }, module: { $in: apps } },
            { projection: { userId: 1, module: 1, partnerRole: 1, partnerStatus: 1 } },
          )
          .toArray()
      : [];
    const active = (id: string) =>
      all.filter((r) => r.userId === id && r.partnerStatus !== 'inactive');
    const used = (id: string) => apps.filter((app) => active(id).some((r) => r.module === app));
    const guest = (id: string) =>
      active(id).length > 0 && active(id).every((r) => r.partnerRole === 'guest');
    const mine = used(a);
    const theirs = used(b);
    const both = guest(a) || guest(b);
    return {
      mine,
      theirs,
      open: both ? theirs.filter((x) => mine.includes(x)) : theirs,
      answer: both
        ? []
        : mine.filter((app) => !all.some((r) => r.userId === b && r.module === app)),
    };
  }
}
