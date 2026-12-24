'use client';
import * as React from 'react';
import {
  uuidv7,
  type ClientInsightEvent,
  type HubAccess,
  type HubContentDetail,
  type HubContentPage,
  type HubDataSectionId,
  type HubGroupReport,
  type HubSectionData,
  type InsightGoal,
  type InsightPeriod,
  type InsightsDashboard,
  type ProfileLink,
  type ReportConfig,
  type ReportFormat,
  type ReportRun,
  type SavedReport,
} from '@sampledge/contracts';
import { API_URL } from './config';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useNet, useNetwork } from './network';

/** The viewer's IANA time zone: days and hours in insights are counted in it. */
export const localZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export interface InsightsSelection {
  period: InsightPeriod;
  from?: string;
  to?: string;
}

export function insightsQuery(sel: InsightsSelection, extra: Record<string, string> = {}) {
  const q = new URLSearchParams({ period: sel.period, tz: localZone(), ...extra });
  if (sel.period === 'custom' && sel.from && sel.to) {
    q.set('from', sel.from);
    q.set('to', sel.to);
  }
  return q.toString();
}

/**
 * Your insights for a period. Cached on this device (shown offline, with its time), refreshed
 * live when the server says new activity arrived (`network:changed` scope `insights`, on all
 * your devices) and after a reconnect.
 */
export function useInsights(sel: InsightsSelection) {
  const ready = sel.period !== 'custom' || (!!sel.from && !!sel.to);
  return useNet<InsightsDashboard>(ready ? `/v1/network/insights?${insightsQuery(sel)}` : null, [
    'insights',
  ]);
}

export function useContentInsights(type: 'post' | 'status', id: string | null) {
  return useNet<HubContentDetail>(
    id
      ? `/v1/network/insights/hub/content/${type}/${id}?tz=${encodeURIComponent(localZone())}`
      : null,
    ['insights'],
  );
}

/** Ask again this often while the screen is open: chats and calls send no live ping. */
const REFRESH_MS = 120_000;

const hubPath = (path: string, sel: InsightsSelection, extra?: Record<string, string>) =>
  `/v1/network/insights/hub/${path}?${insightsQuery(sel, extra)}`;
const ready = (sel: InsightsSelection) => sel.period !== 'custom' || (!!sel.from && !!sel.to);

/** One section of the hub, cached on this device, live, and kept fresh while it is open. */
export function useHubSection(id: HubDataSectionId | null, sel: InsightsSelection) {
  const path = id && ready(sel) ? hubPath(`sections/${id}`, sel) : null;
  const net = useNet<HubSectionData>(path, ['insights']);
  const { getAccessToken } = useAuth();
  const { reload } = net;
  React.useEffect(() => {
    if (!path) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) void reload();
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [path, reload]);
  /** Counts again instead of using the server's short cache. */
  const recount = React.useCallback(async () => {
    if (!path) return;
    await apiRequest('GET', `${path}&fresh=1`, { token: (await getAccessToken()) ?? undefined });
    await reload();
  }, [path, reload, getAccessToken]);
  return { ...net, recount };
}

export const useHubContent = (sel: InsightsSelection, q: Record<string, string>) =>
  useNet<HubContentPage>(ready(sel) ? hubPath('content', sel, q) : null, ['insights']);
export const useHubGroup = (id: string | null, sel: InsightsSelection) =>
  useNet<HubGroupReport>(id && ready(sel) ? hubPath(`groups/${id}`, sel) : null, ['insights']);
export const useHubAccess = () =>
  useNet<HubAccess>('/v1/network/insights/hub/access', ['insights', 'profile']);
/** A goal's days are the person's own, so the list is asked for in their time zone. */
const goalsPath = () => `goals?tz=${encodeURIComponent(localZone())}`;
export const useGoals = () =>
  useNet<{ items: InsightGoal[] }>(`/v1/network/insights/hub/${goalsPath()}`, ['insights']);
export const useSavedReports = () =>
  useNet<{ items: SavedReport[] }>('/v1/network/insights/hub/reports', ['insights']);

/** Changes to goals, saved reports and rules. They need a connection: the server counts. */
export function useHubAction() {
  const { getAccessToken } = useAuth();
  const { refresh } = useNetwork();
  return React.useCallback(
    async <T>(
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      body?: unknown,
      then: string[] = [],
    ): Promise<T> => {
      const tz = path.startsWith('goals') ? `?tz=${encodeURIComponent(localZone())}` : '';
      const full = `/v1/network/insights/hub/${path}${tz}`;
      const r = await apiRequest<T>(method, full, {
        token: (await getAccessToken()) ?? undefined,
        ...(body === undefined ? {} : { body }),
      });
      await Promise.all(
        then.map((p) => refresh(`/v1/network/insights/hub/${p === 'goals' ? goalsPath() : p}`)),
      );
      return r;
    },
    [getAccessToken, refresh],
  );
}

/** Makes a report in the background and downloads it when it is ready. */
export function useReportRun() {
  const { getAccessToken } = useAuth();
  const act = useHubAction();
  return React.useCallback(
    async (config: ReportConfig, format: ReportFormat, title: string) => {
      let run = await act<ReportRun>('POST', 'runs', { config, format, title });
      for (let i = 0; run.status === 'working'; i++) {
        if (i > 90) throw new Error('This report is taking too long. Try a shorter period.');
        await new Promise((r) => setTimeout(r, Math.min(2000, 400 + i * 100)));
        run = await act<ReportRun>('GET', `runs/${run.runId}`);
      }
      if (run.status === 'failed') throw new Error(run.error ?? 'Couldn’t make the report');
      const token = await getAccessToken();
      const res = await fetch(`${API_URL}/v1/network/insights/hub/runs/${run.runId}/file`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`Couldn’t download the report (HTTP ${res.status})`);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob());
      a.download = run.fileName ?? `analytics-report.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    },
    [act, getAccessToken],
  );
}

// ─── tracking what the screen shows ──────────────────────────────────────────

const QUEUE_KEY = 'sampledge.insights.queue';
let tokenSource: (() => Promise<string | null>) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let sending = false;

function load(): ClientInsightEvent[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as ClientInsightEvent[];
  } catch {
    return [];
  }
}
function save(q: ClientInsightEvent[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-500)));
  } catch {
    // storage full or blocked: tracking is best effort
  }
}

async function flush() {
  timer = null;
  if (sending || !tokenSource || !navigator.onLine) return;
  const q = load();
  if (!q.length) return;
  sending = true;
  try {
    const batch = q.slice(0, 100);
    const token = await tokenSource();
    if (!token) return;
    await apiRequest('POST', '/v1/network/insights/events', { token, body: { events: batch } });
    // Each event has its own id, so a resend after a lost reply is counted once.
    save(load().filter((e) => !batch.some((b) => b.clientEventId === e.clientEventId)));
    if (load().length) schedule(500);
  } catch {
    schedule(30_000);
  } finally {
    sending = false;
  }
}

function schedule(ms = 4000) {
  if (timer || typeof window === 'undefined') return;
  timer = setTimeout(() => void flush(), ms);
}

function track(e: Omit<ClientInsightEvent, 'clientEventId' | 'at'>) {
  if (typeof window === 'undefined') return;
  save([...load(), { ...e, clientEventId: uuidv7(), at: new Date().toISOString() }]);
  schedule();
}

/** Mounted once in the Network space: lets trackers send with the network session. */
export function InsightsBeacon() {
  const { getAccessToken } = useAuth();
  React.useEffect(() => {
    tokenSource = getAccessToken;
    schedule(1000);
    const online = () => schedule(500);
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('online', online);
      tokenSource = null;
    };
  }, [getAccessToken]);
  return null;
}

/** A post was on screen (the server counts the same viewer once per 30 minutes). */
export const trackPostImpression = (postId: string) =>
  track({ kind: 'post.impression', subjectType: 'post', subjectId: postId });
/** A post was opened, or its media played. */
export const trackPostView = (postId: string) =>
  track({ kind: 'post.view', subjectType: 'post', subjectId: postId });
export const trackVideoWatch = (postId: string, seconds: number) =>
  seconds >= 1 &&
  track({
    kind: 'post.video_watch',
    subjectType: 'post',
    subjectId: postId,
    value: Math.min(3600, seconds),
  });
export const trackPostLinkClick = (postId: string) =>
  track({ kind: 'post.link_click', subjectType: 'post', subjectId: postId });
export const trackShare = (type: 'post' | 'status', id: string) =>
  track({ kind: `${type}.share`, subjectType: type, subjectId: id });
/** Someone else's status was watched to its end (photo and text: its whole time on screen). */
export const trackStatusComplete = (statusId: string) =>
  track({ kind: 'status.complete', subjectType: 'status', subjectId: statusId });
/** Someone used a link or button on a profile (website, social, message, connect...). */
export const trackProfileLink = (ownerId: string, link: ProfileLink, network?: string) =>
  track({
    kind: 'profile.link_click',
    subjectType: 'profile',
    subjectId: ownerId,
    link,
    ...(network ? { network: network.slice(0, 32) } : {}),
  });
