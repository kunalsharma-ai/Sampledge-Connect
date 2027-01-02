'use client';
import * as React from 'react';
import {
  SYSTEM_REFETCH_SPREAD_MS,
  announcementPhase,
  closedBySwitch,
  maintenancePhase,
  type Announcement,
  type MaintenanceNotice,
  type MaintenancePhase,
  type SystemNotices,
  type SystemStatus,
} from '@sampledge/contracts';
import { ApiFailure, MAINTENANCE_EVENT, apiRequest } from './api';
import { setCopyProtection } from './copy-protection';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/** Asked this often while maintenance is on: the live connection may be away too. */
const WHILE_ON_MS = 60_000;

/** Re-renders often enough for things to start and end on time. */
function useNow(active: boolean): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

// Closed here: gone at once for both of the person's accounts (docs/unified-app.md).
let closed: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const close = (id: string) => {
  closed = new Set(closed).add(id);
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const useClosed = () =>
  React.useSyncExternalStore(
    subscribe,
    () => closed,
    () => closed,
  );

/** Maintenance and announcements for the account on screen (docs/maintenance.md). */
export function useSystemNotices() {
  const { tokenFor, getAccessToken, linked } = useAuth();
  const { engine } = useEngine();
  const [data, setData] = React.useState<SystemNotices | null>(null);
  const hidden = useClosed();

  const load = React.useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      const n = await apiRequest<SystemNotices>('GET', '/v1/system/notices', { token });
      setData(n);
      setCopyProtection(n.copyProtection !== false);
    } catch {
      /* offline: asked again on reconnecting */
    }
  }, [getAccessToken]);
  React.useEffect(() => {
    void load();
    const on = () => void load();
    window.addEventListener(MAINTENANCE_EVENT, on);
    return () => window.removeEventListener(MAINTENANCE_EVENT, on);
  }, [load]);

  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const soon = React.useCallback((fn: () => void) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(fn, Math.random() * SYSTEM_REFETCH_SPREAD_MS);
  }, []);
  React.useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEngineChange(['system'], (e) => {
    if (e.type === 'system' && e.maintenance !== undefined) {
      const { maintenance } = e;
      setData((d) => ({ exempt: false, announcements: [], ...d, maintenance }));
    }
    if (e.type === 'system' && e.copyProtection !== undefined) setCopyProtection(e.copyProtection);
    soon(() => void load());
  });

  const now = useNow(!!data?.maintenance || !!data?.announcements.length);
  const phase = maintenancePhase(data?.maintenance, now);
  React.useEffect(() => {
    if (phase !== 'on') return;
    const t = setInterval(() => void load(), WHILE_ON_MS);
    return () => clearInterval(t);
  }, [phase, load]);

  // Over: catch up and send what waited, not every device in the same second.
  const before = React.useRef<MaintenancePhase>('off');
  React.useEffect(() => {
    const was = before.current;
    before.current = phase;
    if (was !== 'on' || phase === 'on') return;
    const t = setTimeout(
      () => engine.wake({ awayMs: Infinity }),
      Math.random() * SYSTEM_REFETCH_SPREAD_MS,
    );
    return () => clearTimeout(t);
  }, [phase, engine]);

  const dismiss = (a: Announcement) => {
    close(a.id);
    // One person, both accounts. The server refuses the one it wasn't for; nothing to say then.
    for (const slot of linked ? (['current', 'network'] as const) : (['current'] as const))
      void tokenFor(slot)
        .then(
          (token) =>
            token && apiRequest('POST', `/v1/system/announcements/${a.id}/dismiss`, { token }),
        )
        .catch(() => undefined);
  };

  return {
    maintenance: data?.maintenance ?? null,
    phase,
    exempt: data?.exempt ?? false,
    announcements: (data?.announcements ?? [])
      .filter((a) => !hidden.has(a.id) && announcementPhase(a, now) === 'showing')
      // One at a time: those that can be closed first, or they would never be seen.
      .sort((a, b) => Number(b.dismissible) - Number(a.dismissible)),
    dismiss,
  };
}

/** Maintenance for pages without an account (sign-in, sign-up). */
export function useSystemStatus(): {
  maintenance: MaintenanceNotice;
  phase: MaintenancePhase;
} | null {
  const [m, setM] = React.useState<MaintenanceNotice | null>(null);
  React.useEffect(() => {
    let alive = true;
    const load = () =>
      apiRequest<SystemStatus>('GET', '/v1/system/status')
        .then((s) => alive && setM(s.maintenance))
        .catch((e) => {
          // Switched off as a whole: this answer carries the words for it.
          if (alive && e instanceof ApiFailure && closedBySwitch(e.error.details))
            setM({ startsAt: null, endsAt: null, autoEnd: false, message: e.message });
        });
    void load();
    const t = setInterval(() => void load(), WHILE_ON_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  const phase = maintenancePhase(m, useNow(!!m));
  return m && phase !== 'off' ? { maintenance: m, phase } : null;
}
