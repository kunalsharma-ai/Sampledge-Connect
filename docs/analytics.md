# Work Analytics

Work Analytics shows how work is going over the last 7, 30 or 90 days. It is its own section on the
**Work** side only, on the web and the phone, and the only section for work figures (Kunal,
2026-12-26: _My work insights_ was removed; its old links open Work Analytics). Personal and social activity is in Connect → Insights (docs/insights.md).

- **Who sees what:** owners and admins switch between **Organization** and **Just me**.
  Everyone else sees their own activity only. `GET /v1/analytics?scope=org` returns 403 for
  members.
- **What is counted:**
  - Messages: text messages, excluding deleted messages and system notices.
  - Active people: in the organization view, people who sent a message. In your own view, this
    tile counts the conversations you posted in.
  - Files shared, time in calls (ended calls; your own time on the call in your view), and
    meetings scheduled in the period.
  - Tasks created and completed, approvals decided, and the median time from request to
    decision.
  - Each tile compares with the period before.
- **Charts:**
  - Highlights: busiest day, peak hour, busiest place and active days, only when there are any.
  - Any figure per day: select its card. The web also has a table with every figure per day.
  - Tasks created against completed, the share finished on time, and what is open and overdue now.
  - Approvals: approved, rejected and still waiting.
  - A weekday × hour heatmap in your time zone.
  - Share by channels, groups and direct messages.
  - Busiest conversations and most active people (organization view only).
- **Privacy:** direct messages are never named. They are counted together as "Direct messages".
- **API:** `GET /v1/analytics?range=7d|30d|90d&scope=org|me&tz=<IANA zone>` returns an
  `AnalyticsResponse` (see `packages/contracts/src/analytics.ts`). Each query is capped at 5
  seconds of database time. Migration `041-analytics` adds indexes for time ranges.
- **Sync:** analytics are computed on request. The screen refreshes every minute while open and
  on reconnect. The last result for each range and view is kept on the device, so it still
  shows, with its time, when you are offline.
