# Calendar & Meetings

One place for every meeting: ones you schedule in SampConnect, ones clients book through your
booking links, and ones booked in SampForce. Web: the **Calendar & Meetings** module. Phone: More →
Calendar & Meetings (and Home → Calendar).

Personal events, reminders and festivals are in [My Calendar](my-calendy.md), which can show these
meetings too.

## What you see

- **Views**: Day, Week, Month, Year (heat map), Agenda and Upcoming (web); Agenda, Month and
  Upcoming (phone).
- **Statistics** from real data only: scheduled this month, today, upcoming, completed, pending,
  rescheduled, cancelled, missed, and free slots in the next 7 days, plus meetings per day.
  `GET /v1/schedule/stats?from=&to=`.
- **Search and filters**: client, company, title, type (category), status, source.
- **Colour-coded status**: Confirmed green, Pending yellow, Completed blue, Cancelled red,
  Rescheduled orange, Missed grey. A warning icon marks a meeting whose SampForce sync failed.
- **Busy time**: your own blocks, company-wide blocks (admins), blocks made in SampForce, customers' bookings
  (docs/bookings.md; changed there, not here), breaks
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
Find a time, booking links and the statistics. Double bookings are refused on the server: a
booking takes a Redis lock per host (`lock:booking:<tenant>:<host>`) and checks the time again
inside it, so two clients pressing at the same moment can't both get the same slot.

Also under Limits & reminders: **most meetings a week** (`maxPerWeek`, Monday to Sunday in your
time zone) and **reminders for guests** (`guestReminders`, up to 3 of 24 h / 1 h / 15 min, default
24 h and 1 h). Guest reminders are emailed with the meeting time, place and join link; each is
sent once (claimed atomically) and skipped if more than 10 minutes late.

### Other calendars (Google, Outlook, Apple)

Availability → Other calendars (web). Paste the calendar's private iCal address (Google: Settings
→ Integrate calendar → Secret address in iCal format; Outlook: Settings → Calendar → Shared
calendars → Publish). Up to 5 per person, stored encrypted in `calendar_feeds`.

- Read every 15 minutes (`POST /v1/schedule/calendars/:id/refresh` reads now). Only busy times are
  kept, as blocks with `source: feed` titled "Busy (<name>)"; titles and details are never stored.
  Recurring events are expanded; cancelled and "free" events are ignored.
- Safety: https only, no private or local addresses (checked after DNS), at most 3 redirects,
  5 MB, 15 s.
- If a read fails, the last good busy times stay and the calendar shows the error, so availability
  is never silently wrong.
- A change fires `calendar.busy.changed` to SampForce like any other change.
- Full two-way Google/Outlook sign-in (OAuth) is a later step.

## Booking links

**Share my calendar** on the calendar (web) or in the calendar menu (phone).

### Personal link (`/book/<handle>`)

Each person gets one link for an email signature, made the first time they open Share my calendar
(`GET/PUT /v1/booking-profile`, collection `booking_profiles`). The handle comes from their name
(`priya-shah`), can be changed, and never clashes with a meeting type's link. The page shows photo,
name, organization, a short intro, time zone, the meeting types chosen for it, "next available",
and free times only (taken times are struck through, never described). The share panel has copy,
email, WhatsApp, LinkedIn, QR code (download), preview, and an email signature to copy (HTML and
plain text). Turning the link off stops new bookings. Changes reach your other devices through
`booking:profile`.

### Meeting types

- Every new link ends in a random 6-character tail (`priya-intro-x7k2m9`) so it can't be guessed.
  **New link** replaces it; the old one stops working. The phone makes the tail itself so an
  offline-created link keeps the same address when it is sent.
- Several lengths, daily and weekly limits, pending-until-confirmed, client cancel/reschedule
  notice, page colour, meeting type, instructions shown before booking.
- Format: SampConnect video, audio call, in person (address required) or an external meeting link
  (https). The place goes into the invite and its ICS `LOCATION`.
- Booking form questions (off, optional or required): meeting title, agenda, description,
  company, phone, objectives, colleagues, documents. Comments are always allowed. Colleagues
  (up to 10, name and email) each get the invite with an ICS file; members of your organization
  become attendees. Documents: up to 3 files of 10 MB (PDF, Office, images, text), uploaded with
  `POST /v1/book/:slug/files` (rate limited) before booking, downloadable only by the meeting's
  people (`GET /v1/schedule/files/:id`); unused uploads are removed after a day.
- The host is emailed (and notified in the app) when a client books, moves or cancels.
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
