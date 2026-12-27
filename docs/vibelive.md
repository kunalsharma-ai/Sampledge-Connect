# VibeLive

**Go Live. Connect Live. Experience Together.** One person broadcasts, many watch, comment and
react. Powered by SampConnect: no second login, app or outside service.

VibeLive is on the **Connect side only**. A work session gets 403 from every route, and the section
is not in the Work or Business menu. A workspace that has VibeLive turned off for its people turns it
off for their Connect account too.

## What people can do

| Where    | What                                                                                                                                                     |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live     | Who is live and may be watched by you, with search, filters and categories                                                                               |
| Explore  | Broadcasts, plans, rooms, replays and people for you, each with its reason, following your own choices and never a hidden score                          |
| Go Live  | Camera and microphone test, title, description, category, language, cover, audience, quality, what viewers may do, a countdown                           |
| Upcoming | Planned broadcasts: register, reminder, my calendar. The host changes, cancels or starts them                                                            |
| Rooms    | Community rooms: follow, a weekly time, discussion, moderators, broadcasts of the room                                                                   |
| My Live  | Broadcasts with their report, numbers over time, recordings, creator page. Only the host sees the numbers                                                |
| On air   | The host: mute, pause, screen, guests, moderators, questions, polls, battle, record, layout, audience, settings, end. The web can keep it running small  |
| Watching | Video, comments with replies, reactions, questions, votes, ask to join, follow, message, share, report. The web has picture in picture and shortcuts (?) |

Audiences: Public, Followers, Connections, Colleagues, A group, Invited people.

### On screen together

- A viewer asks, or the host (or a moderator with that right) invites. Accepting is only an invitation:
  the guest checks camera and microphone first and joins by themselves.
- The host turns a guest's microphone, camera and screen sharing on or off, makes them co-host, or takes
  them off. **The server changes the guest's rights on the video server**, so a changed app can't send
  what isn't allowed. "Off" by the host can't be undone by the guest.
- **Spotlight** brings a viewer up for 1, 2 or 5 minutes; the server ends it.
- Layouts: everyone the same size, or one person large. A shared screen is always large.
- **Moderators** get only the rights the host gives: comments, viewers, questions, guests.
- **Questions**: viewers ask (without their name if they like; the server still knows who asked) and vote. The host picks the one being answered.
- **Polls and quiz questions**: 2 to 6 answers. The right answer of a quiz stays on the server until it
  closes.
- **Battles**: the host against a guest. Viewers vote, or both answer five Brain Arena questions.
- The category sets sensible defaults, for example an interview starts without requests.

### Planning, rooms and replays

- A plan has a date in everyone's own time zone, an audience, reminders and, if wanted, registration.
  With registration only registered people can watch. Moving it tells who registered. A plan that isn't
  started within two hours is closed.
- One link, `/app?s=live&live=<id>`, for a broadcast, plan, room or replay. Sharing goes to a chat, a
  group, the feed or anywhere else, and never opens more than the audience allows.
- **Recording is off** until the SampConnect team turns it on, and needs the recorder of
  [call-records.md](call-records.md) (`egress`). The host starts it. **Every guest must agree first**;
  one "No" stops it, a later guest is asked before joining, and everyone sees that it is recorded.
- A replay belongs to the host and starts as "Only me". The host chooses who may watch and download,
  adds a cover, or deletes it. Replays delete themselves after the chosen days.

### Creator pages and badges

A creator page shows what that person published to you: live now, planned, replays, rooms. Badges are
earned by rules everyone can read (`live-badges.ts`), or "Featured Creator", chosen by the SampConnect
team. They can't be bought and don't say that somebody's identity was checked.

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
- Polls, votes and registrations count one per person. A person's vote is never shown to anybody.
- Replays are opened with a short-lived link after the same audience check.
- Reports of broadcasts and comments go to the existing moderation queue. Removing a reported
  broadcast ends it.

Notifications open the broadcast, plan or replay itself: started, invitation, invited on screen, asks to
join (host), moderator, mention, planned or moved, reminder, replay. They have their own category,
VibeLive, in notification settings.

## Server load

Video goes through the same LiveKit server as calls ([calls.md](calls.md)); nothing new to install.

| What                        | Costs about                   |
| --------------------------- | ----------------------------- |
| One viewer at 720p          | 1.2 Mbps out of the server    |
| 50 to 100 viewers           | 1 CPU core and 1 GB of memory |
| Comments, reactions, counts | very little: sent in batches  |
| A host                      | 1.8 Mbps into the server      |
| Each guest on screen        | 0.4 Mbps more for each viewer |
| A recording                 | 2 CPU cores while it runs     |

These are planning figures, not a load test. The limits in the Console keep the server safe. They
start at 3 broadcasts at the same time, 100 viewers each, 3 guests, 720p and 2 hours. The Console shows
the traffic if every place is taken (758 Mbps with these limits, so lower them on a small server).

The video server can't enforce a bitrate through a token. The apps keep to the quality limit; a
modified app could send more. The number of broadcasts and viewers is enforced by the server.

For thousands of viewers of one broadcast, a content delivery network would be needed. It isn't built.

## Console → Features & modules → VibeLive

Needs `content.manage`. Turn going live, public broadcasts, planning or recording off or on, set the
limits, badge rules and replay storage, feature a creator, see what is on air
with open reports, end a broadcast, and stop or allow a person going live. Ending a broadcast or
stopping a person asks for a reason, and every change is in the audit log.

## Known limits

- iPhone and Android stop the camera of an app that isn't on screen. The phone tells viewers the
  broadcast is paused, and the host taps Continue.
- A host can't hand the broadcast to somebody else. A co-host keeps their rights, but it ends when the
  host doesn't come back.
- Screen sharing from a phone works on Android. An iPhone needs a separate extension that isn't built.
- On the phone, a plan has no cover picture and numbers have no CSV file; the web has both.
- Broadcasts made on a phone show their cover or category colours in the list, not a live picture.
- Blur works in browsers that support it.

## Code

`packages/contracts/src/live.ts`, `live-stage.ts`, `live-events.ts`, `live-badges.ts` (rules both apps
share), `apps/api/src/live/`, migration
`159-vibelive`, `apps/web/components/live/` with `lib/live.ts` and `lib/live-host.ts`,
`apps/web/components/platform/live-tab.tsx`, `apps/mobile/src/app/live/` and `components/live/` with
`calls/useLiveMedia.ts` and `state/useLive.ts`. Tests: `apps/api/test/live.test.ts`,
`packages/contracts/src/live.test.ts`.
