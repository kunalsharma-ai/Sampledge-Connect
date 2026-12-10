# Home dashboard

Home is the one-glance view of your SampConnect account, in the work account and the personal
(SampConnect Network) account, on the web and the phone.

## What it shows

- **Mood hero**: a scene in the colours of your mood (gradient, soft moving glows, floating
  emoji), your profile photo with a spinning ring and mood badge (tap it to open your profile),
  a greeting for the time of day with your first name, a line that changes every 7 seconds, and
  chips for what is new (unread messages, notifications, statuses, meetings, approvals).
- **Live clock**: hours, minutes and ticking seconds, AM/PM, the date, the day and your device's
  time zone. 12-hour or 24-hour (toggle on the clock).
- **Social cards**: connections, followers, following, pending requests (connection + follow),
  new followers (7 days) and profile views (7 days, only you see them). Each opens its list:
  personal space = People tabs; phone = People tab with `?tab=`. The profiles redesign adds a
  people-list sheet (`openPeopleList`) that also works in the work account; swap
  `openPeopleList` in `workspace.tsx` and `open()` in `MoodHome.tsx` to it once merged.
- **Status & stories** (personal space), **Explore Feed** with how many posts are new since your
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
`HomeSummary` with `linked`, `allowed`, `profile`, `counts`, `growth` (null without data).
Works in the personal space and in a work session linked to its network profile (same numbers
in both). People blocked either way are never counted. Clients refresh it on
`network:changed` scopes profile, requests, connections, follows, blocks, insights and posts.

## Where it lives

- Web: `apps/web/components/home/mood-hero.tsx` (MoodHero, LiveClock, MoodPicker,
  useHomeLook, HeroButton), `components/home/social-overview.tsx` (SocialStats, GrowthTeaser,
  FeedSection, QuickNav, JoinNetworkCard), used by `workspace/home-screen.tsx` and
  `network/home.tsx`. CSS: `.sc-home-*` in `app/globals.css`.
- Phone: `apps/mobile/src/components/home/MoodHome.tsx` used by `app/(tabs)/index.tsx` (Home
  feed now shows posts only).
