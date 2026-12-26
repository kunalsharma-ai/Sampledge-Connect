import type { Db } from 'mongodb';
import type { PartnerProduct, PartnerWorkplaceFeatures } from '@sampledge/contracts';

/**
 * The Samp apps one organization is linked to (docs/company-chat.md). A company that uses several apps has one
 * SampConnect organization with one link per app.
 */
export interface PartnerLink {
  _id: string;
  partnerId: string;
  product: PartnerProduct;
  /** Whether that app keeps the organization active. Missing on links made before several apps could share one. */
  status?: 'active' | 'suspended';
  workplace?: PartnerWorkplaceFeatures | null;
  createdAt: Date;
}

/** Oldest first: the first app is the one that names the organization. */
export async function partnerLinks(raw: Db, tenantId: string): Promise<PartnerLink[]> {
  const links = await raw
    .collection<Omit<PartnerLink, 'product'> & { tenantId: string }>('partner_orgs')
    .find({ tenantId }, { sort: { createdAt: 1 } })
    .toArray();
  if (!links.length) return [];
  const partners = await raw
    .collection<{ _id: string; product?: PartnerProduct }>('partners')
    .find({ _id: { $in: links.map((l) => l.partnerId) } }, { projection: { product: 1 } })
    .toArray();
  // Keys made before SampCrew could be a partner have no product: they are SampForce's.
  const product = new Map(partners.map((p) => [p._id, p.product ?? 'sampforce']));
  return links.map((l) => ({ ...l, product: product.get(l.partnerId) ?? 'sampforce' }));
}

export async function partnerProducts(raw: Db, tenantId: string): Promise<PartnerProduct[]> {
  return [...new Set((await partnerLinks(raw, tenantId)).map((l) => l.product))];
}

/**
 * What the apps of one organization (or person) allow together: a feature is on when one app
 * switches it on. An app that says nothing about it does not count; when none does, SampConnect's own rules stay.
 */
export function mergeFeatures(
  all: (PartnerWorkplaceFeatures | null | undefined)[],
): PartnerWorkplaceFeatures {
  const out: PartnerWorkplaceFeatures = {};
  for (const key of ['chat', 'voiceCalls', 'videoCalls', 'meetings'] as const) {
    const said = all.map((f) => f?.[key]).filter((x) => x !== undefined);
    if (said.length) out[key] = said.includes(true);
  }
  return out;
}

export interface AppPlan {
  planName: string;
  endsAt: Date | null;
  graceEndsAt: Date | null;
  updatedAt: Date;
  product: PartnerProduct;
}

/** The plan that keeps the chat open the longest: it locks only when every app's plan has ended. */
export function longestPlan<T extends Pick<AppPlan, 'endsAt' | 'graceEndsAt'>>(
  plans: T[],
): T | null {
  const until = (p: T) =>
    p.endsAt ? Math.max(p.endsAt.getTime(), p.graceEndsAt?.getTime() ?? 0) : Infinity;
  return plans.reduce<T | null>((best, p) => (!best || until(p) > until(best) ? p : best), null);
}
