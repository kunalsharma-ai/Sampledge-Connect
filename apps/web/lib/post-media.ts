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
 *
 * Both accounts can be on the page at once (docs/unified-app.md), so renewals are grouped by
 * the account that asked: each batch goes out with that account's own token. (One shared
 * "last token seen" used to send one account's files with the other's session.)
 *
 * When a fresh link still doesn't load (the file is gone from the server, or the browser can't
 * play its format), `failed` turns on so the screen shows a clear "can't be shown" tile with a
 * retry and a download, instead of a black box.
 */
type TokenFn = () => Promise<string | null>;

const fresh = new Map<string, { url: string; expiresAt: number }>();
const batches = new Map<TokenFn, Map<string, ((url: string | null) => void)[]>>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flushOne(tokenOf: TokenFn, waiting: Map<string, ((url: string | null) => void)[]>) {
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
}

async function flush() {
  timer = null;
  await Promise.all(
    [...batches].map(async ([tokenOf, waiting]) => {
      await flushOne(tokenOf, waiting);
      if (!waiting.size) batches.delete(tokenOf);
    }),
  );
  if (batches.size && !timer) timer = setTimeout(() => void flush(), 50);
}

function renew(tokenOf: TokenFn, id: string): Promise<string | null> {
  return new Promise((resolve) => {
    const waiting = batches.get(tokenOf) ?? new Map<string, ((url: string | null) => void)[]>();
    batches.set(tokenOf, waiting);
    waiting.set(id, [...(waiting.get(id) ?? []), resolve]);
    if (!timer) timer = setTimeout(() => void flush(), 50);
  });
}

const SAFETY_MS = 30_000;
/** Between automatic renewals of one file, so a file that is really gone doesn't loop. */
const RETRY_MS = 60_000;

/** The link to show for a post file, renewed when it has run out or fails to load. */
export function usePostMediaSrc(
  media: Pick<PostMedia, 'attachmentId' | 'url' | 'expiresAt'> | null | undefined,
): {
  src: string;
  onError: () => void;
  /** A fresh link failed too: show a "can't be shown" tile instead of the element. */
  failed: boolean;
  /** Try again now (the tile's Retry button). */
  retry: () => void;
} {
  const { getAccessToken } = useAuth();
  const id = media?.attachmentId ?? '';
  const given = media?.url ?? '';
  const givenExp = media?.expiresAt ?? '';
  const pick = React.useCallback(() => {
    if (!id) return '';
    const f = fresh.get(id);
    const exp = Date.parse(givenExp);
    return f && (!Number.isFinite(exp) || f.expiresAt > exp) ? f.url : given;
  }, [id, given, givenExp]);
  const [url, setUrl] = React.useState(pick);
  const current = React.useRef(url);
  current.current = url.replace(/&r=\d+$/, '');
  const [failed, setFailed] = React.useState(false);
  const tried = React.useRef(0);
  /** The link in use came from a renewal; if it fails as well, the file can't be shown. */
  const renewed = React.useRef(false);
  /** The element reported a load error (not just a link that is about to run out). */
  const errored = React.useRef(false);
  React.useEffect(() => {
    setUrl(pick());
    setFailed(false);
    renewed.current = false;
    errored.current = false;
    tried.current = 0;
  }, [pick]);
  const refresh = React.useCallback(
    (force = false) => {
      if (!id) return;
      if (!force && Date.now() - tried.current < RETRY_MS) return;
      tried.current = Date.now();
      void renew(getAccessToken, id).then((u) => {
        if (!u) {
          // Not allowed any more, removed, or offline: if it didn't load, say so.
          if (errored.current) setFailed(true);
          return;
        }
        renewed.current = true;
        if (u === current.current && errored.current && !force) {
          // The server handed back the very link that just failed (links are stable for a
          // few minutes): the file itself can't be loaded.
          setFailed(true);
          return;
        }
        setFailed(false);
        errored.current = false;
        // Same link as before: reload it anyway on a manual retry, never while playing.
        setUrl(force && u === current.current ? `${u}&r=${Date.now()}` : u);
      });
    },
    [id, getAccessToken],
  );
  const onError = React.useCallback(() => {
    errored.current = true;
    if (renewed.current && Date.now() - tried.current < RETRY_MS) {
      setFailed(true);
      return;
    }
    refresh();
  }, [refresh]);
  // Already out of date when shown (a cached feed, a tab left open): renew before loading.
  React.useEffect(() => {
    if (!id) return;
    const f = fresh.get(id);
    const exp = Math.max(Date.parse(givenExp) || 0, f?.expiresAt ?? 0);
    const left = exp - Date.now() - SAFETY_MS;
    if (left <= 0) return refresh();
    // Still open when it runs out: renew a little before, so playing never breaks.
    const t = setTimeout(refresh, Math.min(left, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [id, givenExp, refresh, url]);
  const retry = React.useCallback(() => refresh(true), [refresh]);
  return { src: url ? toApiUrl(url) : '', onError, failed, retry };
}
