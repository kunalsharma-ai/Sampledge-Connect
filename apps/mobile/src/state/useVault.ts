import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp, useWorkspace } from './AppProvider';

/**
 * A Vault path on the phone (docs/vault.md): what this phone saw last shows at once (and
 * offline), then the server's copy replaces it. Re-read when the Vault changes on any of your
 * devices, when a chat message with files arrives, and after a reconnect.
 */
export function useVault<T>(path: string) {
  const { engine, store } = useWorkspace();
  const { engineState } = useApp();
  const [got, setGot] = useState<{ path: string; data: T } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef(path);
  current.current = path;

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await engine.vaultLoad<T>(path);
      if (current.current !== path) return;
      if (data !== undefined) setGot({ path, data });
      setError(null);
    } catch (e) {
      if (current.current === path) setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [engine, path]);

  useEffect(() => {
    let live = true;
    void engine.vaultCached<T>(path).then((data) => {
      if (live && data !== undefined) setGot((g) => (g?.path === path ? g : { path, data }));
    });
    void reload();
    return () => {
      live = false;
    };
  }, [engine, path, reload, engineState?.networkUp]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = (ms: number) => {
      clearTimeout(t);
      t = setTimeout(() => void reload(), ms);
    };
    const offs = [
      engine.events.on('vault', () => soon(50)),
      store.events.on('messages', () => soon(1200)),
    ];
    return () => {
      clearTimeout(t);
      offs.forEach((off) => off());
    };
  }, [engine, store, reload]);

  const data = got?.path === path ? got.data : undefined;
  return { data, loading, error: data ? null : error, reload };
}
