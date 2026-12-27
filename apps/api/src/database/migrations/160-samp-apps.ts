import type { Document } from 'mongodb';
import type { Migration } from './runner.js';

const anyApp = { bsonType: 'string', pattern: '^[a-z][a-z0-9]{2,23}$' };
/** The fixed list of modules that migration 012 wrote into the rules of its collections. */
const isModuleList = (v: unknown): boolean =>
  Array.isArray(v) && v.includes('sampforce') && v.includes('talk2tax');

/** The same rules, with every fixed list of modules opened to any app id; null when there is none. */
export function openModuleLists(rules: Document): Document | null {
  let found = false;
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object' || Object.getPrototypeOf(v) !== Object.prototype) return v;
    if (isModuleList((v as Document).enum)) {
      found = true;
      return anyApp;
    }
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
  };
  const next = walk(rules) as Document;
  return found ? next : null;
}

/**
 * Apps added in the SampConnect Console (docs/app-chats.md → Adding an app) get keys, linked people and events like the
 * ones that came with SampConnect. The database only took the ids it knew when these collections were made; now it takes
 * any app id, and the server checks that the app is in the Console's list.
 */
export const sampAppsMigration: Migration = {
  id: '160-samp-apps',
  async up(db) {
    for await (const c of db.listCollections({ type: 'collection' })) {
      const rules = (c as { options?: Document }).options?.validator as Document | undefined;
      const next = rules && openModuleLists(rules);
      if (next) await db.command({ collMod: c.name, validator: next });
    }
  },
};
