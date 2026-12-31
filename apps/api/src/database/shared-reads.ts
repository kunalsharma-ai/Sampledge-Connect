import type { Collection, Db, Document } from 'mongodb';

/**
 * Opening SampConnect asks some 35 things at once, and each of them checks the same session,
 * person and organization. Identical single reads of these few small collections share one answer
 * (docs/speed.md → Server): while it is on its way, and for a moment after.
 *
 * Every write that goes through this process empties the collection's answers before it starts
 * and once it is done, so a change counts from the very next read. Another copy of the API would
 * notice after `keepMs` at the latest.
 */
const SHARED = new Set([
  'tenants',
  'platform_settings',
  'network_profiles',
  'memberships',
  'users',
  'tenant_settings',
  'devices',
  'reward_profiles',
  'entitlement_overrides',
]);
const READS = new Set([
  'find',
  'findOne',
  'countDocuments',
  'estimatedDocumentCount',
  'distinct',
  'aggregate',
  'watch',
  'listIndexes',
  'indexes',
  'indexExists',
  'indexInformation',
  'isCapped',
  'options',
]);
const MOST = 5000;

class NotPlain extends Error {}
/** A copy for each reader: nobody may change what somebody else holds. */
export function copyPlain<T>(v: T): T {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(copyPlain) as T;
  if (v instanceof Date) return new Date(v) as T;
  if (Object.getPrototypeOf(v) !== Object.prototype) throw new NotPlain();
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(v)) out[k] = copyPlain((v as Record<string, unknown>)[k]);
  return out as T;
}

/** Only filters that are plain equals: `{ _id: 'x', tenantId: 'y' }`. */
function keyOf(filter: unknown, options: unknown): string | null {
  if (!filter || typeof filter !== 'object') return null;
  const parts = Object.entries(filter);
  if (!parts.length || parts.some(([, x]) => typeof x !== 'string')) return null;
  if (options && Object.keys(options).some((k) => k !== 'projection')) return null;
  parts.sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify([parts, options ?? null]);
}

interface Answer {
  until: number;
  doc: Promise<Document | null>;
}

function shared<T extends Document>(col: Collection<T>, keepMs: number): Collection<T> {
  let answers = new Map<string, Answer>();
  const forget = () => {
    if (answers.size) answers = new Map();
  };
  const findOne = async (filter: never, options?: never) => {
    const key = keyOf(filter, options);
    if (key === null) return col.findOne(filter, options);
    let a = answers.get(key);
    if (!a || a.until < Date.now()) {
      if (answers.size >= MOST) forget();
      const mine: Answer = { until: Infinity, doc: col.findOne(filter, options) };
      const at = answers;
      at.set(key, mine);
      mine.doc.then(
        () => (keepMs ? void (mine.until = Date.now() + keepMs) : void at.delete(key)),
        () => void at.delete(key),
      );
      a = mine;
    }
    const doc = await a.doc;
    try {
      return copyPlain(doc);
    } catch (e) {
      if (!(e instanceof NotPlain)) throw e;
      return col.findOne(filter, options);
    }
  };
  const made = new Map<PropertyKey, unknown>([['findOne', findOne]]);
  return new Proxy(col, {
    get(target, prop) {
      const known = made.get(prop);
      if (known) return known;
      const v = Reflect.get(target, prop, target) as unknown;
      if (typeof v !== 'function') return v;
      const call = v.bind(target) as (...a: unknown[]) => unknown;
      const f =
        typeof prop === 'symbol' || READS.has(prop)
          ? call
          : (...args: unknown[]) => {
              forget();
              const r = call(...args);
              return r instanceof Promise ? r.finally(forget) : r;
            };
      made.set(prop, f);
      return f;
    },
  });
}

/** The database, with the reads everybody repeats shared. */
export function withSharedReads(db: Db, keepMs: number): Db {
  const cols = new Map<string, Collection>();
  return new Proxy(db, {
    get(target, prop) {
      if (prop === 'collection')
        return (name: string, options?: never) => {
          if (options || !SHARED.has(name)) return target.collection(name, options);
          let c = cols.get(name);
          if (!c) cols.set(name, (c = shared(target.collection(name), keepMs)));
          return c;
        };
      const v = Reflect.get(target, prop, target) as unknown;
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}
