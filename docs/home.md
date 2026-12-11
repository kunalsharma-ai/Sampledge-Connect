# Home dashboard

Home is the one-glance view of your SampConnect account, in the work account and the personal
(SampConnect Network) account, on the web and the phone.

## What it shows

- **Header strip** (compact on purpose, Kunal 2026-12-10: Home must feel like a chat app, not a
  CRM): your photo with a mood ring and badge (tap it to open your profile), the greeting for the
  time of day with your first name, a line that changes every 7 seconds, the mood chip and
  what-is-new chips, and a small live clock (hours, minutes, ticking seconds, AM/PM, short date,
  UTC offset; full time zone on hover). 12-hour or 24-hour (toggle on the clock; on the phone,
  tap the clock). The strip uses the mood's gradient with soft glows and a few small emoji that
  only rise in the empty end of the shortcuts row, never over text (none on phones).
- **Social cards** (one compact row; a swipeable row on phones): connections, followers, following, pending requests (connection + follow),
  new followers (7 days) and profile views (7 days, only you see them). Each opens its list in
  the People tabs (phone: People tab with `?tab=`). These lists belong to your personal space
  (the profile people-list sheet is empty in a work account by design), so from the work account
  Home switches to the personal space first and then opens the tab: web `openPeopleList` in
  `workspace.tsx` (pending target `type: 'people'`), phone `useOpenPeople` in `MoodHome.tsx`.
- **What's new for you**: a small conversation. Your mood (and how many statuses you have live)
  is your own bubble on the right; tap it to change your mood. Story bubbles show you and the
  people with statuses (coloured ring = not seen yet; on the phone the status strip at the top
  does this). Then one bubble per update, newest first, each with the people's photos and opening
  the right place: new statuses (View), new followers in 7 days (See followers), new connections
  in 7 days, requests waiting (Review) and new posts today (Explore). Empty: "You're all caught up".
- **Explore Feed** with how many posts are new since your
  last visit (own posts never count), the newest posts with like/comment/repost/share/save,
  **Your growth this week** (followers gained, profile views, engagements, last 7 days vs the 7
  before, no % when the earlier value was 0) and **View My Growth & Insights**.
- **Go to** shortcuts: Feed, My Profile, Connections, Followers, Following, Messages, Calls,
  Notifications, Scan Profile, Calendar (work), Insights, Communities, Settings.
- The work account keeps its work tiles (unread, for you, meetings, tasks), Catch up, Coming
  up, My tasks and Waiting on you. A work account not yet in SampConnect Network sees a Join card
  instead of the social cards.
- There is no activity timeline on Home (Kunal: it made Home messy). Notifications keep their
  own screen and the bell.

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

- Web: `apps/web/components/home/mood-hero.tsx` (MoodHero, LiveClock, MoodPicker,
  useHomeLook, HeroButton), `components/home/social-overview.tsx` (SocialStats, GrowthTeaser,
  FeedSection, QuickNav, JoinNetworkCard), `components/home/whats-new.tsx` (WhatsNew), used by `workspace/home-screen.tsx` and
  `network/home.tsx`. CSS: `.sc-home-*` in `app/globals.css`.
- Phone: `apps/mobile/src/components/home/MoodHome.tsx` (MoodHero, SocialStats, WhatsNewCard,
  GrowthCard, ExploreFeedCard) used by `app/(tabs)/index.tsx` (Home
  feed now shows posts only).
