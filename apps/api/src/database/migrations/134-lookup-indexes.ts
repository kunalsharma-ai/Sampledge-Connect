import type { Db, IndexDescriptionInfo } from 'mongodb';
import type { Migration } from './runner.js';

/**
 * Lookup indexes MongoDB can use (docs/monitoring.md → Indexes that are never used).
 *
 * These partial indexes were limited with `{ field: { $type: 'string' } }`. MongoDB only uses a
 * partial index when the query itself proves the document is in it, and `field: 'abc'` doesn't
 * prove a `$type`. So "find my chat with this person", an invite link, a guest link, a
 * repeated task request... read every row of the workspace (or of the whole table) instead.
 *
 * `{ field: { $gt: '' } }` holds the same rows (any non-empty string) and an equality or `$in`
 * on the field does prove it. Each index is built under a new name first and the old one is
 * dropped after, so nothing is ever without its uniqueness rule. No document is changed.
 */
type StringOnly = Record<string, { $type?: unknown }>;

/** Read with the index's own `$type` in the query (sweeps, recordings lists): left as they are. */
const KEEP = new Set([
  'messages.disappearing_due',
  'attachments.conversation_recordings',
  'attachments.recordings_by_age',
]);

/** The new filter for a `$type: 'string'` partial index, or null when it isn't one. */
export function lookupFilter(
  filter: IndexDescriptionInfo['partialFilterExpression'],
): Record<string, { $gt: string }> | null {
  const fields = Object.entries((filter ?? {}) as StringOnly);
  if (!fields.length) return null;
  if (!fields.every(([, v]) => v && typeof v === 'object' && v.$type === 'string')) return null;
  return Object.fromEntries(fields.map(([k]) => [k, { $gt: '' }]));
}

async function convert(db: Db) {
  const collections = await db
    .listCollections({ type: 'collection' }, { nameOnly: true })
    .toArray();
  for (const { name } of collections) {
    if (name.startsWith('system.')) continue;
    const col = db.collection(name);
    for (const old of await col.indexes()) {
      const partialFilterExpression = lookupFilter(old.partialFilterExpression);
      if (!partialFilterExpression || !old.name || KEEP.has(`${name}.${old.name}`)) continue;
      await col.createIndex(old.key, {
        name: `${old.name}_eq`,
        partialFilterExpression,
        ...(old.unique ? { unique: true } : {}),
        ...(old.collation ? { collation: old.collation } : {}),
      });
      await col.dropIndex(old.name);
    }
  }
}

export const lookupIndexesMigration: Migration = { id: '134-lookup-indexes', up: convert };
