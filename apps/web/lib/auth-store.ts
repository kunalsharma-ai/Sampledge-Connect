import { Dexie, type EntityTable } from 'dexie';
import { uuidv7, type Session } from '@sampledge/contracts';
import { desktopApp } from './desktop';
import { isWorkplace, ownName } from './workplace';

/** Persisted session (survives reloads and offline starts). The access token stays in memory only. */
export type SessionSlot = 'current' | 'network';

export interface StoredSession {
  /** 'current' is the account you signed in with; 'network' is the linked SampConnect Network session. */
  id: SessionSlot;
  refreshToken: string;
  user: Session['user'];
  tenant: Session['tenant'];
  workspaceId: string;
}

/**
 * 'app' holds workspace and Network sessions; 'console' holds the SampConnect Console session,
 * kept apart so signing in to one never signs you out of (or into) the other.
 */
export type AuthScope =
  | 'app'
  | 'console'
  | 'workplace'
  /** The console's read-only preview: kept in memory only, never stored (PreviewAuthProvider). */
  | 'preview';

class AuthDb extends Dexie {
  session!: EntityTable<StoredSession, 'id'>;
  constructor(scope: AuthScope) {
    super(
      scope === 'console'
        ? 'sampconnect-console:auth'
        : scope === 'workplace'
          ? ownName('sampconnect-workplace:auth')
          : ownName('sampledge-connect:auth'),
    );
    this.version(1).stores({ session: 'id' });
  }
}

const dbs = new Map<AuthScope, AuthDb>();
const authDb = (scope: AuthScope = 'app') => {
  let d = dbs.get(scope);
  if (!d) dbs.set(scope, (d = new AuthDb(scope)));
  return d;
};

export async function loadSession(
  slot: SessionSlot = 'current',
  scope: AuthScope = 'app',
): Promise<StoredSession | null> {
  try {
    return (await authDb(scope).session.get(slot)) ?? null;
  } catch {
    return null;
  }
}

export async function saveSession(
  s: Session,
  slot: SessionSlot = 'current',
  scope: AuthScope = 'app',
): Promise<StoredSession> {
  const row: StoredSession = {
    id: slot,
    refreshToken: s.refreshToken,
    user: s.user,
    tenant: s.tenant,
    workspaceId: s.workspaceId,
  };
  await authDb(scope).session.put(row);
  return row;
}

/**
 * The company was renamed: keep the stored session's copy of the name current (never touches
 * tokens; a refresh that lands at the same moment carries the new name anyway).
 */
export async function renameStoredTenant(
  slot: SessionSlot,
  tenantId: string,
  name: string,
  scope: AuthScope = 'app',
): Promise<StoredSession | null> {
  try {
    const db = authDb(scope);
    return await db.transaction('rw', db.session, async () => {
      const row = await db.session.get(slot);
      if (!row || row.tenant.tenantId !== tenantId || row.tenant.name === name) return null;
      const next = { ...row, tenant: { ...row.tenant, name } };
      await db.session.put(next);
      return next;
    });
  } catch {
    return null;
  }
}

export async function clearSession(slot?: SessionSlot, scope: AuthScope = 'app') {
  if (slot) await authDb(scope).session.delete(slot);
  else await authDb(scope).session.clear();
}

/** Forgets a session, unless somebody has signed in again in its place. */
export async function clearEndedSession(ended: StoredSession, scope: AuthScope = 'app') {
  const { session } = authDb(scope);
  await session
    .where({ id: ended.id })
    .filter((s) => s.refreshToken === ended.refreshToken)
    .delete();
}

/** Stable per-installation device id. */
export function deviceId(): string {
  // The workplace view (lib/workplace.ts) is its own device: signing in there never ends the full app's session.
  // So is each Samp app that shows SampConnect in its page.
  const key = ownName(isWorkplace() ? 'sampledge.deviceId.workplace' : 'sampledge.deviceId');
  try {
    let id = localStorage.getItem(key);
    if (!id) {
      id = uuidv7();
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return uuidv7();
  }
}

export function deviceInfo() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /Mac OS X/.test(ua)
    ? 'macOS'
    : /Windows/.test(ua)
      ? 'Windows'
      : /Android/.test(ua)
        ? 'Android'
        : /iPhone|iPad/.test(ua)
          ? 'iOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  const standalone =
    typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches;
  const desktop = !!desktopApp();
  return {
    deviceId: deviceId(),
    name: desktop ? `Desktop app${os ? ` on ${os}` : ''}` : `${browser}${os ? ` on ${os}` : ''}`,
    // Which app signed in: the console can switch each one off (docs/console-control.md → Apps).
    platform: desktop ? ('desktop' as const) : standalone ? ('pwa' as const) : ('web' as const),
  };
}
