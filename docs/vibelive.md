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

### Who is told

When somebody goes live, the people who want to know get a card with the face, the title and **Join
live**, in the app, in the bell and as a push. It appears whatever they are doing, also while their work
account is open. On the phone, the work account asks every 15 seconds and at once when the push arrives.

- **Alerts** (Live and Explore): everyone who goes live in public, people I know (the start: connections,
  people you follow and colleagues), only people I chose, or nobody.
- **The bell** of one broadcaster, on their page or while watching, comes before that choice.
- Invitations and answers to your own requests always arrive. Sound, look and quiet hours are those of
  the VibeLive category in notification settings.
- When the broadcast ends, the notification says "Ended" and has no Join any more.
- The host can invite up to 50 more people at a time while on air.

### Asking to watch

"Others may ask to watch" is a switch for broadcasts for followers or connections, on when somebody sets
one up. People it isn't for then see the title, the host and the category, and can press **Ask to watch**.
The host, or a moderator for viewers, lets them in or declines. Let in, they get the card and may watch
this broadcast only. With the switch off, and for every other audience, the broadcast stays "not found".

### Comments and reactions

- Any emoji is a reaction to the broadcast or to one comment. The quick ones are one tap away.
- A comment can have a sticker, a GIF or a picture (JPEG up to 600 KB, drawn again without its hidden
  data), an answer, and @names. The host can switch stickers, GIFs and pictures off.
- Filters: all, host and moderators, about you, with media. Pin, delete, stop, remove, block and report
  are in each comment's menu.

### Numbers and achievements

While on air the host sees watching, most at once, came by, comments, reactions, new followers, average
stay, minute by minute, and who is most active. Milestones come only from those numbers. **Share your
achievement** makes a picture in four looks to send in a chat, post, save or share in other apps. It
names nobody but the host.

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

## Weak networks, no internet, no network

**A company network without internet.** Watching and going live need only this server: pages, comments and
video (LiveKit with its own TURN) all come from it, and nothing outside is asked. For that:

- `node_ip` in `environment/livekit.env` is the server's address inside that network (docs/calls.md).
- Browsers and phones give the camera to HTTPS sites only, so the internal name needs a certificate the devices trust.
- The phone app counts as connected when _this server_ answers (`/health/live`), not when the internet does.
- Pushes to a closed app go through Apple, Google or the browser maker and don't arrive there. Inside the open app
  notifications work.

**A weak connection.** The media server sends each viewer the size their connection carries. Under **Picture and
data** a viewer chooses Automatic, Data saver (the small picture) or Sound only, kept on the device. On Automatic a
connection that stays weak for 8 seconds keeps the sound and drops the picture; it is tried again after 20 seconds,
then less often (`LivePictureGuard`). A host is told their connection is weak and can send sound only; the voice has
priority over the picture.

**A lost connection.** Both sides rejoin by themselves, at once when the device is back online. The host sees how long
the viewers still wait (Console: how long a lost host is waited for). Ending without a connection stops the camera and
microphone here; the server ends the broadcast when that time is over.

**No connection.** Comments written in an open broadcast wait on the screen and are sent in order, each once
(`LiveCommentOutbox`); closing the broadcast drops them. Planning, changing a plan, registering, reminders, new and
changed rooms, following a room and posts in a room go through the app's durable queue and survive a restart. Plans,
rooms, replay lists and your own numbers stay readable as last seen (`LIVE_KEPT`), per account, erased at sign-out.

**What can't work without any network:** live video and sound, seeing who is on air, playing a replay, reactions,
polls, questions and battles, uploading a cover, deleting and cancelling. A broadcast is not recorded on the device
to be sent later.

## Rules the server keeps

- **Who may watch** is checked on every request: list, view, join, comments, pictures. A broadcast you
  may not see answers "not found", so its existence isn't given away, unless its host lets others ask
  (see Asking to watch). Blocks work both ways, there too.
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
join or to watch (host), let in, moderator, mention, planned or moved, reminder, replay. They have their own category,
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
- Face filters, beauty and backgrounds ([camera-filters.md](camera-filters.md)) work in browsers that
  support them, and on phones in app builds that have them.

## Code

`packages/contracts/src/live.ts`, `live-social.ts` (alerts, asking to watch, reactions, milestones), `live-stage.ts`, `live-events.ts`, `live-badges.ts` (rules both apps
share), `apps/api/src/live/`, migration
`159-vibelive` and `172-live-social`, `apps/web/components/live/` with `lib/live.ts` and `lib/live-host.ts`,
`apps/web/components/platform/live-tab.tsx`, `apps/mobile/src/app/live/` and `components/live/` with
`calls/useLiveMedia.ts` and `state/useLive.ts`. Tests: `apps/api/test/live.test.ts`,
`packages/contracts/src/live.test.ts`.
