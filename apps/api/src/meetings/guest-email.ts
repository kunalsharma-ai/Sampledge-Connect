import { addToCalendarLinks } from '@sampledge/contracts';

/**
 * Invite, update and cancellation emails for external guests. Plain, table-based HTML that
 * renders in every mail client, plus a text version. All user text is escaped.
 */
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

/** The company's logo above the email, when it has one (an image address, never a data URL). */
function logoRow(url: string | null | undefined, name: string) {
  return url && /^https?:\/\//.test(url)
    ? `<tr><td style="padding:0 0 18px"><img src="${esc(url)}" alt="${esc(name)}" height="40" style="display:block;height:40px;max-width:200px;border:0"></td></tr>`
    : '';
}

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

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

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
          'Add to your calendar (or open the attached invite.ics in Apple Calendar, Zoho and others):',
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

  const pill = (href: string, label: string, bg: string, fg: string) =>
    `<a href="${esc(href)}" style="display:inline-block;background:${bg};color:${fg};text-decoration:none;font-weight:600;font-size:14px;padding:9px 16px;border-radius:999px;margin:0 6px 6px 0;border:1px solid #d1d5db">${label}</a>`;
  const rsvpRow = answer
    ? `<tr><td style="padding:16px 0 2px;color:#111827;font-size:14px;font-weight:600">Will you join?</td></tr>
       <tr><td style="padding:6px 0 4px">${pill(rsvpUrl(i.url, 'accepted'), '✓ Accept', '#16a34a', '#ffffff')}${pill(rsvpUrl(i.url, 'tentative'), 'Maybe', '#ffffff', '#374151')}${pill(rsvpUrl(i.url, 'declined'), '✕ Decline', '#ffffff', '#b91c1c')}</td></tr>`
    : '';
  const calRow = cal
    ? `<tr><td style="padding:14px 0 2px;color:#6b7280;font-size:13px">Add to calendar: <a href="${esc(cal.google)}" style="color:#2563eb">Google</a> · <a href="${esc(cal.outlook)}" style="color:#2563eb">Outlook</a> · <a href="${esc(cal.office365)}" style="color:#2563eb">Microsoft 365</a> · Apple, Zoho and others: open the attached invite.ics</td></tr>`
    : '';
  const button = cancelled
    ? ''
    : `${rsvpRow}<tr><td style="padding:12px 0 4px"><a href="${esc(i.url)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px">Join meeting</a></td></tr>
       ${calRow}
       <tr><td style="padding:8px 0 0;color:#6b7280;font-size:13px;line-height:19px">${esc(how)}</td></tr>
       <tr><td style="padding:12px 0 0;color:#6b7280;font-size:12px;word-break:break-all">Or paste this link into your browser: ${esc(i.url)}</td></tr>`;
  const agenda =
    i.agenda && !cancelled
      ? `<tr><td style="padding:12px 0 0;color:#374151;font-size:14px;line-height:21px;white-space:pre-wrap">${esc(i.agenda)}</td></tr>`
      : '';
  const html = `<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;padding:28px">
${logoRow(i.organizationLogoUrl, i.organizationName)}
<tr><td style="color:#111827;font-size:15px;line-height:22px">Hi ${esc(i.guestName)},</td></tr>
<tr><td style="padding:8px 0 16px;color:#374151;font-size:15px;line-height:22px">${esc(lead)}</td></tr>
<tr><td style="color:#111827;font-size:20px;font-weight:700;line-height:26px${cancelled ? ';text-decoration:line-through' : ''}">${esc(i.title)}</td></tr>
<tr><td style="padding:6px 0 0;color:#374151;font-size:14px;line-height:21px">${esc(whenLabel)}</td></tr>
${repeats ? `<tr><td style="padding:2px 0 0;color:#374151;font-size:14px;line-height:21px">${esc(repeats)}</td></tr>` : ''}
${i.place && !cancelled ? `<tr><td style="padding:2px 0 0;color:#374151;font-size:14px;line-height:21px;word-break:break-all">${esc(i.place)}</td></tr>` : ''}
${agenda}
${button}
<tr><td style="padding:24px 0 0;color:#9ca3af;font-size:12px">Sent by ${esc(i.organizationName)}${i.poweredBy ? ` with ${esc(i.poweredBy)}` : ''}.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

/** The one-time code someone asked for on a meeting's guest link page. */
export function guestCodeEmail(i: {
  code: string;
  minutes: number;
  guestName: string;
  title: string;
  organizationName: string;
  poweredBy: string | null;
  organizationLogoUrl?: string | null;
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
  const html = `<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:28px">
${logoRow(i.organizationLogoUrl, i.organizationName)}
<tr><td style="color:#111827;font-size:15px;line-height:22px">Hi ${esc(i.guestName)},</td></tr>
<tr><td style="padding:8px 0 16px;color:#374151;font-size:15px;line-height:22px">${esc(lead)}</td></tr>
<tr><td style="padding:4px 0 16px;color:#111827;font-size:34px;font-weight:700;letter-spacing:8px;font-family:ui-monospace,Menlo,Consolas,monospace">${esc(i.code)}</td></tr>
<tr><td style="color:#6b7280;font-size:13px;line-height:19px">${esc(ignore)}</td></tr>
<tr><td style="padding:24px 0 0;color:#9ca3af;font-size:12px">Sent by ${esc(i.organizationName)}${i.poweredBy ? ` with ${esc(i.poweredBy)}` : ''}.</td></tr>
</table></td></tr></table></body></html>`;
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
  const html = `<!doctype html><html><body style="margin:0;background:#f5f3ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;padding:28px">
<tr><td style="color:#111827;font-size:15px">Hi ${esc(i.hostName)},</td></tr>
<tr><td style="padding:8px 0 16px;color:#374151;font-size:15px;line-height:22px">${esc(lead)}</td></tr>
<tr><td style="color:#111827;font-size:20px;font-weight:700${kind === 'cancelled' ? ';text-decoration:line-through' : ''}">${esc(i.title)}</td></tr>
<tr><td style="padding:6px 0 0;color:#374151;font-size:14px">${esc(when)}</td></tr>
${i.place ? `<tr><td style="padding:2px 0 0;color:#374151;font-size:14px;word-break:break-all">${esc(i.place)}</td></tr>` : ''}
${i.guests.length ? `<tr><td style="padding:10px 0 0;color:#374151;font-size:14px">Guests: ${esc(i.guests.join(', '))}</td></tr>` : ''}
${i.agenda && kind !== 'cancelled' ? `<tr><td style="padding:12px 0 0;color:#374151;font-size:14px;line-height:21px;white-space:pre-wrap">${esc(i.agenda)}</td></tr>` : ''}
<tr><td style="padding:16px 0 0"><a href="${esc(i.url)}" style="display:inline-block;background:#7c3aed;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:8px">Open in SampConnect</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text: lines.join('\n'), html };
}
