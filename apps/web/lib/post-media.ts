'use client';
import * as React from 'react';
import type { PostMedia } from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { toApiUrl } from './config';

/**
 * Post photos and videos come with signed links that last about ten minutes. A feed that stays
 * open (or comes from this device's cache) can outlive them, and the files then showed as
 * broken for everyone but the person who had just posted (issue #199). Here a file whose link
 * has run out, or fails to load, asks the server for a fresh one; requests from one screen are
 * sent together.
 */
const fresh = new Map<string, { url: string; expiresAt: number }>();
const waiting = new Map<string, ((url: string | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;
let tokenOf: () => Promise<string | null> = async () => null;

async function flush() {
  timer = null;
  const ids = [...waiting.keys()].slice(0, 100);
  const cbs = ids.map((id) => [id, waiting.get(id)!] as const);
  ids.forEach((id) => waiting.delete(id));
  let links: Record<string, { url: string; expiresAt: string }> = {};
  try {
    links = (
      await apiRequest<{ links: typeof links }>('POST', '/v1/network/posts/media-links', {
        token: await tokenOf(),
        body: { attachmentIds: ids },
      })
    ).links;
  } catch {
    /* offline: try again on the next error */
  }
  for (const [id, fns] of cbs) {
    const l = links[id];
    if (l) fresh.set(id, { url: l.url, expiresAt: Date.parse(l.expiresAt) });
    for (const fn of fns) fn(l ? l.url : null);
  }
  if (waiting.size) timer = setTimeout(() => void flush(), 50);
}

function renew(id: string): Promise<string | null> {
  return new Promise((resolve) => {
    waiting.set(id, [...(waiting.get(id) ?? []), resolve]);
    if (!timer) timer = setTimeout(() => void flush(), 50);
  });
}

const SAFETY_MS = 30_000;

/** The link to show for a post file, renewed when it has run out or fails to load. */
export function usePostMediaSrc(media: Pick<PostMedia, 'attachmentId' | 'url' | 'expiresAt'>): {
  src: string;
  onError: () => void;
} {
  const { getAccessToken } = useAuth();
  tokenOf = getAccessToken;
  const pick = React.useCallback(() => {
    const f = fresh.get(media.attachmentId);
    const given = Date.parse(media.expiresAt);
    return f && (!Number.isFinite(given) || f.expiresAt > given) ? f.url : media.url;
  }, [media.attachmentId, media.url, media.expiresAt]);
  const [url, setUrl] = React.useState(pick);
  const tried = React.useRef(0);
  React.useEffect(() => setUrl(pick()), [pick]);
  const refresh = React.useCallback(() => {
    // At most once a minute per file, so a file that is really gone doesn't loop.
    if (Date.now() - tried.current < 60_000) return;
    tried.current = Date.now();
    void renew(media.attachmentId).then((u) => u && setUrl(u));
  }, [media.attachmentId]);
  // Already out of date when shown (a cached feed, a tab left open): renew before loading.
  React.useEffect(() => {
    const f = fresh.get(media.attachmentId);
    const exp = Math.max(Date.parse(media.expiresAt) || 0, f?.expiresAt ?? 0);
    const left = exp - Date.now() - SAFETY_MS;
    if (left <= 0) return refresh();
    // Still open when it runs out: renew a little before, so playing never breaks.
    const t = setTimeout(refresh, Math.min(left, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [media.attachmentId, media.expiresAt, refresh, url]);
  return { src: toApiUrl(url), onError: refresh };
}
