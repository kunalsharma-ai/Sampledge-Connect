# Sync coverage

SampConnect keeps every device of a person, and everyone a change concerns, in step. This page
lists each user action, how it reaches other devices live, and what happens when the device is
offline. `apps/api/test/live-sync.test.ts` checks the live part end to end (two devices of one
person plus another member); `packages/offline/src/engine.test.ts` checks the offline queue.

## How it works

- **Live:** the server emits a socket event to the people a change concerns. Conversation events
  go to the conversation room, personal ones to the person's own room (all their devices),
  organization-wide ones to the tenant room (`t:<tenantId>:all`).
- **Offline:** messages go through the outbox. Every other change goes through the durable
  **action queue** (`SyncEngine.queueAction`): saved in IndexedDB first, shown at once, sent oldest
  first when connected, retried with backoff, and coalesced by key (`pin|<messageId>`,
  `vote|<messageId>`, `task|<taskId>` …), so toggling twice offline sends only the last state.
  Requests are idempotent PUT/PATCH/DELETE or natural-key POSTs, so a retry never doubles up.
- **Refused changes** (for example, the message was deleted meanwhile) are marked failed, a toast
  says so, and the Sync Center lists them with Retry and Discard.
- **Reconnect:** cursor sync catches up messages; the engine emits `reconnected`, and every
  cached list (saved, tasks, approvals, projects, notifications, directory, settings screens,
  Client Inbox)
  refetches, so a missed live event is never permanent.

## Staying live without a reload

Fixed 2026-12-17 (the app often looked stuck until a page reload). What holds now:

- **`online` is steady.** `EngineState.online` is true while `connectivity` is `online` or
  `syncing`. Screens gate requests and buttons on it, never on `connectivity === 'online'`: a
  cursor sync runs after every incoming message, and reading `syncing` as offline made about 30
  screens refetch on each message (and greyed their buttons out while it ran). The engine also
  skips state updates that change nothing.
- **The live connection isn't cut every 15 minutes.** The server rechecks each socket's token every
  minute and used to drop it (`session:expired`) when the access token it connected with ran
  out; the client then paused, renewed, reconnected and every screen refetched. Clients now send
  `session:renew { token }` every 20 s when they hold a newer token for the same session (web
  `HttpSocketTransport`, phone `RealtimeClient`); the server swaps it in. A token from another
  session is refused. Revoked sessions are still cut off at the next recheck.
- **Ready after rooms.** The server emits `session:ready` once a connection has joined its rooms;
  clients start their catch-up sync then, not on `connect` (fallback after 4 s for older servers),
  so an event sent in between can't be missed.
- **Back on screen.** On tab shown, window focus or page restore the web app calls
  `engine.wake({ awayMs })`: a dropped link reconnects at once (a backoff that grew while the
  laptop slept is not waited out); after 20 s away the open link must answer `link:check` within
  5 s or it is closed and rebuilt; after 5 minutes away screens get `reconnected` and refetch.
- **One GET at a time.** `apiRequest` shares identical GETs in flight (same path, same sign-in;
  both accounts and several screens read the same settings). Each caller gets its own copy.

Tests: `packages/offline/src/realtime.test.ts`, `apps/api/test/realtime-session.test.ts`,
`apps/web/lib/api.test.ts`.

## Actions

| Action                                                                                                 | Live event                                                                                | Offline (web)                                  |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Send message, reply, thread reply                                                                      | `message:new`                                                                             | Outbox                                         |
| Edit own message                                                                                       | `message:updated`                                                                         | Queued, shown with "not synced yet"            |
| Delete message (own, or as moderator)                                                                  | `message:updated`                                                                         | Queued                                         |
| React                                                                                                  | `message:updated`                                                                         | Reaction queue                                 |
| Read receipts                                                                                          | `receipt:updated`                                                                         | Queued watermark                               |
| Pin / unpin                                                                                            | `message:updated`                                                                         | Queued                                         |
| Save / unsave message                                                                                  | `bookmark:updated` (own devices only)                                                     | Queued                                         |
| Vote in poll                                                                                           | `message:updated`, `poll:myVote` (own devices)                                            | Queued                                         |
| Create poll, schedule message                                                                          | `message:new`, `scheduled:updated`                                                        | Needs a connection                             |
| Notification level                                                                                     | `conversation:upsert` (own devices)                                                       | Queued                                         |
| Archive / restore a chat for you, favourite (see chat-spaces.md)                                       | `conversation:upsert` (own devices)                                                       | Queued                                         |
| Archive setting, reminders, Personal Space labels                                                      | `chat-prefs:changed`, `reminder:updated`, `message:updated`                               | Queued                                         |
| Mark notifications read                                                                                | `notification:read`                                                                       | Queued                                         |
| Create / change conversation, members                                                                  | `conversation:upsert`, `conversation:revoked`                                             | Needs a connection                             |
| Task status and edits                                                                                  | `task:upsert`                                                                             | Queued (edits merge)                           |
| Approve / reject                                                                                       | `approval:upsert`                                                                         | Queued                                         |
| Create task, approval, project                                                                         | `task:upsert`, `approval:upsert`, `project:changed`                                       | Needs a connection                             |
| Module record linked or updated (module event)                                                         | `record:changed` to the conversation                                                      | Details panel refetches on reconnect           |
| Run a record action (e.g. Log to SampForce)                                                            | `record:changed` `action`, action card as `message:new`                                   | Needs a connection                             |
| Meeting create / change / RSVP                                                                         | `meeting:upsert`                                                                          | RSVP queued; create needs a connection         |
| Working hours                                                                                          | `meetings:changed` `working_hours` (own devices)                                          | Needs a connection                             |
| Booking page create / change / delete                                                                  | `meetings:changed` `booking_pages` (every host)                                           | Needs a connection                             |
| Book a slot (public page)                                                                              | `meeting:upsert` to the hosts                                                             | Needs a connection by nature                   |
| Call recording added, any recording deleted                                                            | `recording:changed` (conversation members)                                                | Delete needs a connection                      |
| Call background (mine), own images, appearance (phone camera re-applies live in a call)                | `meetings:changed` `call_background` (my devices)                                         | Choice and look queued, sent on reconnect      |
| Company background library                                                                             | `tenant:updated` `calls`                                                                  | Needs a connection                             |
| Call background rules (default, require logo)                                                          | `tenant:updated` `calls`                                                                  | Needs a connection                             |
| Live captions on/off, caption lines                                                                    | LiveKit attribute `captions` and data topic `captions`                                    | Live only (not stored)                         |
| Calls                                                                                                  | `call:ringing`, `call:updated`, `call:ended`                                              | Needs a connection by nature                   |
| Invite / change member, edit profile                                                                   | `directory:updated`                                                                       | Needs a connection (admin)                     |
| Branding                                                                                               | `tenant:updated` `branding`                                                               | Needs a connection (admin)                     |
| Billing, integrations, AI, recordings settings                                                         | `tenant:updated` with that area                                                           | Needs a connection (admin)                     |
| Recent searches (add, remove, clear)                                                                   | `search:recent` (own devices only)                                                        | Queued                                         |
| Forward a message (with its files)                                                                     | `message:new` in each target conversation                                                 | Queued (outbox, like any send)                 |
| Turn forwarding on/off (private channel, group)                                                        | `conversation:updated`                                                                    | Needs a connection (moderators)                |
| Availability, custom status, quiet hours                                                               | `directory:updated` (everyone in the organization)                                        | Queued, shown at once on this device           |
| AI draft created, sent or dismissed                                                                    | `ai:proposal` (own devices only)                                                          | Send and dismiss queued                        |
| Dismiss / restore a suggested AI task                                                                  | `ai:suggestion` (own devices only)                                                        | Queued                                         |
| Create a task from an AI suggestion                                                                    | `task:upsert`                                                                             | Needs a connection                             |
| AI summaries, digest, search                                                                           | Computed on request, cached on the server                                                 | Needs a connection by nature                   |
| Analytics                                                                                              | Computed on request, refreshed each minute and on reconnect                               | Last result cached on the device               |
| Minutes of meeting (edit, share, delete)                                                               | `minutes:changed`                                                                         | Edits queued                                   |
| Transcript corrections and translations                                                                | `transcript:changed`                                                                      | Corrections queued                             |
| Chat theme (your choice)                                                                               | `chat-theme:changed` to your other devices                                                | Queued; shows at once on this device           |
| Chat theme rules (owners and admins)                                                                   | `tenant:updated` area `chat_themes`                                                       | Needs a connection                             |
| Greeting card (send, edit, delete)                                                                     | `message:new` / `message:updated` like any message                                        | Queued; shows at once on this device           |
| Greeting card rules (owners and admins)                                                                | `tenant:updated` area `greetings`                                                         | Needs a connection                             |
| Chat background picture (your own)                                                                     | Kept on this device only, by design (Kunal, 2026-11-22)                                   | Works offline; nothing is sent                 |
| Client Inbox: reply to client, internal note                                                           | `inbox:changed` (every agent who can see it)                                              | Queued (idempotent ids)                        |
| Client Inbox: assign, team, status, priority, tags, snooze, resolve                                    | `inbox:changed`                                                                           | Queued per field (last choice wins)            |
| Client Inbox: mark read                                                                                | `inbox:changed` `read` (own devices only)                                                 | Queued                                         |
| Client Inbox: escalate, link records, log a handoff conversation                                       | `inbox:changed`                                                                           | Needs a connection                             |
| Client Inbox: client messages, delivery states                                                         | `inbox:changed` (server-side, from providers)                                             | Cached list and conversations                  |
| Typing, presence                                                                                       | `typing:update`, `presence:update`                                                        | Ephemeral, not queued                          |
| SampConnect Network: connection request, accept, decline, withdraw, change circle, remove              | `network:changed` `requests` / `connections` to both people                               | Network outbox (`clientActionId`)              |
| Follow / unfollow a person or community, block, unblock                                                | `network:changed` `follows` / `blocks`                                                    | Network outbox                                 |
| Post, view, delete a status; reply to a status                                                         | `network:changed` `statuses`; reply is `message:new`                                      | Network outbox (`clientStatusId`)              |
| Community create, join, leave, roles, groups, invites, bans                                            | `network:changed` `communities` to every member                                           | Network outbox                                 |
| Network profile and Connect ID, invites                                                                | `network:changed` `profile` / `invites`                                                   | Network outbox                                 |
| Report something; community moderators act on a report                                                 | `network:changed` `reports` to the community's moderators                                 | Network outbox (`clientActionId`)              |
| Platform operators act on a report, suspend or restore                                                 | `moderation:changed` to every operator; removals as `message:updated` / `network:changed` | Needs the server (idempotent `clientActionId`) |
| Super admin console: organizations, plans, suspension, deletion, platform admins (docs/super-admin.md) | `platform:changed` to every platform admin; suspension also `session:expired` to the org  | Needs the server (idempotent `clientActionId`) |

"Needs a connection" actions are disabled offline with a clear label, never silently lost.
Creating things that get a server id (polls, tasks, projects, meetings) is planned for the queue
with client-generated ids.

Call device choices and background blur are saved per device on purpose (each device has its own
camera and microphone), so they are not synced.

## Mobile

The mobile app uses the same events and its own durable action queue (see `apps/mobile/db/work.ts`)
for pins, saved messages, polls, scheduled messages, tasks and approvals.
