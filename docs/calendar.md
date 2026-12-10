# Calendar & Meetings

One place for every meeting: ones you schedule in SampConnect, ones clients book through your
booking links, and ones booked in SampForce. Web: the **Calendar & Meetings** module. Phone: More →
Calendar & Meetings (and Home → Calendar).

## What you see

- **Views**: Day, Week, Month, Year (heat map), Agenda and Upcoming (web); Agenda, Month and
  Upcoming (phone).
- **Statistics** from real data only: scheduled this month, today, upcoming, completed, pending,
  rescheduled, cancelled, missed, and free slots in the next 7 days, plus meetings per day.
  `GET /v1/schedule/stats?from=&to=`.
- **Search and filters**: client, company, title, type (category), status, source.
- **Colour-coded status**: Confirmed green, Pending yellow, Completed blue, Cancelled red,
  Rescheduled orange, Missed grey. A warning icon marks a meeting whose SampForce sync failed.
- **Busy time**: your own blocks, company-wide blocks (admins), blocks made in SampForce, breaks
  and days off. A colleague's calendar shows busy times only.
- **Details panel** (web) / **Calendar card** on the meeting screen (phone): Join, Open chat, Copy
  guest link (for people outside the organization, see [guests.md](guests.md#guest-link-anyone-with-the-link)), People & RSVP, Reschedule, Cancel; client card; source, SampForce reference, sync
  state with Retry, View CRM record; status; outcome and internal notes (never shown to clients,
  never sent to SampForce); earlier meetings with the same client; Schedule follow-up.
- **Export**: ICS and CSV for the visible range (`/v1/schedule/export.ics|csv`), PDF via print.

## Statuses

`calendar.state` on a meeting is `confirmed | tentative | completed | missed` (or null = confirmed).
Cancelled comes from the meeting itself, Rescheduled from a time change after booking.
Five minutes after a meeting ends the outcome sweep sets **completed** when a call took place in its
chat, otherwise **missed** (meetings with an in-person location are left alone). A person's own
choice is never overwritten.

## Availability (`/v1/schedule/prefs`)

Working hours per day (`/v1/me/working-hours`) plus: breaks, days off (holidays), date changes
(other hours or a day off on one date), gap between meetings, daily limit, default length,
reminders (up to 5 of 24 h, 12 h, 1 h, 30, 15, 10, 5 min, at start) and your own categories.
Everything that offers free times uses the same engine (`apps/api/src/calendar/availability.ts`):
Find a time, booking links and the statistics. Double bookings are refused on the server with a
lock per host and minute.

## Booking links

Settings → Booking links (web) or the link icon on the calendar (phone).

- Every new link ends in a random 6-character tail (`priya-intro-x7k2m9`) so it can't be guessed.
  **New link** replaces it; the old one stops working. The phone makes the tail itself so an
  offline-created link keeps the same address when it is sent.
- Several lengths, questions (company, phone, purpose: off, optional or required), daily limit,
  pending-until-confirmed, client cancel/reschedule notice, place, page colour, meeting type.
- Share by copy, email, WhatsApp (web), or the phone's share sheet.
- The public page shows the host's photo, headline, company logo, lengths and the visitor's time
  zone. A hidden honeypot field stops simple bots, and booking is rate limited.
- Clients manage their booking at `/book/manage/<their guest token>` (link in the confirmation and
  invite): reschedule or cancel within the notice you set. The host is told.

## Sync

Every change emits the usual meeting events plus `calendar:changed {area: blocks|prefs|sync}` to
the people affected, so every device refreshes. The phone caches calendar reads for offline use;
changes to status, notes and blocks need a connection and say so.

See [sampforce-calendar.md](sampforce-calendar.md) for the SampForce connection.
