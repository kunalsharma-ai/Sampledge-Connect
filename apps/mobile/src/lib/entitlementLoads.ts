import type { ConnectEngine } from '../state/engine';

/**
 * Keeps a copy of GET /v1/me/entitlements fresh: now, on every change, and each time the
 * connection comes up. The first ask at app start usually runs before the server can be
 * reached, and changes made while the phone was offline were never announced to it.
 */
export function keepEntitlementsFresh(
  engine: Pick<ConnectEngine, 'events' | 'state'>,
  load: () => void,
): () => void {
  let up = engine.state.connectivity === 'online';
  load();
  const offs = [
    engine.events.on('entitlements', load),
    engine.events.on('state', (s) => {
      const now = s.connectivity === 'online';
      if (now && !up) load();
      up = now;
    }),
  ];
  return () => offs.forEach((off) => off());
}
