import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { Db } from 'mongodb';
import type { TenantContext } from '../common/tenant-context.js';
import { MONGO_DB } from '../database/database.module.js';
import type { ApplicationDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';

const TTL_S = 60;
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
/** The same ticket the signed-launch page already trades in (OidcService.signedLaunch). */
const ticketKey = (ticket: string) => `oidc:launch:${sha256(ticket)}`;
const codeKey = (code: string) => `apps:open:${sha256(code)}`;

/** One connected app that opens with one click, and this person's own account in it. */
export interface OneClickApp {
  partnerId: string;
  openUrl: string;
  origin: string;
  /** Null: the company uses the app, but this person has no account there. */
  person: { externalOrgId: string; externalUserId: string } | null;
}
export type OneClickMap = Map<string, OneClickApp>;

/** What a one-time code stands for. */
export interface OpenGrant {
  tenantId: string;
  userId: string;
  appId: string;
  partnerId: string;
  openUrl: string;
  externalOrgId: string;
  externalUserId: string;
  twoStep: boolean;
}

/** Which connected app an entry is for: its starter entry, or one an admin added under the app's own id. */
export const productOfApp = (a: Pick<ApplicationDoc, 'seedKey' | 'identifier' | 'authType'>) =>
  a.authType === 'self' ? null : (a.seedKey ?? a.identifier);

/**
 * One-click opening (docs/applications.md → One-click opening): My Applications opens a connected Samp app signed in,
 * over the connection its chat already uses. Every company an app linked is covered by that one connection, and who
 * somebody is comes from the saved account link, never from an email at the moment of the click.
 */
@Injectable()
export class OneClickService {
  constructor(
    @Inject(MONGO_DB) private readonly raw: Db,
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** The company's connected apps that said they are ready, by product. */
  private async connected(tenantId: string) {
    const orgs = await this.raw
      .collection<{
        _id: string;
        tenantId: string;
        partnerId: string;
        externalOrgId: string;
        status?: string;
      }>('partner_orgs')
      .find({ tenantId, status: { $ne: 'suspended' } }, { sort: { createdAt: 1 } })
      .toArray();
    if (!orgs.length) return [];
    const partners = await this.raw
      .collection<{
        _id: string;
        product?: string;
        openUrl?: string | null;
        revokedAt: Date | null;
      }>('partners')
      .find({
        _id: { $in: orgs.map((o) => o.partnerId) },
        revokedAt: null,
        openUrl: { $type: 'string' },
      })
      .toArray();
    const byId = new Map(partners.map((p) => [p._id, p]));
    return orgs.flatMap((o) => {
      const p = byId.get(o.partnerId);
      return p ? [{ org: o, product: p.product ?? 'sampforce', openUrl: p.openUrl! }] : [];
    });
  }

  async forPerson(tenantId: string, userId: string): Promise<OneClickMap> {
    const out: OneClickMap = new Map();
    const apps = await this.connected(tenantId);
    if (!apps.length) return out;
    const links = await this.raw
      .collection('identity_links')
      .find(
        { tenantId, userId, module: { $in: apps.map((a) => a.product) } },
        { sort: { createdAt: 1 } },
      )
      .toArray();
    for (const a of apps) {
      if (out.get(a.product)?.person) continue;
      const mine = links.filter((l) => l.module === a.product);
      // The person's link from this company; links from before that was noted count only when there is none, newest
      // first (an older one can be left from an account the app deleted and made again).
      const usable = mine.filter(
        (l) =>
          l.partnerStatus !== 'inactive' &&
          l.partnerRole !== 'guest' &&
          !String(l.externalUserId).startsWith('operator:') &&
          (!l.partnerOrgId ||
            (l.partnerOrgId === a.org.externalOrgId && l.partnerId === a.org.partnerId)),
      );
      const link =
        usable.filter((l) => l.partnerOrgId).at(-1) ?? usable.filter((l) => !l.partnerOrgId).at(-1);
      // Only the app's own Console team: that login controls every client, so it is never opened from here.
      if (!link && mine.some((l) => String(l.externalUserId).startsWith('operator:'))) continue;
      if (!link && out.has(a.product)) continue;
      out.set(a.product, {
        partnerId: a.org.partnerId,
        openUrl: a.openUrl,
        origin: new URL(a.openUrl).origin,
        person: link
          ? { externalOrgId: a.org.externalOrgId, externalUserId: String(link.externalUserId) }
          : null,
      });
    }
    return out;
  }

  /** For the admin's list, which is about the company and not one person: connected means ready. */
  async forCompany(tenantId: string): Promise<OneClickMap> {
    return new Map(
      (await this.connected(tenantId)).map((a) => [
        a.product,
        {
          partnerId: a.org.partnerId,
          openUrl: a.openUrl,
          origin: new URL(a.openUrl).origin,
          person: { externalOrgId: a.org.externalOrgId, externalUserId: '' },
        },
      ]),
    );
  }

  /** The click: a one-minute ticket for SampConnect's own launch page. */
  async ticket(ctx: TenantContext, appId: string, app: OneClickApp): Promise<string> {
    const device = await this.db
      .for(ctx.tenantId)
      .devices.findOne({ _id: ctx.sessionId }, { projection: { signInMethod: 1 } });
    const open: OpenGrant = {
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      appId,
      partnerId: app.partnerId,
      openUrl: app.openUrl,
      ...app.person!,
      // `password+totp` or `password+email`: a second step was really checked at this sign-in.
      twoStep: /\+(totp|email)$/.test(device?.signInMethod ?? ''),
    };
    const ticket = randomBytes(32).toString('base64url');
    await this.redis.set(
      ticketKey(ticket),
      JSON.stringify({ tenantId: ctx.tenantId, userId: ctx.userId, appId, open }),
      'EX',
      TTL_S,
    );
    return ticket;
  }

  /** The launch page: the code it POSTs to the app. Only its hash is kept. */
  async code(grant: OpenGrant): Promise<string> {
    const code = randomBytes(32).toString('base64url');
    await this.redis.set(codeKey(code), JSON.stringify(grant), 'EX', TTL_S);
    return code;
  }

  /** Read and deleted in one step, so a code works once even when two requests race. */
  async takeCode(code: string): Promise<OpenGrant | null> {
    const raw = await this.redis.getdel(codeKey(code));
    return raw ? (JSON.parse(raw) as OpenGrant) : null;
  }
}
