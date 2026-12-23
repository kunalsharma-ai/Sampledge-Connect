'use client';
import * as React from 'react';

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

/** Tells the embedding page how many messages are unread (its SampConnect icon shows the count). */
export function useEmbedUnread(count: number) {
  React.useEffect(() => {
    const origin = embedParent();
    if (origin) window.parent.postMessage({ type: 'sampconnect:unread', count }, origin);
  }, [count]);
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
