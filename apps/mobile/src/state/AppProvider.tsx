import NetInfo from '@react-native-community/netinfo';
import { apiUrl } from '@sampledge/contracts';
import * as Crypto from 'expo-crypto';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import {
  SessionManager,
  isNetworkTenant,
  type SessionState,
  type Space,
  type StoredSession,
} from '../auth/session';
import { migrate } from '../db/migrations';
import { deleteExpoDatabase, openExpoDriver } from '../db/expoDriver';
import { secureStorage } from '../db/secureStorage';
import { LocalStore } from '../db/store';
import type { SqlDriver } from '../db/driver';
import {
  expoPushToken,
  pushPermission,
  requestPushPermission,
  setForegroundSpace,
} from '../lib/push';
import { RealtimeClient } from '../sync/realtime';
import { HttpTransport, NoServerTransport } from '../sync/transport';
import { DEMO_SELF, seedDemo } from './demoSeed';
import { ConnectEngine, type EngineState } from './engine';
import { useLoadPartnerApps } from './usePartnerApps';

interface Workspace {
  store: LocalStore;
  engine: ConnectEngine;
  selfId: string;
  /** Recovery notice when the cache had to be rebuilt on open. */
  recovered: boolean;
}

interface AppContextValue {
  sessionState: SessionState;
  session: StoredSession | null;
  sessions: SessionManager;
  /** Your organization, or SampConnect Network (each has its own offline data). */
  space: Space;
  workspace: Workspace | null;
  engineState: EngineState | null;
  /** Wipes local data for this account and signs out. */
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function randomHex(): string {
  return Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
}

const sessions: SessionManager = new SessionManager(
  secureStorage,
  (baseUrl) =>
    new HttpTransport({
      baseUrl,
      getAccessToken: (): Promise<string | undefined> => sessions.getAccessToken(),
    }),
);

/** Short, stable per-account file name (some SQLite VFSs, e.g. the browser one, reject long names). */
function shortHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function dbNameFor(state: SessionState, s: StoredSession | null): string | null {
  if (state === 'demo') return 'sampledge-demo.db';
  if ((state === 'active' || state === 'expired') && s)
    return `sampledge-${shortHash(`${s.tenant.tenantId}:${s.user.userId}`)}.db`;
  return null;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [sessionState, setSessionState] = useState<SessionState>('loading');
  const [space, setSpace] = useState<Space>('work');
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [engineState, setEngineState] = useState<EngineState | null>(null);
  const openDb = useRef<{ name: string; driver: SqlDriver; engine: ConnectEngine } | null>(null);

  useEffect(() => {
    const off = sessions.events.on('state', (st) => {
      setSpace(sessions.space);
      setSessionState(st);
    });
    const offSpace = sessions.events.on('space', setSpace);
    void sessions.load();
    return () => {
      off();
      offSpace();
    };
  }, []);

  // Open (or switch) the per-account encrypted cache whenever the account or space changes.
  // Work and SampConnect Network are different tenants, so each gets its own database.
  useEffect(() => {
    const name = dbNameFor(sessionState, sessions.current);
    if (openDb.current?.name === name) return;
    let cancelled = false;
    void (async () => {
      if (openDb.current) {
        const closing = openDb.current;
        openDb.current = null;
        closing.engine.stop();
        // Screens of the old space let go of it before its database closes.
        setWorkspace((ws) => {
          leaving = ws ?? leaving;
          return null;
        });
        setEngineState(null);
        await new Promise((r) => setTimeout(r, 50));
        await closing.driver.close();
      }
      if (!name) return;
      const driver = await openExpoDriver(name, await sessions.databaseKey(randomHex));
      const result = await migrate(driver);
      const demo = sessionState === 'demo';
      const s = sessions.current;
      const selfId = demo ? DEMO_SELF : s!.user.userId;
      const store = new LocalStore(driver, selfId);
      if (demo) await seedDemo(store);
      const api = demo
        ? new NoServerTransport()
        : new HttpTransport({
            baseUrl: s!.serverUrl,
            getAccessToken: () => sessions.getAccessToken(),
            networkSpace: isNetworkTenant(s),
            getNetworkToken: () => sessions.networkToken(),
          });
      const realtime = demo
        ? null
        : new RealtimeClient(
            s!.serverUrl,
            store,
            () => sessions.getAccessToken(),
            () => (api as HttpTransport).forgetReads(),
          );
      const engine = new ConnectEngine(store, api, sessions, realtime);
      if (cancelled) {
        await driver.close();
        return;
      }
      openDb.current = { name, driver, engine };
      engine.events.on('state', setEngineState);
      await engine.start();
      // "Connected" means this workspace's own server answers. A company network without internet
      // is enough; asking an outside address would call it offline. Before anything listens.
      if (s && Platform.OS !== 'web')
        NetInfo.configure({
          reachabilityUrl: apiUrl(s.serverUrl, '/health/live'),
          reachabilityTest: async (r) => r.status === 200,
          useNativeReachability: false,
        });
      const net = await NetInfo.fetch();
      engine.setNetworkUp(!!net.isConnected && net.isInternetReachable !== false);
      setWorkspace({ store, engine, selfId, recovered: result.recovered });
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionState, space]);

  // Pushes from the account that isn't on screen still show while the app is open.
  useEffect(() => {
    setForegroundSpace(sessionState === 'active' ? space : null);
  }, [sessionState, space]);

  // Connectivity and foreground triggers.
  useEffect(() => {
    if (!workspace) return;
    const offNet = NetInfo.addEventListener((s) =>
      workspace.engine.setNetworkUp(!!s.isConnected && s.isInternetReachable !== false),
    );
    const offApp = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        // Renew the session quietly on return, before anything needs it.
        void sessions.getAccessToken().catch(() => undefined);
        workspace.engine.setForeground(true);
        void registerPush(workspace.engine);
      } else if (st === 'background') workspace.engine.setForeground(false);
    });
    // Browsers that expose navigator.connection never fire NetInfo for a plain offline
    // switch, so the web preview also follows the window online/offline events.
    const win = Platform.OS === 'web' ? (globalThis as unknown as Window) : null;
    const up = () => workspace.engine.setNetworkUp(true);
    const down = () => workspace.engine.setNetworkUp(false);
    void registerPush(workspace.engine);
    win?.addEventListener('online', up);
    win?.addEventListener('offline', down);
    return () => {
      offNet();
      offApp.remove();
      win?.removeEventListener('online', up);
      win?.removeEventListener('offline', down);
    };
  }, [workspace]);

  useLoadPartnerApps(sessions, workspace?.engine ?? null);

  const signOut = useCallback(async () => {
    const ws = openDb.current;
    // The other space's session and data go too.
    const other = sessions.isPersonal
      ? null
      : sessions.space === 'network'
        ? sessions.primary
        : sessions.networkSession;
    const otherDb = other ? dbNameFor('active', other) : null;
    if (other) await logoutOther(other);
    if (ws) {
      await ws.engine.logoutServer();
      await ws.engine.store.wipe();
    }
    if (otherDb && otherDb !== ws?.name) await deleteExpoDatabase(otherDb).catch(() => undefined);
    await sessions.signOut();
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      sessionState,
      session: sessions.current,
      sessions,
      space,
      workspace,
      engineState,
      signOut,
    }),
    [sessionState, space, workspace, engineState, signOut],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/** Signs the session of the space that is not showing out on the server (best effort). */
async function logoutOther(s: StoredSession): Promise<void> {
  try {
    await new HttpTransport({
      baseUrl: s.serverUrl,
      getAccessToken: async () => s.accessToken,
    }).logout();
  } catch {
    // expired, revoked or offline: the refresh token is forgotten on this device anyway
  }
}

/** Registers this install for push when the build and the OS allow it (no-op otherwise). */
async function registerPush(engine: ConnectEngine): Promise<void> {
  // Ask once after sign-in: without permission nothing reaches the phone when the app is
  // closed (Android 13+ and iOS start with notifications off). Settings → Notifications has
  // the same button, and the way to system settings if it was refused.
  if ((await pushPermission().catch(() => 'unsupported')) === 'undetermined')
    await requestPushPermission().catch(() => undefined);
  const token = await expoPushToken().catch(() => null);
  if (!token) return;
  await engine.registerPush(token, devicePlatform);
  // The other account too (Network while in Work, and back), so its notifications reach this
  // phone even if it was never opened here since the app was installed.
  const other = sessions.isPersonal
    ? null
    : sessions.space === 'network'
      ? sessions.primary
      : sessions.networkSession;
  if (!other) return;
  try {
    await new HttpTransport({
      baseUrl: other.serverUrl,
      networkSpace: isNetworkTenant(other),
      getAccessToken: () =>
        sessions.space === 'network' ? sessions.primaryToken() : sessions.networkToken(),
    }).registerPushToken({ provider: 'expo', token, platform: devicePlatform });
  } catch {
    // Offline or that session ended: tried again next time the app comes to the front.
  }
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

/**
 * The workspace being closed (switching between Work and Social, or signing out). A screen that
 * is still on its way out renders once more with it instead of crashing.
 */
let leaving: Workspace | null = null;

export function useWorkspace(): Workspace {
  const ws = useApp().workspace ?? leaving;
  if (!ws) throw new Error('No workspace open');
  return ws;
}

export const devicePlatform = Platform.OS === 'ios' ? 'ios' : 'android';
