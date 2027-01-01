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

## SampConnect

The `sampconnect` channel writes to people inside SampConnect, in an ordinary chat with the business account of
the workspace. A manager switches it on in Broadcasts → Channels & rules; nothing has to be connected.

**Who (audience kind `network`).** One or several sources: connections, followers, people I follow, communities I run,
colleagues, business subscribers; with the Console's permission also new members and everyone. Narrowed down by country,
city and interests, only from what people show to everyone. Nothing is copied: the people are read when the audience is used.
The business sees **numbers, never names**; a person's name appears once they wrote or answered ("SampConnect member" until
then). An audience uses the network of the person who made it, so only that person can change it. Members of groups are not a
source (a business does not get to see who is in a group); website visitors come with the website chat.

**Consent**, checked in the estimate, when a run starts and right before each message:

| Template kind                       | Reaches                                                                                                                                                                                         |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Offer or promotion (`marketing`)    | Only people who said **yes** to offers of this business                                                                                                                                         |
| Update, survey or event (`utility`) | People who said yes, or have something to do with the business: a connection, follower, community member, colleague, or somebody who wrote to it. With "everyone" from the Console: all members |

Stop, a block, and the person's own "Businesses may write to me first" switch win over everything. **Ask first** sends people
who never answered one Yes / No question, at most once in 90 days; the offer follows a Yes. The chat has an Offers switch and
Stop messages; Settings → My Safety & Privacy → Business messages lists every business. Writing STOP does the same.

**Buttons** (up to 10): Answer (sends the label back with one tap, first press counts), Finished, Link, Call. Text only: no
files or pictures on the Connect side. Answers are counted per button in the results. Anything a person writes arrives in the
**Business Inbox** through the built-in SampConnect channel, and replies go back into the same chat. Answers do not open an
inbox conversation.

**Limits.** Console → organization → Business: messages a day (default 10,000) and "May write to everyone". A broadcast that
reaches the daily limit goes on the next day. The frequency cap and the speed limit apply as on the other channels.

## Batches

"100 people, then wait 15 minutes": the queue rows get their due time when the run starts, so the next batch starts by itself,
also after a restart. Pause moves the rest by the time it was paused; Cancel drops what has not gone out.

## Reminders

Up to 3, each some hours or days after a person's first message, to who did not answer, has not finished or has not read it, with
its own template or the same message. The row is dropped when the person answers, finishes, stops or opts out. A repeating
broadcast has none.

## Finished

For a survey on your own page: with "See who finished" on, links carry `sc_ref`. Send people to the address shown in Channels &
rules (`/v1/m/d/<ref>`) at the end; they count as finished and get no more reminders. The reference is signed (HMAC).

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
  `{{city}}`, `{{business_name}}`, `{{campaign_name}}`, `{{date}}`, `{{time}}`, `{{custom.<field>}}`, buttons, footer, picture (email). WhatsApp
  templates are sent to Meta (`{{1}}`, `{{2}}` in order) and usable once approved; editing one needs
  a new review. Test sends go to up to 5 of your own team's addresses, marked `[Test]`.
- **Broadcasts**: audiences (with exclusions), channels in order (each person gets the first one they
  can receive; never more than one), when: on approval, at a time, at a time in each contact's own
  time zone (contact time zone, else the business profile's), or repeating. An estimate shows who it
  reaches and why others are left out; blockers (channel not set up, template not approved) stop it.
- **Channel choice** in a new broadcast: each channel picks one of its templates. With none yet, "Write
  message" makes one right there and picks it (on the phone for SampConnect, the others on the web). A
  channel that is off or not set up says what is missing, with Turn on (managers) or Set up; Set up saves
  the draft first. The list is never only "Don't use".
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
