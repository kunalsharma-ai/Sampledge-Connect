'use client';
import * as React from 'react';
import { leaveCallsInTab } from './call-session';
import { clearAllDrafts } from './drafts';
import {
  NETWORK_TENANT_SLUG,
  closedOrganization,
  isMfaChallenge,
  sessionEndedReason,
  type LoginRequest,
  type LoginResponse,
  type MfaChallenge,
  type NetworkSignupRequest,
  type PreviewSession,
  type RegisterTenantRequest,
  type Session,
  type SessionEndedReason,
} from '@sampledge/contracts';
import { ApiFailure, CLOSED_EVENT, apiRequest } from './api';
import { endSocialProviderSession } from './social';
import { sampledgeLogoutUrl } from './sampledge';
import { API_URL } from './config';
import {
  clearEndedSession,
  clearSession as clearStored,
  deviceInfo,
  loadSession as loadStored,
  renameStoredTenant,
  saveSession as saveStored,
  type AuthScope,
  type SessionSlot,
  type StoredSession,
} from './auth-store';
import { forgetDevice } from './forget-device';
import { rememberEnded, takeEndedMessage } from './session-ended';
import { ownName } from './workplace';

type Status = 'loading' | 'signed-out' | 'signed-in';
export type Space = 'work' | 'network';

const LS_SPACE_APP = 'sampledge.space';
/** Refresh this long before the access token expires. */
const REFRESH_MARGIN_MS = 60_000;
const AUTH_CHANNEL_APP = 'sampconnect-auth';

type AuthBroadcast =
  | { type: 'session'; slot: SessionSlot; token: string; expiresAt: number; stored: StoredSession }
  | { type: 'logout' };

/** Runs `fn` while holding a lock shared by every tab (Web Locks), or directly without support. */
function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? (locks.request(name, fn) as Promise<T>) : fn();
}

interface AuthContextValue {
  status: Status;
  /** The session the app is showing: your organization, or SampConnect Network. */
  session: StoredSession | null;
  /** The account you signed in with (an organization, or a personal network account). */
  primary: StoredSession | null;
  /** The SampConnect Network identity linked to your work account (null when none yet). */
  linked: StoredSession | null;
  space: Space;
  /** True when this account is a personal SampConnect Network account (no organization). */
  personal: boolean;
  /**
   * Returns a valid access token, refreshing when needed. Throws on network or server trouble
   * (try again later; the session is kept), null only when the session really ended.
   */
  getAccessToken(): Promise<string | null>;
  /** Throws the current access token away and gets a new one (after the server refused it). */
  renewAccessToken(): Promise<string | null>;
  /** The same for one slot (each account of the unified app renews its own). */
  renewFor(slot: SessionSlot): Promise<string | null>;
  /** Token for a specific slot (the organization while you are in the network, and back). */
  tokenFor(slot: SessionSlot): Promise<string | null>;
  /**
   * The other account signed in on this browser (Network while you are in Work, Work while you
   * are in Network), so its notifications can reach you here. Null when there is none.
   */
  otherSlot: SessionSlot | null;
  /** Opens SampConnect Network: links this work account on first use (online), then switches. */
  enterNetwork(): Promise<void>;
  enterWork(): void;
  /**
   * Loads your SampConnect Network identity on this device without bringing it on screen
   * (the unified app keeps both accounts loaded; docs/unified-app.md).
   */
  linkNetwork(): Promise<void>;
  /**
   * Uses a personal SampConnect Network account you already have (its email and password prove
   * it) as this work account's Network identity, with its connections and chats.
   */
  claimPersonalNetwork(email: string, password: string): Promise<void>;
  /** Resolves with a challenge when the account has two-step verification on. */
  login(input: Omit<LoginRequest, 'device'>): Promise<MfaChallenge | null>;
  verifyMfa(challengeId: string, code: string): Promise<void>;
  /** Finishes single sign-on with the one-time code from `#sso=`. */
  completeSso(code: string): Promise<void>;
  /** Signs in with a one-use launch code from a Sampledge module (docs/sampforce-partner.md). */
  completeLaunch(code: string): Promise<void>;
  /** Signs in with a session the server already issued (social sign-in, docs/social-login.md). */
  adoptSession(s: Session): Promise<void>;
  register(input: Omit<RegisterTenantRequest, 'device'>): Promise<void>;
  /** Free personal SampConnect Network account. */
  signupPersonal(input: Omit<NetworkSignupRequest, 'device'>): Promise<void>;
  logout(): Promise<void>;
  /** Set only when the server rejected the session (revoked, expired, deactivated); never for network or server errors. */
  expired: boolean;
  /**
   * The organization is suspended, locked or closed, or SampConnect itself is switched off: what to tell the person. The workspace is not shown
   * meanwhile; the session and unsent work stay for when it is active again (docs/master-console.md).
   */
  closed: string | null;
  /** 'console' inside the SampConnect Console (/console), which keeps its own session. */
  scope: AuthScope;
  /**
   * The company was renamed (live, from its branding): every place that shows the session's
   * organization name (switchers, labels, account badges) follows without signing in again.
   */
  renameOrganization(tenantId: string, name: string): void;
}

/** The 3D avatar pictures kept on this device (lib/avatar3d/snapshot.ts). */
export async function forgetAvatarPictures() {
  if (typeof caches === 'undefined') return;
  const names = await caches.keys().catch(() => []);
  await Promise.all(
    names
      .filter((n) => n.startsWith('avatar3d-'))
      .map((n) => caches.delete(n).catch(() => undefined)),
  );
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

export const isNetworkSession = (s: { tenant: { slug: string } } | null | undefined) =>
  s?.tenant.slug === NETWORK_TENANT_SLUG;

export function AuthProvider({
  children,
  scope = 'app',
}: {
  children: React.ReactNode;
  scope?: AuthScope;
}) {
  const loadSession = React.useCallback((slot: SessionSlot) => loadStored(slot, scope), [scope]);
  const saveSession = React.useCallback(
    (s: Session, slot: SessionSlot) => saveStored(s, slot, scope),
    [scope],
  );
  const clearSession = React.useCallback((slot?: SessionSlot) => clearStored(slot, scope), [scope]);
  const LS_SPACE =
    scope === 'console'
      ? 'sampconnect-console.space'
      : scope === 'workplace'
        ? ownName('sampconnect-workplace.space')
        : ownName(LS_SPACE_APP);
  const AUTH_CHANNEL =
    scope === 'console'
      ? 'sampconnect-console-auth'
      : scope === 'workplace'
        ? ownName('sampconnect-workplace-auth')
        : ownName(AUTH_CHANNEL_APP);
  const [status, setStatus] = React.useState<Status>('loading');
  const [primary, setPrimary] = React.useState<StoredSession | null>(null);
  const [linked, setLinked] = React.useState<StoredSession | null>(null);
  const [space, setSpaceState] = React.useState<Space>('work');
  const [expired, setExpired] = React.useState(false);
  const [closed, setClosed] = React.useState<string | null>(null);
  const access = React.useRef(new Map<SessionSlot, { token: string; expiresAt: number }>());
  const refreshing = React.useRef(new Map<SessionSlot, Promise<string | null>>());
  const slots = React.useRef(new Map<SessionSlot, StoredSession>());
  const channel = React.useRef<BroadcastChannel | null>(null);
  const tokenForRef = React.useRef<(slot: SessionSlot) => Promise<string | null>>(async () => null);

  const setSpace = React.useCallback((s: Space) => {
    setSpaceState(s);
    try {
      localStorage.setItem(LS_SPACE, s);
    } catch {
      /* storage unavailable */
    }
  }, []);

  React.useEffect(() => {
    void Promise.all([loadSession('current'), loadSession('network')]).then(([p, n]) => {
      if (p) slots.current.set('current', p);
      if (n) slots.current.set('network', n);
      setPrimary(p);
      setLinked(n);
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(LS_SPACE);
      } catch {
        /* ignore */
      }
      setSpaceState(isNetworkSession(p) || (saved === 'network' && n) ? 'network' : 'work');
      // Signed in even when offline: the cached workspace and outbox are usable without a token.
      setStatus(p ? 'signed-in' : 'signed-out');
    });
  }, []);

  /**
   * The Sampledge account was signed out everywhere, got a new password, or is suspended: sign out here as
   * well and remove what this device kept, so the next person at this computer finds nothing
   * (docs/sampledge-account.md). Somebody who signed in meanwhile stays signed in.
   */
  const accountEnded = React.useCallback(
    async (ended: StoredSession, reason: SessionEndedReason) => {
      await leaveCallsInTab().catch(() => undefined);
      const network = await loadSession('network');
      const gone = [ended, ...(network ? [network] : [])];
      const now = await loadSession('current');
      // Nothing is awaited between this check and the sign-out, so a new sign-in is never undone.
      if (!now || now.refreshToken === ended.refreshToken) {
        access.current.clear();
        slots.current.clear();
        rememberEnded(reason);
        channel.current?.postMessage({ type: 'logout' } satisfies AuthBroadcast);
        setPrimary(null);
        setLinked(null);
        setExpired(false);
        setClosed(null);
        setStatus('signed-out');
      }
      for (const s of gone) await clearEndedSession(s, scope);
      const signedIn = async () =>
        (await Promise.all([loadSession('current'), loadSession('network')])).filter((s) => !!s);
      await Promise.all([forgetAvatarPictures(), forgetDevice(gone, signedIn)]);
    },
    [scope, loadSession],
  );

  /**
   * Keeps a session's tokens. Only a fresh sign-in (`signIn`) decides which space shows; a token
   * refresh never does, so the app stays in Work or Network until the person switches.
   */
  const adopt = React.useCallback(
    async (s: Session, slot: SessionSlot = 'current', signIn = false) => {
      // Somebody else signs in where an account was ended meanwhile: its copy goes first.
      const before = slot === 'current' && scope !== 'console' ? await loadSession(slot) : null;
      if (before && before.user.userId !== s.user.userId) {
        const reason = await apiRequest('POST', '/v1/auth/refresh', {
          body: { refreshToken: before.refreshToken },
        }).then(
          () => null,
          (e) => (e instanceof ApiFailure ? sessionEndedReason(e.error.details) : null),
        );
        if (reason) {
          await accountEnded(before, reason);
          takeEndedMessage();
        }
      }
      access.current.set(slot, {
        token: s.accessToken,
        expiresAt: Date.now() + s.accessTokenExpiresIn * 1000,
      });
      const stored = await saveSession(s, slot);
      slots.current.set(slot, stored);
      channel.current?.postMessage({
        type: 'session',
        slot,
        token: s.accessToken,
        expiresAt: Date.now() + s.accessTokenExpiresIn * 1000,
        stored,
      } satisfies AuthBroadcast);
      if (slot === 'current') {
        setPrimary(stored);
        if (signIn) {
          // Back to the space last chosen on this device (when its session is still here).
          let saved: string | null = null;
          try {
            saved = localStorage.getItem(LS_SPACE);
          } catch {
            /* ignore */
          }
          setSpaceState(
            isNetworkSession(stored) || (saved === 'network' && slots.current.has('network'))
              ? 'network'
              : 'work',
          );
        }
      } else setLinked(stored);
      setExpired(false);
      if (slot === 'current') setClosed(null);
      setStatus('signed-in');
    },
    [scope, loadSession, saveSession, accountEnded],
  );

  /** Forget a slot whose session the server no longer accepts. */
  const sessionEnded = React.useCallback(
    async (slot: SessionSlot) => {
      access.current.delete(slot);
      const work = slots.current.get('current');
      if (slot === 'network' && work && !isNetworkSession(work)) {
        // The network session alone was turned down (signed out on another device, or the
        // link was revoked). Open it again from the work session, which proves who you are;
        // only when the organization no longer allows the network do we go back to Work.
        try {
          const token = await tokenForRef.current('current');
          if (!token) throw new Error('signed out');
          const s = await apiRequest<Session>('POST', '/v1/network/link', {
            token,
            body: { device: deviceInfo() },
          });
          await adopt(s, 'network');
          return s.accessToken;
        } catch (e) {
          // Offline or server trouble: keep the space and try again later.
          if (e instanceof ApiFailure ? e.transient : e instanceof TypeError) throw e;
        }
        slots.current.delete('network');
        setLinked(null);
        await clearSession('network');
        setSpaceState('work');
        return null;
      }
      setExpired(true);
      return null;
    },
    [adopt],
  );

  /**
   * One refresh at a time across every tab of this browser (Web Locks), always with the newest
   * refresh token in storage: another tab may have rotated it already. Tabs share the result.
   */
  const refreshSlot = React.useCallback(
    async (slot: SessionSlot): Promise<string | null> =>
      withLock(
        ownName(
          scope === 'app' ? `sampconnect-refresh-${slot}` : `sampconnect-${scope}-refresh-${slot}`,
        ),
        async () => {
          // Another tab refreshed while we waited for the lock: its token reached us by broadcast.
          const fresh = access.current.get(slot);
          if (fresh && fresh.expiresAt - Date.now() > REFRESH_MARGIN_MS) return fresh.token;
          for (let attempt = 0; ; attempt++) {
            const stored = (await loadSession(slot)) ?? slots.current.get(slot) ?? null;
            if (!stored) return null;
            slots.current.set(slot, stored);
            try {
              const next = await apiRequest<Session>('POST', '/v1/auth/refresh', {
                body: { refreshToken: stored.refreshToken },
              });
              // Signed out while this was on its way: stay signed out.
              if (!slots.current.has(slot)) return null;
              await adopt(next, slot);
              return next.accessToken;
            } catch (e) {
              if (!(e instanceof ApiFailure) || !e.isAuth) throw e; // offline or server trouble: later
              // Rejected: if storage moved on meanwhile (another tab, a new sign-in), try that once.
              const reason = scope === 'console' ? null : sessionEndedReason(e.error.details);
              if (reason && slot === 'current') await accountEnded(stored, reason);
              const now = await loadSession(slot);
              if (attempt === 0 && now && now.refreshToken !== stored.refreshToken) continue;
              if (reason && slot === 'current') return null;
              if (slot === 'current' && scope !== 'console' && closedOrganization(e.error.details))
                setClosed(e.message);
              return await sessionEnded(slot);
            }
          }
        },
      ),
    [adopt, sessionEnded, accountEnded, scope, loadSession],
  );

  const tokenFor = React.useCallback(
    async (slot: SessionSlot): Promise<string | null> => {
      const a = access.current.get(slot);
      if (a && a.expiresAt - Date.now() > REFRESH_MARGIN_MS) return a.token;
      if (!slots.current.get(slot)) return null;
      if (!refreshing.current.has(slot)) {
        refreshing.current.set(
          slot,
          refreshSlot(slot).finally(() => refreshing.current.delete(slot)),
        );
      }
      return refreshing.current.get(slot)!;
    },
    [refreshSlot],
  );
  tokenForRef.current = tokenFor;

  // Other tabs: share fresh tokens, sign-ins and sign-outs so every tab stays in step.
  React.useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(AUTH_CHANNEL);
    channel.current = ch;
    ch.onmessage = (ev: MessageEvent<AuthBroadcast>) => {
      const m = ev.data;
      if (m.type === 'session') {
        access.current.set(m.slot, { token: m.token, expiresAt: m.expiresAt });
        slots.current.set(m.slot, m.stored);
        if (m.slot === 'current') setPrimary(m.stored);
        else setLinked(m.stored);
        setExpired(false);
        if (m.slot === 'current') setClosed(null);
        setStatus('signed-in');
      } else if (m.type === 'logout') {
        clearAllDrafts();
        access.current.clear();
        slots.current.clear();
        setPrimary(null);
        setLinked(null);
        setStatus('signed-out');
      }
    };
    return () => {
      ch.close();
      channel.current = null;
    };
  }, []);

  // Switched off in the Master Console: whichever request hears it first closes the workspace.
  React.useEffect(() => {
    if (scope === 'console') return;
    const on = (e: Event) => setClosed((e as CustomEvent<string>).detail);
    window.addEventListener(CLOSED_EVENT, on);
    return () => window.removeEventListener(CLOSED_EVENT, on);
  }, [scope]);

  // Renew quietly before the access token runs out, and when the app comes back to the screen
  // or back online, so nobody meets an expired session in the middle of their work.
  React.useEffect(() => {
    if (status !== 'signed-in' || expired) return;
    const renew = () => {
      for (const slot of slots.current.keys())
        void tokenFor(slot).catch(() => {
          /* offline or server trouble: retried on the next tick */
        });
    };
    const tick = setInterval(renew, 30_000);
    const onVisible = () => document.visibilityState === 'visible' && renew();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', renew);
    window.addEventListener('focus', renew);
    renew();
    return () => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', renew);
      window.removeEventListener('focus', renew);
    };
  }, [status, expired, tokenFor]);

  const activeSlot: SessionSlot =
    space === 'network' && linked && !isNetworkSession(primary) ? 'network' : 'current';
  const activeSlotRef = React.useRef(activeSlot);
  activeSlotRef.current = activeSlot;
  const getAccessToken = React.useCallback(() => tokenFor(activeSlotRef.current), [tokenFor]);
  const renewAccessToken = React.useCallback(() => {
    access.current.delete(activeSlotRef.current);
    return tokenFor(activeSlotRef.current);
  }, [tokenFor]);
  const renewFor = React.useCallback(
    (slot: SessionSlot) => {
      access.current.delete(slot);
      return tokenFor(slot);
    },
    [tokenFor],
  );

  /**
   * Opens the network slot once. The page asks from several places as it starts (the side
   * switch, the dual-account check, a social section in the address bar); without sharing the
   * call each of them created its own network session on the server.
   */
  const networkLinking = React.useRef<Promise<boolean> | null>(null);
  const openNetworkSlot = React.useCallback((): Promise<boolean> => {
    // The workplace view never opens the personal Network (the server refuses it too).
    if (scope === 'workplace') return Promise.resolve(false);
    if (slots.current.has('network')) return Promise.resolve(true);
    networkLinking.current ??= (async () => {
      try {
        const token = await tokenFor('current');
        if (!token) return false;
        const s = await apiRequest<Session>('POST', '/v1/network/link', {
          token,
          body: { device: deviceInfo() },
        });
        await adopt(s, 'network');
        return true;
      } finally {
        networkLinking.current = null;
      }
    })();
    return networkLinking.current;
  }, [adopt, tokenFor, scope]);

  const enterNetwork = React.useCallback(async () => {
    if (isNetworkSession(slots.current.get('current'))) return setSpace('network');
    if (!(await openNetworkSlot())) throw new Error('Sign in again to open SampConnect Network');
    setSpace('network');
  }, [openNetworkSlot, setSpace]);

  const linkNetwork = React.useCallback(async () => {
    if (isNetworkSession(slots.current.get('current'))) return;
    await openNetworkSlot();
  }, [openNetworkSlot]);

  const claimPersonalNetwork = React.useCallback(
    async (email: string, password: string) => {
      if (isNetworkSession(slots.current.get('current'))) return;
      const token = await tokenFor('current');
      if (!token) throw new Error('Sign in again to link your personal account');
      const s = await apiRequest<Session>('POST', '/v1/network/link/existing', {
        token,
        body: { email, password, device: deviceInfo() },
      });
      await adopt(s, 'network');
    },
    [adopt, tokenFor],
  );

  const enterWork = React.useCallback(() => {
    if (!isNetworkSession(slots.current.get('current'))) setSpace('work');
  }, [setSpace]);

  const login = React.useCallback(
    async (input: Omit<LoginRequest, 'device'>) => {
      const r = await apiRequest<LoginResponse>('POST', '/v1/auth/login', {
        body: { ...input, device: deviceInfo() },
      });
      if (isMfaChallenge(r)) return r;
      await adopt(r, 'current', true);
      return null;
    },
    [adopt],
  );

  const verifyMfa = React.useCallback(
    async (challengeId: string, code: string) => {
      const s = await apiRequest<Session>('POST', '/v1/auth/mfa/verify', {
        body: { challengeId, code },
      });
      await adopt(s, 'current', true);
    },
    [adopt],
  );

  const completeSso = React.useCallback(
    async (code: string) => {
      const s = await apiRequest<Session>('POST', '/v1/auth/sso/exchange', { body: { code } });
      await adopt(s, 'current', true);
    },
    [adopt],
  );

  const completeLaunch = React.useCallback(
    async (code: string) => {
      const s = await apiRequest<Session>('POST', '/v1/auth/launch/exchange', {
        body: { code, device: deviceInfo() },
      });
      await adopt(s, 'current', true);
    },
    [adopt],
  );

  const adoptSession = React.useCallback((s: Session) => adopt(s), [adopt]);

  const register = React.useCallback(
    async (input: Omit<RegisterTenantRequest, 'device'>) => {
      const s = await apiRequest<Session>('POST', '/v1/auth/register', {
        body: { ...input, device: deviceInfo() },
      });
      await adopt(s, 'current', true);
    },
    [adopt],
  );

  const signupPersonal = React.useCallback(
    async (input: Omit<NetworkSignupRequest, 'device'>) => {
      const s = await apiRequest<Session>('POST', '/v1/network/public/signup', {
        body: { ...input, device: deviceInfo() },
      });
      await adopt(s, 'current', true);
    },
    [adopt],
  );

  const logout = React.useCallback(async () => {
    // Hang up first, while the session can still tell the server.
    await leaveCallsInTab();
    // Signed in with a Sampledge account: that session ends too (docs/sampledge-account.md).
    const away = await sampledgeLogoutUrl(
      (['current', 'network'] as const).map((s) => access.current.get(s)?.token),
    );
    for (const slot of ['network', 'current'] as const) {
      const token = access.current.get(slot)?.token;
      if (token) await apiRequest('POST', '/v1/auth/logout', { token }).catch(() => undefined);
    }
    access.current.clear();
    slots.current.clear();
    clearAllDrafts();
    await forgetAvatarPictures();
    await clearSession();
    channel.current?.postMessage({ type: 'logout' } satisfies AuthBroadcast);
    setPrimary(null);
    setLinked(null);
    setExpired(false);
    setClosed(null);
    setStatus('signed-out');
    if (away) {
      window.location.assign(away);
      // The page is leaving: nothing after a sign-out may send it somewhere else.
      await new Promise((r) => setTimeout(r, 10_000));
      return;
    }
    await endSocialProviderSession();
  }, []);

  const renameOrganization = React.useCallback(
    (tenantId: string, name: string) => {
      for (const slot of ['current', 'network'] as const) {
        const cur = slots.current.get(slot);
        if (!cur || cur.tenant.tenantId !== tenantId || cur.tenant.name === name) continue;
        const next = { ...cur, tenant: { ...cur.tenant, name } };
        slots.current.set(slot, next);
        if (slot === 'current') setPrimary(next);
        else setLinked(next);
        void renameStoredTenant(slot, tenantId, name, scope);
      }
    },
    [scope],
  );

  const session = activeSlot === 'network' ? linked : primary;
  const personal = isNetworkSession(primary);
  const otherSlot: SessionSlot | null =
    status !== 'signed-in' || personal || scope !== 'app' || !primary
      ? null
      : activeSlot === 'network'
        ? 'current'
        : linked
          ? 'network'
          : null;
  const value = React.useMemo(
    () => ({
      status,
      session,
      primary,
      linked,
      space: (personal ? 'network' : activeSlot === 'network' ? 'network' : 'work') as Space,
      personal,
      getAccessToken,
      renewAccessToken,
      renewFor,
      tokenFor,
      otherSlot,
      enterNetwork,
      enterWork,
      linkNetwork,
      claimPersonalNetwork,
      login,
      verifyMfa,
      completeSso,
      completeLaunch,
      adoptSession,
      register,
      signupPersonal,
      logout,
      expired,
      closed,
      scope,
      renameOrganization,
    }),
    [
      renameOrganization,
      status,
      session,
      primary,
      linked,
      renewFor,
      personal,
      activeSlot,
      getAccessToken,
      renewAccessToken,
      tokenFor,
      otherSlot,
      enterNetwork,
      enterWork,
      linkNetwork,
      claimPersonalNetwork,
      login,
      verifyMfa,
      completeSso,
      completeLaunch,
      adoptSession,
      register,
      signupPersonal,
      logout,
      expired,
      closed,
      scope,
    ],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * The console's read-only preview of one person's app (docs/console-control.md → Preview). The
 * token lives in this page only: a reload ends it, and it never touches a sign-in kept in this
 * browser. Everything that would sign in, switch or renew is off.
 */
export function PreviewAuthProvider({
  preview: p,
  onEnd,
  children,
}: {
  preview: PreviewSession;
  onEnd: () => Promise<void>;
  children: React.ReactNode;
}) {
  const value = React.useMemo<AuthContextValue>(() => {
    const session: StoredSession = {
      id: 'current',
      refreshToken: '',
      user: p.user,
      tenant: p.tenant,
      workspaceId: p.workspaceId,
    };
    const token = async () => p.accessToken;
    const no = async (): Promise<never> => {
      throw new Error('This is a preview: you can look, but not change anything.');
    };
    return {
      status: 'signed-in',
      session,
      primary: session,
      linked: null,
      space: 'work',
      personal: false,
      getAccessToken: token,
      renewAccessToken: token,
      renewFor: token,
      tokenFor: token,
      otherSlot: null,
      enterNetwork: no,
      enterWork: () => undefined,
      linkNetwork: no,
      claimPersonalNetwork: no,
      login: no,
      verifyMfa: no,
      completeSso: no,
      completeLaunch: no,
      adoptSession: no,
      register: no,
      signupPersonal: no,
      logout: onEnd,
      expired: false,
      closed: null,
      scope: 'preview',
      renameOrganization: () => undefined,
    };
  }, [p, onEnd]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * One app, two accounts (docs/unified-app.md). Someone whose work account is linked to
 * SampConnect Network has both loaded side by side: the organization (colleagues, work
 * modules) and the network (people outside the company). There is no Work/Network switch; what
 * you open decides which account shows it, and both feed one inbox, one bell and one call log.
 *
 * `AccountScope` gives everything below it the view of one account: `useAuth()` returns that
 * account's session and tokens, and `useAccountView()` says whether it is on screen.
 * `enterNetwork()` / `enterWork()` bring an account to the screen (linking the network on first
 * use), as before, but without any visible switch.
 */
export interface AccountView {
  /** This account is the one on screen. */
  visible: boolean;
  /** Both accounts are loaded (work account linked to SampConnect Network). */
  dual: boolean;
  /** Which account this subtree belongs to. */
  space: Space;
  /** The account's label for badges: the organization's name, or "External". */
  label: string;
}

const AccountViewContext = React.createContext<AccountView>({
  visible: true,
  dual: false,
  space: 'work',
  label: '',
});

export const useAccountView = () => React.useContext(AccountViewContext);

export function AccountScope({ slot, children }: { slot: SessionSlot; children: React.ReactNode }) {
  const outer = useAuth();
  const own = slot === 'network' ? outer.linked : outer.primary;
  const space: Space = slot === 'network' || outer.personal ? 'network' : 'work';
  const dual = !outer.personal && !!outer.linked;
  const visible = !dual || outer.space === space;
  const { tokenFor, renewFor } = outer;
  const getAccessToken = React.useCallback(() => tokenFor(slot), [tokenFor, slot]);
  const renewAccessToken = React.useCallback(() => renewFor(slot), [renewFor, slot]);
  const otherSlot: SessionSlot | null = dual ? (slot === 'network' ? 'current' : 'network') : null;
  const value = React.useMemo<AuthContextValue>(
    () => ({
      ...outer,
      session: own,
      space,
      getAccessToken,
      renewAccessToken,
      otherSlot,
    }),
    [outer, own, space, getAccessToken, renewAccessToken, otherSlot],
  );
  const view = React.useMemo<AccountView>(
    () => ({
      visible,
      dual,
      space,
      label: space === 'network' ? 'External' : (outer.primary?.tenant.name ?? 'Work'),
    }),
    [visible, dual, space, outer.primary?.tenant.name],
  );
  return (
    <AuthContext.Provider value={value}>
      <AccountViewContext.Provider value={view}>{children}</AccountViewContext.Provider>
    </AuthContext.Provider>
  );
}

/** Where the browser goes to start single sign-on for a workspace. */
export function ssoStartUrl(slug: string) {
  const d = deviceInfo();
  const q = new URLSearchParams({
    returnTo: `${window.location.origin}/login`,
    deviceId: d.deviceId,
    deviceName: d.name,
    platform: d.platform,
  });
  return `${API_URL}/v1/auth/sso/${encodeURIComponent(slug)}/start?${q}`;
}
