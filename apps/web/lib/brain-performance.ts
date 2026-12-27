'use client';
import * as React from 'react';
import type {
  BrainPerfAdminSettings,
  BrainPerfMe,
  BrainPerfReport,
  BrainPerfSettings,
  PerformanceOverview,
  PerfBoardResponse,
  PerfBoardScope,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { API_URL } from './config';
import { useEngineChange } from './engine';

/** Brain Performance Center client (docs/brain-performance.md). Work accounts only. */
export function useBrainPerfApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      me: () =>
        call<BrainPerfMe>('GET', `/v1/brain/performance/me?tz=${-new Date().getTimezoneOffset()}`),
      overview: () => call<PerformanceOverview>('GET', '/v1/brain/performance/overview'),
      setPrefs: (leaderboard: PerfBoardScope) =>
        call<{ leaderboard: PerfBoardScope }>('PUT', '/v1/brain/performance/prefs', {
          leaderboard,
        }),
      board: (q: Record<string, string>) =>
        call<PerfBoardResponse>(
          'GET',
          `/v1/brain/performance/leaderboard?${new URLSearchParams(q)}`,
        ),
      settings: () => call<BrainPerfAdminSettings>('GET', '/v1/brain/performance/settings'),
      saveSettings: (s: BrainPerfSettings) =>
        call<{ settings: BrainPerfSettings; version: number }>(
          'PUT',
          '/v1/brain/performance/settings',
          s,
        ),
      report: () => call<BrainPerfReport>('GET', '/v1/brain/performance/report'),
      exportReport: async () => {
        const res = await fetch(`${API_URL}/v1/brain/performance/report/export`, {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        });
        if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(await res.blob());
        a.download =
          /filename="?([^";]+)/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
          'brain-performance.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      },
    };
  }, [getAccessToken]);
}
export type BrainPerfApi = ReturnType<typeof useBrainPerfApi>;

/** A read kept live: re-read after games finish or rules change (`games:changed`). */
export function useBrainPerfLive<T>(read: () => Promise<T>) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      setData(await read());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [read]);
  React.useEffect(() => void load(), [load]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEngineChange(['games'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 400);
  });
  return { data, error, reload: load, setData };
}
