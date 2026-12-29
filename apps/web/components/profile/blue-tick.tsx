'use client';
import * as React from 'react';
import { MAX_COMPLETE_IDS } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

// Names stand in dozens of places. Each tick asks for its person here, and the ones on a screen go
// to the server together (GET /v1/profiles/complete).
const FRESH_MS = 5 * 60_000;
type Token = () => Promise<string | null>;
/**
 * What each signed-in account knows. The work and the personal account can both be on screen
 * (docs/unified-app.md), so they never share or clear each other's answers.
 */
interface Asked {
  known: Map<string, { on: boolean; at: number }>;
  waiting: Set<string>;
  timer: ReturnType<typeof setTimeout> | null;
}
const accounts = new Map<string, Asked>();
const listeners = new Set<() => void>();

function askedBy(me: string): Asked {
  let a = accounts.get(me);
  if (!a) accounts.set(me, (a = { known: new Map(), waiting: new Set(), timer: null }));
  return a;
}

async function flush(a: Asked, getToken: Token) {
  a.timer = null;
  const ids = [...a.waiting].slice(0, MAX_COMPLETE_IDS);
  for (const id of ids) a.waiting.delete(id);
  if (a.waiting.size) a.timer = setTimeout(() => void flush(a, getToken), 60);
  const token = await getToken().catch(() => null);
  if (!token) return;
  const r = await apiRequest<{ userIds: string[] }>(
    'GET',
    `/v1/profiles/complete?ids=${ids.join(',')}`,
    { token },
  ).catch(() => null);
  const at = Date.now();
  // Not reachable: asked again in a minute.
  for (const id of ids)
    a.known.set(
      id,
      r ? { on: r.userIds.includes(id), at } : { on: false, at: at - FRESH_MS + 60_000 },
    );
  for (const f of listeners) f();
}

/** Somebody's profile changed (yours, usually): look again. */
export function forgetTick(userId: string) {
  for (const a of accounts.values()) a.known.delete(userId);
  for (const f of listeners) f();
}

export function useTick(userId: string | null | undefined): boolean {
  const { session, getAccessToken } = useAuth();
  const me = session ? `${session.tenant.tenantId}:${session.user.userId}` : '';
  const [, changed] = React.useReducer((n: number) => n + 1, 0);
  const ask = React.useCallback(() => {
    if (!me || !userId || !/^[a-f0-9]{24}$/.test(userId)) return;
    const a = askedBy(me);
    const hit = a.known.get(userId);
    if (hit && Date.now() - hit.at < FRESH_MS) return;
    a.waiting.add(userId);
    a.timer ??= setTimeout(() => void flush(a, getAccessToken), 60);
  }, [me, userId, getAccessToken]);
  React.useEffect(() => {
    ask();
    const f = () => {
      changed();
      ask();
    };
    listeners.add(f);
    return () => void listeners.delete(f);
  }, [ask]);
  return !!me && !!userId && !!accounts.get(me)?.known.get(userId)?.on;
}

/** The mark itself. It means "this profile is complete", never "this identity was checked". */
export function TickMark({ className, title = true }: { className?: string; title?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn('inline-block size-[1.05em] shrink-0 align-[-0.16em]', className)}
      {...(title ? { role: 'img', 'aria-label': 'Profile complete' } : { 'aria-hidden': true })}
      data-testid="blue-tick"
    >
      {title ? <title>Profile complete</title> : null}
      <path
        fill="#1D9BF0"
        d="M12 1.6l2.6 2 3.2-.4 1.2 3 3 1.2-.4 3.2 2 2.6-2 2.6.4 3.2-3 1.2-1.2 3-3.2-.4-2.6 2-2.6-2-3.2.4-1.2-3-3-1.2.4-3.2-2-2.6 2-2.6-.4-3.2 3-1.2 1.2-3 3.2.4z"
        transform="translate(1.2 -.05) scale(.9)"
      />
      <path
        d="M7.6 12.2l3 3 5.8-6.2"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Next to somebody's name (docs/profiles.md → Blue tick). Nothing while their profile has gaps. */
export function BlueTick({
  userId,
  className,
}: {
  userId: string | null | undefined;
  className?: string;
}) {
  return useTick(userId) ? <TickMark className={cn('ms-1', className)} /> : null;
}
