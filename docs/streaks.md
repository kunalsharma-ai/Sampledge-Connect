# Streaks, rewards and achievements

Snapchat-style streaks plus a cosmetic rewards layer (XP, levels, badges). Everything is verified on the server; nothing here is monetary.

## Streaks

There are two sorts, kept apart:

- **The SampConnect streak** (`overall`): one more day for every day with at least one finished activity (Console: how many). This is the big flame, and ranks follow it. Opening the app alone does not keep it.
- **Activity streaks**: one per activity, each with its own count.

| Activity   | Counts when you…                                                       | Per day |
| ---------- | ---------------------------------------------------------------------- | ------- |
| status     | post a status (text needs 10+ characters)                              | 1       |
| content    | publish a post                                                         | 1       |
| games      | finish a game                                                          | 1       |
| learning   | finish a daily or trivia game                                          | 1       |
| engagement | comment on or answer different people's things (reactions alone don't) | 3       |
| community  | send a real message (15+ characters) in a community                    | 1       |
| chat       | send real messages (10+ characters, all different)                     | 3       |
| calls      | talk on a voice or video call for a minute or more (each person once)  | 1       |
| meetings   | stay in a scheduled meeting for 5 minutes or more                      | 1       |
| work       | finish a task, answer an approval or share a file in a work chat       | 1       |
| login      | open the app (no points, does not keep the SampConnect streak)         | 1       |

Connecting with people and group conversations have no streak of their own, but give points and count for the SampConnect streak and for challenges. Friend streaks: both people message each other in a DM on the same day.

### States

`none → done → at_risk → frozen | lost → (restored)`; also `paused` (break mode) and `protected`. Pure logic in `packages/contracts/src/streaks.ts` (`applyStreakDay`, `breakStreak`, `lookAt`, `restoreStreak`), rules from the Console (`rulesFor`).

- **A streak really ends.** When a whole day (plus grace) passes without enough activity and no freeze covers it, the sweep writes the break: count 0, a `broken` event, one notification for all streaks that ended together, and the break moment. Someone who opens the app first gets the same result at once (`settle`).
- **Day boundary**: the person's own time zone, with an hour of grace after midnight when it saves the streak. A time zone change never costs a day (protected once per 14 days). The Console can put everybody on one time zone.
- **Freezes**: one every 7 days, most 2, or 150 points; used by itself on a missed day.
- **Recovery**: within 2 days, once per 30 days. The method is a Console choice: extra activity in one day (default 2), points, a recovery token, or approval in the Console. The break stays in the history next to the recovery.
- **Protected days**: a heartbeat notices when the server was down (default 60+ minutes of a day) and protects those days before any streak is judged. While maintenance mode ([maintenance.md](maintenance.md)) is on nothing is judged, and that time is protected afterwards. The Console can also protect any time by hand. Turning the system off protects the days it was off.
- **Break mode**: pause all streaks up to 14 days; next break 8 days after the last one ends.
- Streak titles, badges, level and points stay when a streak ends.

### Streak titles

3 Spark Starter, 7 Daily Dynamo, 14 Consistency Keeper, 30 Momentum Builder, 60 Streak Warrior, 100 Unstoppable Force, 365 Eternal Flame. Each pays its own SampCoins once and nothing extra for the badge. Edited in MADP or the Console ([player-ranks.md](player-ranks.md) → Settings); a saved version that still had the former eight gets these seven. Stored as badges `rank-<days>` with a copy of how the rank looked, so a later change never rewrites what someone earned.

### Moments

Saved on the profile, shown once, on any screen, never during a call and only in the account on screen (`GET /v1/streaks/moments`). Broken (the flame goes out in smoke while the number falls to 0, with the way back), restored, a new streak title, Games rank or Brain Arena rank, and a milestone are full screen. The rest is one small card that leaves by itself. Reduced motion shows the end state without movement. Web `components/streaks/moment.tsx` + `flame.tsx`; phone `Moments.tsx` + `Flame.tsx`.

### History

`streak_events` is append-only (milestone, rank, broken, frozen, recovered, corrected), `streak_recoveries` holds each recovery or request. `GET /v1/streaks/history`; the Calendar tab shows both.

### Challenges, bonuses and leaderboards

- Challenges: Console (everyone) or a workspace owner (their company), daily, weekly, monthly or one time, four levels, points and an optional badge. Progress is counted from `activity_days`; each round pays once.
- Bonus events multiply activity points between two moments. Weekly and monthly bonuses for active days: days with something finished; opening the app is none. A company's own challenges give progress and a badge, no points.
- Boards: XP, longest active streak, most consistent, achievements and the activity boards; today, week, month, all time; workspace, connections, a group, everyone. `move` compares with yesterday's snapshot. Names and boards follow each person's privacy settings; on the Network strangers show by player name ([rankings.md](rankings.md) → Names).

## Console

Console → Features & modules → Streaks & rewards (permission `engagement.manage`, web `components/platform/engagement.tsx`, API `/v1/platform/engagement`). Rules are one versioned document (`platform_settings` id `engagement`, `EngagementConfigSchema`) with a change log: on/off, activities, points, cap, expiry (off by default), spending, day, freezes, recovery, ranks, boards, challenges, events, notification texts, outage protection and what a workspace owner may set. Also protected days, recovery requests, and people: report, "Needs a look" (unusual activity), correct a streak or points and pause rewards, each with a reason in the audit log and the person's history.

A workspace owner gets Streaks & Rewards → Settings → Your company (`GET|PUT /v1/streaks/company`): activities, company challenges, company board, within what the Console allows.

Cost: no polling per person. One locked sweep every 5 minutes reads only due rows (`settleAt`, `nextReminderAt` partial indexes); the rules are cached for 10 seconds. Migration `146-engagement`.

## Rewards

- XP per verified action (`XP_RULES`), capped at 300 a day. Level `l` needs `50·l·(l−1)` XP. Titles: see Categories and levels.
- Badges in groups (`REWARD_BADGES`), each earned once. Milestones at 3, 7, 14, 30, 50, 100, 200, 365 days.
- Celebrations are stored on the profile (last 10) and shown once as a full-screen moment.

## Anti-spam

Each qualifying action writes a unique mark (`streak_marks`, TTL 4 days), so repeats in the same day never count twice. Messages are gated per sender/chat/day in Redis. Short or repeated text does not count. Solo games don't add to win runs.

## StreakSphere

Streaks & Rewards opens on StreakSphere: everyone's verified achievements, with reactions, comments and challenges. It extends the same engine, ledger, badges and boards; nothing is counted twice. Contracts `streak-social.ts`, API `streaks/people.service.ts` (who may see whom) and `streaks/social.service.ts`, routes `/v1/streaks/sphere/*`, migration `155-streak-sphere`.

### Who sees what

One rule, `maySeeAchievements`, decides for profiles, boards, the feed, chat cards, comparing and news. It is checked when somebody reads, so a change works at once.

- Public (everyone on SampConnect), Network only (connections and colleagues), Connections only, Private.
- Somebody who never chose gets the Console's default (**Public** unless changed) and sees a note on StreakSphere with the choice. A choice already saved is kept.
- Blocked and suspended people never see each other. A private account shows only to followers, connections and colleagues.
- A workspace owner can keep achievements inside the company (`outside` in Your company). That wins over the person's choice.
- Only counts are shown, never what somebody did. Separate choices: my milestones in the feed, who may react, comment and challenge me, boards, badges.

### What is there

- **Feed** (`achievement_posts`): streak milestones from 7 days, ranks, badges, category titles, levels, points milestones, challenges, weekly top 10, duels and team goals. Only the server writes posts, each with a unique key. Filters: all, my network, trending, new milestones, top performers, and by category. People can take off their own posts.
- **Reactions** (one per person), **comments** (rate limited), **reports**, and **sharing to chats**: the message holds a link, and each reader gets a live card or "not shared with you".
- **Achievement profile**: streaks, longest, points, level, consistency, categories, periods, 26-week heat map, showcase (up to 6 badges you pick), challenges, history. From there: compare, challenge, track, full profile.
- **Community** and **Top Streakers**: Global top 10, weekly, monthly, all-time, per category, organization, plus every earlier board. Same scoring for everybody.
- **Duels** (`streak_duels`): keep one streak for 7, 14 or 30 days against one person. Days come from `activity_days`; starts the day after accepting.

### Categories and levels

Ten categories, each measured by streaks the server already tracks; `badgeDays` in a row earns its title for good. **Wellness Warrior is off**: SampConnect has no verified wellness activity, and a category without a source can't be switched on. Seven recognition levels, Rising Star to Hall of Fame, follow the points level.

### Notifications

`streak_friend`, `streak_digest`, `streak_near`, `streak_duel`, `reward_reaction`, `reward_comment`, `reward_top10`, `reward_new_challenge`, all through the notification studio (sounds, quiet hours, mute). "News about others" is as it happens, daily, weekly or never.

### Console

Streaks & rewards has four more panes: Social & visibility (a switch per part, default visibility, boards), Categories, Levels, Reported posts (hide, keep, show again; audited as `platform.engagement_report`). Hiding a post never takes away the streak or the points.

Cost: boards per activity are Redis sorted sets, category boards are merged on demand and cached for 60 seconds, highlights are cached, and nothing polls.

## Privacy and reminders

Settings → who sees my achievements (see StreakSphere), show badges, appear on leaderboards, reminders on/off and hour (default 19:00 local), celebrations, per-kind off switches, friend streaks on/off. Reminders go only for at-risk streaks of 3+ days, max one a day. Notification kinds: `streak_broken`, `streak_frozen`, `reward_challenge`, `reward_climb` (weekly at most, own switch), `streak_reminder`, `streak_at_risk`, `streak_milestone`, `streak_recovered`, `reward_unlocked`, `level_up` (categories `streaks` / `achievements`).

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

## What points are for

Points are earned in SampConnect and used in SampConnect: for frames, effects and streak freezes, and for what MADP puts into [Rewards & Benefits](rewards-benefits.md) (Kunal, 2026-12-30; before that they could be used for nothing outside the app). They have **no cash value**: they can't be paid out, sold, sent to somebody else or turned into survey rewards, and never enter the reward wallet of a panel.

- The words live in `packages/contracts` (`REWARDS_POLICY_*`, `GAME_REWARDS_*`, `POINTS_LABEL`); the web draws them with `components/rewards/policy.tsx`: the card, the small label beside every balance (`PointsNote`), and the notice at the first opening (`RewardsPolicyFirst`, once per account and version, never during a game).
- The ledger `reward_ledger` stays in SampConnect's own database. No route pays out, transfers or converts points; addresses that sound like it answer with the policy.

## Rewards wallet

Points are the XP you earn. In this shop they unlock cosmetic items and streak freezes; vouchers and offers are in [Rewards & Benefits](rewards-benefits.md). Spending never lowers your level, which follows lifetime points.

- Ledger `reward_ledger` (migration 111): one row per credit or spend with a unique `key`, `type` (earned / redeemed / refunded / over_cap), `status` (completed / pending / failed), category (daily, game, streak, achievement, bonus, referral), title, detail, reason and a `ref` to what it came from. A credit inserts a pending row first (a duplicate key means it was already credited), then credits the profile (`recentKeys` guards retries) and completes the row; the streaks sweep reconciles anything left pending. Points over the daily cap are recorded as `over_cap` ("expired").
- Limits for a week and a month over everything: [sampcoin.md](sampcoin.md) → Limits. A day of the SampConnect streak pays 5, a day of one activity's streak 0; its milestones at 3/7/14/30/50/100/180/365 days pay 5/10/20/50/75/125/200/300 (`points.milestones`).
- Extra points: badges (`BADGE_POINTS` by rarity), streak milestones, weekly bonus (5 active days, 50 points), referral (100 when someone you invited joins), and nothing for the daily check-in streak (`login` kind, counted once a day when the app is open): its days, milestones and badges pay 0.
- Redeem: `POST /v1/rewards/redeem {clientId, item, kind?}`. Validated on the server (enough points, not owned, eligible, a freeze needs a running streak below the Console's limit); the debit is atomic (`xp - spent >= cost`), failures are recorded without a charge, and a freeze that can't be added is refunded. Freeze 150 points; 8 locker items cost points (`unlock: {points}`).
- `GET /v1/rewards/summary` (available, lifetime, redeemed, today/week, by category, pending items incl. unfinished games and restorable streaks, expired in 30 days, options, recent), `GET /v1/rewards/transactions?type&category&day&before&limit`, `GET /v1/rewards/transactions/:id`.
- Notifications `reward_redeemed` and `reward_expiring` (last day to restore a streak). Points only expire when the Console turns expiry on (oldest first; levels never drop).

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
- Phone: `app/streaks/index.tsx`, `person.tsx` (achievement profile), `share.tsx`; Me tile + More row.
