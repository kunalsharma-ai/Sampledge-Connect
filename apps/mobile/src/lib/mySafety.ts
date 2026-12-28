import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type {
  MySafety,
  SafetyNoticeActionRequest,
  SafetyNoticeResult,
  SafetyPrivacy,
} from '@sampledge/contracts';
import { useWorkspace } from '../state/AppProvider';

/**
 * My Safety & Privacy (docs/safety.md): what was hidden from you, who you blocked, your reports
 * and who can reach you. One copy for the whole app, renewed whenever any device changes it.
 */
let state: MySafety | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const set = (s: MySafety | null) => {
  state = s;
  listeners.forEach((l) => l());
};
const change = (fn: (s: MySafety) => MySafety) => state && set(fn(state));

export const useMySafety = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );

/** Keeps the copy fresh. Mounted once, with the signed-in app. */
export function useMySafetySync() {
  const { engine } = useWorkspace();
  useEffect(() => {
    let on = true;
    let up = true;
    // Offline: what is shown stays until the next change.
    const load = () =>
      void engine.safety<MySafety>('GET', '/v1/safety/mine').then(
        (s) => on && set(s),
        () => undefined,
      );
    set(null);
    load();
    const off = [
      engine.events.on('safety', (e) => (e.kind === 'notice' || e.kind === 'privacy') && load()),
      engine.events.on('state', (s) => {
        if (s.networkUp && !up) load();
        up = s.networkUp;
      }),
    ];
    return () => {
      on = false;
      off.forEach((f) => f());
    };
  }, [engine]);
}

export function useMySafetyActions() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const p = (id: string) => encodeURIComponent(id);
    return {
      async act(id: string, body: SafetyNoticeActionRequest) {
        const r = await engine.safety<SafetyNoticeResult>(
          'POST',
          `/v1/safety/notices/${p(id)}`,
          body,
        );
        change((s) => ({ ...s, notices: s.notices.map((n) => (n.id === id ? r.notice : n)) }));
        return r;
      },
      async setBlocked(userId: string, block: boolean) {
        await engine.safety<void>(block ? 'PUT' : 'DELETE', `/v1/safety/blocks/${p(userId)}`);
        if (!block)
          change((s) => ({ ...s, blocked: s.blocked.filter((b) => !b.ids.includes(userId)) }));
      },
      async savePrivacy(patch: Partial<SafetyPrivacy>) {
        const before = state?.privacy;
        change((s) => ({ ...s, privacy: { ...s.privacy, ...patch } }));
        try {
          const privacy = await engine.safety<SafetyPrivacy>('PUT', '/v1/safety/privacy', patch);
          change((s) => ({ ...s, privacy }));
        } catch (e) {
          if (before) change((s) => ({ ...s, privacy: before }));
          throw e;
        }
      },
    };
  }, [engine]);
}

/** Everyone you blocked, by either of their accounts. */
export function useMyBlockedIds(): ReadonlySet<string> {
  const s = useMySafety();
  return useMemo(() => new Set(s?.blocked.flatMap((b) => b.ids)), [s]);
}
