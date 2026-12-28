import type { Db } from 'mongodb';
import type { PartnerProduct } from '@sampledge/contracts';
import { partnerProducts } from './partner-links.js';

/** Addresses anybody can have: sharing one says nothing about the company. */
const PUBLIC_MAIL =
  /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|pm|gmx|zoho|zohomail|rediffmail|mail|yandex|fastmail|qq|163)\.[a-z.]+$/;
const MAX = 5;

const domainOf = (email: string) => email.toLowerCase().split('@')[1] ?? '';
/** "Northwind Research Pvt. Ltd." and "northwind research" are written the same way here. */
export const plainName = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N} ]+/gu, '')
    .replace(/\b(pvt|private|ltd|limited|llc|llp|inc|gmbh|corp|co|company)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Organizations another Samp app already has that may be the same company: the owner is a member there, the owners
 * share a company mail domain, or the names are the same. Only a suggestion: a Console Admin decides.
 */
export async function possibleCompanies(
  raw: Db,
  product: PartnerProduct,
  org: { name: string; ownerEmail: string },
): Promise<string[]> {
  const [linked, expected] = await Promise.all([
    raw.collection<{ tenantId: string }>('partner_orgs').distinct('tenantId'),
    // Clients somebody connected this app to in the Console (docs/client-apps.md).
    raw
      .collection<{ tenantId: string; kind: string; product: string }>('client_apps')
      .distinct('tenantId', { kind: 'samp', product }),
  ]);
  const ids = [...new Set([...linked, ...expected])];
  if (!ids.length) return [];
  const [tenants, owners, same] = await Promise.all([
    raw
      .collection<{ _id: string; name: string; archive?: unknown; termination?: unknown }>(
        'tenants',
      )
      .find({ _id: { $in: ids } }, { projection: { name: 1, archive: 1, termination: 1 } })
      .toArray(),
    raw
      .collection<{ tenantId: string; userId: string }>('memberships')
      .find({ tenantId: { $in: ids }, role: 'owner' }, { projection: { tenantId: 1, userId: 1 } })
      .toArray(),
    raw
      .collection<{ _id: string; tenantId: string }>('users')
      .find(
        { tenantId: { $in: ids }, email: org.ownerEmail, status: 'active' },
        { projection: { tenantId: 1 } },
      )
      .toArray(),
  ]);
  // A Console guest is not of the company.
  const guests = new Set(
    (
      await raw
        .collection<{ userId: string; role: string }>('memberships')
        .find({ userId: { $in: same.map((u) => u._id) }, role: 'guest' })
        .toArray()
    ).map((m) => m.userId),
  );
  const members = new Set(same.filter((u) => !guests.has(u._id)).map((u) => u.tenantId));
  const domain = domainOf(org.ownerEmail);
  const sharing = new Set<string>();
  if (domain && !PUBLIC_MAIL.test(domain)) {
    const mails = await raw
      .collection<{ _id: string; tenantId: string; email: string }>('users')
      .find(
        { _id: { $in: owners.map((o) => o.userId) } },
        { projection: { email: 1, tenantId: 1 } },
      )
      .toArray();
    for (const m of mails) if (domainOf(m.email) === domain) sharing.add(m.tenantId);
  }
  const name = plainName(org.name);
  const out: { id: string; rank: number }[] = [];
  for (const t of tenants) {
    if (t.archive || t.termination) continue;
    const rank =
      (members.has(t._id) ? 4 : 0) +
      (sharing.has(t._id) ? 2 : 0) +
      (name && plainName(t.name) === name ? 1 : 0);
    if (rank && !(await partnerProducts(raw, t._id)).includes(product))
      out.push({ id: t._id, rank });
  }
  return out
    .sort((a, b) => b.rank - a.rank)
    .slice(0, MAX)
    .map((x) => x.id);
}
