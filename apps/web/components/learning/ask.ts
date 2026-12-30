'use client';
import * as React from 'react';
import { LEARN_CHANGED } from './desk';
import { useMine } from './me';

/** `?a=1&b=…`: spaces as %20, since the phone app passes on nothing else. Empty values stay out. */
export const query = (q: Record<string, string | number | undefined>) => {
  const list = Object.entries(q).filter(([, v]) => v !== undefined && v !== '');
  return list.length ? `?${list.map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join('&')}` : '';
};

/**
 * One answer of the server for news and books; asked again when the console changed something. The
 * last answer stays on screen while the next one is on its way.
 */
export function useAsk<T>(path: string | null) {
  const { call } = useMine();
  const [got, setGot] = React.useState<{ path: string; data?: T; error?: string } | null>(null);
  const [n, setN] = React.useState(0);
  React.useEffect(() => {
    if (!call || !path) return;
    let live = true;
    call<T>('GET', `/v1/learning/${path}`).then(
      (data) => live && setGot({ path, data }),
      (e: Error) => live && setGot((g) => ({ path, error: e.message, data: g?.path === path ? g.data : undefined })), // prettier-ignore
    );
    return () => {
      live = false;
    };
  }, [call, path, n]);
  const again = React.useCallback(() => setN((x) => x + 1), []);
  React.useEffect(() => {
    window.addEventListener(LEARN_CHANGED, again);
    return () => window.removeEventListener(LEARN_CHANGED, again);
  }, [again]);
  const set = React.useCallback(
    (then: (d: T) => T) =>
      setGot((g) => (g?.data === undefined ? g : { ...g, data: then(g.data) })),
    [],
  );
  return {
    data: got?.data ?? null,
    /** Set only when there is nothing to show. */
    error: got?.path === path && got?.data === undefined ? (got?.error ?? '') : '',
    /** What is on screen answers an earlier question. */
    stale: !!path && got?.path !== path,
    again,
    set,
  };
}
/** Waits until somebody stops typing. */
export function useSettled<T>(value: T, ms = 350): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
