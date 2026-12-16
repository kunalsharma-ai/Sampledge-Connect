# Business → Campaigns

A campaign gathers the broadcasts and workflows that serve one goal (a festival sale, a product
launch, an event), gives them dates and one `utm_campaign` tag, and adds up their real results.
Stage 3 (part 1) of the Broadcasting, Marketing & Advertising plan, after Broadcasts
(docs/broadcasts.md) and Automation (docs/automation.md). Part of SampConnect Business
(docs/business.md): the console turns the **Campaigns** module on, the owner gives it to selected
people (Settings → Business access).

## A campaign

- **Kind**: promotion, announcement, lead generation, acquisition, brand awareness, retention,
  event invitation, newsletter, festival/seasonal, special offer, re-engagement, automated
  follow-up, drip sequence, other.
- **Dates** (optional; an end date is optional too), **owner** (someone with Campaigns), **colour**
  (calendar and cards), **planned budget** (for reference only; real ad spend comes with the Ads
  stage), **description**.
- **Goal**: people reached, messages read, clicks in messages, replies, or tracked-link visits and
  QR scans, with a target. Progress is counted from real sends, never typed in.
- **utm_campaign** tag, made from the name unless set.
- Running / Upcoming / Ended / No dates follow the dates and the viewer's own day.

## What's in it

Broadcasts (needs the Broadcasts module) and workflows (needs Automation). Each belongs to at
most one campaign; adding it to another moves it. A draft broadcast or a workflow that isn't on
takes the campaign's utm tag; ones already sent or running keep theirs. **Open** jumps to the
broadcast or workflow in its own screen.

**Pause all / Resume all** pauses scheduled or sending broadcasts and active workflows (and
resumes them), each through its own rules and permissions; anything that can't is listed with
the reason (e.g. a workflow with a problem to fix can't be turned back on).

## Results

Added up from the same send rows Broadcasts and Automation use (`marketing_sends` with the
campaign's broadcast and workflow ids): sent, delivered, read, failed, not sent, waiting, clicked,
replied, unsubscribed, per channel, plus the campaign's tracked-link visits and QR scans. Read and
delivered depend on the channel (WhatsApp reports both; email "read" needs the open picture).

## Calendar, compare, templates

- **Calendar**: month view of campaigns with dates, plus broadcasts scheduled or sent each day
  (shown in the viewer's time zone). Up to 100 days per request.
- **Compare**: two to four campaigns side by side (sent, delivered, read, click, reply and
  unsubscribe rates, failures, visits, scans, goal reached); the best value in each row is marked.
- **Templates**: "Save as template" copies the campaign with its broadcasts and workflows as
  drafts. "Use template" (or "Start from" in New campaign) makes a new campaign from it, again with
  drafts: nothing is sent until someone schedules a broadcast or turns a workflow on. Duplicate
  works the same way.

## Tracked links and QR codes

A tracked link is a short link `PUBLIC_API_URL/v1/m/l/<code>` (8-character random code, unique
across workspaces) that redirects (302) to the destination with its UTM tags added (tags already
in the destination win). Presets for source and medium; campaign/term/content are free text.

- The QR code opens `…?via=qr`, so **scans are counted apart from visits**. QR codes download as
  PNG (1024 px) or SVG on the web, and show and share on the phone.
- Counts are per day (UTC); **nothing about the visitor is stored** (no IP, no cookie). Link
  previews and crawlers (WhatsApp, Telegram, Slack, LinkedIn, Facebook, bots, curl...) are
  redirected without counting.
- A link may belong to a campaign or stand alone. Deleting a campaign keeps its links working
  (they may be printed); deleting a link stops it (404).
- Only http(s) destinations. Only the creator or a Business manager edits or deletes a link.

## Who can do what

Anyone with the Campaigns module creates campaigns and links and sees all of them. Editing,
adding/removing items, pause/resume, archive and delete: the creator, the campaign's owner, or a
Business manager (owner or `business.manage`). Deleting a campaign never deletes its broadcasts,
workflows or links. Everything is in the audit log (`campaigns.*`). Live updates use
`business:changed` with areas `campaigns` and `links`.

## Phone

Business tab → Campaigns: list with phase filters and goal bars, a campaign's results, its items
(open them, pause/resume all) and its tracked links with Share and QR code. Campaigns, links and
templates are created on the web.

## API

`/v1/business/campaigns`: `GET /` (`?view=archived|templates`), `POST /`, `GET|PATCH|DELETE /:id`,
`POST /:id/items`, `DELETE /:id/items/:kind/:itemId`, `POST /:id/pause|resume`,
`POST /:id/duplicate` `{withItems, template, name}`, `GET /options`, `GET /calendar?from&to`,
`GET|POST /links`, `PATCH|DELETE /links/:id`. Public: `GET /v1/m/l/:code[?via=qr]`.
Migration `109-campaigns`.

## Next (stage 3, part 2)

Forms and landing pages (polls, surveys, event registration), coupons and referral codes; a form
submission creates or updates a CRM contact, counts towards a "leads" goal and can start an
Automation workflow.
