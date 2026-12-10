import type { PresenceView, TeamStatusResponse } from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp, useWorkspace } from './AppProvider';

/**
 * Team status on the phone (docs/team-status.md): cached copy at once (works offline), then
 * the server's; refreshed on reconnect and when connections or blocks change. Presence stays
 * live through the shared presence store.
 */
export function useTeamStatus(): {
  data: TeamStatusResponse | null;
  refresh(): Promise<void>;
  setFavourite(userId: string, favourite: boolean): void;
} {
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [data, setData] = useState<TeamStatusResponse | null>(null);
  const online = engineState?.connectivity !== 'offline';
  const refresh = useCallback(async () => {
    const r = await engine.refreshTeamStatus();
    if (r) setData(r);
  }, [engine]);
  useEffect(() => {
    let live = true;
    void engine.cachedTeamStatus().then((r) => live && r && setData((d) => d ?? r));
    const offs = [
      engine.events.on('teamStatus', (r) => r && setData({ ...r })),
      engine.events.on('network', (e) => {
        if (!e.scope || e.scope === 'connections' || e.scope === 'blocks') void refresh();
      }),
    ];
    return () => {
      live = false;
      offs.forEach((f) => f());
    };
  }, [engine, refresh]);
  useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  const setFavourite = useCallback(
    (userId: string, favourite: boolean) => void engine.setTeamFavourite(userId, favourite),
    [engine],
  );
  return { data, refresh, setFavourite };
}

/** Live presence for many people (re-renders when any of them changes). */
export function usePresenceMap(ids: readonly string[]): (id: string) => PresenceView | undefined {
  const { engine } = useWorkspace();
  const store = engine.presence;
  useEffect(() => {
    for (const id of ids) if (!store.get(id)) store.want(id);
  }, [store, ids]);
  const [version, setVersion] = useState(0);
  useEffect(() => store.subscribe(() => setVersion((v) => v + 1)), [store]);
  return useMemo(() => {
    void version;
    return (id: string) => store.get(id);
  }, [store, version]);
}
