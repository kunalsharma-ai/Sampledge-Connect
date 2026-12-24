import type { Db } from 'mongodb';

/**
 * Organizations archived or terminated in the console. Everything they had is kept, so jobs that delete
 * records after some days leave them alone until they are restored (docs/hierarchy.md).
 */
export async function archivedOrgIds(db: Db): Promise<Set<string>> {
  const rows = await db
    .collection<{ _id: string }>('tenants')
    .find(
      { $or: [{ archive: { $type: 'object' } }, { termination: { $type: 'object' } }] } as never,
      { projection: { _id: 1 } },
    )
    .toArray();
  return new Set(rows.map((t) => t._id));
}
