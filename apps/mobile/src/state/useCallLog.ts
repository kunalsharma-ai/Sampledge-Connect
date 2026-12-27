import type { CallLogEntry, CallLogFilter } from '@sampledge/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWorkspace } from './AppProvider';

const asked = new WeakSet<object>();

/** Missed calls since Calls was last opened on any device (the Calls tab badge). */
export function useMissedCalls(): number {
  const { engine } = useWorkspace();
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    void engine.missedCalls().then((v) => alive && setN(v));
    // Once per opened account; after that the engine keeps it current for everyone.
    if (!asked.has(engine)) {
      asked.add(engine);
      void engine.refreshMissedCalls();
    }
    const off = engine.events.on('callLog', (e) => setN(e.missedUnseen));
    return () => {
      alive = false;
      off();
    };
  }, [engine]);
  return n;
}

/**
 * The call history for one filter. Reloads whenever a call you're in changes or you open,
 * remove or clear Calls on another device; offline it shows what this phone saw last.
 */
export function useCallLog(filter: CallLogFilter) {
  const { engine } = useWorkspace();
  const [items, setItems] = useState<CallLogEntry[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const gen = useRef(0);

  const load = useCallback(
    async (before?: string) => {
      const g = before ? gen.current : ++gen.current;
      if (engine.serverActionBlocker()) {
        if (!before && filter === 'all') {
          const cached = await engine.cachedCallLog();
          if (g === gen.current) setItems((cur) => cur ?? cached ?? []);
        } else setItems((cur) => cur ?? []);
        return;
      }
      setLoading(true);
      try {
        const page = await engine.callLog(filter, before);
        if (g !== gen.current) return;
        setItems((cur) => (before ? [...(cur ?? []), ...page.items] : page.items));
        setNext(page.nextBefore);
        setError(null);
      } catch (e) {
        if (g === gen.current) {
          setError((e as Error).message);
          setItems((cur) => cur ?? []);
        }
      } finally {
        setLoading(false);
      }
    },
    [engine, filter],
  );

  useEffect(() => {
    setItems(null);
    void load();
    return engine.events.on('callLog', () => void load());
  }, [engine, load]);

  return {
    items,
    next,
    error,
    loading,
    reload: () => load(),
    loadMore: () => (next ? load(next) : Promise.resolve()),
    remove: async (callIds: string[]) => {
      setItems((cur) => cur?.filter((i) => !callIds.includes(i.callId)) ?? cur);
      await engine.removeCalls(callIds);
    },
    clear: async () => {
      setItems([]);
      setNext(null);
      await engine.clearCallLog();
    },
  };
}
