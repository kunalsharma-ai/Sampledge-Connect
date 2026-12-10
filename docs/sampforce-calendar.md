# SampForce calendar sync

Two-way sync between SampConnect meetings and SampForce appointments, following SampForce's
"SampConnect calendar integration guide" (contract v2, section 5 A–D).

## Connect (admin, all in the database)

1. Admin → Integrations → **SampForce calendar**: under "Give SampForce these details" copy the
   **API base URL** (`https://<your SampConnect address>/api`) and create an **API key**
   (`sck_…`, shown once, stored as a SHA-256 hash; several keys per organization, revocable).
2. In SampForce: Integrations → SampConnect calendar → paste both. SampForce shows its **webhook
   address** and **signing secret**.
3. Back in SampConnect paste those into the same form, choose who sends client invitations
   (SampForce by default), sync scope (client meetings or all) and whether busy titles are shared,
   turn it on and press **Test connection** (sends a signed `ping`).

No environment variables are involved; the secret is encrypted with the settings master key.

## SampForce → SampConnect (`Authorization: Bearer sck_…`, 600 requests/minute per key)

| Call                                           | What it does                                                                                                                                                                             |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/calendar/health`                      | Checks the key.                                                                                                                                                                          |
| `GET /v1/calendar/busy?from=&to=&calendar=`    | Busy times (meetings, blocks, holidays; up to 5,000, range up to 400 days). `calendar` = owner or person email.                                                                          |
| `PUT /v1/calendar/events/{sampforceId}`        | Creates or updates a meeting (idempotent; an older `revision` is ignored). Attendees with role `organizer`/`team` must be members; others become client guests. Returns `{id, joinUrl}`. |
| `DELETE /v1/calendar/events/{sampforceId}`     | Cancels it.                                                                                                                                                                              |
| `PUT /v1/calendar/blocks/{blockId}` / `DELETE` | Busy blocks (`person` email, empty = whole company). Shown as busy; close booking slots.                                                                                                 |

## SampConnect → SampForce (webhooks)

`POST <webhook address>` with `X-Sampforce-Signature: t=<unix>,v1=<HMAC-SHA256(secret, "t.body")>`
and body `{id: "scd_…", event, createdAt, data}`. Events: `calendar.event.created`,
`calendar.event.updated`, `calendar.event.deleted` (also for a cancellation), `calendar.busy.changed`
and `ping`. Changes that came from SampForce are never echoed back.

Retries: 8 tries over about 13 hours (now, 30 s, 2 min, 10 min, 30 min, 1 h, 3 h, 8 h). A 400
stops at once. After the last try the meeting shows **Sync failed** / **Action required** with a
Retry button and the organizer is notified. Admins see every delivery and a 90-day sync log, and
can **Retry failed** and **Send test webhook**.
