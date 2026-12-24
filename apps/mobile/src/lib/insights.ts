import {
  uuidv7,
  type ClientInsightEvent,
  type InsightPeriod,
  type ProfileLink,
} from '@sampledge/contracts';

/**
 * Analytics & Insights on the phone: the query for a period, and a small queue for what only
 * the screen can see (post impressions, views, watch time, profile link taps). Events carry
 * their own id, so a resend after a lost reply is counted once by the server.
 */

export const localZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export function insightsQuery(sel: { period: InsightPeriod; from?: string; to?: string }) {
  const q = new URLSearchParams({ period: sel.period, tz: localZone() });
  if (sel.period === 'custom' && sel.from && sel.to) {
    q.set('from', sel.from);
    q.set('to', sel.to);
  }
  return q.toString();
}

type Sender = (events: ClientInsightEvent[]) => Promise<unknown>;
let queue: ClientInsightEvent[] = [];
let sender: Sender | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let sending = false;

async function flush() {
  timer = null;
  if (sending || !sender || !queue.length) return;
  sending = true;
  const batch = queue.slice(0, 100);
  try {
    await sender(batch);
    queue = queue.filter((e) => !batch.includes(e));
    if (queue.length) schedule(500);
  } catch {
    schedule(30_000);
  } finally {
    sending = false;
  }
}

function schedule(ms = 4000) {
  if (timer) return;
  timer = setTimeout(() => void flush(), ms);
}

/** The Network space sets how to send (its own session); null when leaving it. */
export function setInsightSender(s: Sender | null) {
  sender = s;
  if (s) schedule(1000);
}

function track(e: Omit<ClientInsightEvent, 'clientEventId' | 'at'>) {
  queue = [...queue, { ...e, clientEventId: uuidv7(), at: new Date().toISOString() }].slice(-500);
  schedule();
}

export const trackPostImpression = (postId: string) =>
  track({ kind: 'post.impression', subjectType: 'post', subjectId: postId });
export const trackPostView = (postId: string) =>
  track({ kind: 'post.view', subjectType: 'post', subjectId: postId });
export const trackVideoWatch = (postId: string, seconds: number) => {
  if (seconds >= 1)
    track({
      kind: 'post.video_watch',
      subjectType: 'post',
      subjectId: postId,
      value: Math.min(3600, seconds),
    });
};
export const trackPostLinkClick = (postId: string) =>
  track({ kind: 'post.link_click', subjectType: 'post', subjectId: postId });
export const trackShare = (type: 'post' | 'status', id: string) =>
  track({ kind: `${type}.share`, subjectType: type, subjectId: id });
/** Someone else's status was watched to its end. */
export const trackStatusComplete = (statusId: string) =>
  track({ kind: 'status.complete', subjectType: 'status', subjectId: statusId });
export const trackProfileLink = (ownerId: string, link: ProfileLink, network?: string) =>
  track({
    kind: 'profile.link_click',
    subjectType: 'profile',
    subjectId: ownerId,
    link,
    ...(network ? { network: network.slice(0, 32) } : {}),
  });

export const dayLabel = (d: string) =>
  new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
