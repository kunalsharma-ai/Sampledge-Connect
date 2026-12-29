'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Conversation, TenantArea, UserSummary } from '@sampledge/contracts';
import {
  HttpSocketTransport,
  SyncEngine,
  dbNameFor,
  listConversationMessages,
  openConnectDb,
  watchUnreadCounts,
  wipeLocalData,
  type ChangeEvent,
  type ConnectDb,
  type EngineState,
  type LocalMessage,
} from '@sampledge/offline';
import { ownName } from './workplace';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { loadSession } from './auth-store';
import Dexie from 'dexie';
import { API_URL } from './config';
import { noticeSafety } from './safety-lock';
import { askSecurity, securityNoticeOf, showSecurityNotice } from './security-gate';

export type DirectoryEntry = UserSummary;

interface EngineContextValue {
  db: ConnectDb;
  engine: SyncEngine;
  state: EngineState;
  directory: Map<string, DirectoryEntry>;
  refreshDirectory(): Promise<void>;
  /**
   * Shows a change to someone's directory entry straight away (e.g. your own status while it
   * waits in the offline queue). The next directory fetch replaces it with the server's copy.
   */
  patchDirectory(userId: string, patch: Partial<DirectoryEntry>): void;
  /** Signs out and wipes this identity's local data. */
  /**
   * Clears this device. Notes the server doesn't have yet are sent first; when that doesn't work
   * it throws UnsentNotesError, unless `force` says to leave them behind.
   */
  signOut(opts?: { force?: boolean }): Promise<void>;
}

const EngineContext = React.createContext<EngineContextValue | null>(null);

export function useEngine() {
  const ctx = React.useContext(EngineContext);
  if (!ctx) throw new Error('useEngine outside EngineProvider');
  return ctx;
}

/**
 * Owns the identity's IndexedDB and the sync engine for the signed-in user.
 * Everything renders from IndexedDB (live queries), so the UI is identical online and offline.
 */
/**
 * For screens that need a directory but must never open the live connection or load people: the teen
 * side of SampConnect in a panel (docs/panel-network.md → Teens).
 */
export function QuietEngineProvider({ children }: { children: React.ReactNode }) {
  const [value] = React.useState(() => ({ directory: new Map() }) as unknown as EngineContextValue);
  return <EngineContext.Provider value={value}>{children}</EngineContext.Provider>;
}

/** Work that must reach the server before this device is cleared; answers how much could not. */
export const beforeSignOut = new Set<(ms: number) => Promise<number>>();
export class UnsentNotesError extends Error {
  constructor(readonly count: number) {
    super(`${count} ${count === 1 ? 'note has' : 'notes have'} changes that are not saved yet.`);
  }
}

export function EngineProvider({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback: React.ReactNode;
}) {
  const auth = useAuth();
  const [value, setValue] = React.useState<Omit<EngineContextValue, 'state' | 'directory'> | null>(
    null,
  );
  const [state, setState] = React.useState<EngineState | null>(null);
  const [directory, setDirectory] = React.useState<Map<string, DirectoryEntry>>(new Map());
  const session = auth.session;
  const getToken = auth.getAccessToken;
  const tokenRef = React.useRef(getToken);
  tokenRef.current = getToken;
  const forceRef = React.useRef(auth.renewAccessToken);
  forceRef.current = auth.renewAccessToken;

  React.useEffect(() => {
    if (!session) return;
    let disposed = false;
    let cleanup = () => {};
    void (async () => {
      // The console's preview gets nothing live and keeps nothing: its own empty, throwaway store.
      const preview = auth.scope === 'preview';
      const name = ownName(dbNameFor(session.tenant.tenantId, session.user.userId));
      const { db } = await openConnectDb(preview ? `${name}:preview` : name);
      const transport = new HttpSocketTransport({
        baseUrl: API_URL,
        getAccessToken: () => tokenRef.current(),
        onRefused: (e) => {
          noticeSafety(e.details, true);
          const notice = securityNoticeOf(e.details);
          if (!notice || notice.level === 'pending') return; // pending: the queue tries again
          if (!notice.ackToken) return showSecurityNotice(notice);
          void askSecurity(notice).then(async (yes) => {
            if (!yes) return;
            await transport.request('POST', '/v1/security/acknowledge', { token: notice.ackToken });
            // The message that was held back for it goes out now.
            for (const m of await db.outbox.where('state').equals('failed').toArray())
              if (securityNoticeOf(m.lastError?.details)?.ref === notice.ref)
                await engine.retry(m.clientMessageId);
          });
        },
      });
      const engine = new SyncEngine({
        db,
        transport,
        tenantId: session.tenant.tenantId,
        userId: session.user.userId,
        onSessionExpired: () => {
          // The server turned the access token down: get a new one (never reuse the old one).
          // Resumes when that works; a network or server problem retries shortly; only a
          // session the server really ended asks the person to sign in again.
          const retry = (delay: number) => {
            if (disposed) return;
            void forceRef.current().then(
              (t) => t && engine.resume(),
              () => setTimeout(() => retry(Math.min(delay * 2, 60_000)), delay),
            );
          };
          retry(2_000);
        },
      });
      await engine.start();
      if (disposed) return engine.stop();
      const unsub = engine.subscribe(setState);
      if (preview) {
        const users = await apiRequest<DirectoryEntry[]>('GET', '/v1/users', {
          token: await tokenRef.current(),
        }).catch(() => []);
        if (disposed) return;
        setDirectory(new Map(users.map((u) => [u.userId, u])));
        setState((s) => ({ ...s!, connectivity: 'online', online: true }));
        const nothing = async () => undefined;
        setValue({
          db,
          engine,
          refreshDirectory: nothing,
          patchDirectory: () => undefined,
          signOut: () => auth.logout(),
        });
        cleanup = () => {
          unsub();
          engine.stop();
          setValue(null);
          setTimeout(() => void Dexie.delete(db.name).catch(() => undefined), 1000);
        };
        return;
      }
      const online = () => engine.setNetworkAvailable(true);
      const offline = () => engine.setNetworkAvailable(false);
      window.addEventListener('online', online);
      window.addEventListener('offline', offline);
      // Back on screen (tab shown, window focused, page restored, laptop woke): reconnect now
      // if the link dropped, check it after a longer absence, and catch up (engine.wake).
      let awaySince = document.visibilityState === 'visible' ? 0 : Date.now();
      const onFocus = () => {
        if (document.visibilityState !== 'visible') {
          if (!awaySince) awaySince = Date.now();
          return;
        }
        const awayMs = awaySince ? Date.now() - awaySince : 0;
        awaySince = 0;
        if (navigator.onLine) engine.wake({ awayMs });
      };
      const onBlur = () => {
        if (!awaySince) awaySince = Date.now();
      };
      document.addEventListener('visibilitychange', onFocus);
      window.addEventListener('focus', onFocus);
      window.addEventListener('blur', onBlur);
      window.addEventListener('pageshow', onFocus);
      engine.setNetworkAvailable(navigator.onLine);
      void navigator.storage?.persist?.().catch(() => undefined);
      const quota = setInterval(() => void engine.enforceQuota(), 5 * 60_000);

      const cached = await db.meta.get('directory');
      if (cached)
        setDirectory(new Map((cached.value as DirectoryEntry[]).map((u) => [u.userId, u])));

      const refreshDirectory = async () => {
        try {
          const token = await tokenRef.current();
          if (!token) return;
          const users = await apiRequest<DirectoryEntry[]>('GET', '/v1/users', { token });
          await db.meta.put({ key: 'directory', value: users });
          setDirectory(new Map(users.map((u) => [u.userId, u])));
        } catch {
          /* offline or not permitted: keep cached directory */
        }
      };
      void refreshDirectory();
      // People list, roles and profiles follow other devices and other admins live.
      let dirTimer: ReturnType<typeof setTimeout> | null = null;
      const unsubChange = engine.onChange((e) => {
        if (e.type !== 'directory' && e.type !== 'reconnected') return;
        if (dirTimer) clearTimeout(dirTimer);
        dirTimer = setTimeout(() => void refreshDirectory(), 300);
      });

      const signOut = async ({ force = false } = {}) => {
        if (!force) {
          const left = await Promise.all([...beforeSignOut].map((f) => f(6000)));
          const n = left.reduce((a, b) => a + b, 0);
          if (n) throw new UnsentNotesError(n);
        }
        engine.stop();
        // Both spaces (organization and SampConnect Network) live on this device: wipe them all.
        const others = (
          await Promise.all([
            loadSession('current', auth.scope),
            loadSession('network', auth.scope),
          ])
        )
          .filter((s) => !!s)
          .flatMap((s) => [
            ownName(dbNameFor(s.tenant.tenantId, s.user.userId)),
            `sampledge-connect:network:${s.tenant.tenantId}:${s.user.userId}`,
          ])
          .filter((n) => n !== db.name);
        await auth.logout();
        await wipeLocalData(db);
        await Promise.all(others.map((n) => Dexie.delete(n).catch(() => undefined)));
      };
      const patchDirectory = (userId: string, patch: Partial<DirectoryEntry>) =>
        setDirectory((cur) => {
          const u = cur.get(userId);
          if (!u) return cur;
          const next = new Map(cur).set(userId, { ...u, ...patch });
          void db.meta.put({ key: 'directory', value: [...next.values()] });
          return next;
        });
      setValue({ db, engine, refreshDirectory, patchDirectory, signOut });
      cleanup = () => {
        unsub();
        unsubChange();
        if (dirTimer) clearTimeout(dirTimer);
        clearInterval(quota);
        window.removeEventListener('online', online);
        window.removeEventListener('offline', offline);
        document.removeEventListener('visibilitychange', onFocus);
        window.removeEventListener('focus', onFocus);
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('pageshow', onFocus);
        engine.stop();
        // Close after the old screens unmount, so their live queries don't hit a closed DB.
        setValue(null);
        setTimeout(() => db.close(), 1000);
      };
    })();
    return () => {
      disposed = true;
      cleanup();
      setValue(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.tenant.tenantId, session?.user.userId]);

  if (!value || !state) return <>{fallback}</>;
  return (
    <EngineContext.Provider value={{ ...value, state, directory }}>
      {children}
    </EngineContext.Provider>
  );
}

export function useConversations(): Conversation[] | undefined {
  const { db } = useEngine();
  return useLiveQuery(() => db.conversations.toArray(), [db]);
}

export function useMessages(conversationId: string | null): LocalMessage[] | undefined {
  const { db } = useEngine();
  return useLiveQuery(
    () => (conversationId ? listConversationMessages(db, conversationId) : []),
    [db, conversationId],
  );
}

export function useReceipts(conversationId: string | null) {
  const { db } = useEngine();
  return useLiveQuery(
    () =>
      conversationId ? db.receipts.where('conversationId').equals(conversationId).toArray() : [],
    [db, conversationId],
  );
}

/** This device's not-yet-confirmed reaction changes for a conversation (for the optimistic overlay). */
export function usePendingReactions(conversationId: string | null) {
  const { db } = useEngine();
  return (
    useLiveQuery(
      () =>
        conversationId
          ? db.reactionQueue.filter((r) => r.conversationId === conversationId).toArray()
          : [],
      [db, conversationId],
    ) ?? []
  );
}

/**
 * Run `fn` when something outside the message store changes: pass the change types a screen
 * shows. `reconnected` is always included, because live events may have been missed.
 */
export function useEngineChange(types: ChangeEvent['type'][], fn: (e: ChangeEvent) => void) {
  const { engine } = useEngine();
  const ref = React.useRef(fn);
  ref.current = fn;
  const key = types.join(',');
  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (e.type === 'reconnected' || key.split(',').includes(e.type)) ref.current(e);
      }),
    [engine, key],
  );
}

/**
 * Refetch an organization-wide setting screen when an admin changes it on any device
 * (`tenant:updated`), and after a reconnect.
 */
export function useTenantChange(area: TenantArea, fn: () => void) {
  useEngineChange(['tenant'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'tenant' && e.area === area)) fn();
  });
}

/** This device's queued changes to messages in a conversation (edits, deletes, pins). */
export function usePendingMessageActions(conversationId: string | null) {
  const { db } = useEngine();
  return (
    useLiveQuery(
      () =>
        conversationId
          ? db.actions.filter((a) => a.conversationId === conversationId && !!a.intent).toArray()
          : [],
      [db, conversationId],
    ) ?? []
  );
}

const NO_UNREAD: Map<string, number> = new Map();

/** Unread messages per chat, live. Each chat is counted on its own (packages/offline unread.ts). */
export function useUnreadCounts(myUserId: string): Map<string, number> {
  const { db } = useEngine();
  const [counts, setCounts] = React.useState(NO_UNREAD);
  React.useEffect(() => {
    setCounts(NO_UNREAD);
    return watchUnreadCounts(db, myUserId, setCounts);
  }, [db, myUserId]);
  return counts;
}
