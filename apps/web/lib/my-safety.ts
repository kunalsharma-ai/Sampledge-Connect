'use client';
import * as React from 'react';
import type {
  MySafety,
  SafetyNoticeActionRequest,
  SafetyNoticeResult,
  SafetyPrivacy,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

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
  React.useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );

/** Keeps the copy fresh. Mounted once, with the workspace. */
export function useMySafetySync() {
  const { getAccessToken, session } = useAuth();
  const userId = session?.user.userId;
  const load = React.useCallback(
    () =>
      void getAccessToken()
        .then((token) => apiRequest<MySafety>('GET', '/v1/safety/mine', { token }))
        .then(set, () => undefined), // offline: what is shown stays until the next change
    [getAccessToken],
  );
  React.useEffect(() => {
    set(null);
    if (userId) load();
  }, [userId, load]);
  useEngineChange(['safety'], (e) => {
    if (
      e.type === 'reconnected' ||
      (e.type === 'safety' && (e.kind === 'notice' || e.kind === 'privacy'))
    )
      load();
  });
}

export function useMySafetyActions() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const p = (id: string) => encodeURIComponent(id);
    return {
      async act(id: string, body: SafetyNoticeActionRequest) {
        const r = await req<SafetyNoticeResult>('POST', `/v1/safety/notices/${p(id)}`, body);
        change((s) => ({
          ...s,
          notices: s.notices.map((n) => (n.id === id ? r.notice : n)),
        }));
        return r;
      },
      async setBlocked(userId: string, block: boolean) {
        await req<void>(block ? 'PUT' : 'DELETE', `/v1/safety/blocks/${p(userId)}`);
        if (!block)
          change((s) => ({ ...s, blocked: s.blocked.filter((b) => !b.ids.includes(userId)) }));
      },
      async savePrivacy(patch: Partial<SafetyPrivacy>) {
        const before = state?.privacy;
        change((s) => ({ ...s, privacy: { ...s.privacy, ...patch } }));
        try {
          const privacy = await req<SafetyPrivacy>('PUT', '/v1/safety/privacy', patch);
          change((s) => ({ ...s, privacy }));
        } catch (e) {
          if (before) change((s) => ({ ...s, privacy: before }));
          throw e;
        }
      },
    };
  }, [getAccessToken]);
}

/** Everyone you blocked, by either of their accounts. */
export function useMyBlockedIds(): Set<string> {
  const s = useMySafety();
  return React.useMemo(() => new Set(s?.blocked.flatMap((b) => b.ids)), [s]);
}
