# Notifications

SampConnect notifies people about calls, messages and activity on every device, including
when the app or browser tab is closed. This covers both accounts (work and personal/network).

## What happens to one notification

1. A feature calls `NotificationsService` (`notify`, `notifyNetwork`, `notifyStatus`,
   `pushCallRinging`, `notifyGroupAdded`, ...). All pushes leave through one method, `deliver()`.
2. `deliver()` maps the notification to a **category** (`notificationCategoryOf` in
   `packages/contracts/src/notification-prefs.ts`) and reads the person's notification
   settings (`users.notificationPrefs`).
   - Category push off: nothing is sent.
   - Status Do not disturb or quiet hours: held, unless the sender is one of their
     **priority people**, or it is a call and "Calls ring through Do not disturb" is on.
   - Phones with a live app session are skipped (the app shows its own banner). Browsers are
     never skipped: the service worker decides.
3. Each push carries `category`, `sound` (tone id or none), `space` (work/network) and
   `priority`. Phones get a per-tone sound file and Android channel (`notify-<tone>`).
4. Providers: Expo push for phones, and for browsers either standard Web Push (VAPID) or
   Firebase Cloud Messaging. Network errors, 429 and 5xx are retried 3 times; dead tokens
   (410/404, FCM `UNREGISTERED`) are removed.

## Every kind reaches you outside the app

| Kind                                                                                                                                      | Category                           | How                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------- |
| Direct, group and channel messages (mentions/replies)                                                                                     | messages, groups, mentions         | `onMessageCreated`                                                    |
| Incoming calls, missed calls                                                                                                              | calls, missed_calls                | `pushCallRinging`, `notifyMissed`                                     |
| Added to a group                                                                                                                          | groups                             | `notifyGroupAdded`                                                    |
| Reactions to your chat message                                                                                                            | reactions                          | `onMessageReaction` (one per message, tag `reaction-<id>`)            |
| Connections, follows, invites                                                                                                             | connections                        | `notifyNetwork`                                                       |
| Post and status likes, comments, reposts, new posts                                                                                       | reactions, comments, shares, posts | `notifyNetwork`, `notifyStatus`                                       |
| Tasks, approvals, comments on them, module alerts, support, SampForce                                                                     | work                               | `notifyWork` (Work sections, below), `notifyAbout`, `pushToUsers`     |
| Meeting invites, changes, reminders, accept/decline (to the organizer), a guest waiting in the lobby                                      | meetings                           | `MeetingsService.push`, `pushResponse`, `GuestsService.tellOrganizer` |
| Games: game on, your move (at most once a minute per game), result                                                                        | games                              | `GamesService.afterAction`                                            |
| Loop components: assigned, updated (≤ 1 per 10 min), due tomorrow, voting closing/closed                                                  | loop                               | `LoopService.afterOps`, `notifyLoop` (docs/loop-components.md)        |
| Birthdays, wishes, achievements                                                                                                           | celebrations                       | celebrations service                                                  |
| "Remind me"                                                                                                                               | reminders                          | `notifyReminder`                                                      |
| My Calendar: event reminders, festivals and special days                                                                                  | reminders                          | `CalendyService.sweep` (docs/my-calendy.md)                           |
| My Calendar: invited to an event, an event changed or answered                                                                            | meetings                           | `CalendyService.notify`                                               |
| VibeLive: live now, invitations, requests to join or watch, let in, moderator, mentions, plans, reminders, replays                        | live                               | `LiveService` (docs/vibelive.md)                                      |
| Your Voice: answers, status, new submissions (team), news about ideas                                                                     | work                               | `VoiceService`, `VoiceIdeasService` (docs/your-voice.md)              |
| Community Hub: posts, comments, replies, reactions, mentions, shares, announcements, reports, company posts to approve, badges, campaigns | work                               | `Hub…Service` (docs/community-hub.md)                                 |
| Colleague online now (off by default, Work only)                                                                                          | online                             | team status                                                           |

Everything except posts and "online now" is sent **high priority** (Expo `priority: high`, FCM
`HIGH` / APNs 10, Web Push `Urgency: high`), so a phone in battery saving or a sleeping laptop
gets it at once.

Phones: a phone whose app reports `presence:activity` = `background` no longer counts as "open",
so pushes go to it even before its socket closes. The app asks for notification permission once
after sign-in (before, only from Settings), which Android 13+ and iOS need.

## What makes a sound (Connect side)

Only what matters makes itself heard in SampConnect, in the full app and inside a panel. Work is not touched by any of this.
`packages/contracts/src/notification-rules.ts` gives each kind a level, and `NotificationsService.tell()` is the one place that
applies it; every feature that writes to `notifications` calls it.

| Level   | What happens                                                            | Kinds                                                                                                                                                               |
| ------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loud`  | Pop-up with sound, bell, and a push when SampConnect is not in front    | Support Team, messages, requests and accepted requests, opponent found, challenge, party, your move, cup round, own reminders, a wish to you, safety of the account |
| `soft`  | The same, but few a day and not from 22:00 to 08:00 where the member is | New Community Post (3 a day), surveys and profiles of the panel (3 a day), jobs, reward orders, a streak that ends tonight                                          |
| `bell`  | Only in the bell (`quiet: true` on the notification)                    | Likes, followers, shares, birthdays of others, game results, points, ranks, badges, offers, matching jobs, somebody looks for any opponent                          |
| `never` | Nothing is kept or sent                                                 | Request taken back, connection removed, game declined                                                                                                               |

- All `soft` kinds together: 6 a day, counted in Redis (`nsoft:<user>:<day>`). What the member switched off is not counted. The rest
  waits in the bell.
- "X is online now" is never told on the Connect side. The lists show who is online.
- One chat rings once a minute; the messages in between arrive without a sound. Several requests become one: "Asha and 3 more".
- A pop-up of anything else waits until a live match is over. The found opponent has a sound of its own.
- The safety of the account cannot be switched off and is told in quiet hours too.
- Teens are told only about the Support Team and safety, with one switch for the team.
- MADP sets each kind on or off, with or without sound, and the daily limits: `notifications` in
  `PATCH /v1/panel-network/admin/settings`. Support Team, safety and messages stay on whatever is saved.
- Surveys are known only to the panel and the member's browser, so their limit is counted there (`lib/soft-sounds.ts`).
- Outside SampConnect the words come from `notificationSays`: what happened, never what somebody wrote, a panel or a health word.

A new kind is `loud` unless it is added to one of the lists.

## Alert, the list

The Notifications screen is called **Alert** on web and phone (same section and same store).
Everything below is live on all of a person's devices, and marks made offline are sent later.

- **Views:** Needs you, All, Unread, Read and Archived (`GET /v1/notifications?view=`).
- **Topics:** messages, missed calls, connections, comments, likes, mentions and replies, groups,
  meetings and events, reminders, achievements, posts and stories, work, games, birthdays and system (`?topic=`). `packages/contracts/src/notification-groups.ts` maps every
  category to a topic, so a new kind lands in one on its own.
- **Similar ones fold** into one row with "2 more like this": same kind, same chat or post, same
  day, same read state (`groupNotifications`). Anything that asks for an action keeps its own row.
- **Unread again** (`POST /v1/notifications/unread`) and **archive / restore**
  (`POST /v1/notifications/archive`). Archived ones leave the other views and the counts.
- **Clean-up:** read notifications are removed after 90 days (`NOTIFICATION_RETENTION_DAYS`).
  Unread and archived ones are kept. A database index does it (migration 141).

### Calls, meetings and groups

These used to be a push only; they are now in the list too. One row per call, meeting or group and
person: a reminder or a cancellation takes the invitation's place (`replacesNotification`).

| Kind                                                                         | Opens       | Notes                                                             |
| ---------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------- |
| `call_missed`                                                                | Calls       | Read as soon as Calls is opened                                   |
| `meeting_invite`, `meeting_updated`, `meeting_reminder`, `meeting_cancelled` | The meeting | An invitation is done once answered                               |
| `meeting_response`                                                           | The meeting | To the organizer: accepted, maybe or declined, guests included    |
| `group_added`                                                                | The chat    | Not sent for the chat a meeting creates; the invitation covers it |

An app that is open shows its own meeting reminder and missed call notice, so the matching pop-up
is left out and nothing is announced twice.

## Work sections

Whatever someone gives you in a Work section reaches you three ways: a **card in your chat with that
person** (sent by them), a **named notification** (pop-up, bell, Alert) and a **push** outside the app.
All go through one place, `WorkCardsService.give` (`apps/api/src/work/work-cards.service.ts`), so a new
Work section needs one call to join in.

| Section       | Card + notification                                                       | Notification only (`work_update`)                                 |
| ------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Tasks         | given a task                                                              | status, due date, comments, taken off, added as a watcher         |
| Approvals     | asked to approve (each step in its turn), asked to decide for someone     | approved, rejected, changes asked, cancelled, watchers; reminders |
| Projects      | added                                                                     | role, status, due date, taken off, someone left                   |
| Task boards   | added                                                                     | access changed, archived, taken off, someone left                 |
| Knowledge Hub | shared with you or a group (≤ 25 people), or with a chat (one card there) | shared with everyone or a bigger group, access changed, comments  |
| Recordings    | shared with you                                                           |                                                                   |
| Minutes       | the minutes card in the meeting's chat, and a notification for its people |                                                                   |
| Applications  | given access to an app (≤ 25 people at once)                              | given to more people at once                                      |

- `headline` on the notification says what happened ("gave you a task"); clients show it after the
  person's name instead of the kind's own words. Kinds: `task`, `approval`, `work_shared`,
  `knowledge_shared` (given) and `work_update` (news). All are in the `work` category, so each person's
  settings, mute and quiet hours apply.
- The card is a system message with `metadata.work` (contracts `work.ts`: kinds, colours, words).
  Approve, Reject and Mark done work on it; it follows the task or request (`cards[]` on both).
- No chat with that person possible (blocked, direct messages off): the notification still goes out.
- `toIds` on the card lists who is notified, so an open app shows one pop-up, not two.
- Tests: `apps/api/test/work-notifications.test.ts`.

## Opening a notification

A click or tap opens exactly what the notification is about, never just the dashboard. Every
surface uses **one link format**, defined once in `packages/contracts/src/notification-links.ts`:

- `notificationLink(data)` builds `/app?space=work&c=<chat>&m=<message>&…` from a push's data (the
  server's `webUrl` in `push-provider.ts` is this function);
- `notificationTargetFromQuery(q)` reads it back; `notificationTargetOf(n, space)` builds the same
  target from a bell item;
- `isNotificationLink(q)` tells a notification link from a refresh link (`/app?s=&c=`).

Keys: `space` (which account owns it, always set), `c` chat, `m` message, `call`, `open=calls`
(missed call), `post`, `status`, `meeting`, `task`, `approval`, `project`, `board`, `myapp` (My Applications), `rec` (call record), `crm`
(CRM contact), `person`, `n` notification, `k` kind, `t` open-by-type (game, social, celebration,
presence.online, support), `room` game room, `uid`, `q` help question, `answer=1`.

| Where the click happens                         | Path                                                                                                       |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Bell, Notifications screen, MySpace, pop-ups    | `openTarget(notificationTargetOf(n, space))` in `workspace.tsx`                                            |
| Browser notification, a tab open                | `sw.js` focuses the tab first, then posts `{type:'open', url}`; the visible account calls `openTarget`     |
| Browser notification, no tab / tab signed out   | `sw.js` loads the link; the workspace opens it after loading (`isNotificationLink`)                        |
| Desktop app (native notification from the page) | `notify({ url: targetUrl(target) })` → `main.ts openLink` → `onOpen` → `openTarget` (reloads if no answer) |
| Phone push, Activity, in-app banner             | `apps/mobile/src/lib/notification-routes.ts` (`pushHref`, `notificationHref`)                              |

- **Sign-in first:** signed out on `/app?…`, the app remembers the link (`rememberReturnTo`) and
  returns to it after signing in. A session that ends because "Remember me" was off is decided
  before the workspace mounts, so the link isn't used up first. The phone mounts its push handler
  after sign-in and reads the last tapped push then.
- **The other account:** `space` sends it to the account that owns it (`queueOpen`), so a work
  chat never opens inside the Network account.
- **Message focus:** the chat waits (up to 20 s) for the message to be on screen, then scrolls to
  and highlights it (`focusMessage`), instead of a fixed delay that missed it on a cold start. The
  phone conversation screen does the same with `focus`.
- **Calls:** a ringing call opens its chat behind the ringing screen (Answer joins); a missed call
  opens the call log.
- Tasks/approvals from the Tasks hub, call-note reminders and CRM alerts open their item (before,
  a hub task in the bell opened People).
- Test: `apps/web/e2e/notification-open.spec.ts`, contracts `notification-links.test.ts`, phone
  `src/lib/notification-routes.test.ts`.

## Health check and tests (Settings → Notifications)

- `GET /v1/me/notification-health`: whether the server can send to browsers / phones, every
  subscribed device with **last delivered** and **last error** (recorded on each push from the
  provider's answer; the next success clears the error), do not disturb, kinds switched off,
  sounds off.
- `POST /v1/me/notification-prefs/test` `{ category | 'all', allDevices, delaySeconds (0-120) }`.
  A delay is kept by the server, so you can close SampConnect or lock the phone and still get
  it. `all` sends one of each kind 1.5 s apart. Tests always show the system notification.
- Web: "Notifications outside SampConnect" card with the health check (secure address,
  background helper, permission, each signed-in account subscribed, server, last delivery,
  do not disturb, kinds off, sounds), Send now / Send in 10 s, your other devices, and a step by
  step guide for the computer's OS (Windows, Mac, Android, iPhone, Linux). The bell shows an
  amber dot and a "Turn on" row while notifications outside the app are off.
- Phone: the same rows, test chips (or every kind), Send now / Send in 10 s, Android battery and
  iOS Focus steps with a button to the app's system settings.
- No banner pops up in the app for the chat you are looking at (your move, a reaction).

## Browsers

- Web push is **on by default**. The VAPID key pair is generated once and stored in the
  database (Integrations → Browser notifications). Admins can still turn it off.
- People turn it on per browser: a "Never miss a call or message" card appears after sign-in,
  and Settings → Notifications on this browser has the switch, a test button and a
  troubleshooting list. One subscription serves both accounts on that browser.
- `public/sw.js` receives the push and asks every open SampConnect tab first:
  - tab in front: the tab shows a banner and plays the tone, no system notification;
  - tab in the background: system notification without sound, the tab plays the tone;
  - no tab: system notification with the system sound.
    Calls always show a system notification with Answer / Decline and stay until handled.
    Clicking opens the right chat, call, post, status, meeting or person, switching accounts if
    needed.
- **Where a click lands, for every kind.** `webUrl()` (api `push/push-provider.ts`) puts what
  the notification is about in the link: `k` (kind), `m` (message/item), `n` (notification),
  `t` (opened by type: `game`, `social`, `celebration`, `presence.online`, `support`), `room`
  (games hub room) and `uid` (the person who came online). The workspace reads it with
  `targetFromQuery()` (`lib/notification-links.ts`) and opens it like a tap in the bell:
  follows and requests open People, birthdays the wish, streaks Streaks (a friend streak its
  chat), games hub pushes their room, publishing its job, help answers Help. Before this,
  those clicks only opened the app's start screen. Each chat, item or game room has its own
  notification `tag`, so one game no longer replaces another's notification.
- **Both accounts, kept current.** The subscription is shared with every account signed in on
  the browser again whenever one signs in or links (not only on page load).
- **When the browser renews its subscription while SampConnect is closed.** Browsers may renew
  or expire a push subscription (Firefox does; `pushsubscriptionchange`). Registering returns a
  signed renew ticket per account (`renewTicket`, HMAC from `FILES_URL_SECRET`), which the page
  hands to the service worker (stored in the `sc-push` cache, kept across versions). On
  `pushsubscriptionchange` the service worker subscribes again with the same key and calls
  `POST /v1/push/renew` (no sign-in) with the tickets, the old endpoint and the new
  subscription. The API only replaces a stored browser subscription whose old endpoint
  matches, so a ticket alone can't redirect anyone's notifications. Open tabs also
  re-register as before.

### Firebase Cloud Messaging (optional)

Integrations → Firebase Cloud Messaging. Paste the Firebase **service account JSON**
(Project settings → Service accounts → Generate new private key) and the web app's
**API key, App ID, Sender ID** and the **Web Push certificate key** (Cloud Messaging → Web
configuration). "Test connection" signs in to Google. When it is on, browsers subscribe
through Firebase; when it is off or fails, they fall back to standard Web Push. Nothing goes
in `.env`.

### Browser limits (honest list)

- Browsers do not let a website choose the sound of a system notification. With SampConnect
  closed you hear the operating system's notification sound; SampConnect's own tones play
  whenever a SampConnect tab is open (even in the background).
- Notifications arrive only while the browser is running. Chrome/Edge on Windows keep
  delivering after the last window closes when "Continue running background apps" is on.
- iPhone/iPad: web push only works after Share → Add to Home Screen (iOS 16.4+).
- The OS must allow the browser to notify, and Focus/Do not disturb on the computer hides them.
- Push needs HTTPS (or localhost). The card shows "needs a secure connection" otherwise.

## Both accounts at once (issue #199)

Someone with a work account and a SampConnect Network account sees one at a time, but
notifications from the other one still reach them:

- **Web:** while both are signed in on the browser, a second light connection listens to the
  other account (`lib/other-space.tsx`). Its notifications, new direct/group messages and calls
  become banners with sound, labelled "Personal account" / "Work account"; tapping one switches
  accounts and opens it. The unread count shows on the Work/Network switcher, a dot on the bell
  and a "New in your … account" row in the bell. No web push setup is needed for this.
- **Phone:** the push token is registered with both accounts' sessions, and a push from the
  account that is not on screen shows as a normal notification with sound while the app is open
  (`showsWhileOpen` in `lib/push.ts`). Pushes for the account on screen stay quiet (its in-app
  banner shows them).

## Settings (per person, synced)

`GET/PUT /v1/me/notification-prefs`, `POST /v1/me/notification-prefs/test`. Changes go to
every device through the `notification-prefs:changed` socket event and are queued offline.

- Sounds on/off, volume, in-app banners, message previews, vibrate.
- 25 categories (Sign-in and security is the newest, docs/sign-in.md; see Notification studio below), each with push on/off, in-app on/off and a tone (12 SampConnect tones made by
  `scripts/make-ringtones.mjs --only=tones`). Calls use the ringtones in Call sounds.
- Priority people (up to 50) ring through Do not disturb; calls can too.
- Per-chat levels (all / mentions / off) stay on each chat.
- Schedules use the existing quiet hours and status.

## Phones

Same settings screen under Settings → Notifications. Android creates one channel per tone
(Android fixes a channel's sound when it is created, so changing a tone switches channel).
iOS plays the tone file named in the push. Not yet verified on a real device build.

## Notification studio (Settings → Notifications and sounds)

One studio on web and phone (phone: Settings → Notification studio, also linked from
Notifications). Everything is stored in `users.notificationPrefs` and synced live like the
rest of the settings. Shared rules live in `packages/contracts/src/notification-style.ts`
and `planInAppNotification()` in `notification-prefs.ts`, so web and phone decide the same way.

### Where each setting works

| Badge                   | Meaning                                          | Settings                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In the app              | Pop-ups SampConnect draws while it is open       | Position (top/middle/bottom, plus left/center/right on computers), size (small/medium/large/custom 70-160 %), style (classic/modern/minimal/floating/compact/expanded), background, transparency, colour, corners, enter/exit animation and speed, how long it stays, auto-dismiss, pause on hover, stacking (stack/replace/pile, max visible), grouping, avatar/time bar/actions, uploaded tones |
| Outside the app         | What the server sends when the app is closed     | Push on/off per kind, preview mode for pushes, hidden people, mute, quiet schedules, frequency, repeat reminders, priority, tone on phones                                                                                                                                                                                                                                                        |
| Needs device permission | Decided by the phone or browser, not SampConnect | Allowing notifications at all, system banner position and duration, lock-screen previews, Focus / Do not disturb, closed-app vibration. Change in the device Settings → Notifications → SampConnect (or the browser's site settings).                                                                                                                                                             |

### Features

- 7 quick looks (SampConnect, Frosted glass, Slim strip, Big and bold, Calm, Midnight, Bottom toast)
  plus every option fine-tuned; live preview and "Real test pop-up".
- Text and privacy: preview modes whole message / name and short line / only who sent it /
  only the kind / hide everything, separately for pushes; media, group and sensitive previews
  (sensitive = one-time codes, passwords, card numbers: hidden by default); hide notifications
  from up to 200 people (they are still delivered to the inbox, just without pop-up or push).
- Timing: appear delay, display time 2-60 s, frequency (instant, at most one per 1/5/15/60 min
  per chat or kind, Redis key `nfreq:*`), repeat reminders for unread direct messages, mentions
  and replies (every N minutes, up to N times; stops when read). Repeat timers live in the API
  process, so an API restart drops pending reminders.
- Priority per kind: high (always sounds, urgent push), normal, deliver quietly (no tone, no
  pop-up interruption, low-urgency push).
- Sounds: tone per kind, sound profiles (Standard, Gentle, Lively, Office, Silent + up to 10 of
  your own), vibration on/off and pattern, up to 8 uploaded tones (wav/mp3/ogg/m4a/webm, max
  400 KB): `POST /v1/me/notification-tones?name=&fallback=` (raw body),
  `DELETE /v1/me/notification-tones/:id`, served from `GET /v1/notification-tones/:tenantId/:key`
  (unguessable key, collection `notification_tones`, migration 103). Uploaded tones play in the
  app; pushes on a closed phone use the chosen built-in fallback tone (phones only play tones
  bundled in the app build).
- Switch sounds: the short sound of the Work | Connect | Business switch, on or off
  (docs/navigation.md → Switch sounds). It follows the volume, the master switch and mute.
- Mute: 15 min, 1 h, 8 h, until tomorrow 8:00, 1 week or until turned on, optionally calls too;
  priority people still reach you. Quiet schedules (up to 6, per day of week and time zone)
  with Sleep / Focus time / Weekend templates.
- Mute from the header: a bell-off button in the web top bar (next to the bell) and in the
  phone Home, Messages and Notifications headers opens the same mute choices (`MUTE_OPTIONS`,
  `muteUntilFor()` and `activeMute()` in contracts), plus a date and time on the web, Mute
  calls too and a link to the studio. While muted the icon turns amber and shows until when;
  Unmute now ends it. It writes `mutedUntil`, so every device follows live.
- New categories: New followers, Stories and status, Streak reminders, Achievements and
  rewards, Events and communities, Platform announcements (all on outside the app by default; only "X is online now" stays off). Old settings
  are copied into the split kinds the first time they are read. Kinds starting `streak_`,
  `reward_`, `level_`, `badge_`, `community_`, `event_`, `announcement`, `story_` route automatically.
