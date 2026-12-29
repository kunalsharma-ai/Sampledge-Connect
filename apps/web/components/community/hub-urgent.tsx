'use client';
import * as React from 'react';
import { CheckCheck, Siren, X } from 'lucide-react';
import { useHubActions, useHubUrgent, type HubFocus } from '@/lib/community-hub';
import { useRun } from './hub-ui';

/**
 * Urgent notices of the company, above every screen until they are read. One that asks to be
 * confirmed has no close button: only "I have read this" takes it away.
 */
export function HubUrgentBar({ on, go }: { on: boolean; go: (f: HubFocus) => void }) {
  const act = useHubActions();
  const run = useRun();
  const { data, refresh } = useHubUrgent(on);
  const [gone, setGone] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const items = (on && data?.items.filter((p) => !gone.includes(p.postId))) || [];
  const p = items[0];
  if (!p) return null;
  const mustAck = !!p.announcement?.mustAck;
  const done = async () => {
    setBusy(true);
    const ok = await run(
      mustAck ? act.engage(p.postId, { ack: true }) : act.seen([p.postId]),
      'Couldn’t confirm it',
      mustAck ? 'Confirmed' : undefined,
    );
    setBusy(false);
    if (!ok) return;
    setGone((l) => [...l, p.postId]);
    void refresh();
  };
  return (
    <section
      role="alert"
      aria-label="Urgent notice"
      data-testid="hub-urgent"
      className="relative z-[41] flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 bg-[#B91C1C] px-3 py-2 text-white sm:px-5"
    >
      <Siren className="size-5 shrink-0" aria-hidden />
      <button
        type="button"
        onClick={() => go({ view: 'post', postId: p.postId })}
        className="min-w-0 flex-1 basis-48 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <span className="block truncate text-label font-semibold">
          {p.title || p.text || 'Urgent notice'}
        </span>
        <span className="block truncate text-meta text-white/90">
          {p.author.name} · {p.channel.name}
          {items.length > 1 ? ` · 1 of ${items.length}` : ''}
        </span>
      </button>
      <span className="ml-auto flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => go({ view: 'post', postId: p.postId })}
          className="h-9 rounded-full px-3 text-label font-medium text-white ring-1 ring-white/60 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          Read it
        </button>
        {mustAck ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void done()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-label font-medium text-[#7F1D1D] hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#B91C1C] disabled:opacity-60"
          >
            <CheckCheck className="size-4" aria-hidden /> I have read this
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            aria-label="Close"
            onClick={() => void done()}
            className="flex size-9 items-center justify-center rounded-full hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
      </span>
    </section>
  );
}
