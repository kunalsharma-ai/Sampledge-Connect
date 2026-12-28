'use client';
import * as React from 'react';
import { partnerAppName, type PartnerCircle, type PartnerProduct } from '@sampledge/contracts';
import { apiRequest } from './api';
import { isNetworkSession, useAuth } from './auth';
import { setCompanyApps } from './company-apps';
import { loadPartnerApps, onPartnerAppsChanged } from './partner-apps';
import { pinnedSection } from './section-url';

/**
 * SampConnect shown inside a partner's page (docs/sampforce-partner.md → Inside SampForce). The
 * launch page remembers who embeds it; only addresses the SampConnect Console allowed can (the web
 * server's frame-ancestors), so the unread count goes only to that page.
 */
const PARENT_KEY = 'sampconnect.embed-parent';

export function rememberEmbedParent() {
  if (typeof window === 'undefined' || window.parent === window) return;
  const ancestors = (window.location as Location & { ancestorOrigins?: DOMStringList })
    .ancestorOrigins;
  let origin = ancestors && ancestors.length ? ancestors[0]! : '';
  if (!origin && document.referrer) {
    try {
      origin = new URL(document.referrer).origin;
    } catch {
      origin = '';
    }
  }
  if (/^https?:\/\/[^/]+$/.test(origin)) sessionStorage.setItem(PARENT_KEY, origin);
}

function embedParent(): string | null {
  if (typeof window === 'undefined' || window.parent === window) return null;
  try {
    return sessionStorage.getItem(PARENT_KEY);
  } catch {
    return null;
  }
}

/** True when SampConnect is shown inside SampForce (not opened on its own). */
export function embedded(): boolean {
  return !!embedParent();
}

/*
 * Inside SampForce (docs/sampforce-partner.md → Inside SampForce), SampConnect notifies only for the person's SampForce
 * circle: the other people of their organization who use one of its Samp apps, as SampConnect's server lists them
 * (GET /v1/me/partner-circle; docs/company-chat.md). Messages, calls and alerts from anyone else (friends, Network, other organizations) stay
 * silent there and do not count on SampForce's icon; the chats themselves stay open to everyone in the panel. Opened on
 * its own, SampConnect notifies for everyone as usual.
 */
let circle: Set<string> | null = null;
/** Whether SampForce has its SampConnect panel open. */
let shown = false;

export function setEmbedCircle(ids: readonly string[] | null) {
  circle = ids ? new Set(ids) : null;
}

/**
 * Loads the circle from SampConnect's server when shown inside SampForce (again every five minutes, as people join or
 * leave), and returns it; null until loaded and outside SampForce. The same answer says which Samp apps each colleague
 * uses, which is shown next to their name everywhere (lib/company-apps.ts).
 */
export function useEmbedCircle(): readonly string[] | null {
  const { session, getAccessToken } = useAuth();
  const [ids, setIds] = React.useState<readonly string[] | null>(null);
  // Your Network account is loaded next to your organization's and uses no Samp app: only the organization answers.
  const userId = isNetworkSession(session) ? null : (session?.user.userId ?? null);
  React.useEffect(() => {
    if (!userId) return;
    const inside = !!embedParent();
    let stop = false;
    const load = async () => {
      try {
        const c = await apiRequest<PartnerCircle>('GET', '/v1/me/partner-circle', {
          token: await getAccessToken(),
        });
        if (stop) return;
        setCompanyApps(c.apps, userId, c.via ?? null);
        if (!inside) return;
        setEmbedCircle(c.userIds);
        setIds(c.userIds);
      } catch {
        // Keep the last circle; with none yet, nothing notifies (never more than allowed).
      }
    };
    const both = () => {
      void load();
      void loadPartnerApps(getAccessToken);
    };
    both();
    const id = setInterval(both, 5 * 60_000);
    const off = onPartnerAppsChanged(both);
    return () => {
      stop = true;
      off();
      clearInterval(id);
      setCompanyApps({}, null);
    };
  }, [userId, getAccessToken]);
  return ids;
}

/** Whether a notification from this person may show. Always yes outside SampForce; inside, only for the circle. */
export function embedAllows(actorId: string | null | undefined): boolean {
  if (!embedParent()) return true;
  return !!actorId && !!circle?.has(actorId);
}

/** Whether a conversation counts on SampForce's icon: everyone else in it is in the circle. */
export function embedCounts(memberIds: readonly string[], me: string): boolean {
  if (!embedParent()) return true;
  const others = memberIds.filter((id) => id !== me);
  return others.length > 0 && others.every((id) => circle?.has(id));
}

/** True while SampConnect is inside SampForce with the panel closed (nothing of SampConnect's on screen). */
export function embedHidden(): boolean {
  return !!embedParent() && !shown;
}

/** Where each notification handed to SampForce leads, by id (SampForce only ever sends the id back). */
const targets = new Map<string, Record<string, unknown>>();
const openers = new Set<(target: Record<string, unknown>) => void>();

/** Opens what a SampForce card pointed at (SampForce opened its panel for it). */
export function onEmbedOpen(fn: (target: Record<string, unknown>) => void): () => void {
  openers.add(fn);
  return () => openers.delete(fn);
}

/**
 * Hands a circle notification to SampForce while its panel is closed: SampForce shows it as its own card and opens
 * the panel on it when clicked. Only the title, the text the person's preview settings allow, and an id travel. For
 * a colleague who works in another Samp app the title names that app.
 */
export function embedNotify(n: {
  id: string;
  title: string;
  body: string;
  kind: 'message' | 'call';
  app?: PartnerProduct | null;
  target: Record<string, unknown>;
}) {
  const origin = embedParent();
  // A frame pinned to one section (SampForce's Meetings) hands nothing over: SampForce's own SampConnect panel does.
  if (!origin || pinnedSection()) return;
  targets.set(n.id, n.target);
  if (targets.size > 100) targets.delete(targets.keys().next().value!);
  const title = n.app ? `${n.title} · ${partnerAppName(n.app)}` : n.title;
  window.parent.postMessage(
    { type: 'sampconnect:notify', id: n.id, title, body: n.body, kind: n.kind },
    origin,
  );
}

/** Takes the embedding page's messages (panel opened or closed, open a card); anything else is ignored. */
export function takeShownMessage(e: Pick<MessageEvent, 'origin' | 'source' | 'data'>) {
  const origin = embedParent();
  if (!origin || e.origin !== origin || e.source !== window.parent) return;
  const d = e.data as { type?: unknown; shown?: unknown; id?: unknown } | null;
  if (d && d.type === 'sampconnect:shown') shown = d.shown === true;
  if (d && d.type === 'sampconnect:open' && typeof d.id === 'string') {
    const target = targets.get(d.id);
    if (target) for (const fn of openers) fn(target);
  }
}

/**
 * Tells the embedding page how many messages are unread (its SampConnect icon shows the count),
 * and listens for the page opening or closing the panel.
 */
export function useEmbedUnread(count: number) {
  React.useEffect(() => {
    const origin = embedParent();
    if (!origin) return;
    const onMessage = (e: MessageEvent) => takeShownMessage(e);
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: 'sampconnect:ready' }, origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  React.useEffect(() => {
    const origin = embedParent();
    // A pinned frame does not count: SampForce's icon takes the count from its SampConnect panel only.
    if (origin && !pinnedSection())
      window.parent.postMessage({ type: 'sampconnect:unread', count }, origin);
  }, [count]);
}

/**
 * Tells the embedding page which chat is open (its id only, never names or text), so its "Open full SampConnect" opens
 * the full app on that same chat (docs/sampforce-partner.md → Inside SampForce). A frame pinned to one section says
 * nothing: SampForce's own panel does.
 */
export function embedConversation(conversationId: string | null) {
  const origin = embedParent();
  if (!origin || pinnedSection()) return;
  window.parent.postMessage({ type: 'sampconnect:conversation', id: conversationId }, origin);
}

export function useEmbedConversation(conversationId: string | null) {
  React.useEffect(() => embedConversation(conversationId), [conversationId]);
}

/**
 * Tells the embedding page that a call is ringing (or stopped ringing), so it can bring SampConnect
 * into view while it is tucked away (SampCrew opens its SampConnect panel). Only the caller's
 * name and the kind of call are sent: never who else is in the conversation or what it is about.
 */
export function useEmbedRinging(
  ring: { callId: string; caller: string; media: 'audio' | 'video' } | null,
) {
  const callId = ring?.callId ?? null;
  const caller = ring?.caller ?? '';
  const media = ring?.media ?? 'audio';
  React.useEffect(() => {
    const origin = embedParent();
    if (!origin) return;
    window.parent.postMessage(
      callId
        ? { type: 'sampconnect:call', ringing: true, callId, caller, media }
        : { type: 'sampconnect:call', ringing: false },
      origin,
    );
  }, [callId, caller, media]);
}
