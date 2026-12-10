'use client';
import * as React from 'react';
import {
  uuidv7,
  type ClientInsightEvent,
  type InsightContentDetail,
  type InsightPeriod,
  type InsightsDashboard,
  type ProfileLink,
} from '@sampledge/contracts';
import { API_URL } from './config';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useNet } from './network';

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
  return useNet<InsightContentDetail>(
    id ? `/v1/network/insights/content/${type}/${id}?tz=${encodeURIComponent(localZone())}` : null,
    ['insights'],
  );
}

/** Download a PDF, Excel or CSV report through the browser. */
export function useReportDownload() {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async (sel: InsightsSelection, format: 'pdf' | 'xlsx' | 'csv') => {
      const token = await getAccessToken();
      const res = await fetch(
        `${API_URL}/v1/network/insights/report?${insightsQuery(sel, { format })}`,
        { headers: token ? { authorization: `Bearer ${token}` } : {} },
      );
      if (!res.ok) throw new Error(`Couldn't make the report (HTTP ${res.status})`);
      const name =
        /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
        `sampconnect-insights.${format}`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob());
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    },
    [getAccessToken],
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
/** Someone used a link or button on a profile (website, social, message, connect...). */
export const trackProfileLink = (ownerId: string, link: ProfileLink, network?: string) =>
  track({
    kind: 'profile.link_click',
    subjectType: 'profile',
    subjectId: ownerId,
    link,
    ...(network ? { network: network.slice(0, 32) } : {}),
  });
