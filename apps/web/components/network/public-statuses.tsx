'use client';
import * as React from 'react';
import { ArrowLeft, ArrowRight, Clapperboard, Globe } from 'lucide-react';
import type { StatusDiscovery, StatusFeedPerson } from '@sampledge/contracts';
import { statusBackgroundCss } from '@sampledge/design-tokens';
import { Avatar, Button, Skeleton } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useNet } from '@/lib/network';
import { BlueTick } from '../profile/blue-tick';
import { ringLabel, StatusRing } from './status-ring';

// The row and the viewer look at the same page of it.
let before: string | null = null;
const listeners = new Set<() => void>();
const turn = (to: string | null) => {
  before = to;
  for (const f of listeners) f();
};
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** Public statuses of people you don't know yet (docs/network.md → Public statuses). */
export function usePublicStatuses(refreshing = false) {
  const at = React.useSyncExternalStore(
    subscribe,
    () => before,
    () => null,
  );
  const r = useNet<StatusDiscovery>(
    `/v1/network/statuses/discover${at ? `?before=${encodeURIComponent(at)}` : ''}`,
    ['statuses'],
  );
  const { reload } = r;
  // Nobody is told about a stranger's new status, so the row looks for itself now and then.
  React.useEffect(() => {
    if (!refreshing) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, 60_000);
    return () => clearInterval(t);
  }, [refreshing, reload]);
  const now = Date.now();
  const people = (r.data?.people ?? [])
    .map((p) => ({ ...p, statuses: p.statuses.filter((s) => Date.parse(s.expiresAt) > now) }))
    .filter((p) => p.statuses.length > 0);
  return { ...r, people, older: r.data?.next ?? null, first: !at };
}

function Tile({ p, onOpen }: { p: StatusFeedPerson; onOpen: () => void }) {
  const s = p.statuses.find((x) => !x.viewedByMe) ?? p.statuses.at(-1)!;
  const picture = s.kind === 'image' && s.media ? toApiUrl(s.media.url) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="public-status"
      aria-label={`${p.person.displayName}, public ${ringLabel(p.statuses)}`}
      className="group relative h-40 w-[104px] shrink-0 snap-start overflow-hidden rounded-2xl bg-neutral-900 text-start text-white shadow-sm transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none"
      style={picture ? undefined : { background: statusBackgroundCss(s.background) }}
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={picture}
          alt=""
          loading="lazy"
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
      ) : s.kind === 'video' ? (
        <Clapperboard className="absolute start-1/2 top-[42%] size-7 -translate-x-1/2 -translate-y-1/2 opacity-90" />
      ) : (
        <span className="absolute inset-x-2 top-12 line-clamp-3 break-words text-center text-[12px] font-semibold leading-4">
          {s.text}
        </span>
      )}
      <span
        aria-hidden
        className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/70"
      />
      <span className="absolute start-1.5 top-1.5">
        <StatusRing statuses={p.statuses} size="sm" badge={false}>
          <Avatar
            name={p.person.displayName}
            who={p.person.userId}
            src={p.person.avatarUrl ? toApiUrl(p.person.avatarUrl) : null}
            size="sm"
          />
        </StatusRing>
      </span>
      <span className="absolute inset-x-2 bottom-2 flex min-w-0 items-center text-[12px] font-semibold leading-4">
        <span className="truncate">{p.person.displayName}</span>
        <BlueTick userId={p.person.userId} />
      </span>
    </button>
  );
}

/** "Discover": what people you are not connected with share with everybody. */
export function PublicStatuses({ onOpen }: { onOpen: (author: string) => void }) {
  const { people, older, first, loading, data } = usePublicStatuses(true);
  if (!data && !loading) return null;
  return (
    <div className="mt-4 border-t border-border pt-3.5" data-testid="public-statuses">
      <div className="mb-2.5 flex items-center gap-2">
        <Globe className="size-4 shrink-0 text-accent" aria-hidden />
        <h3 className="text-label text-text">Discover</h3>
        <p className="min-w-0 flex-1 truncate text-meta text-text-subtle">
          Public statuses from everyone
        </p>
        {first ? null : (
          <Button size="sm" variant="ghost" onClick={() => turn(null)}>
            <ArrowLeft className="rtl:-scale-x-100" /> Newest
          </Button>
        )}
        {older ? (
          <Button size="sm" variant="ghost" onClick={() => turn(older)}>
            Older <ArrowRight className="rtl:-scale-x-100" />
          </Button>
        ) : null}
      </div>
      {!data ? (
        <Skeleton className="h-40 w-full rounded-2xl" />
      ) : people.length ? (
        <div className="flex snap-x gap-2.5 overflow-x-auto px-0.5 pb-1.5 pt-1">
          {people.map((p) => (
            <Tile key={p.person.userId} p={p} onOpen={() => onOpen(p.person.userId)} />
          ))}
        </div>
      ) : (
        <p className="rounded-2xl bg-surface-raised px-3.5 py-3 text-meta text-text-muted">
          No public statuses at the moment. Share one with everybody and be the first.
        </p>
      )}
    </div>
  );
}
