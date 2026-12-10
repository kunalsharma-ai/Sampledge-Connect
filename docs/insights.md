# Analytics & Insights

A personal, per-person insights dashboard (Instagram, LinkedIn, Facebook and X style) for your
SampConnect Network profile and content. It is separate from organization **Analytics**
(docs/analytics.md), which covers workspace messaging.

Available in **both accounts**:

- Personal (network) space: web sidebar _Analytics & Insights_, phone _More → SampConnect Network → Analytics & Insights_.
- Work space: web sidebar _Analytics & Insights_, phone _More → Discover → Analytics & Insights_. A work
  session reads the network profile it is linked to, so the numbers are the same in both. A work
  account that has not joined the network sees one _Join SampConnect Network_ button (API answers
  403 with `details.reason = 'not_linked'`).

## What it shows

| Tab                  | Content                                                                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Overview             | Gradient hero (followers, net change, growth %, highlights), 8 KPI cards with comparison, metric trend (daily/weekly/monthly/quarterly, previous period dashed), engagement mix, period comparison table, monthly bars, best content |
| Followers & audience | Gained, lost, net, growth, milestones, countries and cities (from public profile location), circles, active days × hours heatmap                                                                                                     |
| Content              | Posts and statuses ranked, formats, reactions by type, per-item detail (hourly/daily timeline)                                                                                                                                       |
| Profile              | Visits, unique visitors, search appearances, follower conversion, connection requests, link clicks                                                                                                                                   |
| Status               | Views, unique viewers, reactions, replies, per-status detail                                                                                                                                                                         |
| Achievements         | Follower milestones, best-month records, ladders for visits, status views, impressions, engagements                                                                                                                                  |

Periods: Today, Yesterday, Last 7/30/90 days, Last 6 months, This/Previous week, month, quarter,
year, Custom. Rolling periods compare with the same number of days before; "this X" compares with
the same elapsed days of the previous X; "previous X" with the whole X before it. Green means up,
red down, grey no base (no percentage is invented when the previous value is 0).

Reports: PDF, Excel and CSV for the current selection or weekly/monthly/quarterly/yearly
presets (`GET /v1/network/insights/report?format=pdf|xlsx|csv&…`).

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
