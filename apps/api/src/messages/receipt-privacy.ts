import type { TenantDb } from '../database/tenant-db.js';
import type { EntitlementsService } from '../entitlements/entitlements.service.js';

/**
 * Who has read receipts turned off (docs/presence.md → Read receipts). Receipts move on every
 * chat open, so answers are cached briefly; changing the setting clears the person's entry.
 */
const TTL_MS = 15_000;
const cache = new Map<string, { off: boolean; until: number }>();

export async function receiptsOffAmong(
  db: TenantDb,
  tenantId: string,
  userIds: readonly string[],
  /** People without the Read receipts feature count as having them off (docs/feature-control.md). */
  entitlements: Pick<EntitlementsService, 'withFeature'>,
): Promise<Set<string>> {
  const out = new Set<string>();
  const ask: string[] = [];
  const now = Date.now();
  for (const id of new Set(userIds)) {
    const hit = cache.get(`${tenantId}:${id}`);
    if (hit && hit.until > now) {
      if (hit.off) out.add(id);
    } else ask.push(id);
  }
  if (ask.length) {
    const docs = await db
      .for(tenantId)
      .users.find(
        { _id: { $in: ask }, 'presenceSettings.readReceipts': false },
        { projection: { _id: 1 } },
      )
      .toArray();
    const off = new Set(docs.map((d) => d._id));
    if (cache.size > 20_000) cache.clear();
    for (const id of ask) {
      cache.set(`${tenantId}:${id}`, { off: off.has(id), until: now + TTL_MS });
      if (off.has(id)) out.add(id);
    }
  }
  const have = await entitlements.withFeature(tenantId, userIds, 'messaging.read_receipts');
  for (const id of userIds) if (!have.has(id)) out.add(id);
  return out;
}

/** People of this chat who restricted `viewerId`: their receipts look off to them. */
export async function restrictedBy(
  db: TenantDb,
  tenantId: string,
  viewerId: string,
  userIds: readonly string[],
): Promise<string[]> {
  if (!userIds.length) return [];
  const docs = await db
    .for(tenantId)
    .users.find(
      { _id: { $in: [...new Set(userIds)] }, restrictedIds: viewerId },
      { projection: { _id: 1 } },
    )
    .toArray();
  return docs.map((d) => d._id);
}

export function forgetReceiptsSetting(tenantId: string, userId: string) {
  cache.delete(`${tenantId}:${userId}`);
}
