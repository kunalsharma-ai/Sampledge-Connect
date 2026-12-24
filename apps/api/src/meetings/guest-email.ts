import { addToCalendarLinks } from '@sampledge/contracts';
import {
  BRAND_GREEN,
  LOGO_CID,
  SAMPCONNECT_BRAND,
  renderMail,
  type MailBrand,
  type MailContent,
} from '../mail/layout.js';

/** Meeting emails: invitations and changes for guests, entry codes, and bookings for the host. */
export type GuestEmailKind = 'invite' | 'updated' | 'cancelled' | 'cancelled-for-you' | 'reminder';

export interface GuestEmailInput {
  title: string;
  agenda: string;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  organizerName: string;
  organizationName: string;
  /** The organization's app name; null hides the product credit (white-label). */
  poweredBy: string | null;
  /** Absolute address of the company's logo (shown at the top), null without one. */
  organizationLogoUrl?: string | null;
  /** The organization's colour (`mailColor`); SampConnect's green without one. */
  color?: string;
  guestName: string;
  url: string;
  /** Recurring meetings: "Weekly on Tuesday" (the times are the next meeting's). */
  recurrence?: string | null;
  /** The email is about one meeting of a series, not the whole series. */
  occurrenceOnly?: boolean;
  /** "In person: 12 MG Road" or "Meeting link: https://…" (booked meetings). */
  place?: string | null;
  /** Reminders: minutes left before the start. */
  minutesBefore?: number;
}

type Organization = Pick<
  GuestEmailInput,
  'organizationName' | 'organizationLogoUrl' | 'poweredBy' | 'color'
>;
export const meetingBrand = (i: Organization): MailBrand => ({
  appName: i.poweredBy ?? 'SampConnect',
  organizationName: i.organizationName,
  logoUrl: i.organizationLogoUrl ?? (i.poweredBy === 'SampConnect' ? LOGO_CID : null),
  color: i.color ?? BRAND_GREEN,
  supportEmail: null,
  supportUrl: null,
  poweredBy: !!i.poweredBy,
});

/** The guest page with a one-click answer: the page records it and shows the meeting. */
export function rsvpUrl(url: string, response: 'accepted' | 'tentative' | 'declined') {
  return `${url}${url.includes('?') ? '&' : '?'}rsvp=${response}`;
}

/** "24 hours", "1 hour", "15 minutes". */
export function beforeLabel(minutes: number) {
  if (minutes % 60 === 0) {
    const h = minutes / 60;
    return `${h} hour${h === 1 ? '' : 's'}`;
  }
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

/** "Monday 24 November 2026, 10:00 – 10:30 (Europe/London)" in the meeting's time zone. */
export function formatWhen(startsAt: Date, endsAt: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });
  const sameDay = day.format(startsAt) === day.format(endsAt);
  const end = sameDay ? time.format(endsAt) : `${day.format(endsAt)}, ${time.format(endsAt)}`;
  return `${day.format(startsAt)}, ${time.format(startsAt)} – ${end} (${timeZone})`;
}

export function guestEmail(kind: GuestEmailKind, i: GuestEmailInput) {
  const when = formatWhen(i.startsAt, i.endsAt, i.timeZone);
  const cancelled = kind === 'cancelled' || kind === 'cancelled-for-you';
  const subject =
    kind === 'invite'
      ? `Invitation: ${i.title}${i.recurrence ? ` (${i.recurrence})` : ''}`
      : kind === 'updated'
        ? `Updated invitation: ${i.title}`
        : kind === 'reminder'
          ? `Reminder: ${i.title} starts in ${beforeLabel(i.minutesBefore ?? 60)}`
          : `Cancelled: ${i.title}`;
  const one = !!i.recurrence && !!i.occurrenceOnly;
  const what = i.recurrence
    ? one
      ? 'one meeting in this series'
      : 'this meeting series'
    : 'this meeting';
  const lead =
    kind === 'invite'
      ? `${i.organizerName} from ${i.organizationName} invited you to a ${i.recurrence ? 'recurring meeting' : 'meeting'}.`
      : kind === 'updated'
        ? `${i.organizerName} changed ${what}. Your calendar copy updates when you open the attached invite.`
        : kind === 'reminder'
          ? `Your meeting with ${i.organizerName} from ${i.organizationName} starts in ${beforeLabel(i.minutesBefore ?? 60)}.`
          : kind === 'cancelled'
            ? `${i.organizerName} cancelled ${what}.${one ? ' The other meetings go ahead as planned.' : ''}`
            : `${i.organizerName} removed you from ${what}, so your join link no longer works.`;
  const repeats = i.recurrence ? `Repeats: ${i.recurrence}` : null;
  const whenLabel = i.recurrence && !one && !cancelled ? `Next: ${when}` : when;
  const how =
    'No account or app needed, whatever email you use (Gmail, Outlook, Zoho or any other): open the link in Chrome, Edge, Firefox or Safari on a computer or phone. The host lets you in when the meeting starts.';
  const answer = kind === 'invite' || kind === 'updated';
  const cal = !cancelled
    ? addToCalendarLinks({
        title: i.title,
        startsAt: i.startsAt,
        endsAt: i.endsAt,
        details: [i.agenda, i.place, `Join: ${i.url}`].filter(Boolean).join('\n\n'),
        location: i.url,
      })
    : null;

  const text = [
    `Hi ${i.guestName},`,
    '',
    lead,
    '',
    i.title,
    whenLabel,
    ...(repeats ? [repeats] : []),
    ...(i.place && !cancelled ? [i.place] : []),
    ...(i.agenda && !cancelled ? ['', i.agenda] : []),
    ...(answer
      ? [
          '',
          `Going: ${rsvpUrl(i.url, 'accepted')}`,
          `Maybe: ${rsvpUrl(i.url, 'tentative')}`,
          `Not going: ${rsvpUrl(i.url, 'declined')}`,
        ]
      : []),
    ...(cancelled ? [] : ['', `Join the meeting: ${i.url}`, '', how]),
    ...(cal
      ? [
          '',
          // Reminders carry no calendar file.
          answer
            ? 'Add to your calendar (or open the attached invite.ics in Apple Calendar, Zoho and others):'
            : 'Add to your calendar:',
          `Google: ${cal.google}`,
          `Outlook: ${cal.outlook}`,
          `Microsoft 365: ${cal.office365}`,
        ]
      : []),
    '',
    i.poweredBy
      ? `Sent by ${i.organizationName} with ${i.poweredBy}.`
      : `Sent by ${i.organizationName}.`,
  ].join('\n');

  const mail = renderMail(
    { name: i.guestName, email: '' },
    subject,
    meetingBrand(i),
    {
      ...LOOK[kind],
      preview: cancelled ? lead : `${whenLabel}. ${lead}`,
      paragraphs: [lead],
      event: {
        title: i.title,
        startsAt: i.startsAt,
        timeZone: i.timeZone,
        cancelled,
        lines: [
          whenLabel,
          ...(repeats ? [repeats] : []),
          ...(i.place && !cancelled ? [i.place] : []),
        ],
      },
      ...(i.agenda && !cancelled ? { quote: { label: 'Agenda', text: i.agenda } } : {}),
      ...(answer
        ? {
            choices: {
              label: 'Will you join?',
              items: [
                { label: 'Accept', url: rsvpUrl(i.url, 'accepted'), kind: 'yes' as const },
                { label: 'Maybe', url: rsvpUrl(i.url, 'tentative'), kind: 'maybe' as const },
                { label: 'Decline', url: rsvpUrl(i.url, 'declined'), kind: 'no' as const },
              ],
            },
          }
        : {}),
      ...(cancelled ? {} : { button: { label: 'Join meeting', url: i.url }, note: how }),
      ...(cal
        ? {
            links: {
              label: 'Add to calendar:',
              items: [
                { label: 'Google', url: cal.google },
                { label: 'Outlook', url: cal.outlook },
                { label: 'Microsoft 365', url: cal.office365 },
              ],
              ...(answer ? { after: 'Apple, Zoho and others: open the attached invite.ics' } : {}),
            },
          }
        : {}),
    },
    text,
  );
  return { subject, text, html: mail.html };
}

const LOOK: Record<GuestEmailKind, Pick<MailContent, 'art' | 'tone' | 'eyebrow' | 'title'>> = {
  invite: {
    art: 'meeting',
    tone: 'meeting',
    eyebrow: 'Meeting invitation',
    title: 'You’re invited',
  },
  updated: {
    art: 'meeting-changed',
    tone: 'meeting',
    eyebrow: 'Meeting updated',
    title: 'The details have changed',
  },
  reminder: {
    art: 'meeting-soon',
    tone: 'meeting',
    eyebrow: 'Reminder',
    title: 'Your meeting is coming up',
  },
  cancelled: {
    art: 'meeting-cancelled',
    tone: 'muted',
    eyebrow: 'Meeting cancelled',
    title: 'This meeting won’t take place',
  },
  'cancelled-for-you': {
    art: 'meeting-cancelled',
    tone: 'muted',
    eyebrow: 'Meeting update',
    title: 'You’re no longer on the guest list',
  },
};

/** The one-time code someone asked for on a meeting's guest link page. */
export function guestCodeEmail(i: {
  code: string;
  minutes: number;
  guestName: string;
  title: string;
  organizationName: string;
  poweredBy: string | null;
  organizationLogoUrl?: string | null;
  color?: string;
}) {
  const subject = `${i.code} is your code to join ${i.title}`;
  const lead = `Use this code to join "${i.title}" with ${i.organizationName}. It works for ${i.minutes} minutes.`;
  const ignore = "If you didn't ask for it, ignore this email: nobody gets in without the code.";
  const text = [
    `Hi ${i.guestName},`,
    '',
    lead,
    '',
    i.code,
    '',
    ignore,
    '',
    i.poweredBy
      ? `Sent by ${i.organizationName} with ${i.poweredBy}.`
      : `Sent by ${i.organizationName}.`,
  ].join('\n');
  const { html } = renderMail(
    { name: i.guestName, email: '' },
    subject,
    meetingBrand(i),
    {
      art: 'meeting-code',
      tone: 'meeting',
      eyebrow: 'Meeting access',
      preview: `It works for ${i.minutes} minutes.`,
      title: 'Your code to join',
      paragraphs: [lead],
      code: { value: i.code, caption: `Works for ${i.minutes} minutes` },
      note: ignore,
    },
    text,
  );
  return { subject, text, html };
}

/** The organizer's email about a booking from one of their booking links. */
export function hostBookingEmail(
  kind: 'booked' | 'moved' | 'cancelled',
  i: {
    hostName: string;
    title: string;
    agenda: string;
    startsAt: Date;
    endsAt: Date;
    timeZone: string;
    guests: string[];
    place: string | null;
    url: string;
    brand?: MailBrand;
  },
) {
  const when = formatWhen(i.startsAt, i.endsAt, i.timeZone);
  const subject =
    kind === 'booked'
      ? `New booking: ${i.title}`
      : kind === 'moved'
        ? `Booking moved: ${i.title}`
        : `Booking cancelled: ${i.title}`;
  const lead =
    kind === 'booked'
      ? 'Someone booked a meeting with you through your booking link. It is in your SampConnect calendar.'
      : kind === 'moved'
        ? 'Your client moved this meeting to a new time. Your calendar is up to date.'
        : 'Your client cancelled this meeting. The time is free again on your booking link.';
  const lines = [
    `Hi ${i.hostName},`,
    '',
    lead,
    '',
    i.title,
    when,
    ...(i.place ? [i.place] : []),
    ...(i.guests.length ? ['', `Guests: ${i.guests.join(', ')}`] : []),
    ...(i.agenda && kind !== 'cancelled' ? ['', i.agenda] : []),
    '',
    `Open in SampConnect: ${i.url}`,
  ];
  const gone = kind === 'cancelled';
  const text = lines.join('\n');
  const { html } = renderMail(
    { name: i.hostName, email: '' },
    subject,
    i.brand ?? SAMPCONNECT_BRAND,
    {
      art:
        kind === 'booked' ? 'booking' : kind === 'moved' ? 'meeting-changed' : 'meeting-cancelled',
      tone: gone ? 'muted' : 'meeting',
      eyebrow: 'Booking link',
      preview: `${i.title}, ${when}`,
      title:
        kind === 'booked'
          ? 'You have a new booking'
          : kind === 'moved'
            ? 'A booking has a new time'
            : 'A booking was cancelled',
      paragraphs: [lead],
      event: {
        title: i.title,
        startsAt: i.startsAt,
        timeZone: i.timeZone,
        cancelled: gone,
        lines: [
          when,
          ...(i.place ? [i.place] : []),
          ...(i.guests.length ? [`Guests: ${i.guests.join(', ')}`] : []),
        ],
      },
      ...(i.agenda && !gone ? { quote: { label: 'Notes', text: i.agenda } } : {}),
      button: { label: 'Open in SampConnect', url: i.url },
    },
    text,
  );
  return { subject, text, html };
}
