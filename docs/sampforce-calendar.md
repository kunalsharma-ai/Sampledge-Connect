# SampForce calendar sync

Two-way sync between SampConnect meetings and SampForce appointments, following SampForce's
"SampConnect calendar integration guide" (contract v2, section 5 A–D).

## Connect (admin, all in the database)

Since the integrations hub (docs/integration-hub.md) this is a guided flow: Workspace admin →
Integrations → SampForce → Connect, then People access to choose who uses SampForce. People given
access can also create a **personal key** in My integrations that only reaches their own calendar.
The steps below are the same details.

1. Admin → Integrations → **SampForce calendar**: under "Give SampForce these details" copy the
   **API base URL** (`https://<your SampConnect address>/api`) and create an **API key**
   (`sck_…`, shown once, stored as a SHA-256 hash; several keys per organization, revocable).
2. In SampForce: Integrations → SampConnect calendar → paste both. SampForce shows its **webhook
   address** and **signing secret**.
3. Back in SampConnect paste those into the same form, choose who sends client invitations
   (SampForce by default), sync scope (client meetings or all) and whether busy titles are shared,
   turn it on and press **Test connection** (sends a signed `ping`).

No environment variables are involved; the secret is encrypted with the settings master key.

**Made by SampForce:** for organizations SampForce created (docs/sampforce-partner.md), SampForce does all of this
itself through the partner API (`calendar` on `PUT /v1/partner/orgs/{id}`), so nobody pastes keys on either side.
Each such call also gives the organization the SampForce calendar (if it was missing, as on organizations made before
the grant existed) and opens it to everyone in the organization for calendar and meetings, with no plan gate: SampForce
decides who is in the organization. Only people an admin took out by name stay out. SampForce asks again with a fresh
key whenever SampConnect refuses its calendar key (401/403), so a refused key heals itself.

## SampForce → SampConnect (`Authorization: Bearer sck_…`, 600 requests/minute per key)

| Call                                                                | What it does                                                                                                                                                                                                            |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/calendar/health`                                           | Checks the key.                                                                                                                                                                                                         |
| `GET /v1/calendar/availability?from=&to=&calendar=&duration=&step=` | **Free times** (range up to 62 days) with the same rules as the person's booking link, plus busy times with no details and the person's personal booking link. Use it for every SampForce view that shows the calendar. |
| `GET /v1/calendar/busy?from=&to=&calendar=`                         | Busy times (meetings, blocks, holidays; up to 5,000, range up to 400 days). `calendar` = owner or person email.                                                                                                         |
| `PUT /v1/calendar/events/{sampforceId}`                             | Creates or updates a meeting (idempotent; an older `revision` is ignored). Attendees with role `organizer`/`team` must be members; others become client guests. Returns `{id, joinUrl}`.                                |
| `DELETE /v1/calendar/events/{sampforceId}`                          | Cancels it.                                                                                                                                                                                                             |
| `PUT /v1/calendar/blocks/{blockId}` / `DELETE`                      | Busy blocks (`person` email, empty = whole company). Shown as busy; close booking slots.                                                                                                                                |

### Showing the same live availability in every SampForce view

SampForce shows Kunal's calendar in two places. Both should use one source, so a booked slot is
busy everywhere at once:

1. Call `GET /v1/calendar/availability` for the range on screen (`calendar` = the person's email,
   or leave it out for the company calendar; `duration` = the meeting length offered).
2. Cache the answer per calendar and range, and drop the cache when `calendar.busy.changed`
   arrives (it carries `from` and `to` when the change has a clear range). Then call again.
3. Show `slots` as available and `busy` as unavailable. `busy` has only `start` and `end`.

Example answer:

```json
{
  "calendar": "kunal@company.com",
  "timeZone": "Asia/Kolkata",
  "durationMinutes": 30,
  "slots": [{ "start": "2026-12-15T04:30:00.000Z", "end": "2026-12-15T05:00:00.000Z" }],
  "busy": [{ "start": "2026-12-15T05:30:00.000Z", "end": "2026-12-15T06:30:00.000Z" }],
  "bookingUrl": "https://connect.company.com/book/kunal"
}
```

`calendar.busy.changed` is sent for every change that moves free time: a meeting booked, moved
or cancelled (in SampConnect, on a booking link, or by a client), a busy block, a holiday, a
change to working hours or availability settings, and busy times read from a connected Google,
Outlook or Apple calendar.

## What goes to SampForce

Since 2026-12-16 the default scope (**Meetings sent to SampForce**) is **Every meeting and busy
block**: internal, client and recurring meetings and the busy blocks people make in SampConnect all
appear in SampForce, with changes and cancellations. _Client meetings only_ still exists for
organizations that want less. SampForce's own meetings and blocks, and busy times read from outside
calendars, are never sent back.

- **Recurring meetings** go one meeting at a time, each with its own `eventId` (about 90 days ahead,
  more as time passes). Changing the series sends updates; moving it or cancelling it sends
  `calendar.event.deleted` for the meetings that went away and `created` for the new ones.
- **Busy blocks** go as `calendar.event.created|updated|deleted` with `type: "block"`,
  `category: "busy"`, `calendar` (the person's email, or `null` for a company-wide block),
  `allDay`, and the title `Busy` (the real title only with _Show meeting titles in busy times_).
- No duplicates: every change carries the same `eventId`; SampForce updates the event it already has.

## Each person's sync (Calendar)

Everyone sees **SampForce · synced 2 min ago** in their Calendar header (web) or at the top of
Calendar (phone) once SampForce is connected. Tapping it shows:

- **Send my meetings to SampForce** (on by default; turning it off stops sending that person's
  meetings and blocks; nothing already in SampForce is deleted),
- synced / waiting / failed counts and the **last successful sync**, the last error in plain words,
- **Sync now**: retries the person's failed deliveries and sends their meetings and blocks from
  yesterday to 90 days ahead as they are now (6 a minute per person).

API (signed in): `GET /v1/schedule/sampforce` (`MySampforceSync`), `PATCH /v1/schedule/sampforce`
`{ enabled }`, `POST /v1/schedule/sampforce/sync` → `{ queued, retried, status }`.
Per-person access to SampForce itself (who may use it, personal keys) is in Integrations.

## SampConnect → SampForce (webhooks)

`POST <webhook address>` with `X-Sampforce-Signature: t=<unix>,v1=<HMAC-SHA256(secret, "t.body")>`
and body `{id: "scd_…", event, createdAt, data}`. Events: `calendar.event.created`,
`calendar.event.updated`, `calendar.event.deleted` (also for a cancellation), `calendar.busy.changed`
and `ping`. Changes that came from SampForce are never echoed back.

Retries: 8 tries over about 13 hours (now, 30 s, 2 min, 10 min, 30 min, 1 h, 3 h, 8 h). A 400
stops at once. After the last try the meeting shows **Sync failed** / **Action required** with a
Retry button and the organizer is notified. Admins see every delivery and a 90-day sync log, and
can **Retry failed** and **Send test webhook**.
