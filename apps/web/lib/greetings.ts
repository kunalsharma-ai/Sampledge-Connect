'use client';
import * as React from 'react';
import {
  DEFAULT_GREETING_POLICY,
  GreetingPolicySchema,
  type GreetingPolicy,
  type GreetingPolicyState,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

const KEY = 'greetingPolicy';

/** One copy per page, so the composer button, the picker and Administration agree. */
type Listener = (p: GreetingPolicy) => void;
/**
 * One copy per account (keyed by the account's local database): Work and SampConnect Network
 * run side by side in the unified app (docs/unified-app.md), each with its own rules.
 */
const slots = new Map<string, { listeners: Set<Listener>; current: GreetingPolicy }>();
function slot(key: string) {
  let s = slots.get(key);
  if (!s) slots.set(key, (s = { listeners: new Set(), current: DEFAULT_GREETING_POLICY }));
  return s;
}
const cur = (key: string): GreetingPolicy => slot(key).current;
function publish(key: string, next: unknown) {
  const r = GreetingPolicySchema.safeParse(next ?? {});
  slot(key).current = r.success ? r.data : DEFAULT_GREETING_POLICY;
  slot(key).listeners.forEach((l) => l(slot(key).current));
}

/**
 * The organization's greeting card rules (on/off and hidden categories). Cached on this device
 * so the picker works offline, refreshed when online and live when an admin changes them
 * (`tenant:updated`, area `greetings`).
 */
export function useGreetingPolicy() {
  const { db, state } = useEngine();
  const { getAccessToken } = useAuth();
  const online = state.connectivity === 'online';
  const [policy, setPolicy] = React.useState<GreetingPolicy>(cur(db.name));

  React.useEffect(() => {
    slot(db.name).listeners.add(setPolicy);
    return () => void slot(db.name).listeners.delete(setPolicy);
  }, []);

  const store = React.useCallback(
    (p: GreetingPolicy) => {
      publish(db.name, p);
      void db.meta.put({ key: KEY, value: p });
    },
    [db],
  );

  const refresh = React.useCallback(async () => {
    try {
      const r = await apiRequest<GreetingPolicyState>('GET', '/v1/greetings/policy', {
        token: await getAccessToken(),
      });
      store(r.policy);
    } catch {
      /* offline: keep the cached copy */
    }
  }, [getAccessToken, store]);

  React.useEffect(() => {
    void db.meta.get(KEY).then((row) => {
      if (row) publish(db.name, row.value);
    });
  }, [db]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['tenant'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'tenant' && e.area === 'greetings')) void refresh();
  });

  /** Owners and admins, online only (an organization-wide change). */
  const savePolicy = React.useCallback(
    async (p: GreetingPolicy) => {
      const r = await apiRequest<GreetingPolicyState>('PUT', '/v1/admin/greetings', {
        token: await getAccessToken(),
        body: p,
      });
      store(r.policy);
    },
    [getAccessToken, store],
  );

  return { policy, savePolicy, online };
}
