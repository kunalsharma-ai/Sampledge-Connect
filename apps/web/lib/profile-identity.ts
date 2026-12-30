'use client';
import * as React from 'react';
import {
  RELATIONSHIP_LABELS,
  countryByCode,
  type BasicChange,
  type BasicFieldId,
  type MyBasics,
  type MyProfileIdentity,
  type MyRichProfile,
  type RelationshipStatus,
  type SetBadge,
  type UpdateAttributes,
  type UpdateBasics,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';
import { useMyProfile } from './profile';

/** One of your own answers, up to date on every open screen of this device. */
function shared<T>(path: string) {
  let current: { me: string; data: T } | null = null;
  const listeners = new Set<() => void>();
  const subscribe = (f: () => void) => {
    listeners.add(f);
    return () => void listeners.delete(f);
  };
  return function useShared() {
    const { session, getAccessToken } = useAuth();
    const { engine } = useEngine();
    const { put: putProfile } = useMyProfile();
    const id = session!.user.userId;
    const me = `${session!.tenant.tenantId}:${id}`;
    const now = React.useSyncExternalStore(
      subscribe,
      () => current,
      () => null,
    );
    const [error, setError] = React.useState<string | null>(null);
    const put = React.useCallback(
      (data: T) => {
        current = { me, data };
        for (const f of listeners) f();
      },
      [me],
    );
    const load = React.useCallback(async () => {
      try {
        put(await apiRequest<T>('GET', path, { token: await getAccessToken() }));
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      }
    }, [getAccessToken, put]);
    React.useEffect(() => {
      void load();
      return engine.onChange((e) => {
        if (e.type === 'reconnected' || (e.type === 'directory' && e.userId === id)) void load();
      });
    }, [engine, load, id]);
    /** Saves, then reads the whole profile again: names, place and headline follow. */
    const save = React.useCallback(
      async (method: string, to: string, body?: unknown): Promise<MyRichProfile> => {
        put(await apiRequest<T>(method, to, { token: await getAccessToken(), body }));
        const p = await apiRequest<MyRichProfile>('GET', '/v1/me/profile/full', {
          token: await getAccessToken(),
        });
        putProfile(p);
        return p;
      },
      [getAccessToken, put, putProfile],
    );
    return { data: now?.me === me ? now.data : null, error, reload: load, save };
  };
}

const useBasicsStore = shared<MyBasics>('/v1/me/basics');
const useIdentityStore = shared<MyProfileIdentity>('/v1/me/profile/identity');

/** Your basic information: what your panel sent and what you wrote (docs/profiles.md). */
export function useMyBasics() {
  const s = useBasicsStore();
  const { getAccessToken } = useAuth();
  return {
    data: s.data,
    error: s.error,
    reload: s.reload,
    update: (body: UpdateBasics) => s.save('PATCH', '/v1/me/basics', body),
    history: async () =>
      (
        await apiRequest<{ changes: BasicChange[] }>('GET', '/v1/me/basics/history', {
          token: await getAccessToken(),
        })
      ).changes,
  };
}

/** Your attributes and status badge, and the lists MADP keeps. */
export function useMyIdentity() {
  const s = useIdentityStore();
  return {
    data: s.data,
    error: s.error,
    reload: s.reload,
    setAttributes: (body: UpdateAttributes) => s.save('PUT', '/v1/me/profile/attributes', body),
    setBadge: (body: SetBadge) => s.save('PUT', '/v1/me/profile/badge', body),
    dropBadge: () => s.save('DELETE', '/v1/me/profile/badge'),
    askVerification: (id: string, note: string) =>
      s.save('POST', `/v1/me/profile/attributes/${id}/verify`, { note }),
  };
}

/** A basic answer the way people read it. */
export function basicText(id: BasicFieldId, value: string): string {
  if (id === 'country') return countryByCode(value)?.name ?? value;
  if (id === 'maritalStatus') return RELATIONSHIP_LABELS[value as RelationshipStatus] ?? value;
  if (id === 'dateOfBirth')
    return new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  if (id === 'timeZone') return value.replaceAll('_', ' ');
  return value;
}
