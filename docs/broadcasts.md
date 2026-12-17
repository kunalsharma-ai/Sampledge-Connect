# Business → Broadcasts

Messages to customers who **opted in**, on official channels only. Part of SampConnect Business
(docs/business.md): the console turns the **Broadcasts** module on for a workspace, the owner gives it
to selected people (Settings → Business access), and only they see it on the Business side.

Stage 1 of the Broadcasting, Marketing & Advertising plan; Automation is stage 2 (docs/automation.md). Campaigns and engagement
tools, more channels (Messenger, Instagram, Telegram, web chat), ads reporting and analytics follow
as their own stages.

## Channels

| Channel  | Sends through                                                                                                              | Rules it follows                                                                                                                                   |
| -------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| WhatsApp | Meta's WhatsApp Business Platform **Cloud API** (Integrations → WhatsApp Business (Cloud API)), the workspace's own number | Only Meta-approved templates; Meta charges per delivered template message and limits new conversations per day; STOP replies opt out at once       |
| Email    | The workspace's **own** mail server (Integrations → Email). SampConnect's shared server is never used for marketing        | Unsubscribe link plus `List-Unsubscribe` / `List-Unsubscribe-Post: One-Click` headers (RFC 8058); postal address in the footer; set SPF/DKIM/DMARC |
| SMS      | The workspace's own SMS provider (Integrations → Text messages: Twilio, Vonage or your gateway)                            | Opt-out link on every SMS; India needs DLT-registered headers and templates                                                                        |

Credentials live encrypted in the database (Integrations), never in env or the browser. A channel
that is not set up says so everywhere it appears; nothing pretends to send. No unofficial WhatsApp
APIs, no scraping, no automation of personal accounts.

**WhatsApp setup:** add phone number ID, WhatsApp Business account ID, a system-user access token,
the app secret and a verify token in Integrations (Test checks them with Meta). Then in Meta's app
dashboard → WhatsApp → Configuration paste the webhook address from Broadcasts → Channels & rules
with the same verify token and subscribe to `messages` and `message_template_status_update`.
Webhook calls are accepted only with a valid `X-Hub-Signature-256`.

## Consent and opt-outs

- A contact gets a channel only when their CRM consent for it is **opted in**, they have an address
  for it, and the address is not on the **opt-out list**. This is checked when the run starts and
  again right before each message.
- CSV import can record opt-in only together with **how** people agreed (kept on each contact's
  timeline). People who opted out are never opted back in by an import.
- Unsubscribe links, one-click unsubscribe, STOP replies and Meta's "user stopped marketing" error
  add the address to the opt-out list and set consent to opted out. Taking an address off the list
  (managers only) does not opt anyone in again.
- **Frequency cap** (default 3 per 7 days per contact) and per-channel **speed** limits.

## Audiences, templates, broadcasts

- **Lists** (contacts you add or import) and **segments** (rules on stage, tags, city, country,
  owner, date added). CSV import (UTF-8; Excel → Save as CSV): validation per row, duplicates by
  email then phone, companies created, other columns become custom fields, up to 20,000 rows.
- **Templates** per channel and language with variables `{{first_name}}`, `{{name}}`, `{{company}}`,
  `{{city}}`, `{{business_name}}`, `{{custom.<field>}}`, buttons, footer, picture (email). WhatsApp
  templates are sent to Meta (`{{1}}`, `{{2}}` in order) and usable once approved; editing one needs
  a new review. Test sends go to up to 5 of your own team's addresses, marked `[Test]`.
- **Broadcasts**: audiences (with exclusions), channels in order (each person gets the first one they
  can receive; never more than one), when: on approval, at a time, at a time in each contact's own
  time zone (contact time zone, else the business profile's), or repeating. An estimate shows who it
  reaches and why others are left out; blockers (channel not set up, template not approved) stop it.
- **Approval**: with "Broadcasts need a manager's approval" on (default), broadcasts by people who
  are not the owner or a Business manager wait for one to approve or send back with a note.
- Pause, resume, cancel, duplicate; drafts only are edited or deleted; everything is audited.

## Sending and tracking

MongoDB is the queue (`marketing_sends`, one row per contact per run, unique), claimed with a lease.
Temporary failures retry after 30 s, 2 min and 10 min; a message being sent when a server stopped is
marked failed instead of sent again, so nobody gets it twice. Links in email and SMS go through
signed redirect links (`/api/v1/m/c/…`, optional UTM tags) to count clicks; email opens are off by
default. WhatsApp delivery/read receipts and replies arrive by webhook; replies go to the contact's
CRM timeline. Stats per broadcast: sent, delivered, read, clicked, replied, opted out, failed,
skipped (by reason), per channel; overview for the last 30 days.

Public routes (no session, each verified another way): `GET /v1/m/c/:token`, `GET /v1/m/o/:token`,
`GET|POST /v1/m/u/:token` (HMAC-signed tokens), `GET|POST /v1/m/whatsapp/:key` (verify token /
Meta signature). They need `PUBLIC_WEB_URL` set so links point at the server.

## Where things are

- Contracts: `packages/contracts/src/marketing.ts`.
- API: `apps/api/src/business/marketing/` (service, sender = queue + webhooks, WhatsApp client,
  controller), migration `107-broadcasts`, tests `apps/api/test/broadcasts.test.ts`.
- Web: Business → Broadcasts (`components/business/broadcasts-screen.tsx`, `lib/broadcasts.ts`).
- Phone: Business tab → megaphone (`app/business/broadcasts/`): results, approvals, pause/resume/
  cancel, new broadcast from existing audiences and templates. Audiences, imports and templates are
  made on the web.
