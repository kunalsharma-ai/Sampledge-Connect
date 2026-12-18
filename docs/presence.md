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

`GET|PUT /v1/me/presence-settings`: `showOnline`, `showLastSeen`, `showActive`
(`everyone | connections | contacts | nobody`) and `awayAfterMinutes`.

- Connections: in an organization, colleagues who are not guests; in Network, your connections.
- Contacts: people you have a direct chat with.
- Network defaults to connections; organizations default to everyone. Blocked people see nothing.
- The server filters every path: `presence:update` pushes are sent per viewer (people not allowed
  get `status: null`), and `GET /v1/users`, `GET /v1/presence?userIds=…` (max 200) and Search drop
  the badge, last seen, activity, manual availability and quiet hours that a viewer may not see.
- Last seen is only sent while someone is offline, and "active N min ago" only while online, so
  the UI never shows contradicting information.

## Clients

- Web: `apps/web/lib/presence.tsx` (store, activity reporter, settings), `<Avatar userId=…>` in
  `@sampledge/ui` shows the live badge anywhere; status menu on your photo; Settings → Privacy &
  presence.
- Mobile: `apps/mobile/src/state/presence.ts`, `PersonAvatar` shows the badge,
  `components/PresenceReporter.tsx`, More → Status and presence (offline-queued
  `presence.settings` action).
