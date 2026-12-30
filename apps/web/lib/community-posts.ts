'use client';
import * as React from 'react';
import { CP_REACTIONS, type CpPost, type CpReaction, type CpSetup } from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

/** Community Posts (docs/community-posts.md): what the screens ask, in both SampConnects. */

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export function useCpApi() {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async <T>(method: Method, path = '', body?: unknown) =>
      apiRequest<T>(method, `/v1/community-posts${path}`, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
}
export type CpCall = ReturnType<typeof useCpApi>;

let kept: CpSetup | null = null;
/** The communities and what is switched on; the last answer until the new one is here. */
export function useCpSetup() {
  const call = useCpApi();
  const [setup, setSetup] = React.useState<CpSetup | null>(kept);
  const [error, setError] = React.useState<string | null>(null);
  const take = React.useCallback((s: CpSetup) => {
    kept = s;
    setSetup(s);
  }, []);
  const load = React.useCallback(
    () =>
      call<CpSetup>('GET', '/setup').then(
        (s) => {
          take(s);
          setError(null);
        },
        (e: Error) => setError(e.message),
      ),
    [call, take],
  );
  React.useEffect(() => void load(), [load]);
  return { setup, setSetup: take, error, reload: load };
}

/** Tells the server which posts were on the screen, a few at a time. */
const waiting = new Set<string>();
const told = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
export function useSeen(post: Pick<CpPost, 'postId' | 'mine'>) {
  const call = useCpApi();
  const ref = React.useRef<HTMLElement | null>(null);
  const { postId } = post;
  const seen = post.mine.seen;
  React.useEffect(() => {
    const el = ref.current;
    if (!el || seen || told.has(postId)) return;
    let stay: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(
      ([e]) => {
        clearTimeout(stay);
        if (!e?.isIntersecting) return;
        stay = setTimeout(() => {
          io.disconnect();
          if (told.has(postId)) return;
          told.add(postId);
          waiting.add(postId);
          clearTimeout(timer);
          timer = setTimeout(() => {
            const ids = [...waiting].slice(0, 20);
            waiting.clear();
            call('POST', '/seen', { ids }).catch(() => ids.forEach((x) => told.delete(x)));
          }, 1500);
        }, 700);
      },
      { rootMargin: '-25% 0px -25% 0px' },
    );
    io.observe(el);
    return () => {
      clearTimeout(stay);
      io.disconnect();
    };
  }, [postId, seen, call]);
  return ref;
}

/** The same post with my reaction changed, before the server answered. */
export function withReaction(p: CpPost, reaction: CpReaction | null): CpPost {
  const reactions = { ...p.reactions };
  if (p.mine.reaction) reactions[p.mine.reaction] = (reactions[p.mine.reaction] ?? 1) - 1;
  if (reaction) reactions[reaction] = (reactions[reaction] ?? 0) + 1;
  return { ...p, reactions, mine: { ...p.mine, reaction } };
}
/** The most used first. */
export function reactionsOf(p: Pick<CpPost, 'reactions'>) {
  const list = (Object.keys(CP_REACTIONS) as CpReaction[])
    .map((id) => ({ id, n: p.reactions[id] ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  return { list, total: list.reduce((n, x) => n + x.n, 0) };
}
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};
export const clock = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Leads to one post from anywhere (components/workspace/workspace.tsx listens). */
export const cpFocusOf = (messageId: string | null) => messageId?.split(':')[1] ?? null;
