'use client';
import * as React from 'react';
import type { TeamMember, TeamStatusResponse } from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';
import { usePresenceSeed } from './presence';

/**
 * Team status data on the web (docs/team-status.md): the list from GET /v1/team-status,
 * cached on this device for offline viewing, refreshed when people or connections change.
 * Presence itself stays live through the shared presence store (presence:update pushes).
 */
const CACHE_KEY = 'team-status';
const favKey = (id: string) => `team-favourite:${id}`;

export interface TeamStatusState {
  data: TeamStatusResponse | null;
  error: string | null;
  online: boolean;
  refresh(): Promise<void>;
  setFavourite(userId: string, favourite: boolean): void;
}

export function useTeamStatus(): TeamStatusState {
  const { db, engine, state } = useEngine();
  const { getAccessToken, session } = useAuth();
  const seed = usePresenceSeed();
  const [data, setData] = React.useState<TeamStatusResponse | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const online = state.connectivity === 'online';
  const cacheKey = `${CACHE_KEY}:${session?.tenant.tenantId ?? ''}`;

  React.useEffect(() => {
    void db.meta.get(cacheKey).then((row) => {
      if (row) setData((cur) => cur ?? (row.value as TeamStatusResponse));
    });
  }, [db, cacheKey]);

  const refresh = React.useCallback(async () => {
    try {
      const r = await apiRequest<TeamStatusResponse>('GET', '/v1/team-status', {
        token: await getAccessToken(),
      });
      seed?.(r.members.map((m) => m.presence));
      setData(r);
      setError(null);
      void db.meta.put({ key: cacheKey, value: r });
    } catch (e) {
      setError((e as Error).message);
    }
  }, [db, cacheKey, getAccessToken, seed]);

  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['directory', 'teamFavourites'], (e) => {
    if (e.type === 'teamFavourites') {
      const fav = new Set(e.favourites);
      setData((d) =>
        d
          ? {
              ...d,
              favourites: e.favourites,
              members: d.members.map((m) => ({ ...m, favourite: fav.has(m.userId) })),
            }
          : d,
      );
    } else void refresh();
  });
  // New or removed connections, blocks (personal account).
  React.useEffect(
    () =>
      engine.onNetwork((e) => {
        if (e.scope === 'connections' || e.scope === 'blocks' || e.scope === 'requests')
          void refresh();
      }),
    [engine, refresh],
  );

  const setFavourite = React.useCallback(
    (userId: string, favourite: boolean) => {
      setData((d) =>
        d
          ? {
              ...d,
              favourites: favourite
                ? [...new Set([...d.favourites, userId])]
                : d.favourites.filter((x) => x !== userId),
              members: d.members.map((m) => (m.userId === userId ? { ...m, favourite } : m)),
            }
          : d,
      );
      void engine.queueAction({
        key: favKey(userId),
        method: 'PUT',
        path: '/v1/me/team-status/favourites',
        body: { userId, favourite },
        label: favourite ? 'Add to favourites' : 'Remove from favourites',
      });
    },
    [engine],
  );

  return { data, error, online, refresh, setFavourite };
}

export type { TeamMember };
