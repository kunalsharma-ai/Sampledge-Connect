'use client';
import * as React from 'react';
import { useAgain } from '@/lib/again';
import { SAM_TERMS_VERSION, type ConnectSection, type MyConnect } from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
export { isConnect } from './connect-mode';

/**
 * SampConnect as MADP's panels show it to their members (docs/panel-network.md → The
 * screen), on the same address as everybody else's. The launch address says so (`connect=1`). What is
 * open for the person comes from the server, which checks every request again.
 */
const PARENT_KEY = 'sampconnect.connect-parent';
/** Remembers the dashboard around this frame, so only that page is told anything. */
export function rememberDashboard() {
  if (window.parent === window) return;
  const list = (window.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  let origin = list?.[0] ?? '';
  if (!origin && document.referrer)
    try {
      origin = new URL(document.referrer).origin;
    } catch {
      /* no address: nothing is told */
    }
  if (/^https?:\/\/[^/]+$/.test(origin) && origin !== window.location.origin)
    try {
      sessionStorage.setItem(PARENT_KEY, origin);
    } catch {
      /* storage blocked */
    }
}

/** A number or a word for the dashboard around this frame; never a name or a message. */
export function tellDashboard(
  message:
    | { type: 'connect:unread'; count: number }
    | { type: 'connect:expired' }
    /** Something is on the screen, so the dashboard's opening animation can end. */
    | { type: 'connect:ready' }
    /** This browser's notifications belong to the dashboard's address: it is asked, and answers with the state. */
    | { type: 'connect:notify'; ask: 'state' | 'on' | 'off' }
    /** The button for full screen is in this app's header; the dashboard does it and says how it stands. */
    | { type: 'connect:size'; ask: 'state' | 'toggle' | 'gone' }
    /** New surveys and profiles of the dashboard (lib/panel-news.ts): asked for, read, or opened there. */
    | { type: 'connect:panel'; ask: 'state' | 'read' }
    | { type: 'connect:panel'; ask: 'open'; kind: 'survey' | 'profile' },
): boolean {
  if (window.parent === window) return false;
  try {
    const origin = sessionStorage.getItem(PARENT_KEY);
    if (!origin) return false;
    window.parent.postMessage(message, origin);
    return true;
  } catch {
    return false;
  }
}

/** What the dashboard around this frame says, and only that page. */
export function hearDashboard(on: (message: { type: string } & Record<string, unknown>) => void) {
  const listen = (e: MessageEvent) => {
    let from: string | null = null;
    try {
      from = sessionStorage.getItem(PARENT_KEY);
    } catch {
      /* storage blocked */
    }
    if (!from || e.origin !== from || e.source !== window.parent) return;
    const m = e.data as { type?: unknown } | null;
    if (m && typeof m === 'object' && typeof m.type === 'string' && m.type.startsWith('connect:'))
      on(m as { type: string } & Record<string, unknown>);
  };
  window.addEventListener('message', listen);
  return () => window.removeEventListener('message', listen);
}

export type DashboardAlerts = 'none' | 'off' | 'on' | 'blocked' | 'busy';
/** Notifications of this browser while the dashboard is closed. `none`: not possible here. */
export function useDashboardAlerts() {
  const [state, setState] = React.useState<DashboardAlerts>('none');
  React.useEffect(() => {
    const stop = hearDashboard((m) => {
      if (m.type === 'connect:notify' && ['none', 'off', 'on', 'blocked'].includes(String(m.state)))
        setState(m.state as DashboardAlerts);
    });
    tellDashboard({ type: 'connect:notify', ask: 'state' });
    return stop;
  }, []);
  const ask = (on: boolean) => {
    setState('busy');
    tellDashboard({ type: 'connect:notify', ask: on ? 'on' : 'off' });
  };
  return { state, ask };
}

/** Whether the dashboard shows SampConnect in full screen; null where there is no dashboard that can. */
export function useDashboardSize() {
  const [wide, setWide] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    const stop = hearDashboard((m) => {
      if (m.type === 'connect:size') setWide(typeof m.wide === 'boolean' ? m.wide : null);
    });
    tellDashboard({ type: 'connect:size', ask: 'state' });
    return () => {
      stop();
      // A screen without this header (the terms, a closed account): the dashboard shows its own button.
      tellDashboard({ type: 'connect:size', ask: 'gone' });
    };
  }, []);
  return { wide, toggle: () => tellDashboard({ type: 'connect:size', ask: 'toggle' }) };
}

/** The way a notification leads to its chat or request (PanelNewsAlert.open). */
export const isOpenLink = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 600 && /^\/app\?[\w=&%.:-]*$/.test(v);

interface ConnectValue extends MyConnect {
  has(section: ConnectSection): boolean;
  join(): Promise<void>;
  /** Deactivate: hidden and out of reach until they come back. */
  leave(): Promise<void>;
  /** The terms this app shows, after the person ticked the box; `join` when the button said so. */
  acceptTerms(join: boolean): Promise<void>;
  /** Deletes the SampConnect account for good; `confirm` is the word the person typed. */
  deleteAccount(confirm: string): Promise<void>;
}
const Ctx = React.createContext<ConnectValue | null>(null);

/** What is open for this person, or null in every other SampConnect. */
export const useConnect = () => React.useContext(Ctx);

/** Deleting ends the session too, so this outlives it until the page is opened again. */
let deletedHere = false;
export const accountDeleted = () => deletedHere;

type ConnectProblem = 'expired' | 'closed' | 'offline' | 'deleted';
/** Loads what is open and keeps it current, so a switch in MADP shows without a reload. */
export function useMyConnect(): {
  value: ConnectValue | null;
  error: ConnectProblem | null;
  reload: () => void;
} {
  const { getAccessToken } = useAuth();
  const [me, setMe] = React.useState<MyConnect | null>(null);
  const [error, setError] = React.useState<ConnectProblem | null>(null);
  const ask = React.useCallback(
    async (method: 'GET' | 'POST', path: string, body?: unknown) => {
      const token = await getAccessToken().catch(() => null);
      const v = await apiRequest<MyConnect>(method, `/v1/panel-network/me${path}`, {
        token,
        body,
      });
      // The same answer keeps the same object: nothing below draws again.
      setMe((old) => (JSON.stringify(old) === JSON.stringify(v) ? old : v));
      setError(null);
    },
    [getAccessToken],
  );
  const reload = React.useCallback(() => {
    void ask('GET', '').catch((e: unknown) => {
      const status = e instanceof ApiFailure ? e.status : 0;
      setError((old) =>
        old === 'deleted'
          ? old
          : status === 401
            ? 'expired'
            : status === 403 || status === 404
              ? 'closed'
              : 'offline',
      );
    });
  }, [ask]);
  React.useEffect(() => {
    reload();
    const id = setInterval(() => document.visibilityState === 'visible' && reload(), 60_000);
    window.addEventListener('focus', reload);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', reload);
    };
  }, [reload]);
  const value = React.useMemo<ConnectValue | null>(
    () =>
      me && {
        ...me,
        has: (s) => me.sections.includes(s),
        join: () => ask('POST', '/join'),
        leave: () => ask('POST', '/leave'),
        acceptTerms: (join) =>
          ask('POST', '/terms', { version: SAM_TERMS_VERSION, accepted: true, join }),
        deleteAccount: async (confirm) => {
          const token = await getAccessToken().catch(() => null);
          // Before the answer: the server closes this session first.
          deletedHere = true;
          await apiRequest('POST', '/v1/panel-network/me/delete', {
            token,
            body: { confirm },
          }).catch((e: unknown) => {
            deletedHere = false;
            throw e;
          });
          setError('deleted');
        },
      },
    [me, ask, getAccessToken],
  );
  // With an answer in hand, a lost network is shown by the app itself.
  return { value, error: me && error === 'offline' ? null : error, reload };
}

export const ConnectContext = Ctx;

/** One request of a Connect screen, with the person's session. */
export function useConnectApi() {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async <T,>(method: string, path: string, body?: unknown): Promise<T> =>
      apiRequest<T>(method, `/v1/connect/${path}`, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
}

/** Loads one thing for a screen: the data, whether it failed, and a way to ask again. */
export function useConnectData<T>(path: string) {
  const api = useConnectApi();
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      setData(await api<T>('GET', path));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, path]);
  const again = useAgain();
  React.useEffect(() => {
    if (!again(load)) setData(null);
    void load();
  }, [load, again]);
  return { data, setData, error, reload: load };
}

/** A list that grows page by page (`next` is the cursor of the following page). */
export function useConnectPages<T, P extends { items: T[]; next: string | null }>(path: string) {
  const api = useConnectApi();
  const [items, setItems] = React.useState<T[] | null>(null);
  const [first, setFirst] = React.useState<P | null>(null);
  const [next, setNext] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  // An answer for an older search must never replace a newer one.
  const run = React.useRef(0);
  const load = React.useCallback(
    async (cursor: string | null) => {
      const id = cursor ? run.current : ++run.current;
      setBusy(true);
      try {
        const sep = path.includes('?') ? '&' : '?';
        const p = await api<P>(
          'GET',
          cursor ? `${path}${sep}cursor=${encodeURIComponent(cursor)}` : path,
        );
        if (id !== run.current) return;
        if (!cursor) setFirst(p);
        setItems((old) => (cursor && old ? [...old, ...p.items] : p.items));
        setNext(p.next);
        setError(null);
      } catch (e) {
        if (id === run.current) setError((e as Error).message);
      } finally {
        if (id === run.current) setBusy(false);
      }
    },
    [api, path],
  );
  const again = useAgain();
  const long = React.useRef(false);
  long.current = !!items && !!first && items.length > first.items.length;
  React.useEffect(() => {
    if (again(load)) {
      // Back on a list read far down: it stays as long as it was.
      if (!long.current) void load(null);
      return;
    }
    setItems(null);
    setNext(null);
    void load(null);
  }, [load, again]);
  return {
    items,
    setItems,
    first,
    error,
    busy,
    more: next ? () => void load(next) : null,
    reload: React.useCallback(() => load(null), [load]),
  };
}
