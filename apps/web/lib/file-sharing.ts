'use client';
import * as React from 'react';
import {
  DEFAULT_FILE_SHARING_POLICY,
  FileSharingPolicySchema,
  type FileSharingPolicy,
  type FileSharingState,
  type FileScanner,
  type ScannerTestResult,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

const KEY = 'fileSharingPolicy';

type State = { policy: FileSharingPolicy; canManage: boolean };
type Listener = (s: State) => void;
/** One copy per account (keyed by its local database), like the greeting rules. */
const slots = new Map<string, { listeners: Set<Listener>; current: State }>();
function slot(key: string) {
  let s = slots.get(key);
  if (!s)
    slots.set(
      key,
      (s = {
        listeners: new Set(),
        current: { policy: DEFAULT_FILE_SHARING_POLICY, canManage: false },
      }),
    );
  return s;
}
function publish(key: string, next: { policy?: unknown; canManage?: boolean }) {
  const r = FileSharingPolicySchema.safeParse(next.policy ?? {});
  const s = slot(key);
  s.current = {
    policy: r.success ? r.data : DEFAULT_FILE_SHARING_POLICY,
    canManage: next.canManage ?? s.current.canManage,
  };
  s.listeners.forEach((l) => l(s.current));
}

/**
 * The workspace's file sharing rules (docs/file-sharing.md): size limit, kinds of files,
 * blocked extensions, scanner. Cached on this device so the composer can warn offline, and live
 * when the owner changes them (`tenant:updated`, area `files`).
 */
export function useFileSharing() {
  const { db, state } = useEngine();
  const { getAccessToken } = useAuth();
  const online = state.online;
  const [current, setCurrent] = React.useState<State>(slot(db.name).current);

  React.useEffect(() => {
    const s = slot(db.name);
    s.listeners.add(setCurrent);
    setCurrent(s.current);
    return () => void s.listeners.delete(setCurrent);
  }, [db.name]);

  const store = React.useCallback(
    (r: FileSharingState) => {
      publish(db.name, r);
      void db.meta.put({ key: KEY, value: r });
    },
    [db],
  );

  const refresh = React.useCallback(async () => {
    try {
      store(
        await apiRequest<FileSharingState>('GET', '/v1/file-sharing', {
          token: await getAccessToken(),
        }),
      );
    } catch {
      /* offline or an older server: keep the cached copy (or the defaults) */
    }
  }, [getAccessToken, store]);

  React.useEffect(() => {
    void db.meta.get(KEY).then((row) => {
      if (row) publish(db.name, row.value as FileSharingState);
    });
  }, [db]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['tenant'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'tenant' && e.area === 'files')) void refresh();
  });

  const save = React.useCallback(
    async (p: FileSharingPolicy) => {
      store(
        await apiRequest<FileSharingState>('PUT', '/v1/file-sharing', {
          token: await getAccessToken(),
          body: p,
        }),
      );
    },
    [getAccessToken, store],
  );

  const testScanner = React.useCallback(
    async (s: FileScanner) =>
      apiRequest<ScannerTestResult>('POST', '/v1/file-sharing/scanner/test', {
        token: await getAccessToken(),
        body: s,
      }),
    [getAccessToken],
  );

  return { ...current, online, save, testScanner, refresh };
}
