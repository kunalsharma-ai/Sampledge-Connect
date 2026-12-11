import type { ComplianceChangedEvent, ComplianceMe } from '@sampledge/contracts';
import { useEffect, useMemo, useState } from 'react';
import { complianceApi } from '../lib/compliance';
import { TransportError } from '../sync/transport';
import { useWorkspace } from '../state/AppProvider';

export function useComplianceApi() {
  const { engine } = useWorkspace();
  return useMemo(() => complianceApi(engine), [engine]);
}

/** Reload when a compliance area changes (here or on another device), and after reconnects. */
export function useComplianceLive(areas: ComplianceChangedEvent['area'][], fn: () => void) {
  const { engine } = useWorkspace();
  const key = areas.join(',');
  useEffect(
    () =>
      engine.events.on('compliance', (e) => {
        if (e.area === null || areas.includes(e.area)) fn();
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [engine, fn, key],
  );
}

/**
 * Your Security & Compliance access, or null when you have none (most members). Only the
 * workspace owner and people the owner named (compliance, legal, security) see it.
 */
export function useComplianceMe(enabled = true): ComplianceMe | null {
  const api = useComplianceApi();
  const [me, setMe] = useState<ComplianceMe | null>(null);
  const load = useMemo(
    () => () => {
      if (!enabled) return setMe(null);
      api
        .me()
        .then((m) => setMe(m.permissions.length ? m : null))
        .catch((e: unknown) => {
          if (e instanceof TransportError && e.kind === 'api') setMe(null);
        });
    },
    [api, enabled],
  );
  useEffect(load, [load]);
  useComplianceLive(['grants'], load);
  return me;
}
