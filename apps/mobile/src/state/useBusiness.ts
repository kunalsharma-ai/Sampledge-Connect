import type { BusinessChangedEvent, BusinessMe } from '@sampledge/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from './AppProvider';
import { useInNetwork } from './useNetwork';
import { getMenuSide, setMenuSide } from './menuSide';

const OFF: BusinessMe = { enabled: false, seat: false, modules: [], canManage: false };

/**
 * Whether this person has the Business side (docs/business.md), and which modules. Only people
 * the owner gave a seat to get anything but "off". Follows the console and the owner live.
 */
export function useBusinessMe(): BusinessMe & { loaded: boolean } {
  const { workspace, sessionState } = useApp();
  const network = useInNetwork();
  const engine = workspace?.engine;
  const [me, setMe] = useState<BusinessMe & { loaded: boolean }>({ ...OFF, loaded: false });
  const load = useCallback(() => {
    if (!engine || network || sessionState === 'demo') return setMe({ ...OFF, loaded: true });
    engine
      .businessLoad<BusinessMe>('/v1/business/me')
      .then((v) => setMe({ ...(v ?? OFF), loaded: true }))
      .catch((e: { status?: number; code?: string }) => {
        if (e?.code === 'FORBIDDEN' || e?.status === 403 || e?.status === 401)
          setMe({ ...OFF, loaded: true });
      });
  }, [engine, network, sessionState]);
  useEffect(load, [load]);
  useEffect(
    () =>
      engine
        ? engine.events.on('business', (e) => (!e || e.area === 'access') && load())
        : undefined,
    [engine, load],
  );
  useEffect(
    () => (engine ? engine.events.on('entitlements', () => load()) : undefined),
    [engine, load],
  );
  return me;
}

/** Mounted once: someone whose Business was taken away is moved back to Work. */
export function BusinessSideGuard() {
  const me = useBusinessMe();
  useEffect(() => {
    if (me.loaded && !me.seat && getMenuSide() === 'business') setMenuSide('work');
  }, [me.loaded, me.seat]);
  return null;
}

/**
 * One Business path: the cached copy at once (offline too), then the server's. Re-reads when
 * any device changes data in `areas`, and after a reconnect.
 */
export function useBusinessPath<T>(
  path: string | null,
  areas: BusinessChangedEvent['area'][],
): {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => void;
} {
  const { workspace } = useApp();
  const engine = workspace?.engine;
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const current = useRef(path);
  current.current = path;
  const key = areas.join(',');
  const reload = useCallback(() => {
    if (!engine || !path) return;
    engine
      .businessLoad<T>(path)
      .then((v) => {
        if (current.current !== path) return;
        if (v !== undefined) setData(v);
        setError(null);
      })
      .catch((e: { message?: string }) => {
        if (current.current === path) setError(e?.message ?? 'Couldn’t load. Try again.');
      })
      .finally(() => current.current === path && setLoading(false));
  }, [engine, path]);
  useEffect(() => {
    setData(undefined);
    setLoading(!!path);
    reload();
  }, [reload, path]);
  useEffect(
    () =>
      engine
        ? engine.events.on('business', (e) => (!e || key.split(',').includes(e.area)) && reload())
        : undefined,
    [engine, reload, key],
  );
  return { data, error, loading: loading && data === undefined, reload };
}

/** Sends a Business change (needs a connection); returns the server's answer. */
export function useBusinessAct() {
  const { workspace } = useApp();
  const engine = workspace?.engine;
  return useCallback(
    <T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) => {
      if (!engine) return Promise.reject(new Error('Not signed in.'));
      return engine.businessAct<T>(method, path, body);
    },
    [engine],
  );
}
