'use client';
import * as React from 'react';
import { MapPin } from 'lucide-react';
import { worldCategory } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { openCalendarEvent } from '@/lib/calendy';
import { useWorldActions, useWorldEvent } from '@/lib/world';
import './calendy.css';
import { CountdownPill, Cover, whenText } from './world-card';

/**
 * An event shared in a chat: read live for each reader, so a change shows everywhere and someone
 * the event isn't for sees nothing of it (docs/global-calendar.md → Sharing).
 */
export function EventLinkCard({ eventId, own }: { eventId: string; own: boolean }) {
  const { event: e, error } = useWorldEvent(eventId);
  const actions = useWorldActions();
  const frame = cn(
    'mt-1 w-[min(340px,100%)] overflow-hidden rounded-2xl border bg-surface text-left shadow-sm',
    own ? 'ml-auto border-accent/30' : 'border-border',
  );
  if (!e)
    return error ? (
      <p className={cn(frame, 'px-3 py-2.5 text-meta text-text-muted')}>
        This event isn’t shared with you, or it was deleted.
      </p>
    ) : null;
  return (
    <div className={frame} data-testid="event-link-card">
      <button
        type="button"
        onClick={() => openCalendarEvent(e.eventId)}
        aria-label={`Open ${e.title}`}
        className="block w-full text-left"
      >
        <Cover cover={e.cover} coverUrl={e.coverUrl} className="h-36 w-full">
          <CountdownPill e={e} className="absolute right-3 top-3" />
          <span className="absolute inset-x-3 bottom-2.5 flex items-end gap-2">
            <span aria-hidden className="text-2xl">
              {worldCategory(e.category).emoji}
            </span>
            <span className="line-clamp-2 font-display text-title font-bold leading-snug text-white">
              {e.title}
            </span>
          </span>
        </Cover>
        <span className="flex flex-col gap-0.5 px-3 pb-1 pt-2.5">
          <span className="text-label text-text">{whenText(e)}</span>
          {e.location || e.city ? (
            <span className="flex items-center gap-1 text-meta text-text-muted">
              <MapPin className="size-3 shrink-0" />
              <span className="truncate">{[e.location, e.city].filter(Boolean).join(', ')}</span>
            </span>
          ) : null}
          <span className="truncate text-meta text-text-muted">
            By {e.organizer.name}
            {e.counts.going ? ` · ${e.counts.going} going` : ''}
          </span>
        </span>
      </button>
      {e.status === 'live' ? (
        <div className="flex gap-1.5 p-2.5 pt-1.5">
          {(
            [
              ['going', e.registration.required ? 'Register' : 'Going'],
              ['interested', 'Interested'],
            ] as const
          ).map(([a, label]) => (
            <button
              key={a}
              type="button"
              aria-pressed={e.mine.answer === a}
              onClick={() => void actions.mine(e, { answer: e.mine.answer === a ? null : a })}
              className={cn(
                'h-8 flex-1 rounded-full border text-meta font-semibold transition-colors',
                e.mine.answer === a
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border text-text hover:bg-surface-raised',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      ) : (
        <p className="px-3 pb-2.5 text-meta text-text-muted">
          {e.status === 'cancelled' ? 'Cancelled by the organizer.' : 'No longer available.'}
        </p>
      )}
    </div>
  );
}
