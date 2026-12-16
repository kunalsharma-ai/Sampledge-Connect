# Home dashboard

Home is the one-glance view of your SampConnect account, in the work account and the personal
(SampConnect Network) account, on the web and the phone.

## What it shows

Redesigned 2026-12-16 (Kunal: Home was messy, too much information, and a wished birthday kept
showing). Home now answers three questions in a few seconds: what needs me, what is coming,
and what did I miss. Same order on the web and the phone, in both accounts.

1. **Welcome**: the slim mood header (photo, greeting, mood, small clock) with at most three
   summary chips (`🎯 N need you`, meetings today, unread) and five quick actions (New message,
   Schedule, New task, Search, Feed; personal space: New status, Feed, Find people,
   Communities, Connect ID).
2. **Needs you** (`AttentionCard`), most important first, five at a time with "Show N more":
   your own birthday (open your wall), approvals waiting on you (Approve / Reject right there),
   overdue tasks (Done), birthdays today you haven't wished (Wish), connection and follow
   requests (Review), reminders, then mentions and replies. Acting or clearing (×) slides the
   item away with a success toast. Empty: an animated "You're all caught up".
3. **Coming up**: meetings (Join when it starts within 10 minutes), birthdays in the next 7
   days and task deadlines after today, grouped Today / Tomorrow / weekday.
4. **Catch up**: unread chats (newest first), new statuses and new posts in your feed. This is
   what you haven't read, never an activity log (no timeline on Home, ever: Kunal).
5. **Your progress** (work): a ring of tasks done this week vs still open, with open, overdue,
   approvals and meetings today. Phone: one progress bar line.
6. **Your network**: connections, followers, following (each opens its list) and new followers
   this week. A work account not linked to SampConnect Network sees the Join card instead.
7. **Your workspace**: owner only (`isWorkspaceOwner`, and `/v1/admin/overview` is owner-only on
   the server): active members, devices seen this week, integrations needing attention,
   two-step sign-in coverage and recent security events. Members never see admin data.
   The SampConnect console (`/console`) is a separate app with its own dashboard.

Removed from Home because they repeated other places: the six social stat cards, What's new
bubbles, the Explore Feed preview, the growth teaser (Insights has it), Team pulse (Team status
has it), the long "Go to" shortcut grid, the separate Birthdays card and the full-page birthday
takeover (now the first "Needs you" item).

Layout: one column on phones (Needs you first), two columns from `lg` (Needs you + Catch up on
the left, Coming up + progress + network + workspace on the right). Cards enter one after
another once (`HomeGrid`/`HomeBlock`), hover lifts are transform-only, and everything stops with
reduced motion.

## Notification lifecycle

Every notification has `doneAt` next to `readAt` (`packages/contracts/src/notifications.ts`):

- `notificationLifecycle(kind)`: **action** kinds (task, approval, request, follow_request,
  birthday_today) ask you to do something and stay active, even after you read them, until
  they are done. **info** kinds (mentions, replies, likes, follows...) are done once read.
- `isActiveNotification(n)`: not done, not run out (birthday_today after 36 h,
  birthday_tomorrow after 30 h), and for info kinds, unread.
- Done on the server automatically (`NotificationsService.complete`, also marks read and tells
  every device through `notification:read`): wishing someone (their birthday_today/tomorrow
  for you), finishing or cancelling a task or being taken off it, deciding an approval (yours,
  or everyone's once it closes), answering a connection or follow request.
- `POST /v1/notifications/done {notificationIds}`: clear your own (the × on Home and in
  Notifications). Web queues it offline; the phone stores `done_at` (SQLite v21) and queues it
  with the read marks.
- Items without a notification (a birthday you chose not to wish, your own birthday banner)
  are remembered in `HomePrefs.hidden` (`homeItemKey`, synced in Appearance, at most 200).
- Notifications screen (web): **Needs you** / **Unread** / **History** tabs; done items show
  "Done" in History.

## Greetings

`homeDayPart` / `homeGreeting` in `packages/contracts/src/home.ts`:

| Local time    | Greeting                                                         |
| ------------- | ---------------------------------------------------------------- |
| 5:00 – 11:59  | Good Morning                                                     |
| 12:00 – 16:59 | Good Afternoon                                                   |
| 17:00 – 20:59 | Good Evening                                                     |
| 21:00 – 4:59  | Good Night ("Late Night Explorer, Kunal!" in the Night Owl mood) |

Lines mix the time of day and the mood, e.g. "Focus Mode Activated. 🎯",
"Ready to achieve something new? 🚀", "A fresh morning, a fresh opportunity! 🌅".

## Moods and looks

Twelve dashboard moods (`DASHBOARD_MOODS`): Default ✨, Happy 😊, Focused 🎯, Motivated 🚀,
Creative 🎨, Relaxed 🌿, Confident 😎, Busy 💼, Social 🥳, Night Owl 🌙, Romantic ❤️,
Productive ⚡. Each has a look in `packages/design-tokens/src/mood-themes.ts` (scene stops,
glows, accent, particles, motion, minimal). White text passes 4.5:1 on every scene stop
(tested).

- The mood is the **profile mood** (`PATCH /v1/me/profile/full {mood}`), so picking one on Home
  changes it on your profile for everyone, and setting it in Edit profile changes Home. Other
  emojis map by alias or by words in the mood text (`dashboardMoodFor`), e.g. 🧠 → Focused.
  The 12 moods come first in the profile's mood picker (`MOOD_SUGGESTIONS`).
- **Dashboard look** (`HomePrefs`, saved in Appearance as `home`, synced to all devices with
  `appearance:changed`, offline-queued): follow my mood or a fixed look, night scene from 21:00
  to 5:00 (`autoNight`), clock format. Reset clears it. The mood is never changed
  automatically.
- The look sets `--mood-accent`, `--mood-accent-2` and `--mood-scene` on the Home page, so the
  Explore Feed card, growth glow and sparkline follow it. The app palette is not touched.
- Motion is transform/opacity only and stops with reduced motion (OS or Appearance → Motion).

## API

`GET /v1/network/home` (`HomeSummaryController`, `apps/api/src/insights/home.controller.ts`):
`HomeSummary` with `linked`, `allowed`, `profile`, `counts`, `growth` (null without data) and
`updates` (`HomeUpdates`: newFollowers, newConnections, requests, statuses, posts, each a count
and the newest 8 people; statuses come from `StatusService.feedFor`, posts are checked with
`PostsService.canSeePost`, so audiences and privacy are respected).
Works in the personal space and in a work session linked to its network profile (same numbers
in both). People blocked either way are never counted. Clients refresh it on
`network:changed` scopes profile, requests, connections, follows, blocks, insights, posts and
statuses.

## Where it lives

- Web: `apps/web/components/home/home-dashboard.tsx` (AttentionCard and its builders
  `approvalItems`/`taskItems`/`requestItems`/`notificationItems`/`useBirthdayItems`,
  UpcomingCard + `upcomingFrom`, CatchUpCard, ProgressCard, NetworkCard, HomeGrid/HomeBlock),
  `components/home/mood-hero.tsx` (MoodHero, LiveClock, MoodPicker, useHomeLook), used by
  `workspace/home-screen.tsx` (work Home + owner WorkspaceCard) and `network/home.tsx`.
  `lib/notifications.ts` has `markDone`. Older pieces (social-overview.tsx, whats-new.tsx) are
  still used by other screens.
- Phone: `apps/mobile/src/components/home/HomeDashboard.tsx` (usePhoneAttention, NeedsYouCard,
  ComingUpCard, ProgressStrip) in `app/(tabs)/index.tsx` above the posts;
  `engine.markNotificationsDone`, `store.markNotificationsDoneLocally`.
- API: `NotificationsService.complete` / `markDone`, hooks in celebrations, tasks, approvals and
  network services.
