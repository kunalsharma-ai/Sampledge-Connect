'use client';
import * as React from 'react';
import type { LinkPreview } from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

/**
 * Link preview cards for messages. One request per link per browser session (shared by every
 * message showing it), kept in localStorage for a day so chats open instantly and offline.
 */
const memory = new Map<string, LinkPreview | null>();
const inflight = new Map<string, Promise<LinkPreview | null>>();
const DAY = 24 * 3600 * 1000;
const storeKey = (url: string) => `sampconnect.linkpv:${url}`;

function readStored(url: string): LinkPreview | null | undefined {
  try {
    const raw = localStorage.getItem(storeKey(url));
    if (!raw) return undefined;
    const v = JSON.parse(raw) as { at: number; p: LinkPreview | null };
    return Date.now() - v.at < DAY ? v.p : undefined;
  } catch {
    return undefined;
  }
}

export function useLinkPreview(url: string | null): LinkPreview | null {
  const { getAccessToken } = useAuth();
  const [p, setP] = React.useState<LinkPreview | null>(() =>
    url ? (memory.get(url) ?? readStored(url) ?? null) : null,
  );
  React.useEffect(() => {
    if (!url) return setP(null);
    if (memory.has(url)) return setP(memory.get(url)!);
    const stored = readStored(url);
    if (stored !== undefined) {
      memory.set(url, stored);
      return setP(stored);
    }
    let alive = true;
    let job = inflight.get(url);
    if (!job) {
      job = (async () =>
        (
          await apiRequest<{ preview: LinkPreview | null }>(
            'GET',
            `/v1/link-preview?url=${encodeURIComponent(url)}`,
            { token: await getAccessToken() },
          )
        ).preview)();
      inflight.set(url, job);
      void job
        .then((v) => {
          memory.set(url, v);
          try {
            localStorage.setItem(storeKey(url), JSON.stringify({ at: Date.now(), p: v }));
          } catch {
            /* storage full */
          }
        })
        .catch(() => undefined)
        .finally(() => inflight.delete(url));
    }
    job.then((v) => alive && setP(v)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [url, getAccessToken]);
  return p;
}
