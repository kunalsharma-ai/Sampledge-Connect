/**
 * "Add to calendar" links for people outside the organization: Google Calendar, Outlook.com,
 * Microsoft 365 and Yahoo open a prefilled new event. Apple Calendar, Zoho Calendar, Thunderbird
 * and every other calendar use the .ics file instead (it is also attached to invitation emails).
 */
export interface CalendarLinkEvent {
  title: string;
  startsAt: Date | string;
  endsAt: Date | string;
  /** Agenda and join instructions. */
  details: string;
  /** Join link or address. */
  location?: string | null;
}

export interface AddToCalendarLinks {
  google: string;
  outlook: string;
  office365: string;
  yahoo: string;
}

const compact = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

export function addToCalendarLinks(e: CalendarLinkEvent): AddToCalendarLinks {
  const start = new Date(e.startsAt);
  const end = new Date(e.endsAt);
  const details = e.details.slice(0, 1500);
  const loc = e.location ?? '';
  const google = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${compact(start)}/${compact(end)}`,
    details,
    location: loc,
  });
  const ms = (host: string) =>
    `https://${host}/calendar/0/action/compose?${new URLSearchParams({
      path: '/calendar/action/compose',
      rru: 'addevent',
      subject: e.title,
      startdt: start.toISOString(),
      enddt: end.toISOString(),
      body: details,
      location: loc,
    })}`;
  const yahoo = new URLSearchParams({
    v: '60',
    title: e.title,
    st: compact(start),
    et: compact(end),
    desc: details,
    in_loc: loc,
  });
  return {
    google: `https://calendar.google.com/calendar/render?${google}`,
    outlook: ms('outlook.live.com'),
    office365: ms('outlook.office.com'),
    yahoo: `https://calendar.yahoo.com/?${yahoo}`,
  };
}
