# Team status and "online now" alerts

One screen that shows everyone you work with and whether you can reach them right now, plus a
pop-up when a colleague or friend comes online. Works in both accounts, on web and phone.

| Account                        | Who is listed                                                          |
| ------------------------------ | ---------------------------------------------------------------------- |
| Work (organization)            | Every active member of the organization except you (guests are tagged) |
| Personal (SampConnect Network) | Your connections, never anyone blocked either way                      |

## What the screen shows

- Summary: share of people online, "N of M online now", signed in today, in a call, and one
  tile per state (Available, In a call, Busy, Away, Offline, Signed in today). Tiles filter.
- Filter chips: Everyone, Available, In a call, Busy, Away, Offline, Signed in today,
  Favourites. Search by name, title or department.
- A card per person: photo with a ring in the state's colour, Teams-style badge, title and
  department, the presence line ("Available now", "Away · active 9 min ago", "Offline · Last
  seen yesterday at 6:42 PM"), custom status, a star, and Message and Call (voice) buttons.
- Most reachable first, favourites first within each state, then most recently seen.
- Live: presence comes from the shared presence store (`presence:update`), the list refreshes
  when members, connections or blocks change, and the cached copy shows offline.

Buckets and counts are computed by shared helpers in `packages/contracts/src/team-status.ts`
(`teamBucketOf`, `teamCounts`, `signedInToday`, `sortTeam`), so web and phone always agree.
Busy includes Do not disturb; Away includes Be right back; in a call wins over everything.
"Signed in today" = online now or last seen earlier today in the viewer's time zone.

## Privacy

Everything comes from `PresenceService.viewsFor`, so each person's presence settings
(docs/presence.md) apply: people who hide their status show as **Hidden** ("Presence hidden"),
hidden last seen is never sent, and blocked people never appear. Favourites are private.

## API

- `GET /v1/team-status` → `{ scope, name, members[], favourites[] }` (allowed in the network
  space by NetworkGate).
- `PUT /v1/me/team-status/favourites` `{ userId, favourite }` → `{ favourites }`; your other
  devices get `team-status:favourites`. Queued offline on both clients.

## "X is online now" pop-up

- Trigger: `PresenceService.refresh` sees someone become **Available** after being Offline
  (signed in) or after at least 10 minutes Away / Be right back (`cameOnline`). Not after a
  call or Busy, and not for brand-new accounts with no last seen.
- `TeamStatusService.alert` picks recipients: may see the person's badge, notification
  category **Online now alerts** (`online`) on, and "Everyone I can see" or the person is
  starred. Skipped while the recipient is in Do not disturb or a call, unless the person is one
  of their priority people.
- Throttle: the same person at most once per cooldown (15 min to 4 h, default 1 h, Redis key
  per pair) and at most 6 pop-ups per 10 minutes per recipient.
- Open apps get socket `presence:online` with the tone from their settings; web shows a
  gradient card with Message and Later, phone a banner with Message. Push (when the app is
  closed) is off by default and can be turned on in the category; tapping it opens the chat.
- Settings: Settings → Notifications → Online now alerts (in app, push, sound, who, how often),
  also from the "Online alerts" button on the Team status screen.

## Where to find it

- Web: Team status in the left navigation (both spaces), the Team status button in Home's
  header, and the live Team status card at the top of Home's right column.
- Phone: Home → Team status card, Connect tab shortcut, More → Team status; screen
  `apps/mobile/src/app/team-status.tsx`.
