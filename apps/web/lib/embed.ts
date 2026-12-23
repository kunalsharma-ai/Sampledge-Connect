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

/**
 * Whether the embedding page shows SampConnect right now. Inside SampForce, SampConnect stays quiet
 * while its panel is closed: no tones, rings, vibration, pop-ups or system notifications; only
 * the unread count goes to SampForce's icon. The page says when it opens or closes the panel.
 */
let shown = false;

/** Takes the embedding page's word that it opened or closed the panel; anything else is ignored. */
export function takeShownMessage(e: Pick<MessageEvent, 'origin' | 'source' | 'data'>) {
  const origin = embedParent();
  if (!origin || e.origin !== origin || e.source !== window.parent) return;
  const d = e.data as { type?: unknown; shown?: unknown } | null;
  if (d && d.type === 'sampconnect:shown') shown = d.shown === true;
}

/** True while SampConnect is embedded in a page that keeps it hidden. */
export function embedQuiet(): boolean {
  return !!embedParent() && !shown;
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
    if (origin) window.parent.postMessage({ type: 'sampconnect:unread', count }, origin);
  }, [count]);
}
