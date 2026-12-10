import { Dexie, type EntityTable } from 'dexie';
import { uuidv7, type Session } from '@sampledge/contracts';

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
export type AuthScope = 'app' | 'console';

class AuthDb extends Dexie {
  session!: EntityTable<StoredSession, 'id'>;
  constructor(scope: AuthScope) {
    super(scope === 'console' ? 'sampconnect-console:auth' : 'sampledge-connect:auth');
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

export async function clearSession(slot?: SessionSlot, scope: AuthScope = 'app') {
  if (slot) await authDb(scope).session.delete(slot);
  else await authDb(scope).session.clear();
}

/** Stable per-installation device id. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem('sampledge.deviceId');
    if (!id) {
      id = uuidv7();
      localStorage.setItem('sampledge.deviceId', id);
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
  return {
    deviceId: deviceId(),
    name: `${browser}${os ? ` on ${os}` : ''}`,
    platform: standalone ? ('pwa' as const) : ('web' as const),
  };
}
