'use client';
import * as React from 'react';
import type { MyRichProfile, RichProfile, UpdateRichProfile } from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';

/**
 * Rich profiles on the web. Each profile is cached in memory and in localStorage (so it opens
 * instantly and offline), then refreshed from the server; it refetches when the server says
 * that person changed (`directory:updated`, sent to every device of everyone who can see it)
 * and after a reconnect.
 */
const memory = new Map<string, RichProfile>();
const cacheKey = (tenantId: string, viewer: string, id: string) =>
  `sampconnect.profile:${tenantId}:${viewer}:${id}`;

function readCache<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export function useRichProfile<T extends RichProfile = RichProfile>(userId: string | null) {
  const { session, getAccessToken } = useAuth();
  const { engine } = useEngine();
  const tenantId = session!.tenant.tenantId;
  const viewer = session!.user.userId;
  const self = userId === viewer;
  const path = !userId ? null : self ? '/v1/me/profile/full' : `/v1/profiles/${userId}`;
  const key = userId ? cacheKey(tenantId, viewer, self ? 'me' : userId) : null;
  const [data, setData] = React.useState<T | null>(() =>
    key ? ((memory.get(key) as T | undefined) ?? readCache<T>(key)) : null,
  );
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!path || !key) return;
    try {
      const v = await apiRequest<T>('GET', path, { token: await getAccessToken() });
      memory.set(key, v);
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {
        /* storage full: memory cache still works */
      }
      setData(v);
      setError(null);
    } catch (e) {
      // Gone (left, suspended, or they blocked you): forget the cached copy too.
      if (e instanceof ApiFailure && e.status === 404) {
        memory.delete(key);
        try {
          localStorage.removeItem(key);
        } catch {
          /* ignore */
        }
        setData(null);
        setError('This profile isn’t available.');
        return;
      }
      setError((e as Error).message);
    }
  }, [path, key, getAccessToken]);

  React.useEffect(() => {
    setData(key ? ((memory.get(key) as T | undefined) ?? readCache<T>(key)) : null);
    setError(null);
    void load();
  }, [key, load]);

  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (e.type === 'reconnected' || (e.type === 'directory' && e.userId === userId))
          void load();
      }),
    [engine, load, userId],
  );

  const put = React.useCallback(
    (v: T) => {
      if (!key) return;
      memory.set(key, v);
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {
        /* ignore */
      }
      setData(v);
    },
    [key],
  );

  return { data, error, reload: load, put };
}

/** Your own profile with save helpers. Each save returns the server's copy. */
export function useMyProfile() {
  const { session, getAccessToken } = useAuth();
  const { refreshDirectory } = useEngine();
  const q = useRichProfile<MyRichProfile>(session!.user.userId);
  const run = React.useCallback(
    async (method: string, path: string, body?: unknown) => {
      const v = await apiRequest<MyRichProfile>(method, path, {
        token: await getAccessToken(),
        body,
      });
      q.put(v);
      void refreshDirectory();
      return v;
    },
    [getAccessToken, q, refreshDirectory],
  );
  return {
    ...q,
    update: (body: UpdateRichProfile) => run('PATCH', '/v1/me/profile/full', body),
    setBanner: (image: string) => run('PUT', '/v1/me/banner', { image }),
    removeBanner: () => run('DELETE', '/v1/me/banner'),
    changeEmail: (email: string, currentPassword: string) =>
      run('PUT', '/v1/me/email', { email, currentPassword }),
    setAvatar: async (image: string) => {
      await apiRequest('PUT', '/v1/me/avatar', { token: await getAccessToken(), body: { image } });
      return q.reload();
    },
    removeAvatar: async () => {
      await apiRequest('DELETE', '/v1/me/avatar', { token: await getAccessToken() });
      return q.reload();
    },
  };
}

/** "14 March" or "14 March 1994". */
export function birthdayText(b: { day: number; month: number; year: number | null }) {
  const d = new Date(Date.UTC(b.year ?? 2000, b.month - 1, b.day));
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    ...(b.year ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}
