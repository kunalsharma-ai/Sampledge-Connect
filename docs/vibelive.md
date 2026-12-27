# VibeLive

**Go Live. Connect Live. Experience Together.** One person broadcasts, many watch, comment and
react. Powered by SampConnect: no second login, app or outside service.

VibeLive is on the **Connect side only**. A work session gets 403 from every route, and the section
is not in the Work or Business menu. A workspace that has VibeLive turned off for its people turns it
off for their Connect account too.

This is phase 1. Guests on screen, Q&A, moderators, polls, screen sharing (phase 2), scheduling,
recording and replays, creator pages (phase 3), and detailed analytics (phase 4) are **not built yet**
and nothing in the apps pretends they are.

## What people can do

| Where   | What                                                                                                                                                                                                           |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live    | Who is live and may be watched by you, with search, filters and categories                                                                                                                                     |
| Go Live | Camera and microphone test, title, description, category, language, cover, audience, quality, what viewers may do, a countdown. The web also has a choice of camera and microphone, shape and blur             |
| Hosting | Microphone, camera, switch camera, pause, audience list, settings, share, pin and delete comments, stop someone's comments, remove, block, end (asks first). The web can keep it running while you look around |
| Viewing | Video, comments with replies, eight reactions, follow, message, share, about, report, sound                                                                                                                    |
| My Live | The numbers of each broadcast. Only the host sees them                                                                                                                                                         |

Audiences: Public, Followers, Connections, Colleagues, A group, Invited people.

## Rules the server keeps

- **Who may watch** is checked on every request: list, view, join, comments, pictures. A broadcast you
  may not see answers "not found", so its existence isn't given away. Blocks work both ways.
- A video token is for one broadcast and one person, lasts ten minutes, and lets a viewer listen
  only. Viewers are hidden from each other on the video server.
- **Viewer numbers are never sent by an app.** They come from the video server's own events, and a
  sweep every ten seconds compares them with who is really connected. The same person on two devices
  counts once. The host doesn't count.
- Watch time, comments, reactions and new followers are counted by the server. Reactions are limited
  per person.
- Comments are checked against the safety rules, the host's blocked words, slow mode and a rate limit.
- A lost host has 90 seconds to come back (Console setting). Then it ends as "connection lost".
- Comments are erased 30 days after the broadcast (Console setting). Deleting a broadcast or an
  account erases them at once.
- Reports of broadcasts and comments go to the existing moderation queue. Removing a reported
  broadcast ends it.

Notifications (`live_started`, `live_invite`) open the broadcast itself. They have their own category,
VibeLive, in notification settings.

## Server load

Video goes through the same LiveKit server as calls ([calls.md](calls.md)); nothing new to install.

| What                        | Costs about                   |
| --------------------------- | ----------------------------- |
| One viewer at 720p          | 1.2 Mbps out of the server    |
| 50 to 100 viewers           | 1 CPU core and 1 GB of memory |
| Comments, reactions, counts | very little: sent in batches  |
| A host                      | 1.8 Mbps into the server      |

These are planning figures, not a load test. The limits in the Console keep the server safe. They
start at 3 broadcasts at the same time, 100 viewers each, 720p and 2 hours. The Console shows the
traffic if every place is taken.

The video server can't enforce a bitrate through a token. The apps keep to the quality limit; a
modified app could send more. The number of broadcasts and viewers is enforced by the server.

**Broadcasts are not recorded.**

## Console → Features & modules → VibeLive

Needs `content.manage`. Turn going live or public broadcasts off, set the limits, see what is on air
with open reports, end a broadcast, and stop or allow a person going live. Ending a broadcast or
stopping a person asks for a reason, and every change is in the audit log.

## Known limits

- iPhone and Android stop the camera of an app that isn't on screen. The phone tells viewers the
  broadcast is paused, and the host taps Continue.
- Broadcasts made on a phone show their cover or category colours in the list, not a live picture.
- Blur works in browsers that support it.

## Code

`packages/contracts/src/live.ts` (rules both apps share), `apps/api/src/live/`, migration
`159-vibelive`, `apps/web/components/live/` with `lib/live.ts` and `lib/live-host.ts`,
`apps/web/components/platform/live-tab.tsx`, `apps/mobile/src/app/live/` with
`calls/useLiveMedia.ts` and `state/useLive.ts`. Tests: `apps/api/test/live.test.ts`,
`packages/contracts/src/live.test.ts`.
