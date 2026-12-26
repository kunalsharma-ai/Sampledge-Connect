import type { Db } from 'mongodb';

/**
 * Whether SampBidx made this organization (docs/sampbidx-partner.md). SampBidx is the one partner whose module
 * (`sampbidx`) organizations could already connect by hand, so a sampbidx link alone does not say so.
 */
export async function madeBySampbidx(raw: Db, tenantId: string): Promise<boolean> {
  const org = await raw
    .collection<{ tenantId: string; partnerId: string }>('partner_orgs')
    .findOne({ tenantId }, { projection: { partnerId: 1 } });
  if (!org) return false;
  const partner = await raw
    .collection<{ _id: string; product?: string }>('partners')
    .findOne({ _id: org.partnerId }, { projection: { product: 1 } });
  return partner?.product === 'sampbidx';
}
