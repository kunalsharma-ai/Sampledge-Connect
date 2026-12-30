# Presence and last seen

SampConnect shows a small Teams-style badge on every person's photo and WhatsApp-style
"last seen", in work organizations and in SampConnect Network (personal / friends accounts).

| Status         | Badge            | When                                                                                                       |
| -------------- | ---------------- | ---------------------------------------------------------------------------------------------------------- |
| Available      | green, check     | using SampConnect on at least one device (or picked by hand)                                               |
| Busy           | red, solid       | picked by hand, or automatically while in a live call ("In a call")                                        |
| Do not disturb | dark red, bar    | picked by hand, or during your quiet hours                                                                 |
| Away           | amber, clock     | no use of SampConnect on any device for your Away delay (default 5 min), or picked by hand ("Appear away") |
| Be right back  | orange, arrow    | picked by hand                                                                                             |
| Offline        | grey ring, cross | no device connected, or "Appear offline"                                                                   |

Colours live in `PRESENCE_COLOR` (`packages/contracts/src/presence.ts`) so web and mobile match;
each state also has its own icon and a spoken/tooltip label, so colour is never the only cue.

## How it is worked out (server)

`apps/api/src/presence/presence.service.ts`.

- Each connected device (socket) has a field in Redis `presence:{tenant}:{user}`: `active`,
  `idle:<ms>` or `background:<ms>`. The key expires 90 s after the last heartbeat, so a device that
  vanishes without disconnecting drops out by itself. Activity never writes to MongoDB.
- Apps report their own activity with the socket event `presence:activity` (`active`, `idle`,
  `background`), on change only. Web: pointer, keys, wheel, touch and focus inside the tab; a
  hidden tab counts as background once the Away delay passes. Mobile: touches inside the app and
  `AppState`. Nothing outside SampConnect is observed.
- Automatic status: quiet hours → Do not disturb; live call → Busy; any device active → Available;
  otherwise Away. A manual choice (`PUT /v1/me/status` availability `available|busy|dnd|away|brb|offline`,
  optionally with `expiresAt`) wins until it expires (a sweeper clears it and republishes) or you
  reset to automatic.
- When the last device disconnects, the server waits a grace period (15 s) before saying
  "Offline", so reloads and network blips don't flash grey or move last seen. Only then is
  `users.lastSeenAt` written, with the time of the last real activity. During the grace period
  `presence:grace:*` is set and every lookup (`GET /v1/presence`, the directory) answers with the
  last published state: a reloading page reads presence before its new connection is registered,
  and since nothing changed no push would correct an "Offline" read then (you saw yourself
  Offline after a refresh).
- "Appear offline" freezes last seen at the moment it is switched on; using the app while
  invisible never moves it, and nobody else can tell (others' summaries show the availability as
  automatic).
- Multiple devices: the person is as present as their most present device.
- Duplicate pushes are suppressed by a signature in `presence:pub:*`.

## Privacy (enforced on the server)

`GET|PUT /v1/me/presence-settings`: `showOnline`, `showLastSeen`, `showActive`, `showTyping`
(`everyone | connections | contacts | nobody`) and `awayAfterMinutes`.

- Connections: in an organization, colleagues who are not guests; in Network, your connections.
- Contacts: people you have a direct chat with.
- Network defaults to connections; organizations default to everyone. Blocked people see nothing.
- The server filters every path: `presence:update` pushes are sent per viewer (people not allowed
  get `status: null`), and `GET /v1/users`, `GET /v1/presence?userIds=…` (max 200) and Search drop
  the badge, last seen, activity, manual availability and quiet hours that a viewer may not see.
- Last seen is only sent while someone is offline, and "active N min ago" only while online, so
  the UI never shows contradicting information.

## LIVE NOW

[LIVE NOW](live-now.md) lists who is online, connected or not. Two choices of the same settings belong to it: `liveNow`
(`everyone | connections | nobody`) and `liveActivity`. An app that doesn't know them leaves them out, and they stay as they are.
`presence-left:{tenant}` keeps for an hour who closed their last device and when.

## Read receipts

`readReceipts` in the same settings (default on; web: Settings → Status → Privacy & presence,
phone: Settings → Status). Off works like Teams: the server shows your reads to others as
delivered (two grey ticks, "Delivered to" in Message info), and shows you others' reads the same
way, live (`receipt:updated` is sent per member when anyone in the chat has receipts off), in
sync and in Seen by (`receiptForViewer` in contracts receipts.ts). Your own devices still get
your real read position, so unread counts stay right. The setting is cached for 15 s on the
server (`messages/receipt-privacy.ts`) and cleared when you change it.

## Clients

- Web: `apps/web/lib/presence.tsx` (store, activity reporter, settings), `<Avatar userId=…>` in
  `@sampledge/ui` shows the live badge anywhere; status menu on your photo; Settings → Privacy &
  presence.
- Mobile: `apps/mobile/src/state/presence.ts`, `PersonAvatar` shows the badge,
  `components/PresenceReporter.tsx`, More → Status and presence (offline-queued
  `presence.settings` action).

## Typing

Instagram/Snapchat-style "typing…" in one-to-one chats, groups, channels and game chats, on web,
desktop and phone. It is an in-chat signal only: it never creates a notification or push.

- **What you see:** the typer's small photo (up to three faces in a group) with a bubble of three
  hopping dots where the next message will land; the chat header and the chat-list row turn into
  dots + words. Words come from `typingLabel` in contracts, so every app says the same thing:
  "Typing…" (one-to-one), "Priya is typing…", "Priya and Ravi are typing…", "Multiple people are
  typing…" (3+), "Someone is typing…" (name not known). Dots are CSS/Reanimated transform +
  opacity only (no layout work) and stand still with reduced motion.
- **Recording and uploading:** `typing:set` may carry `activity: 'recording' | 'uploading'`; the
  words become "Recording…" or "Uploading a file…". Older apps ignore it and show "Typing…".
- **Sending:** apps emit `typing:set {conversationId, typing: true}` on the first keystroke,
  repeat it every `TYPING_REFRESH_MS` (2.5 s) while you keep writing, and send `typing: false`
  after `TYPING_IDLE_MS` (3 s) of quiet, on send, on an empty box, on leaving the chat and when
  the page closes. Web: `useTypingSignal` in `apps/web/lib/typing.ts`; phone: `Composer.tsx`.
  A restored draft or leaving edit mode doesn't count as typing.
- **Server** (`realtime.gateway.ts`): only members allowed to post can say they are typing.
  "Typing" goes to the people your `showTyping` setting allows (blocked people never), via
  `PresenceService.typingAudience` (cached 10 s per chat, cleared when you change the setting);
  when nobody is hidden it is emitted to the chat room. "Stopped" goes to the whole chat.
- **Never stuck:** everyone drops a typer after `TYPING_TTL_MS` (6 s) without a repeat; the server
  sends "stopped" for every chat a connection was typing in when it disconnects (closed tab, lost
  network); a message from the typer clears their dots at once.
- **Showing:** web `useTypingPeople(engine, conversationId, me, directory, hide?)` +
  `<TypingBubble people>` / `<TypingIndicator names direct>` from `@sampledge/ui`; phone
  `components/TypingBubble.tsx` (`TypingBubble`, `TypingLine`, `TypingDots`). Game chat uses the
  same hook and bubble (muted players hidden); reuse them for any new chat surface.
- **Privacy:** Settings → Privacy & presence → "Who can see when I'm typing" (Everyone / My
  connections / My contacts / Nobody), default Everyone, synced to your other devices.
