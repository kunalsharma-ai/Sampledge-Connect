'use client';
import * as React from 'react';
import { Dexie, type EntityTable } from 'dexie';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  liveStatusFeed,
  nextStatusEnd,
  uuidv7,
  type NetworkChangedEvent,
  type NetworkConfig,
  type NetworkStatus,
  type StatusFeed,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';
import { setNetworkSection } from './network-section';
import { noteServerTime, serverNow, useWakeAt } from './server-clock';

/**
 * SampConnect Network data on the web: every list is cached in IndexedDB (shown offline),
 * refreshed when the server says its scope changed (`network:changed`, sent to all your
 * devices) and on reconnect. Every action goes through a durable outbox: it is written to
 * IndexedDB first, sent when online, and replayed after a reconnect. Actions carry an
 * idempotency key, so a replay never does anything twice.
 */

type Scope = NetworkChangedEvent['scope'];

/** After an answer that never came: soon at first, then once a minute. */
const RETRY_FIRST_MS = 3000;
const RETRY_LAST_MS = 60_000;

export interface NetworkAction {
  id: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  /** Words for the Sync Center and toasts, e.g. "Connection request to Maria". */
  label: string;
  scopes: Scope[];
  createdAt: number;
  attempts: number;
  lastError: string | null;
  /** 'failed' when the server refused it (it won't be retried). */
  state: 'queued' | 'sending' | 'failed';
}

interface CacheRow {
  key: string;
  value: unknown;
  at: number;
}

class NetworkDb extends Dexie {
  cache!: EntityTable<CacheRow, 'key'>;
  outbox!: EntityTable<NetworkAction, 'id'>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({ cache: 'key', outbox: 'id, createdAt' });
  }
}

interface NetworkContextValue {
  db: NetworkDb;
  online: boolean;
  /** GET with the cache: returns the cached value immediately, then fresh data. */
  refresh(path: string): Promise<void>;
  subscribe(scopes: Scope[], fn: () => void): () => void;
  /** Queue an action (durable), then try to send it. Resolves with the server result, or null if queued. */
  act<T = unknown>(
    a: Omit<NetworkAction, 'id' | 'createdAt' | 'attempts' | 'lastError' | 'state'> & {
      id?: string;
    },
  ): Promise<T | null>;
  retry(id: string): Promise<void>;
  discard(id: string): Promise<void>;
}

/**
 * One connection per network identity for the life of the page. The provider remounts when the
 * screen tree moves (switching sides, the phone layout); closing on unmount aborted reads and
 * writes still in flight ("DatabaseClosedError" in the console) and opened a new connection
 * each time. Signing out deletes the database, which closes this connection by itself.
 */
const networkDbs = new Map<string, NetworkDb>();
function networkDb(name: string): NetworkDb {
  let db = networkDbs.get(name);
  if (!db) networkDbs.set(name, (db = new NetworkDb(name)));
  return db;
}

const NetworkContext = React.createContext<NetworkContextValue | null>(null);

/** The network context, or null outside the personal space (workspace sessions). */
export function useNetworkOptional() {
  return React.useContext(NetworkContext);
}

export function useNetwork() {
  const ctx = React.useContext(NetworkContext);
  if (!ctx) throw new Error('useNetwork outside NetworkProvider');
  return ctx;
}

/** Which cached paths belong to a scope (refetched when it changes). */
const SCOPE_PATHS: Record<Scope, RegExp> = {
  profile: /^\/v1\/network\/(me|people|suggestions|active)/,
  requests: /^\/v1\/network\/(requests|search|people|suggestions|active|config)/,
  connections:
    /^\/v1\/network\/(me$|connections|search|people|requests|statuses|suggestions|active|prospects|invites\/personal)/,
  follows: /^\/v1\/network\/(me$|follows|search|people|statuses)/,
  blocks: /^\/v1\/network\/(blocks|search|people|connections|follows|recent-searches)/,
  statuses: /^\/v1\/network\/statuses/,
  statusLists: /^\/v1\/network\/status-lists/,
  communities: /^\/v1\/network\/communit/,
  invites: /^\/v1\/network\/invites/,
  reports: /^\/v1\/network\/communities\/[^/]+\/reports/,
  // The hub's pages are refetched by the screen showing them: one per section and period.
  insights: /^\/v1\/network\/insights(?!\/hub)/,
  posts: /^\/v1\/network\/posts/,
  /** Your To invite list and who joined from your invites (docs/discovery.md). */
  prospects: /^\/v1\/network\/(prospects|invites\/personal)/,
  /** Recent People searches under the search bar (docs/discovery.md → Search bar). */
  recentSearches: /^\/v1\/network\/recent-searches/,
  savedSearches: /^\/v1\/network\/saved-searches/,
  /** The Console changed the section (docs/network.md → Console settings). */
  config: /^\/v1\/(network\/(config|people|suggestions|active|me$)|connect\/people\/)/,
};

const JUST_NOW_MS = 5000;

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const { session, getAccessToken } = useAuth();
  const { engine, state } = useEngine();
  const online = state.connectivity !== 'offline';
  // One cache per network identity (not per session object, which changes on every refresh).
  const dbName = `sampledge-connect:network:${session!.tenant.tenantId}:${session!.user.userId}`;
  const db = React.useMemo(() => networkDb(dbName), [dbName]);
  const listeners = React.useRef(new Set<{ scopes: Scope[]; fn: () => void }>());
  const flushing = React.useRef<Promise<void> | null>(null);

  const load = React.useCallback(
    async (path: string) => {
      const token = await getAccessToken().catch(() => null);
      if (!token) return false;
      try {
        const sentAt = Date.now();
        const value = await apiRequest('GET', path, { token });
        // The status feed carries the server clock: countdowns use it (lib/server-clock.ts).
        const serverTime = (value as { serverTime?: unknown } | null)?.serverTime;
        if (typeof serverTime === 'string') noteServerTime(serverTime, sentAt, Date.now());
        await db.cache.put({ key: path, value, at: Date.now() });
        return true;
      } catch (e) {
        if (e instanceof ApiFailure && e.status === 404) await db.cache.delete(path);
        // offline or refused: keep what we have
        return false;
      }
    },
    [db, getAccessToken],
  );
  // Many places can want the same answer at once (every card needs the settings): one request and
  // one write for all, and one more when somebody asked while it was on its way.
  const loads = React.useRef(new Map<string, { run: Promise<void>; next?: Promise<void> }>());
  // When each address was last asked for, and whether what was just asked for will do.
  const askedAt = React.useRef(new Map<string, number>());
  const justNowWillDo = React.useRef(false);
  const refresh = React.useCallback(
    (path: string): Promise<void> => {
      const at = `${dbName} ${path}`;
      const now = loads.current.get(at);
      if (justNowWillDo.current && Date.now() - (askedAt.current.get(at) ?? 0) < JUST_NOW_MS)
        return now?.run ?? Promise.resolve();
      if (now) return (now.next ??= now.run.then(() => refresh(path)));
      askedAt.current.set(at, Date.now());
      const run = load(path)
        // Nothing came: it still has to be asked for.
        .then((came) => void (came || askedAt.current.delete(at)))
        .finally(() => loads.current.delete(at));
      loads.current.set(at, { run });
      return run;
    },
    [dbName, load],
  );

  const emit = React.useCallback(
    (scopes: Scope[]) => {
      for (const l of listeners.current) if (l.scopes.some((s) => scopes.includes(s))) l.fn();
      // Cached paths for these scopes are refetched even when no screen is showing them.
      void db.cache
        .toCollection()
        .primaryKeys()
        .then((keys) => {
          for (const k of keys)
            if (scopes.some((s) => SCOPE_PATHS[s].test(String(k)))) void refresh(String(k));
        });
    },
    [db, refresh],
  );

  /** Actions somebody is waiting for: they hear the server's answer, whichever run sends it. */
  const waiting = React.useRef(
    new Map<string, { done: (r: unknown) => void; refused: (e: unknown) => void }>(),
  );
  const again = React.useRef<{ timer?: ReturnType<typeof setTimeout>; wait: number }>({
    wait: RETRY_FIRST_MS,
  });

  const flush = React.useCallback(async () => {
    if (flushing.current) return flushing.current;
    flushing.current = (async () => {
      let stopped = true;
      try {
        for (;;) {
          // Read again after each one: something pressed meanwhile goes in the same run, in order.
          const a = await db.outbox
            .orderBy('createdAt')
            .filter((x) => x.state !== 'failed')
            .first();
          if (!a) break;
          const token = await getAccessToken().catch(() => null);
          if (!token) return;
          await db.outbox.update(a.id, { state: 'sending', attempts: a.attempts + 1 });
          const asked = waiting.current.get(a.id);
          try {
            const r = await apiRequest(a.method, a.path, { token, body: a.body });
            await db.outbox.delete(a.id);
            waiting.current.delete(a.id);
            again.current.wait = RETRY_FIRST_MS;
            emit(a.scopes);
            asked?.done(r);
          } catch (e) {
            const err = e instanceof ApiFailure ? e : null;
            if (!err || err.status === 0 || err.status >= 500 || err.status === 429) {
              await db.outbox.update(a.id, {
                state: 'queued',
                lastError: err?.error.message ?? 'Network error',
              });
              // Keep the order, and try again by itself: the connection may be fine all along.
              clearTimeout(again.current.timer);
              again.current.timer = setTimeout(() => void flushRef.current(), again.current.wait);
              again.current.wait = Math.min(again.current.wait * 2, RETRY_LAST_MS);
              return;
            }
            waiting.current.delete(a.id);
            if (asked) await db.outbox.delete(a.id);
            else await db.outbox.update(a.id, { state: 'failed', lastError: err.error.message });
            emit(a.scopes);
            asked?.refused(e);
          }
        }
        stopped = false;
      } finally {
        flushing.current = null;
        // It stays in the outbox and goes later: nobody has to wait for that.
        if (stopped) {
          for (const w of waiting.current.values()) w.done(null);
          waiting.current.clear();
        }
      }
    })();
    return flushing.current;
  }, [db, emit, getAccessToken]);
  /**
   * Opening the app: the screens have just asked for what they show. Only what is older is asked
   * for again, and what no screen shows waits until one does (useNet asks when it appears).
   */
  const refreshShown = React.useCallback(() => {
    justNowWillDo.current = true;
    for (const l of [...listeners.current]) l.fn();
    justNowWillDo.current = false;
  }, []);
  const flushRef = React.useRef(flush);
  flushRef.current = flush;
  React.useEffect(() => {
    const t = again.current;
    return () => clearTimeout(t.timer);
  }, []);

  // Live changes from the server, for every device of this person.
  React.useEffect(() => engine.onNetwork((e) => emit([e.scope])), [engine, emit]);
  // Back online: replay the outbox, then refresh everything cached.
  React.useEffect(() => {
    if (!online) return;
    void flush().then(refreshShown);
  }, [online, flush, refreshShown]);
  // Socket reconnected (live events may have been missed): replay and refetch the same way.
  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (e.type === 'reconnected')
          void flush().then(() => emit(Object.keys(SCOPE_PATHS) as Scope[]));
      }),
    [engine, flush, emit],
  );

  const act = React.useCallback<NetworkContextValue['act']>(
    async (input) => {
      const a: NetworkAction = {
        ...input,
        id: input.id ?? uuidv7(),
        createdAt: Date.now(),
        attempts: 0,
        lastError: null,
        state: 'queued',
      };
      await db.outbox.put(a);
      if (!online) return null;
      const answer = new Promise<unknown>((done, refused) =>
        waiting.current.set(a.id, { done, refused }),
      );
      void (async () => {
        // A run that was just ending may have missed it: then one more.
        while (waiting.current.has(a.id)) await flush();
      })().catch(() => undefined);
      return (await answer) as never;
    },
    [db, flush, online],
  );

  const value = React.useMemo<NetworkContextValue>(
    () => ({
      db,
      online,
      refresh,
      subscribe(scopes, fn) {
        const l = { scopes, fn };
        listeners.current.add(l);
        return () => listeners.current.delete(l);
      },
      act,
      async retry(id) {
        await db.outbox.update(id, { state: 'queued', lastError: null });
        await flush();
      },
      async discard(id) {
        await db.outbox.delete(id);
        waiting.current.get(id)?.done(null);
        waiting.current.delete(id);
      },
    }),
    [db, online, refresh, act, flush],
  );
  return (
    <NetworkContext.Provider value={value}>
      <ConfigProvider>{children}</ConfigProvider>
    </NetworkContext.Provider>
  );
}

const ConfigContext = React.createContext<NetworkConfig | undefined>(undefined);

/** Reads the settings once for every card, and keeps the menu's name for the section in step. */
function ConfigProvider({ children }: { children: React.ReactNode }) {
  const { data } = useNet<NetworkConfig>('/v1/network/config', ['config', 'requests']);
  React.useEffect(() => {
    if (data)
      setNetworkSection({
        enabled: data.enabled,
        name: data.name,
        parts: data.parts,
        benefits: data.benefits,
      });
  }, [data]);
  return <ConfigContext.Provider value={data}>{children}</ConfigContext.Provider>;
}

/** The section's name, parts and your weekly requests (GET /v1/network/config). */
export const useNetworkConfig = (): NetworkConfig | undefined => React.useContext(ConfigContext);

/** Cached GET that refreshes on mount, on matching `network:changed` scopes and when back online. */
export function useNet<T>(
  path: string | null,
  scopes: Scope[],
): { data: T | undefined; loading: boolean; reload(): Promise<void> } {
  const net = useNetwork();
  const row = useLiveQuery(() => (path ? net.db.cache.get(path) : undefined), [net.db, path]);
  // The answer lands in the cache a moment before `row` follows it. Until then this is still
  // loading, or screens show "couldn't be loaded" for a blink.
  const [asked, setAsked] = React.useState<{ path: string; cached: boolean } | null>(null);
  const key = scopes.join(',');
  const reload = React.useCallback(async () => {
    if (!path) return;
    await net.refresh(path);
    const cached = !!(await net.db.cache.get(path));
    setAsked({ path, cached });
  }, [net, path]);
  React.useEffect(() => {
    if (!path) return;
    void reload();
    return net.subscribe(key.split(',') as Scope[], () => void reload());
  }, [path, key, net, reload]);
  const loading = !!path && !row && (asked?.path !== path || asked.cached);
  return { data: row?.value as T | undefined, loading, reload };
}

/**
 * The status feed as it is right now: a status past its end (server clock) is dropped at
 * once, from the cached copy too, even before the server's "changed" event arrives or while
 * offline. Re-renders when the next status ends.
 */
export function useStatusFeed(
  scopes: Scope[] = ['statuses'],
  enabled = true,
): { data: StatusFeed | undefined; loading: boolean; reload(): Promise<void> } {
  const raw = useNet<StatusFeed>(enabled ? '/v1/network/statuses' : null, scopes);
  // Duration changes still waiting to be sent (offline) show at once on this device.
  const outbox = useNetworkOutbox();
  const r = React.useMemo(() => {
    const moved = new Map<string, string>();
    for (const a of outbox) {
      const m = /^\/v1\/network\/statuses\/([^/]+)\/expiry$/.exec(a.path);
      const at = (a.body as { expiresAt?: unknown } | undefined)?.expiresAt;
      if (m && a.state !== 'failed' && typeof at === 'string') moved.set(m[1]!, at);
    }
    if (!raw.data || moved.size === 0) return raw;
    const mine = raw.data.mine.map((s) =>
      moved.has(s.statusId) ? { ...s, expiresAt: moved.get(s.statusId)! } : s,
    );
    return { ...raw, data: { ...raw.data, mine } };
  }, [raw, outbox]);
  const next = r.data ? nextStatusEnd(r.data) : null;
  useWakeAt(next);
  const now = serverNow();
  const data = React.useMemo(
    () => (r.data ? liveStatusFeed(r.data, now, (s: NetworkStatus) => !s.viewedByMe) : undefined),
    // Recomputed when the data changes or the next end passes (useWakeAt re-renders then).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [r.data, next !== null && now >= next],
  );
  return { ...r, data };
}

/** Actions still waiting to be sent (shown as "Queued" next to what they change). */
export function useNetworkOutbox(): NetworkAction[] {
  const net = useNetwork();
  return useLiveQuery(() => net.db.outbox.orderBy('createdAt').toArray(), [net.db]) ?? [];
}

export const newActionId = () => uuidv7();
