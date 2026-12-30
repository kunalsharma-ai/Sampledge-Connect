# SampConnect Network

SampConnect Network is the social layer that crosses organizations. Everyone gets a **Connect ID**
(like a Teams ID, or a WhatsApp or Telegram contact). With it, people in different organizations,
and people with a free personal account, can find each other, connect, chat, post status updates
and build communities.

## How it is isolated

- All network data lives in one reserved tenant, `sampledge-network` (`kind: 'network'`), created by
  migration `033-network`. No organization's data is ever read from the network, and the network
  never reads organization data.
- A **work account** opens the network with `POST /v1/network/link`. This exchanges the work
  session for a network session for the same person, and the link is made once. The web app keeps
  both sessions (`current` and `network`) and switches with the **Work / Network** switcher in the
  rail. Each space has its own offline database on the device.
- A **personal account** belongs to no organization. It signs up at `/signup` (or from an invite,
  a public profile or a community page) and signs in with the normal login on the
  _Personal account_ tab, which uses `tenantSlug: 'sampledge-network'`.
- Network users have the `guest` role in the network tenant. They have no directory, can't create
  channels, and only see the conversations they belong to.
- `NetworkGate` (in `AuthGuard` and the socket handshake) allows network sessions only on network
  routes and chat. For linked accounts it checks, with a 15-second cache, that the home account is
  still active and the home organization still allows the network. Turning the network off or
  deactivating a member cuts access within seconds.

## One e-mail, one account

One mailbox has one account in the network (Kunal, 30 December 2026), whichever way somebody comes in: own sign-up,
social sign-in, a company login or a panel.

- **The same mailbox** is compared without capitals, spaces and `+tag`, and for Gmail without dots (`mailboxOf`,
  `packages/contracts/src/email-key.ts`). Mail still goes to the address as it was written. `network_email_keys` holds an
  HMAC of it, unique in the database, so two sign-ups at the same moment still give one account. The key is made by
  migration 207 and never leaves the API, except to MADP, which makes the same keys.
- A second sign-up gets the same neutral 409 as before. When the first account came from a panel, its mailbox gets one mail a
  day at most that says so; the page that asked learns nothing.
- A company login whose e-mail has an account of its own is told to link that one (below) instead of getting a second.
- **From before**: migration 207 gives the mailbox to the own sign-up first, then to the oldest, and notes the others as pairs
  (`network_email_twins`). It joins nobody.

### Two accounts become one

`AccountMerge` puts one account in the place of the other in every collection: chats, messages, connections, posts, follows,
games, points. Nothing is deleted.

- **Which one stays**: the own sign-up, because it has the sign-in; else the more active; else the older.
- **Who may**: the person, after a code to the mailbox (panel members) or the password of the other one (company logins); or
  an admin in MADP, only for a noted pair, after a preview, with a reason. An admin can't join company logins, accounts with
  two-step sign-in, suspended ones or ones under a legal hold. **Teens are never joined.**
- After an admin joined them, every session ends and the password is set again by e-mail, because an admin can't know who
  made the sign-up.
- **Undo** for 30 days, from the log (`account_merge_log`, removed after that). What changed since stays as it is and is counted.
- Known: the same friend in both gives two chats, and a like given from both counts twice until the next count.
- A new collection with user ids is handled by itself. One that must not move, or has one row per person, is named in
  `account-merge-data.ts`.

## Linking an existing personal account

A person who already had a personal account (made at `/signup`) can make it the Network side of
their work account, so nothing they built is lost: Profile → Privacy → _Already have a personal
SampConnect account?_, or `POST /v1/network/link/existing` `{ email, password, device }` with the
work session.

- **Proof is the personal account's own sign-in**, never a matching email (a personal sign-up email
  is not verified). Wrong details answer 401 and count towards the sign-in lockout.
- Allowed while the work account has no Network identity, or one with no connections, requests,
  follows, chats, communities or status updates. That unused identity is removed and its Network
  sessions end. One that is in use is joined with the personal account when both have the same e-mail
  (above). Otherwise 409, and nothing changes.
- A personal account links to one work account only (409 for a second).
- The personal profile keeps `kind: 'personal'`, its handle, email, password, photo and privacy; it
  only gains `homeTenantId`/`homeUserId`/`organizationName` and `claimedAt`. Its personal sign-in
  keeps working, and leaving the organization does not lock it (the gate checks the home account
  only for `kind: 'work'`).

## Features

| Feature             | How it works                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connect ID          | A unique handle, editable in _Settings → Profile privacy & visibility_. Search by handle, name, email or phone (each discoverable only if the person allows it).                                                                                                                                                                                                                             |
| Connection requests | Free. Each request has a circle (**business** or **friends**), and either side can change it later. Accept, decline or withdraw. Each pair can have one pending request.                                                                                                                                                                                                                     |
| Chat                | A direct message needs no block and a connection, or a follow (see Connection degrees and following), both to start and on every send. Calls and files reuse the normal chat infrastructure.                                                                                                                                                                                                 |
| Follow / unfollow   | Follow a person or a community without connecting. Registered users follow in-app. Visitors without an account follow from the public page, which offers a quick signup and then completes the follow.                                                                                                                                                                                       |
| Invites             | Invite by email (sent through the database `smtp` integration), by shareable link, or by SMS (sent through the database `sms` integration, else the phone's own SMS app sends the link). The invitee gets a lightweight personal account, and accepting connects you automatically.                                                                                                          |
| Status              | Text (12 backgrounds, 5 fonts, emoji), a photo, a video or a voice note (up to 3 minutes), for an audience, expiring after 1–168 hours. Rings are coloured by type, with likes, reactions, comments, private replies and sharing. See [Status updates](#status-updates).                                                                                                                     |
| Communities         | Public (listed, with a shareable page) or private (invite links or approval only), and open or approval-to-join. Each starts with an **Announcements** group (only admins post) and a **General** group. There are roles (owner, admin, moderator, member), invites, invite links with expiry and use limits, join approval, ban and unban, transfer of ownership, extra groups, and follow. |
| Safety              | Block (which hides each side from the other and removes the connection), report a person, status, community or message (reviewed by platform operators and, for messages in a community, its moderators; see Moderation), and rate limits on search, requests, invites and posts.                                                                                                            |
| Public pages        | `/n/<handle>` for a profile, `/c/<slug>` for a community, `/join/n/<token>` for an invite, and `/join/c/<token>` for a community link. They show only what the owner made public.                                                                                                                                                                                                            |

## The Network section

Social → **Network** (it was called People): finding people and the connections you have. Nothing in it says what somebody is
inside a workspace: no role, no organization, no job title an admin filled in, no "SampForce" or "SampBidx". Only what
the person wrote in their own profile shows. Web: `components/network/`; phone: `(tabs)/people.tsx`, `components/network/`.

### Cards

A card has the cover, photo, name, headline, city, two interests or skills, mutual connections, and one button: Connect,
Pending, Accept or Message. Follow is the small button beside it. A field somebody hides, or never filled in, is left out.
Discover has the search, topics (`NETWORK_TOPICS`), People you may know, Recently active (`GET /v1/network/active`) and
**Everyone** ([discovery.md](discovery.md#everyone)), loaded page by page.

### Everybody is here

With **List everybody** on in the Console (the default) every active member of every workspace has a Network profile, also
when they never opened it (`NetworkService.listMembers`, by the prospects job, and at once when the setting is switched on).
It has their name and photo; the rest is empty until they write it. Left out: people who switched off being listed,
workspaces that turned the Network off, the Console team, suspended and deactivated accounts, panel members who have not agreed yet, and
people under 18.

### Asking to connect

Every Connect opens one window: pick a [ready-made greeting](ready-messages.md), change it (not in SampConnect in a panel),
and send it once, or send without a greeting. When the other person switched on **Ask for a message**, there is no sending
without one; the server refuses it (`message_required`), so no other way in exists. The other person gets a notification with
the message and Accept, Decline and View profile, and after Accept the words stand as the first message of the chat.
Declining tells nobody. The pop-up of a request (not on
the Requests page, whose list shows it) has Accept and Decline too, and goes when the request is answered or taken back anywhere. Somebody who accepts a request that
was just taken back is told that.

### Weekly limit

20 requests a week for everybody, starting again on Monday at midnight in India; the Console changes the number, the day,
the time zone, or gives a kind of account or a workspace its own number. The server counts requests sent, so withdrawing one doesn't
give it back. `GET /v1/network/config` has what is left (`allowance`). At the limit Connect is off and says when it opens again.

### Asking again

After a decline, or a second withdrawal, the same person can be asked again after 21 days.
The button then says from which date ("From 20 Jan"), a press says why, and the second withdrawal warns first
(`withdrawals` in `GET /v1/network/config`). The same message to more than 5
people (a ready-made greeting does not count), more than 15 requests an hour or more than 10 declines pauses sending or shows up in Console →
Network settings → Suspicious activity (`GET /v1/platform/network/alerts`), where one person can be paused.

### Mutual connections

The number on a card or profile opens the list: `GET /v1/network/people/:id/mutual`. It needs both people to show their mutual
connections to each other, and leaves out everybody who doesn't want to appear as a link between two others. The social side of
a profile follows the same choice, and the one for the list of connections.

### My Network

Requests (received, sent, declined, withdrawn: `GET /v1/network/requests/history`), connections (search, circles, remove),
followers and following, invitations, blocked people.

### LIVE NOW

Who is online right now has a section of its own: [LIVE NOW](live-now.md). It is the part `liveNow` in the Console.

### Privacy

Settings → **Profile privacy & visibility**: photo, cover, full name, headline and bio, profession, company, location, contact details,
links, interests, skills, connection list, mutual connections, online, last seen and last active, each for Everyone, SampConnect
users, Connections only, Only me or Hidden (`PROFILE_AUDIENCES`). The rows are `PROFILE_PRIVACY_GROUPS`, the same on web and
phone. `toPerson()` in `discovery-index.ts` applies them to every list, card, notification and preview; `common/shown-user.ts` does
for the places that read `users`. Somebody who hides their full name is "Dia K.", also in search and in the order of lists.
**See your profile as others do** asks the server: `GET /v1/me/profile/preview?as=public|member|connection`.

### Console settings

Console → Features & modules → **Network settings** (permission `network.manage`, `GET|PUT /v1/platform/network/settings`, stored in
`platform_settings`, migration 173): the section on or off and its name, each part on or off and for which accounts, weekly
limits, message length, who starts with "ask for a message", notifications, spam protection, which privacy choices people are offered,
and rules for one workspace. They apply at once, without a new version. With the section off, existing connections and chats keep working.

## Full synchronization

Every network action is idempotent and synced everywhere:

- Each mutation carries a `clientActionId` (or `clientStatusId` / `clientMessageId`). The server
  stores results in `network_actions` for 7 days, so a retried action returns the same result
  and never runs twice.
- After any change the server emits `network:changed { scope, id }` to every affected user on
  every device. The web app refetches just that scope.
- The web app caches every network list in IndexedDB, so the screens work offline. Actions taken
  offline go to a durable outbox, show a _Queued_ badge, and are sent in order once you are back
  online. A failure can be retried or discarded from _Home → Pending_.
- Signing out wipes the local data for both spaces.

## Mobile app

- **Spaces.** A work account opens the network from _More → SampConnect Network_ (the link needs a
  connection once; later switches work offline) and goes back with _Work: <organization>_. The
  app keeps both sessions in the keystore, each refreshing on its own, and each space has its own
  encrypted database, so chats and lists never mix. If the organization turns the network off,
  the network session's refresh is refused, the link is forgotten and the app returns to work.
- **Personal accounts.** The sign-in screen has an _Organization / Personal account_ choice. A
  personal account signs in without a workspace (`tenantSlug: 'sampledge-network'`), and _Create a
  free account_ calls `POST /v1/network/public/signup`.
- **Screens.** In the network space, Home shows requests waiting and recent chats, the _Network_
  tab takes the place of the Client Inbox (Discover, Requests, Connections, Followers, Following), and a person's
  page has Connect (with a circle and a note), Accept / Decline / Withdraw, Message, Follow,
  Move between circles, Remove, Block and Report. _More_ has Invite (link, email or text from your
  own phone), Network profile and privacy, and Blocked people.
- **Status updates.** Home has a status strip: your own status, then each person with new ones.
  _New status_ posts text on a colour, or a photo or video with a caption, to an audience with an
  expiry and a replies switch. The viewer goes through a person's statuses with progress bars,
  records your view, and sends replies to their chat. On your own you see _Seen by_ (the viewers
  list) and _Delete_. A status made offline, photo or video included, shows at once with a
  _Queued_ tag; the file is kept on the phone, uploaded first on reconnect, then posted.
- **Communities.** Home lists yours, and _Communities_ (Home or More) has _My communities_ and
  _Discover_ (search public ones). A community's page has Join, Ask to join or Accept invitation,
  Follow, the public link, and Leave. Members see Groups (open a group as a chat, join open ones,
  and moderators add groups), Members (approve or deny people asking, change roles, remove, ban
  and unban), Invite (your connections, and invite links to share or revoke) and, for admins,
  Settings (name, description, rules, public and approval). A community or group made offline
  shows at once with a _Queued_ tag and is created on reconnect.
- **Offline and sync.** Every list is cached by path and shown offline. Every change goes through
  the phone's action queue as one ordered `net.act` (with the same `clientActionId` bodies as the
  web), shows at once with a _Queued_ tag, and is sent on reconnect. A refused change is dropped and
  a banner says why. `network:changed` refetches the cached lists of that scope, and a reconnect
  refetches all of them.
- **Organization-only features.** In the network space the app does not call routes the server's
  `NetworkGate` refuses (meetings, tasks, approvals, scheduled messages, AI, branding...): the
  transport refuses them locally and those entries are hidden.

## Admin controls

_Administration → SampConnect Network_ (`GET/PUT /v1/admin/network`, stored in
`tenant_settings.networkPolicy`):

- **Allow SampConnect Network**: the off switch for the whole organization.
- **Only connect with these domains**: an allowlist of email domains for connections.
- **Personal accounts**, **Communities** and **Status updates**: each can be switched off.

Every network action by a member (link, request, connect, block, report, invite, community
change) is written to the organization's audit log with who, what and when, never message
content. Usage counts appear on the same screen.

## SMS invites

Text-message invites go through the **Text messages (SMS)** integration, set up in Administration →
Integrations (encrypted in the database, with Test connection; never env). Providers: Twilio
(Account SID, auth token, and a sender number or `MG…` Messaging Service SID), Vonage (API key,
secret, sender) or your own HTTPS gateway (we POST `{to, from, text}` with a Bearer token). The
inviter's organization's provider is used, else the platform one (Administration → SampConnect
Network, platform operators). `delivery` on the invite is `sent`, `failed` or `not_configured`;
when not sent, the app opens the phone's messages app with the link instead. Each phone number gets
at most 3 invite texts a day, whoever sends them.

## Private accounts

**Private account** (Settings → Profile privacy & visibility, web and phone) works like Instagram. Follow becomes
**Request to follow**, and the button shows **Requested** (tap again to cancel). Requests appear at the top of
Network → Requests (**Follow requests**) with Approve and Decline, and the owner's bell shows
"asked to follow you". Approving notifies the follower ("accepted your follow request");
declining is silent. Until approved, people who aren't connections see only the name and photo,
with "This account is private" (`RichProfile.privateAccount`, `limited`). Switching back to public
approves everyone waiting.

Pending requests live in `network_follow_requests` (migration 066). `network_follows` holds only
approved followers. API: `GET /follow-requests`, `POST /follow-requests/:userId/accept`,
`DELETE /follow-requests/:userId`; `Relationship` gains `followRequested`, `wantsToFollowYou` and
`privateAccount`. Migration 066 also relaxes the database check on notification `kind` to any
string, so new kinds need only the contract (`NOTIFICATION_KINDS`).

Statuses follow the same rule: a private account's "public" statuses reach only approved
followers and connections (`StatusService.canView`), and its public page shows no statuses.

## Connection degrees and following

SampConnect follows the LinkedIn model:

- **Following is open.** Anyone can follow anyone (a private account approves follow requests
  first). Following shows you their public statuses and posts.
- **Who can message whom (issue #199).** Connections message and call each other. You can also
  start a chat with your **followers** (they chose to follow you, like X/Instagram), and once a
  chat exists either side may answer while one of you still follows the other. Following someone
  does not let you start a chat with them. The server enforces this (`NetworkRules.assertCanDm`,
  `assertCanSend`) and sets `relationship.canMessage` to match. Messages search on web and phone
  lists your connections, followers and people you follow ("People") with Message or Profile.
- **Degrees.** Every relationship carries `degree` (1, 2, 3 or null) and, for 2nd degree,
  `mutualConnections`. 1st = connected; 2nd = connected to one of your connections; 3rd =
  connected to a 2nd-degree person; anyone further is out of network. Shown as 1st/2nd/3rd
  badges in search, lists, People you may know and on profiles (`RichProfile.degree`).
- **People you may know.** `GET /v1/network/suggestions` returns up to 20 people with a reason
  on each card (mutual connections, same company, school, industry, title or city, invited
  you), excluding blocked, suspended, hidden and already-requested people. It shows in Find
  before you type. Search filters, invite tools and the To invite list are in
  [discovery.md](discovery.md).

Degrees are computed on read from `network_connections` with bounded lookups, so they are
always current after a connect, remove or block on any device.

## Block and report

Block and Report sit on every profile (web: the flag and ban buttons beside Message; phone:
**Block or report** under a profile), on every message (Report) and on statuses. A report can
also block the person behind it (**Also block**, `block: true` on `POST /reports`).

Blocking works both ways and everywhere in the personal space. Neither person finds the other in
search, sees the other's statuses, follows the other or sends requests. Blocking ends the
connection, and no one can message or call (the DM shows "You blocked …" with Unblock in place of
the composer, and the call buttons are off). The person you blocked gets "This profile isn't
available" (`GET /v1/profiles/:id` and `/people/:id` answer 404). You can still open their
profile, which shows only the name and photo, marked **You blocked …** (`blockedByMe`), with
Unblock. Unblocking doesn't reconnect you: either of you can send a new request. Blocks are not
used inside an organization's workspace, where admins manage people.

## Moderation

- **Reporting**: anyone can report a person, status, community or message they can see. The
  report keeps a snapshot of the text, whose it is and the community it belongs to, so reviewers
  still see it after removal. Reporting something you can't see returns 404.
- **Console Admins** with the moderation permission (Console Admin, Console Manager, moderator;
  see [console-admin.md](console-admin.md)) review every report in
  Administration → SampConnect Network → Reported content (web) or Administration → Reported
  content (mobile). Actions: **Remove content** (a message or status disappears for everyone),
  **Suspend person** (signed out of the network everywhere, hidden from search, lists, statuses,
  member lists and public pages, and unable to relink; their organization workspace isn't
  affected), **Suspend community** (hidden, public page gone, groups archived) and **Dismiss**.
  The Suspended list restores people and communities.
- **Community moderators** (owner, admin, moderator) see reports about messages in their groups
  under the community's **Reports** tab: Remove content, Ban from community, or Dismiss.
- An action closes every open report about the same thing; Dismiss closes just that one. Every
  action keeps an optional note, and is written to the network audit log (and the operator's
  organization's). The queue updates live for every operator (`moderation:changed`) and every
  community moderator (`network:changed` scope `reports`), and after a reconnect.

## Status updates

Statuses work the same in work-linked and personal accounts. Both post into the Network.

**Rings.** Each person's ring is coloured by what they posted. The colours are design tokens
(`packages/design-tokens/src/status-rings.ts`), so web and mobile match:

| Ring    | When                                               | Badge |
| ------- | -------------------------------------------------- | ----- |
| Photo   | only photos                                        | image |
| Video   | only videos                                        | video |
| Text    | only text                                          | Aa    |
| Voice   | only voice notes                                   | mic   |
| Mixed   | more than one type                                 | stack |
| Private | any status for _Only people I pick_ or _My groups_ | lock  |

There is one arc per status, and an arc turns grey once you have seen that status. A ring with
something new glows, and a ring with a single new status turns slowly. People who turn on
reduced motion get no animation. The type badge and the accessible label mean colour is never
the only cue. A legend under the strip explains the colours.

**Order.** It works like WhatsApp. People with new statuses come first, newest first, and seen
ones move to the back. Opening someone plays through everyone in the same group (new or seen),
and then the viewer closes.

**Audiences** are enforced on the server for the feed, single reads, signed media URLs (also
refused once the status is deleted or expired), comments, likes and notifications:

- _Public_ (`public`): everyone on SampConnect, and your public page
- _Connections_ (`connections`)
- _Connections and followers_ (`followers`)
- _Only people I pick_ (`selected`): private, never on public pages
- _My groups_ (`lists`): private. Groups are saved lists like Close friends, managed from the
  composer. They hold up to 20 groups, and members are your connections or followers.
- _Connections except…_ (`except`)

Blocks hide statuses in both directions. _Connections_ is chosen each time the composer opens, and above the button it says in
one sentence who will see the status.

### Public statuses

**Discover**, under the strip of rings, shows public statuses of people you are not connected with and don't follow
(`GET /v1/network/statuses/discover?before=`, 24 people a page, the newest first; web `network/public-statuses.tsx`). Private
ones, statuses that are held or were reported, private accounts, blocked people and accounts that are closed or hidden are
never in it: the server leaves them out, and a single status and its file follow the same rule. Opening one plays on through
Discover. You can like and react; writing to the person follows the usual rules, and members of MADP's panels need a
connection first, so they get "See profile and connect" instead of a reply. The phone app has no Discover yet.

### Who looked

The author sees the names of the people who looked. With _Show that I looked_ off (`showViews` in
`/v1/network/status-settings`) somebody only counts in the number; a like or a reaction always has a name.

### Checking a status

- Words and links go through the content safety filter before the status exists. A refused one is never saved.
- A photo or video is checked after the upload ([safety](safety.md) → Pictures and videos). Until that is done only its author
  sees it (`held: 'check'`); blocked ones go at once, and the author is told politely. What is not certain waits for a person,
  in the same queue as reports.
- Whoever reports a status doesn't see it again. A status of a panel member is hidden from everybody after one report about
  indecent content or two of any kind (`held: 'reports'`), until a person decides.
- The rules are fixed: known words, links and pictures. No AI service is asked, so a picture without words that nobody has
  reported can't be judged for certain.

**Viewer.** Tap right or left to move between statuses, swipe sideways to change person, swipe
down to close, and hold to pause. On the web, use the arrow keys, Space and M. Photos show for 6
seconds, text for 5–12 seconds, and video and voice for their full length. The progress bars use
the type's colours.

**Engagement.** You can like a status, react with one of 8 quick emoji, comment (if the poster
allows it), reply privately (which goes to a DM), and share it with connections who are allowed
to see it (if the poster allows it). The poster sees views, likes, reactions and comments, plus
the list of viewers with each person's reaction. Each of these sends a notification (bell,
pop-up and push) of kind `status`, `status_like` or `status_comment`, which carries
`statusId`. Tapping the notification opens the viewer.

### Loading and playback

- **Stable media links.** Status photos, videos and voice notes get signed links whose expiry is rounded up to a 5-minute step (at least the usual 10 minutes). Every feed refresh in that step returns the same link, so the browser and phone caches keep the file (served `private, max-age=<until expiry>, immutable`) and a playing video is never reloaded because a new link arrived. The feed signs all media in one query.
- **Viewer.** It keeps the first link for each file, shows a spinner while a photo, video or voice note loads (the photo timer waits for it), retries once with a fresh link on error, and after a failure or 30 seconds without data shows "This status didn't load" with Retry and Next, so it never hangs. The next status's photo (and on web its video or voice) is fetched while the current one plays. No exit animations between statuses, so two never overlap.
- **Clarity.** Text statuses size their words by length (and screen width on web) so long ones fit between the header and reply bar; words use a text shadow, not a CSS filter, and the card fades instead of scaling, which had blurred text and photos.
- **Uploads.** Photos are resized to at most 2560 px on the long side (JPEG, or WebP for PNG) before upload on web and phone. On iPhone, picked videos are exported in the most compatible format (H.264). On web, a video the browser can't play (often HEVC) is refused in the composer with a hint.

### Duration and countdown

Every status disappears at its own end time (`expiresAt`, UTC, decided by the server). Rules
and helpers shared by the API, web and phone are in `packages/contracts/src/status-expiry.ts`.

- **Choosing.** _Status duration_ when posting: 1, 3, 6, 12, **24 (default)**, 48, 72 hours, 7
  days, or _Custom_ for an exact date and time in the device's time zone (sent as UTC with
  `expiresAt`, which wins over `expiresInHours`). At least a minute ahead, at most 7 days.
  Posting a new status never changes the others: each has its own timer.
- **Organization maximum.** `maxStatusHours` in the organization's Network policy (1 to 168,
  default 168 = unchanged). The 24-hour default never fails: under a shorter maximum it becomes
  that maximum; an explicit longer choice or extension is refused with the reason.
- **Changing it.** `PUT /v1/network/statuses/:id/expiry {expiresAt}` (absolute, so a retried or
  queued change lands the same way). Only the author; up to 7 days after posting (or the
  organization maximum); at least a minute ahead (to end it now, delete it). An ended status
  answers 410 and is never brought back: post it again. Comments move with it. A platform
  moderator can only shorten (`PUT /v1/platform/network/statuses/:id/expiry`, audited, the
  author is told). Every change emits `network:changed` (statuses) to the author's devices and
  the whole audience; offline changes queue in the outbox and show at once on that device.
- **Countdown.** A small clock pill in the corner (`23h 45m`, `45m`, `59s`): the viewer's
  header (never over the photo, video or words), My status cards and under _My status_ in the
  status strip. Amber when under an hour (a short status: its last quarter, at least 15 minutes), red in the last 10
  minutes (for a short status a tenth of it, at least 5). It counts from the server's `expiresAt` with the server clock: the feed
  carries `serverTime` and the apps keep `clockOffsetMs` (half the round trip allowed for), so
  a wrong device clock still shows the right time. It re-renders once a minute (every second
  in the last two minutes) and never polls the server.
- **Ending.** Every read (feed, single status, media link, likes, comments, shares, insights,
  public page) filters `expiresAt > now`, so an ended status is unreachable at once, by old
  links and direct API calls too. The apps also drop it from cached feeds the moment it ends,
  offline included. The expiry sweep (`status.expirySweep`, every 30 s, index-served on
  partial indexes `sweepAt`/`soonAt`, 200 per pass, claim-once across instances) marks it
  `expiredAt`, removes its "posted a new status" notifications and tells every device. The TTL
  index removes the row an hour later (migration `132-status-expiry`); media follows the
  existing rule (links refused once the status is gone; legal holds untouched).
- **Reminders** (author only, one per status, replaced; GET/PUT `/v1/network/status-settings`):
  _Expiring soon_ (on; 30 minutes before a status of 3 hours or more ends), _Status ended_
  (off), _Duration changed_ (on; when a moderator changed it). Kinds `status_expiring`,
  `status_expired`, `status_duration` in the Stories category; they open My status.
- **My status.** Web: the timer under _My status_ in the strip (or a reminder) opens the My
  status dialog; phone: `/network/status/mine`. Each active status: preview, time left, chosen
  length, end date and time, +1h / -1h, Manage duration (steps, exact time, back to 24 hours),
  View, Delete, views; reminder switches below. The viewer's own footer has _Duration_ too.

## API

All routes are under `/v1/network` with a network session, unless noted.

- `GET|POST /link` (work session): link status, and open the network
- `GET /colleagues`: network people from your own organization (`{ colleagues: [{ userId, workUserId }] }`); profiles also carry `relationship.colleague` and `workUserId` (docs/unified-app.md)
- `GET|PATCH /me`, `GET /search?q=`, `GET /people/:id`
- `GET|POST /requests`, `POST /requests/:id/respond`, `DELETE /requests/:id`
- `GET /connections`, `PUT /connections/:userId/circle`, `DELETE /connections/:userId`
- `GET /follows`, `PUT|DELETE /follows/:type/:id` (`type` is `user` or `community`)
- `GET /blocks`, `PUT|DELETE /blocks/:userId`, `POST /reports`
- `GET|POST /invites`, `POST /invites/:token/accept`
- `GET /statuses`, `POST /status-media`, `POST /statuses`, `GET|PATCH|DELETE /statuses/:id`,
  `PUT /statuses/:id/view`, `GET /statuses/:id/viewers`, `POST /statuses/:id/reply`,
  `PUT|DELETE /statuses/:id/like`, `PUT|DELETE /statuses/:id/reaction`,
  `GET|POST /statuses/:id/comments`, `DELETE /statuses/:id/comments/:commentId`,
  `POST /statuses/:id/share`, `GET|POST /status-lists`, `PATCH|DELETE /status-lists/:id`
- `GET|POST /communities`, `GET /communities/discover`, `GET|PATCH /communities/:id`,
  `POST /communities/:id/{join,leave,decline,invite}`, `GET /communities/:id/members`,
  `POST /communities/:id/members/:userId/{approve,deny,owner}`,
  `PUT /communities/:id/members/:userId/role`, `DELETE /communities/:id/members/:userId` (with
  `?ban=true` to ban), `DELETE /communities/:id/bans/:userId`,
  `GET|POST /communities/:id/links`, `DELETE /communities/:id/links/:linkId`,
  `POST /community-links/:token/join`, `POST /communities/:id/groups`,
  `POST /communities/:id/groups/:conversationId/{join,members,leave}`,
  `DELETE /communities/:id/groups/:conversationId`
- Public, no session: `POST /v1/network/public/signup`, `GET /v1/network/public/profiles/:handle`,
  `GET /v1/network/public/communities/:slug`, `GET /v1/network/public/invites/:token`,
  `GET /v1/network/public/community-links/:token`
- `GET /communities/:id/reports?status=open|actioned|dismissed`,
  `POST /communities/:id/reports/:reportId/action` (moderator or higher)
- Admin (work session, owner or admin): `GET|PUT /v1/admin/network` (with `canModerate`)
- Platform operators (work session): `GET /v1/platform/network/reports?status=`,
  `POST /v1/platform/network/reports/:id/action`, `GET /v1/platform/network/suspensions`,
  `DELETE /v1/platform/network/suspensions/{users,communities}/:id`

Types and schemas are in `packages/contracts/src/network.ts` and `network-status.ts`.

## Planned

- Telling the reporter what happened to their report, and appeals from suspended people
- Presence for people other than your connections, and group chats outside communities
