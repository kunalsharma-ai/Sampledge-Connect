# Analytics & Insights

A personal, per-person insights dashboard (Instagram, LinkedIn, Facebook and X style) for your
SampConnect Network profile and content. It is separate from organization **Analytics**
(docs/analytics.md), which covers workspace messaging.

## Work and Connect

Kunal (2026-12-24): work figures show only in Work, personal and social ones only in Connect.
Since 2026-12-26 Work has one section, **Work Analytics** (docs/analytics.md), and the hub is on
screen in Connect only. _My work insights_, the hub's Work screen, was removed on web and phone,
with its work goals, work reports and the owner's _Workspace rules_ dialog. The API still answers
`side=work` for phones that have not updated, and saved goals, reports and rules are kept.

| Side     | Where                                                         | Counts                                                          |
| -------- | ------------------------------------------------------------- | --------------------------------------------------------------- |
| `work`   | No screen any more (older phone apps only)                    | The workspace account: messages, calls, meetings, groups, tasks |
| `social` | Connect → **Insights** (web), Me → Connect → Insights (phone) | The personal account: posts, followers, stories, streaks, chats |

- Which section and figure belongs to which side is fixed in the catalogue (`HUB_SIDES`,
  `metricOnSide`, `sideMetrics`…), so server, web, phone and reports cannot disagree.
- Every request, goal and saved report has a `side` (default for old clients: both, as before).
  A section asked for on the wrong side answers 404, a goal or report that mixes sides 400, and
  `side=work` without a workspace account 403.
- Goals and reports saved before the split show on the side their figures belong to.
- A work account that has not joined the Network sees a _Join_ card in Connect, and social figures
  are absent, never zero.
- The organization's own dashboard is **Work Analytics** (docs/analytics.md), also Work only.

## The hub (December 2026)

One catalogue, `packages/contracts/src/insights-hub.ts`, defines the 16 sections, every metric
(label, unit, whether up is good, whether it can be a goal, and the sentence that says how it is
counted) and which charts a section draws. The server, web, phone and reports all read it, so a
number has one name and one definition everywhere. _How we count_ shows those sentences.

| Group         | Sections                                                                        |
| ------------- | ------------------------------------------------------------------------------- |
| Summary       | Overview, Smart insights                                                        |
| Social        | Social, Audience, Content performance, Engagement, Stories & status, Networking |
| Communication | Communication, Calling & meetings, Groups & communities                         |
| Progress      | Productivity, Gamification & streaks, Rewards & achievements                    |
| Tools         | Goals & performance, Reports & exports                                          |

Periods: Today, Yesterday, Last 7/30/90 days, Last 6/12 months, This/Previous week, month,
quarter, year, Custom. Rolling periods compare with the same number of days before; "this X"
with the same elapsed days of the previous X. No percentage is shown when the previous value is
0, and percentages change in points.

### API (`/v1/network/insights/hub`)

| Route                                                   | What                                                        |
| ------------------------------------------------------- | ----------------------------------------------------------- |
| `GET access`                                            | What this account may do (export, rules, linked profile)    |
| `GET sections/:id?period&from&to&tz&fresh`              | One section. Cached 60 s in Redis per person and period     |
| `GET content?sort&type&format&page`                     | Everything published, ranked, 20 a page                     |
| `GET content/:type/:id`                                 | One post or story, its owner only                           |
| `GET groups/:conversationId`                            | A group's report, its admins only, written to the audit log |
| `goals` GET/POST, `:id` PATCH/DELETE, `pause`, `resume` | Personal goals (up to 30)                                   |
| `reports` GET/POST, `:id` PUT/DELETE                    | Saved report setups (up to 20)                              |
| `POST preview`, `POST runs`, `GET runs/:id(/file)`      | Report preview; files are made in the background            |
| `PUT policy`                                            | Workspace rules, owner only, written to the audit log       |

### Where the numbers come from

- Messages: `chat-days.service.ts` counts each finished local day once from the messages and
  keeps only numbers in `insight_days`. Later views read those rows, so long periods stay cheap
  and stay right after messages are deleted. Today is counted live.
- Calls, meetings, groups, tasks: from their own records (`activity-facts.service.ts`).
- Social: from `insight_events` (`social-facts.service.ts`). A follow or profile visit is put
  down to the last post that person saw (within 24 hours and 30 minutes).
- Streaks, challenges, points and badges: read through `StreaksService` and `RewardsService`.
  Analytics never changes them.
- Smart insights (`hub-findings.ts`) only appear with enough data and always carry their
  evidence; the others are listed with what they still need.

### Goals

Counted from the first day to the deadline with the same metric as the dashboards. Pausing
freezes progress; resuming moves the deadline by the days it was paused. "An even pace" is the
target spread evenly over the days.

### Privacy and permissions

- Everyone sees only their own analytics. Nothing names a visitor, viewer, follower or caller,
  and no answer holds message text, recordings or transcripts.
- Audience breakdowns (industry, region and so on) leave out groups that are too small.
- Group reports count members and never name them. Only that group's admins can open them.
- The workspace owner sets who may download reports (everyone, admins, nobody), whether group
  reports are on, and how many months of daily summaries are kept (default: as long as the
  chats exist). A daily sweep applies the limit.
- Audit log: whole-workspace analytics viewed (once an hour per person), group report viewed,
  report exported, rules changed.
- Deleting an account for good deletes its daily summaries, goals and saved reports.

### Screens

Web: `apps/web/components/insights/` (`insights-screen.tsx` is the shell, `sections.tsx` the
section bodies, `parts.tsx` the shared pieces). Phone: `app/insights.tsx` and
`components/insights/`. Both reload live on `network:changed` scope `insights`; only the section
on screen is read again.

The older `GET /v1/network/insights` and `/report` stay for the home cards and older phone apps.

### Design

- Every section has its own colours, everywhere it is mentioned: `INSIGHT_LOOKS` (design tokens) maps
  it to a section identity. Strong gradients come from `sectionVivid()`, which keeps white text at
  4.5:1 or better. With Appearance → Section colours off, your accent is used.
- Web: `components/insights/look.tsx`, `hero.tsx`, `updates.tsx`, `insights.css`. Phone: the same
  names in `apps/mobile/src/components/insights`, with `Look`, `Vivid`, `Rise` and `Draw`.
- The words are worked out once, in contracts: `hubHeadline()` (what a section opens with),
  `hubUpdates()` (every change, labelled Up, New, Down or No change) and `hubLiveChanges()` (what
  moved since the count that was on screen).
- The curves in the hero and on the tiles are the section's own days. With fewer than three days of
  activity there is no curve; nothing is ever drawn to fill a space.
- Motion only uses transform and opacity. It stops off screen, when the tab is hidden and with
  reduced motion, and the moving row on the web has a pause button.

## Definitions

- **Engagement rate** = engagements ÷ impressions × 100. **Reach rate** = engagements ÷ unique people reached × 100.
- **Engagements** = reactions + comments + replies + shares/reposts/quotes + saves + link clicks.
- **Impressions/views/visits** count once per person per 30 minutes; your own never count.
- **Unique** = distinct people in the period.

## Data

- `insight_events` (network tenant): `{ownerId, kind, subjectType, subjectId, actorId, value, meta, at, key, source}`, unique `{tenantId, key}`.
- `insight_subjects`: post/status snapshots so numbers survive expiry and deletion (text is blanked on delete).
- Migration `070-insights` creates both and backfills follows, connections, requests, statuses and status views idempotently.
- Times are bucketed in the viewer's IANA time zone (`tz` query).
- Privacy: visitors and viewers are never named; anonymous public-page visits use a salted daily hash (no IP stored); city groups under 3 people fold into "Other"; blocked and suspended people's client events are dropped.

## Sources wired in

- Network: follows, connections, requests, search appearances, profile visits (signed-in and anonymous public pages).
- Statuses: published, views, replies, likes and emoji reactions (a take-back records -1, so totals stay right), comments by others, shares to direct messages (one per person it reached).
- Scan Profile QR cards: visits (`profile.visit`, `meta.network` qr/link/app), shares and saved contacts (`profile.link_click`), via `ScanInsightsBridge`.
- Posts: `post.*` events from the posts feed.
- The Achievements tab also shows your own achievements (added by you, milestones, birthdays) from Celebrations (`GET /v1/celebrations/achievements`).

## Live sync

Every recorded event pings `network:changed { scope: 'insights' }` (at most every 3 s per owner)
to the network identity **and** its linked work identity, so open dashboards refresh on every
device in both spaces.

## For feature builders: emitting events

`InsightsService` (`apps/api/src/insights/insights.service.ts`, provided in `AppModule`):

- `record(event | event[])` – never throws. Event: `{ ownerId, kind, subjectType, subjectId, actorId, key, value?, meta?, at? }`. `ownerId` is the **network** user id; from a request use `await insights.ownerFor(ctx)` (works for both work and personal sessions).
- `registerSubject('post', resolver)` – how client events are checked (owner, visible to viewer).
- `upsertSubject(...)` / `markSubjectDeleted(...)` for posts and statuses.
- Builders for common events: `apps/api/src/insights/insight-events.ts`.
- Clients report impressions, views, watch time and link clicks via `POST /v1/network/insights/events` (web `apps/web/lib/insights.ts`, mobile `apps/mobile/src/lib/insights.ts`).

Posts metrics fill in once the posts feed emits `post.*` events (agreed with the revamp work).
