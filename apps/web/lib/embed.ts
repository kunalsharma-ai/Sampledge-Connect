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
