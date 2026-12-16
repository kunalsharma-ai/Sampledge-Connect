'use client';
import * as React from 'react';
import { CalendarPlus } from 'lucide-react';
import { addToCalendarLinks, type CalendarLinkEvent } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

/**
 * "Add to calendar" for people outside the organization: Google, Outlook.com and Microsoft 365
 * open a prefilled event; Apple Calendar, Zoho and the rest take the .ics file.
 */
export function AddToCalendar({
  event,
  icsUrl,
  className,
}: {
  event: CalendarLinkEvent;
  icsUrl: string;
  className?: string;
}) {
  const links = React.useMemo(() => addToCalendarLinks(event), [event]);
  const chip =
    'inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-meta font-semibold text-text transition-colors hover:border-accent/50 hover:bg-accent-soft hover:text-accent';
  return (
    <div className={cn('space-y-2', className)} data-testid="add-to-calendar">
      <p className="flex items-center gap-1.5 text-label text-text">
        <CalendarPlus className="size-4 text-accent" /> Add to your calendar
      </p>
      <div className="flex flex-wrap gap-2">
        <a className={chip} href={links.google} target="_blank" rel="noopener noreferrer">
          <Dot color="#4285F4" /> Google
        </a>
        <a className={chip} href={links.outlook} target="_blank" rel="noopener noreferrer">
          <Dot color="#0A64D2" /> Outlook
        </a>
        <a className={chip} href={links.office365} target="_blank" rel="noopener noreferrer">
          <Dot color="#D83B01" /> Microsoft 365
        </a>
        <a className={chip} href={icsUrl} data-testid="add-to-calendar-ics">
          <Dot color="#8E8E93" /> Apple, Zoho &amp; others (.ics)
        </a>
      </div>
    </div>
  );
}

function Dot({ color }: { color: string }) {
  return <span className="size-2 rounded-full" style={{ background: color }} aria-hidden />;
}
