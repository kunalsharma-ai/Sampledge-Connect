import { Logger } from '@nestjs/common';
import { Collection, Db } from 'mongodb';
import { TenantDb } from '../database/tenant-db.js';
import { MailerService } from '../mail/mailer.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit, type PlatformAuditInput } from '../platform/platform-audit.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import type { MasterOperators } from './master-operators.js';

/** A preview got to the first thing it would change, so every check before it has passed. */
export class WouldChange extends Error {}
const stop = (): never => {
  throw new WouldChange('This is where the change would be made');
};

/** The user id the Master Console's changes are recorded with. No account has it. */
export const MASTER_USER = 'master-console';

export interface ActingOptions {
  operators: MasterOperators;
  /** The id of the Console's own space; requests carry it instead of an organization's. */
  consoleId: string;
  /** Shown as who did it in the audit log and beside a suspension: "Master Console: Olive". */
  name: string;
  /** For changes that write to a client: their text then says "The SampConnect team" instead. */
  unnamed?: boolean;
  /** Only look: the first write, message or call to another system stops the run. */
  dry?: boolean;
}

/** What may be called on a collection while only looking. Anything else counts as a write. */
const READS = new Set<PropertyKey>([
  'find',
  'findOne',
  'countDocuments',
  'estimatedDocumentCount',
  'distinct',
  'aggregate',
]);
const REDIS_READS = new Set<PropertyKey>(['get', 'mget', 'exists', 'ttl', 'pttl', 'hget', 'hgetall', 'smembers', 'sismember']); // prettier-ignore
const QUIET = [RealtimeGateway, RealtimePublisher, MailerService];

const proxied = <T extends object>(t: T, get: (k: PropertyKey, self: unknown) => unknown): T =>
  new Proxy(t, {
    get: (_, k, self) => get(k, self),
    set: (target, k, v) => Reflect.set(target, k, v),
  });

/** Only the listed calls go through; every other one stops the run. */
const only = <T extends object>(t: T, reads: ReadonlySet<PropertyKey>): T =>
  proxied(t, (k) => {
    const v: unknown = Reflect.get(t, k, t);
    if (typeof v !== 'function') return v && typeof v === 'object' ? only(v, reads) : v;
    if (!reads.has(k)) return stop;
    return (...args: unknown[]) => {
      if (k === 'aggregate' && /"\$(out|merge)"/.test(JSON.stringify(args[0]))) stop();
      return (v as (...a: unknown[]) => unknown).apply(t, args);
    };
  });

/** The database, whole or one organization's part, without a way to change it. */
function readOnly<T extends object>(t: T): T {
  if (t instanceof Collection) return only(t, READS);
  return proxied(t, (k) => {
    const v: unknown = Reflect.get(t, k, t);
    if (typeof v === 'function') {
      if (READS.has(k)) return (v as () => unknown).bind(t);
      if (k !== 'for' && k !== 'collection') return stop;
      return (...args: unknown[]) => readOnly((v as (...a: unknown[]) => object).apply(t, args));
    }
    return v && typeof v === 'object' ? readOnly(v) : v;
  });
}

const isService = (v: object) =>
  typeof v.constructor === 'function' && Reflect.hasMetadata('__injectable__', v.constructor);
const isPlain = (v: object) =>
  v instanceof Map ||
  v instanceof Set ||
  v instanceof Date ||
  v instanceof Promise ||
  v instanceof Logger ||
  Array.isArray(v) ||
  Object.getPrototypeOf(v) === Object.prototype;

/** Plain data is handed on as it is, unless something that can write is kept in it. */
const carries = (v: object): boolean =>
  (v instanceof Map || v instanceof Set ? [...v.values()] : Object.values(v)).some(
    (x) => !!x && (typeof x === 'function' || (typeof x === 'object' && !isPlain(x))),
  );

/**
 * One of the Console's own services, working for the Master Console for a single request. Its code
 * and rules are the original's, and so are the services it uses, all the way down. What differs:
 *
 * - who may do what is asked of `operators`, which knows only the request's scope;
 * - the audit log names the person from the Master Console;
 * - with `dry`, reading works and nothing can be changed, sent or told to anyone. SampConnect has
 *   no database transactions to undo, so a preview runs the real checks and stops at the first write.
 */
export function actingAs(o: ActingOptions) {
  const made = new WeakMap<object, object>();
  const count = { audited: 0 };

  const database = (t: TenantDb, named: boolean): TenantDb => {
    const me = { _id: MASTER_USER, tenantId: o.consoleId, displayName: o.name, email: '' };
    return proxied(t, (k) => {
      const v: unknown = Reflect.get(t, k, t);
      if (k === 'for')
        return (id: string) => {
          const scope = o.dry ? readOnly(t.for(id)) : t.for(id);
          if (id !== o.consoleId || !named) return scope;
          const users = proxied(scope.users, (key) => {
            const u: unknown = Reflect.get(scope.users, key, scope.users);
            if (typeof u !== 'function') return u;
            if (key !== 'findOne') return u.bind(scope.users) as unknown;
            return (filter: { _id?: unknown }, ...rest: unknown[]) =>
              filter?._id === MASTER_USER
                ? Promise.resolve(me)
                : (u as (...a: unknown[]) => unknown).call(scope.users, filter, ...rest);
          });
          return proxied(scope, (key) =>
            key === 'users' ? users : Reflect.get(scope, key, scope),
          );
        };
      if (typeof v === 'function') return o.dry ? stop : (v.bind(t) as unknown);
      return o.dry && v && typeof v === 'object' ? readOnly(v) : v;
    });
  };

  const audit = (t: PlatformAudit): PlatformAudit =>
    proxied(t, (k, self) => {
      if (k === 'db') return database(Reflect.get(t, k, t) as TenantDb, true);
      if (k === 'record')
        return o.dry
          ? stop
          : (e: PlatformAuditInput) => {
              count.audited++;
              return t.record.call(self as PlatformAudit, e);
            };
      const v: unknown = Reflect.get(t, k, self);
      return o.dry && v && typeof v === 'object' ? part(v) : v;
    });

  const service = <T extends object>(t: T): T =>
    proxied(t, (k, self) => {
      const v: unknown = Reflect.get(t, k, self);
      if (typeof k === 'symbol' || !v) return v;
      // A function kept as a value is bound to the original, so it could write.
      if (typeof v === 'function') return o.dry && Object.hasOwn(t, k) ? stop : v;
      return typeof v === 'object' ? part(v) : v;
    });

  /** A record of services or collections, such as the Safety service's: each of them only looks. */
  const look = (v: object): object =>
    proxied(v, (k) => {
      const x: unknown = Reflect.get(v, k, v);
      if (v instanceof Map || v instanceof Set || Array.isArray(v) || typeof x === 'function')
        return stop;
      return x && typeof x === 'object' ? part(x) : x;
    });

  const build = (v: object): object => {
    if (v instanceof PlatformAdmins)
      // Changing a Console Admin's role has to reach the Console's own memory of it.
      return Object.assign(Object.create(o.operators) as MasterOperators, {
        forget: o.dry ? stop : v.forget.bind(v),
      });
    if (v instanceof PlatformAudit) return audit(v);
    if (v instanceof TenantDb) return database(v, !o.unnamed);
    // Which space is the Network's is known since SampConnect started; what is in it only looks.
    if (v instanceof NetworkTenant)
      return proxied(service(v), (k) =>
        k === 'get' ? v.get.bind(v) : (Reflect.get(service(v), k) as unknown),
      );
    if (!o.dry) return isService(v) ? service(v) : v;
    if (v instanceof Collection || v instanceof Db) return readOnly(v);
    if (QUIET.some((c) => v instanceof c)) return only(v, new Set());
    if (isService(v)) return service(v);
    return only(v, REDIS_READS);
  };
  const part = (v: object): object => {
    if (isPlain(v)) return o.dry && carries(v) ? look(v) : v;
    let out = made.get(v);
    if (!out) made.set(v, (out = build(v)));
    return out;
  };

  return {
    /** The service itself; a controller can be passed too. */
    use: <T extends object>(t: T): T => (t instanceof PlatformAdmins ? (part(t) as T) : service(t)),
    /** How often the audit log was written. */
    count,
  };
}
