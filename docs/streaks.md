# Streaks, rewards and achievements

Snapchat-style streaks plus a cosmetic rewards layer (XP, levels, badges). Everything is verified on the server; nothing here is monetary.

## Streaks

| Kind       | Counts when you…                                     | Per day |
| ---------- | ---------------------------------------------------- | ------- |
| status     | post a status (text needs 10+ characters)            | 1       |
| content    | publish a post                                       | 1       |
| games      | finish a Games hub game                              | 1       |
| learning   | finish a daily or trivia game                        | 1       |
| engagement | comment, reply or react to different people's things | 3       |
| community  | send a real message (15+ characters) in a community  | 1       |

Friend streaks: both people message each other in a DM on the same day.

- **Day boundary** is the person's own time zone, with a 1-hour grace after midnight (`streakDayFor`).
- **Freezes**: one earned every 7 days, max 2; a missed day uses one automatically.
- **Restore**: within 2 days of losing a streak, do the activity twice to restore it; once per 30 days.
- **Break mode**: pause all streaks up to 14 days; next break 8 days after the last one ends.
- No punishment: a lost streak only resets the count; XP and badges stay.

Rules live in `packages/contracts/src/streaks.ts` (pure, unit-tested).

## Rewards

- XP per verified action (`XP_RULES`), capped at 300 a day. Level `l` needs `50·l·(l−1)` XP. Tiers: Spark, Flame, Blaze, Inferno, Legend.
- 63 badges in groups (`REWARD_BADGES`), each earned once. Milestones at 3, 7, 14, 30, 50, 100, 200, 365 days.
- Celebrations are stored on the profile (last 10) and shown once as a full-screen moment.

## Anti-spam

Each qualifying action writes a unique mark (`streak_marks`, TTL 4 days), so repeats in the same day never count twice. Messages are gated per sender/chat/day in Redis. Short or repeated text does not count. Solo games don't add to win runs.

## Privacy and reminders

Settings → visibility (everyone / connections / only me), show badges, appear on leaderboards, reminders on/off and hour (default 19:00 local), celebrations, per-kind off switches, friend streaks on/off. Reminders go only for at-risk streaks of 3+ days, max one a day. Notification kinds: `streak_reminder`, `streak_at_risk`, `streak_milestone`, `streak_recovered`, `reward_unlocked`, `level_up` (categories `streaks` / `achievements`).

## Server

- API `apps/api/src/streaks` (`/v1/streaks/me|activity|friends|flames|leaderboard|users/:id|prefs|:kind/restore|break|celebrations/seen`).
- Hooks: status, posts, games hub, messages, and `InsightsService.onRecorded` (comments, replies, reactions).
- Owner = linked network identity when present, else the work account (same rule as Insights).
- Leaderboards: Redis sorted sets `slb:<board>:<period>`; circles connections / workspace / everyone.
- One sweep (Redis lock `streaks:sweep`) reads only due rows (`nextReminderAt`, `riskAt` indexes). Migration `103-streaks`.
- Live update: socket `streaks:changed`.

## Stage 2

- **Flames in chat lists**: 1:1 chats show 🔥 days of your friend streak (⏳ when today still needs a message). `GET /v1/streaks/flames`, refreshed on `streaks:changed`. Off with Settings → friend streaks.
- **Share an achievement**: `POST /v1/streaks/share` `{ what: flame | streak | badge | level }` posts a 24-hour text status. The server writes the words from your real numbers (`shareText`), so nobody can share what they don't have. Needs a SampConnect (Network) profile, since statuses live there.
- **Community challenge**: `GET /v1/streaks/communities/:id` (members only). Weekly goal `clamp(members × 2, 10, 70)` member-days; a day keeps the community streak with 2+ (small) or 3+ active members. Counts come from the `scomm:<communityId>` Redis hash (one per member per group per day, real messages of 15+ characters). Shown above Groups on web and phone.
- Only the account on screen shows celebrations (both accounts stay mounted).

## Rewards wallet

Points are the XP you earn. They are **redeemable only for cosmetic items and streak freezes** (Kunal, 2026-12-17); spending never lowers your level, which follows lifetime points.

- Ledger `reward_ledger` (migration 111): one row per credit or spend with a unique `key`, `type` (earned / redeemed / refunded / over_cap), `status` (completed / pending / failed), category (daily, game, streak, achievement, bonus, referral), title, detail, reason and a `ref` to what it came from. A credit inserts a pending row first (a duplicate key means it was already credited), then credits the profile (`recentKeys` guards retries) and completes the row; the streaks sweep reconciles anything left pending. Points over the daily cap are recorded as `over_cap` ("expired").
- Extra points: badges (`BADGE_POINTS` by rarity), streak milestones, weekly bonus (5 active days, 50 points), referral (100 when someone you invited joins), daily check-in streak (`login` kind, counted once a day when the app is open).
- Redeem: `POST /v1/rewards/redeem {clientId, item, kind?}`. Validated on the server (enough points, not owned, eligible, a freeze needs a running streak below `MAX_FREEZES`); the debit is atomic (`xp - spent >= cost`), failures are recorded without a charge, and a freeze that can't be added is refunded. Freeze 150 points; 8 locker items cost points (`unlock: {points}`).
- `GET /v1/rewards/summary` (available, lifetime, redeemed, today/week, by category, pending items incl. unfinished games and restorable streaks, expired in 30 days, options, recent), `GET /v1/rewards/transactions?type&category&day&before&limit`, `GET /v1/rewards/transactions/:id`.
- Notifications `reward_redeemed` and `reward_expiring` (last day to restore a streak). Points themselves never expire.

## Streak details

`GET /v1/streaks/details`: current and longest (with the date), daily check-in, daily game, weekly, monthly and games-finished-in-a-row streaks, milestones with states (completed / active / upcoming / missed / locked) and what's left, past runs. `GET /v1/streaks/days/:day`: per streak what happened that day and whether a miss can still be recovered, plus that day's transactions. `GET /v1/streaks/badges/:id`: when and how a badge was earned.

On web and phone everything is clickable: the stats, each streak card (title, day dots, freezes, next milestone), calendar days, badges, milestones, rewards categories, transactions, pending and expired items, and redeem options open a details sheet with Back (`components/streaks/details.tsx`, phone `components/streaks/Details.tsx`). Streak notifications open the matching detail.

## Rewards locker

Cosmetic rewards in `LOCKER_ITEMS` (contracts): 9 profile frames (an animated ring around your profile photo, shown when you have no unseen status), 9 name flairs (a chip beside your name on your profile) and 5 celebration effects (the confetti colours of your milestone pop-ups on web). Each unlocks with a level or a badge (`isUnlocked`), so nothing is bought and a lost streak never takes one away.

- `GET /v1/streaks/locker` lists every item with `unlocked` and `how`; `PUT /v1/streaks/locker {frame?, flair?, effect?}` wears one (null takes a frame or flair off). The server refuses a locked item (409, `reason: locked`).
- Choices live on `reward_profiles.equipped`. `lockerFor` drops anything no longer unlocked, so a stale choice never shows.
- `GET /v1/streaks/users/:id` returns `frame` and `flair` under the same privacy as the rest of someone's streaks.
- Web: Streaks & Rewards → Locker tab; profile photo ring and flair chip (`components/streaks/locker.tsx`). Phone: Locker tab; person profile frame and flair (`components/streaks/Locker.tsx`).

## Apps

- Web: Social → Streaks & Rewards (`components/streaks/*`), profile card "Streaks & badges".
- Phone: `app/streaks/index.tsx`, Me tile + More row.
