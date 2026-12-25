'use client';
import * as React from 'react';
import { CalendarPlus, MapPin, Repeat, UserRound } from 'lucide-react';
import {
  calendarLink,
  describeCalendyRepeat,
  nextWorldOccurrence,
  timeZoneName,
  worldCategory,
  type PublicWorldEvent,
} from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { calendarFormat, useNow } from '@/lib/calendy';
import './calendy.css';
import { TimeLeft } from './clock';
import { exportEvents } from './event-dialogs';
import { Cover, Flags, whenText } from './world-card';

/** A public event for someone who isn't signed in. */
export function PublicEvent({ e }: { e: PublicWorldEvent }) {
  // The server doesn't know the reader's time zone: times are drawn in the browser.
  const [here, setHere] = React.useState(false);
  React.useEffect(() => setHere(true), []);
  const now = useNow(1000);
  const next = here ? nextWorldOccurrence(e, now) : null;
  const cat = worldCategory(e.category);
  return (
    <article
      className="w-full max-w-xl overflow-hidden rounded-3xl border border-border bg-surface shadow-xl"
      data-testid="public-event"
    >
      <Cover cover={e.cover} coverUrl={e.coverUrl} className="min-h-[240px]">
        <div className="flex min-h-[240px] flex-col justify-end gap-3 p-6">
          <span className="self-start rounded-full bg-black/45 px-3 py-1 text-meta font-semibold">
            {cat.emoji} {cat.label}
          </span>
          <h1 className="font-display text-[1.8rem] font-extrabold leading-tight">{e.title}</h1>
          {e.status === 'cancelled' ? (
            <p className="font-bold">Cancelled by the organizer</p>
          ) : next && next.start > now ? (
            <TimeLeft to={next.start} now={now} />
          ) : null}
        </div>
      </Cover>
      <div className="flex flex-col gap-3 p-6">
        <p className="min-h-[3rem] text-title font-semibold">
          {here ? (
            <>
              {whenText(e, true)}
              {!e.allDay ? (
                <span className="block text-meta font-normal text-text-muted">
                  Your time, {timeZoneName(calendarFormat.zone)}
                </span>
              ) : null}
            </>
          ) : null}
        </p>
        <ul className="flex flex-col gap-2 text-body text-text">
          {e.location || e.city ? (
            <li className="flex items-center gap-2">
              <MapPin className="size-4 text-text-muted" />
              {[e.location, e.city].filter(Boolean).join(', ')} <Flags codes={e.countries} />
            </li>
          ) : null}
          {e.repeat ? (
            <li className="flex items-center gap-2">
              <Repeat className="size-4 text-text-muted" />
              {describeCalendyRepeat(e.repeat, e.date)}
            </li>
          ) : null}
          <li className="flex items-center gap-2">
            <UserRound className="size-4 text-text-muted" /> {e.organizer.name}
            {e.organizer.organization ? `, ${e.organizer.organization}` : ''}
          </li>
        </ul>
        {e.description ? (
          <p className="whitespace-pre-wrap break-words text-body text-text">{e.description}</p>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-2">
          <a
            href={calendarLink(e.eventId)}
            className="inline-flex h-10 items-center rounded-full bg-accent px-6 text-label font-semibold text-accent-fg"
          >
            Open in SampConnect
          </a>
          <Button variant="secondary" onClick={() => exportEvents([{ ...e, link: null }])}>
            <CalendarPlus /> Add to my calendar
          </Button>
        </div>
      </div>
    </article>
  );
}
