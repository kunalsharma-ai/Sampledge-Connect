# Connect for MADP's panels

SampConnect as one centralized module of MADP: the members of Turn2Opinion, MyFrequentRewards and MyHealthOpinions open
**Connect** from the menu of their dashboard. Asked for by Kunal on 28 December 2026.

It is on once a Console Admin connects MADP with one code (Setting it up); before that all of it answers 404.

## One Network

Panel members, people from every workspace and people with a personal account are in **one Network** on one installation
(Kunal, 29 December 2026: "every users can connect with anyone"). Everybody finds everybody in one list
([discovery](discovery.md) → Everyone), asks to connect, and writes once the other person has accepted.

The rules below belong to the **person**, not to the installation: they apply to a member (`network_profiles.panel`) and to
whoever deals with one. Between two people of SampConnect nothing changes.

| Between a member and anybody else               | Rule                                                                       |
| ----------------------------------------------- | -------------------------------------------------------------------------- |
| Finding each other                              | Yes, both ways. Teens, people who wait and people who left are never found |
| Messages                                        | Only connected; not by following and not by a waiting request              |
| Files                                           | MADP's limit (1 MB) both ways, also for a forwarded file                   |
| Calls                                           | None, whoever starts                                                       |
| Following                                       | Yes, both ways (Kunal, 29 December 2026). It opens no chat                 |
| Statuses                                        | A private one to connections, a public one to everybody signed in          |
| Posts, broadcasts, world events, games in rooms | Stay on their own side                                                     |
| Seeing that somebody is from a panel            | Never, neither in a list nor in an answer of the API                       |

People from a workspace are in the list once they opened the Social side themselves or their organization lists its members
(`discovery.md` → Listing work members). An organization with SampConnect Network off is not listed.

MADP's switches, reports, audit and analytics cover its own members only, and MADP can't suspend anybody else. The main
switch hides or shows all members at once.

## One account, made by MADP

- A member never signs up, signs in with a password or gets an invitation. Those routes answer them 404.
- MADP sends its people in batches of up to 200 (`POST /v1/panel-network/admin/people`). The document id is MADP's person
  id, so repeating a batch, or two batches at the same moment, still gives one account per person.
- One person can have accounts on several panels, and **one** of them opens SampConnect: MADP sends that one only (the
  panel account made first, or the one an admin picked). The others get 404, and what they had opened ends at once. The
  account, its chats and points are the same after a switch, and the member is never told the name of another panel.
- `emailKeys` are keyed hashes of the e-mails the panels checked, made with `GET …/admin/email-salt`; the address itself is
  never sent. When somebody has an own sign-up with one of them, no second account opens: they get **You already have an
  account**, a code goes to that mailbox (`POST /v1/panel-network/me/same-person/code`), and with it the two are one
  (`POST …/same-person`). See [One e-mail, one account](network.md#one-e-mail-one-account).
- A member who opens SampConnect before the account exists gets 404 `not_ready`, and stands in
  `GET /v1/panel-network/admin/knocks` until MADP makes the account. MADP looks every few seconds. When it makes none it
  says why (`POST …/knocks/answers`: `held` or `left_out`), and the panel hears that reason instead of `not_ready`. A teen
  whose parent's yes has not arrived is told to MADP the same way. A row holds the panel and member id only and is gone
  after a day.
- `mergedFrom` carries the account over when MADP merges two people. If both already had one, the older id's account closes
  and the two are noted as a pair, so an admin can join them with everything in them.
- Every row has its own outcome (`created`, `updated`, `unchanged`, `failed` with a reason). `dryRun: true` counts and
  writes nothing.
- The profile starts as it is on the panel: name, photo, city and country, nothing else. MADP sends them with the person
  (`place`, `photo`); the photo is copied from the panel's own address (at most 1 MB, no redirects) once the person is
  listed, so its address never shows a panel. A change on the panel is taken over until the person changes that part
  here; then theirs stays. A teen has only a first name.
- No e-mail address, phone number, panel name or health category is stored on the account. Groups are neutral codes
  (`g3`); MADP alone knows what they mean. `panel_accounts` holds the member id per panel, needed to open Connect, and no
  route ever returns it.

## Who may use it

MADP decides it (its screen **SampConnect access**, contract 1.21.0) by country, by panel, by member type and for one
person, and SampConnect is told only the outcome: a person who may not use it arrives with no active account and becomes
`off`. No rule of it is written down here, and none is in the code of the panels.

- Their sessions end at once, nobody finds them, and `/launch` answers 403. Profile, connections and chats are kept, and
  are back when MADP opens it again.
- **Teens** are off until MADP switches a teen type on by name. The person then arrives with `teenAccess: true`. Without it
  a teen gets no account, and one from before is `off`. A parent's yes (`guardianConsentAt`) is needed on top.
- `PanelAccess.member(userId)` is the check for every feature: `null` is nobody of a panel; only `state === 'listed'`
  deals with other people. It is asked again every few seconds, so a change reaches people who are signed in.

### The country

MADP goes by the country of the member's profile. An address alone decides nothing: VPNs and travel make it wrong. When a
member opens SampConnect, the country of their address is looked up in a table that comes with the image
(`apps/api/assets/geo`, no service is asked and the address is not stored), and only a country that does not match the
profile is noted. MADP reads the notes under `GET /v1/panel-network/admin/country-checks` and a person decides. Behind a proxy it
works only when the proxy passes the real address on (`X-Forwarded-For`).

## States

| State       | When                                                                              | Can open SampConnect |
| ----------- | --------------------------------------------------------------------------------- | -------------------- |
| `listed`    | Joined, or on a `notice` panel with the notice given and `noticeDays` (14) passed | Yes, everything      |
| `waiting`   | Has an account, not joined, notice not given or still running                     | Only to join         |
| `left`      | Deactivated here or on a panel. A later Join wins                                 | Only to join         |
| `teen`      | Under 18, teens are on for their type, and a guardian said yes                    | The teen side        |
| `guardian`  | Under 18, teens are on for their type, no guardian's yes yet                      | No                   |
| `suspended` | Suspended in MADP                                                                 | No                   |
| `off`       | May not use it, closed in MADP, merged into somebody else, or on no panel         | No                   |

Panels are `notice` (T2O, MFR) or `join` (MHO). Everybody who is not `listed` is hidden everywhere, with the same mechanism
as closed accounts (`accountOff`), and a moderator of SampConnect can't lift it.

Before anything opens, the member agrees to the **SampConnect Terms** (`packages/contracts/src/sam-terms.ts`): at sign-up on the
panel, or the next time they open SampConnect. The box is never ticked for them, every route of the network refuses
until then, and a new version of the text asks everybody again.

Agreeing is joining (Kunal, 30 December 2026), so there is one step and no second page:

- In SampConnect the button of somebody who waits is **Agree and join** (`POST …/me/terms` with `join: true`), on every panel.
- Who ticked the box at sign-up on a `notice` panel joins by opening SampConnect from there the first time. On a `join`
  panel (MHO) they still press Join once.
- Who left, and who opened SampConnect before without joining, is asked with Join. Teens are not touched by any of this.

For a **teen** the parent or guardian agrees (Kunal, 30 December 2026). The teen presses one button in the dashboard, the
panel sends the parent one e-mail, and the page behind it shows the terms, a box and a yes. The panel hands that on with
the next `/launch` (`terms`), so the teen is asked nothing here and can't agree for themselves: `POST …/me/terms` answers
403 `guardian`. A new version of the terms asks the parent again. At 18 the parent's agreement no longer counts.

- Who never opens it is listed only by the notice and its days.

When a feature changes what others can see or do, change the text with it. The same words stand on `/terms`.

## What the server enforces

- **Routes:** `panel-routes.ts` is the complete list of what a member's session may ask. Anything else is 404, also for
  features added to SampConnect later.
- **Messages:** only between two listed people with an accepted connection. A follow or a waiting request is not enough, a
  request carries only an unchanged line of the [ready-made messages](ready-messages.md), and removing the connection closes the chat at once. The same check runs on the live
  connection.
- **No files:** members write words, emoji, stickers, greeting cards and polls to each other, react, and play
  [games](games.md). A file, picture, voice note, recording, GIF or a forwarded file is refused by the server
  (`assertNoFiles`); only the chat with the support team takes files.
- **Loop components:** members can't send one, but they work on one that somebody outside the panels sent them: edit, tick,
  vote, answer and see its history ([Loop components](loop-components.md)), as long as the two may write to each other.
- **Chat look:** members change their chats as in the full app ([chat themes](chat-themes.md)): one theme for all chats or
  for one, their own themes, favourites, and a theme "for both of you". An own photo is only for oneself, because "for both"
  would send a picture to the other member.
- **Files:** 1 MB for every upload, refused before the bytes are read. MADP can lower it. The exception is a status (10 MB).
  In Jobs only a company's logo can be uploaded (1 MB), no CV and no document.
  Types, programs and malware: [file sharing](file-sharing.md) and [security](security.md).
- **No plans:** `PANEL_FEATURES` is all a member has, without limits, also for somebody's own account opened inside a
  panel. A route in `panel-routes.ts` needs its feature there too; a test compares the two.
- **No calls:** no route, no menu entry (`calls.*` is off and hidden).
- **Teens:** games against the computer, the support team and settings. No people, messages, uploads, presence or live
  connection, and nobody finds them. MADP can give less, never more.
- **Members don't publish:** no posts, communities, broadcasts, live videos or groups. A 24-hour status is all.
  [Community Posts](community-posts.md) are written by MADP alone; members react and comment in words.
- **Profiles:** no links to websites or outside accounts, neither shown nor stored; contact lines only in the basic information,
  and the company website there is plain text. Free text (headline, about) is the
  member's own; the content safety filter reads it like everywhere else.
- **Basic information:** what somebody answered in their panel's basic profile comes to **My Profile** by itself, for people who
  joined only, stored encrypted and set to "Only me" ([profiles](profiles.md) → Basic information). Career lines that MADP sends with
  `open: true` start visible to everyone, for members who agreed to the current terms. Survey and health answers never do.
- **No panel in the directory:** members can't filter by panel, because that would tell who uses the health panel.

## The sections

Messages, Network, [LIVE NOW](live-now.md), [Community Posts](community-posts.md), [Jobs](jobs.md), My Space, My Calendar, My Journey, Streaks & Rewards, [Rankings](rankings.md), [Rewards & Benefits](rewards-benefits.md), Avatar Studio, Celebration, Insights, Games, Brain
Arena, Knowledge Hub, My Notes and Discovery Hub. Names, order and groups are in `packages/contracts/src/panel-network.ts`; the groups are headings only.
MADP switches sections for everybody and per group of members; a switched-off section also closes its routes. Each section
stands in the menu once. Live, Vibe, Publish, Communities, My Personal Space and the tour are gone.

## Status

A member's 24-hour status is words, a photo or a video (10 MB, 30 seconds). Each time they choose who sees it:

- **Private** (always chosen at first): accepted connections.
- **Public**: everybody who is signed in to SampConnect, under **Discover** on My Space. Never the open internet.

The server decides on every read: the feed, one status, its file, Discover, likes and notifications
([network](network.md) → Public statuses). Nobody comments on it or passes it on. A like is open to everybody who sees it;
an answer is a message, so it needs a connection. Words and links are checked before it goes up, photos and videos right
after; what is not certain is held until MADP decides, and reports hide it ([network](network.md) → Checking a status).
Beside it there is a short line with an emoji and "available", "busy" or "away".

## Directory

`GET /v1/connect/people` reads one indexed collection with a cursor, so the whole Network can be paged through: name and
@username, designation, organisation, interest, city, newest or by name. A detail is found only by people it is shown to.

## MADP's screens

SampConnect has no admin of its own here. MADP reads `reports` and acts on them, reads the `audit` log and the `analytics`
(counts, no names). Every call names the admin in `X-Madp-Actor`.

## The screen

`apps/web/components/connect/`, opened by `/launch#code=…&connect=1[&s=<section>]` in a frame of the dashboard or a tab.

- `connect-app.tsx` decides from the server's answer: the full app, the terms, **Join**, the teen side, or closed. There is no sign-in
  page; when the session ends the frame tells the dashboard (`connect:expired`), which opens it again.
- The dashboard hears `connect:unread` with a number for its badge. Never a name or a text.
- `nav.tsx`: side panel with groups on a computer, icons on a tablet, and a bar with More on a phone.
- It opens fitted inside the dashboard; full screen is a button of the dashboard.
- My Space, Network, Profile and Settings are Connect's own screens; the other sections are SampConnect's, without what does
  not exist here (calls, groups, public posts, comments, going live, sharing outside).
- My Space has the same Social Activity Radar as the full app ([home](home.md) → MySpace), without colleagues
  (the server gives members none) and with friends named Connections.
- Insights counts only what exists here (`components/insights/here.ts`): no calls or posts.
- News of the dashboard (`connect:panel`, `lib/panel-news.ts`, `components/connect/panel-news.tsx`): the frame asks once
  (`ask: 'state'`) and the dashboard passes `{on, panel, items [{kind: survey | profile, count, at, isNew}]}` whenever it
  changes. They stand on top of the bell and of Alert; a click (`ask: 'open'`) opens Surveys or Profiles in the dashboard.
  One small pop-up joins what is new: at most one in half an hour and three a day, without a sound, never over a live match
  or an open window, and off in Settings → Notifications (per browser). Only general words; `panel: null` is said as "your
  panel". It stays in the browser: this server is told nothing and nothing is stored in it. MADP switches it on per panel.
- `lib/connect-mode.ts` says whether a page is Connect.
- The page says `connect:ready` once it is drawn; until then the dashboard shows its opening animation.
- `components/network/suggestions.tsx`: People you may know, on My Space and Network (docs/discovery.md).

### Profile

One design for all members (`connect/profile.tsx`): cover, photo, counts and one page per kind of thing. Every part has its own
audience, checked on the server, and **View as others** shows it with the eyes of the public, a follower or a connection,
built by the same code that answers them. Work, Social and Spare time complete give the blue tick ([profiles](profiles.md)
→ Blue tick).

### Settings

Profile, privacy, requests, notifications and sounds, look, questions, terms, complaints and account.

- **Deactivate** hides the member until they come back. **Delete** removes the SampConnect account for good after they typed
  DELETE; a deletion that was cut short is finished later. Neither touches the account of the panel.
- **Complaints** go to the Grievance Officer with a ticket (`SC-2026-000042`): a first answer in 24 hours and a solution in 7
  days. MADP answers them and sees what is overdue. Nothing is e-mailed by itself.

## Notifications in the dashboard

`POST /v1/panel-network/news`, with the panel's key, tells what waits for a member who is not in SampConnect: numbers for the bell,
and the new things since the last time with a name and a photo, for a pop-up with a sound. The words of a message come only when
the member allows previews. When the dashboard is closed, the browser's own push reaches them from the panel's address, if
they allowed it. `alerts` holds up to five of the new things, each with `text`: what happened, without a word of what was
written. What waits only in the bell is counted and not among them ([notifications](notifications.md)). Quiet hours, do not disturb and muted chats hold for both; safety notices always come.

## Support chat

Everybody a panel sent has one chat per panel with "T2O / MFR / MHO Support Team", always on top of Messages
(`panel-support.service.ts`, web `connect/support.tsx`). It needs no connection, works before joining and for teens, and is no
conversation of the Network: only the member and the team can read it, and the member sees the team's name, never who
answered. Staff who came from MADP have none.

- **What it can do:** words, emoji, stickers, greeting cards, polls, reactions, a reply to one message, and files of at most
  1 MB, checked by the server and scanned like every other file. No calls and no voice notes.
- **Its look** is the member's own (the palette button) and nobody else sees it.
- **The team answers in MADP** (Support, SampConnect support); there is no other place. An admin can take a chat or give it to
  somebody (`assignedTo`), and a question without an answer for 24 hours is **late** (`SUPPORT_LATE_HOURS`).
- **Resolved** is what MADP and the member see when the team is done. The next message opens the chat again.

### To everybody

An admin with that right writes one message in MADP to all members of one or more panels
(`panel-broadcast.service.ts`): words, a file of at most 1 MB and an https link. It lands in each member's support chat.

- Members hear it once, also with accounts from two panels, as "Support Team has news for you".
- Goes to everybody who has an account from the panel when it is sent, not to suspended or left accounts, and not to people
  who come later. Sent in groups of 200 that a server claims, so a restart neither loses nor doubles anybody.
- The team's inbox shows a chat only when its member writes back.
- **Take back** removes the message from every chat. The path is `/take-back`: the rewards policy closes every address with
  the other word in it ([streaks](streaks.md)).

## API

MADP's key is in the connection code (`scmadp_…`, kept here only as a hash); the header `X-Madp-Actor` names the admin for the audit log. Each panel has its own key,
made by MADP and shown once.

| Route                                                         | Who    | What                                                                |
| ------------------------------------------------------------- | ------ | ------------------------------------------------------------------- |
| `GET, PATCH /v1/panel-network/admin/settings`                 | MADP   | Main switch, sections, messaging, files, notice                     |
| `GET /v1/panel-network/admin/panels`, `PUT …/:panel`          | MADP   | Panels, their addresses, `join` or `notice`                         |
| `POST /v1/panel-network/admin/panels/:panel/key`              | MADP   | A new key for the panel                                             |
| `POST /v1/panel-network/admin/people`                         | MADP   | Accounts, with `dryRun`                                             |
| `GET /v1/panel-network/admin/knocks`, `POST …/answers`        | MADP   | Who waits at the door, and why                                      |
| `POST /v1/panel-network/admin/people/:id/suspend`, `restore`  | MADP   | Moderation                                                          |
| `GET /v1/panel-network/admin/email-salt`                      | MADP   | The key for `emailKeys`                                             |
| `GET /v1/panel-network/admin/twins`, `…/twins/preview`        | MADP   | Two accounts with one mailbox; what a join would do                 |
| `GET, POST /v1/panel-network/admin/merges`, `…/:id/undo`      | MADP   | Joined accounts, join two, undo                                     |
| `POST /v1/panel-network/me/same-person/code`, `…/same-person` | Member | A code to the mailbox, and joining with it                          |
| `GET /v1/panel-network/admin/counts`                          | MADP   | People per state and per panel                                      |
| `GET /v1/panel-network/admin/reports`, `POST …/:id/action`    | MADP   | Reports from members and what was decided                           |
| `GET /v1/panel-network/admin/basics/wanted`, `POST …/basics`  | MADP   | Who needs basic information, and the answers                        |
| `GET, PATCH /v1/panel-network/admin/profile-options`          | MADP   | Attributes, badges, tabs and filters                                |
| `GET /v1/panel-network/admin/verifications`, `POST …/:id`     | MADP   | Titles somebody asked to have checked                               |
| `GET /v1/panel-network/admin/jobs`, `…/settings`              | MADP   | [Jobs](jobs.md)                                                     |
| `…/v1/panel-network/admin/community-posts/…`                  | MADP   | [Community Posts](community-posts.md)                               |
| `* /v1/panel-network/admin/news/**`                           | MADP   | [Daily News](learning-hub.md#news): our own stories and the sources |
| `GET, PATCH /v1/panel-network/admin/security`                 | MADP   | [Link security](security.md#links): numbers, settings               |
| `POST …/security/websites`                                    | MADP   | Trust, block or forget one website                                  |
| `GET …/security/links`, `GET …/:id`, `POST …/:id/decision`    | MADP   | Reported and removed links, one of them, decide                     |
| `GET /v1/panel-network/admin/audit`, `GET …/analytics`        | MADP   | Who changed what; numbers                                           |
| `GET /v1/panel-network/admin/country-checks`                  | MADP   | Addresses that don't match the profile's country                    |
| `GET /v1/panel-network/admin/grievances`, `POST …/answers`    | MADP   | Complaints                                                          |
| `GET /v1/panel-network/admin/support`, `GET …/:id`            | MADP   | Support chats, one chat                                             |
| `POST …/support/:id/messages`, `GET, POST …/files`            | MADP   | Answer, with a file or poll                                         |
| `PATCH …/support/:id`                                         | MADP   | Resolve, open again, assign                                         |
| `PUT …/support/:id/messages/:message/reaction`, `vote`        | MADP   | React, vote                                                         |
| `…/admin/legal` ([legal texts](legal-texts.md))               | MADP   | Terms, offers, privacy and consent words: draft, publish            |
| `GET, POST …/admin/support-broadcasts`, `/audience`, `/files` | MADP   | To everybody: list, count, file, send                               |
| `POST …/support-broadcasts/:id/take-back`                     | MADP   | Take it back                                                        |
| `POST /v1/panel-network/news`                                 | Panel  | Numbers for the bell of its dashboard                               |
| `GET, POST /v1/connect/support/:panel`, `…/files`             | Member | The member's chat with the panel's team                             |
| `PUT …/support/:panel/messages/:id/reaction`, `vote`          | Member | React, vote                                                         |
| `POST /v1/panel-network/launch`                               | Panel  | A one-use address for its signed-in member (60 s)                   |
| `GET /v1/panel-network/me`, `POST …/join`, `…/leave`          | Member | State and sections, joining, leaving                                |
| `GET, POST /v1/connect/grievances`                            | Member | The member's complaints                                             |

## Setting it up

This is the **MADP** card. The **MADP team** card beside it is another connection: MADP's own staff open MADP from My
Applications with it ([applications.md](applications.md) → One-click opening). Neither code works in the other's place.

No server settings, no second container and no second address (Kunal, 29 December 2026).

1. SampConnect **Console → Platform configuration → Connected apps → MADP → Connect**: copy the code. It is shown once.
2. **MADP → SampConnect → Settings**: paste it and press **Connect**. MADP then sets up its three panels here, gives each its own
   key and sends it to the panel. Everything is still closed for members.
3. In MADP: switch on the panels, then the main switch.

- Members open on SampConnect's normal address. Connect keeps its own session (`name@madp` in `lib/workplace.ts`), so
  somebody who also uses SampConnect in the same browser stays signed in there.
- **New connection code** replaces the old one at once; accounts, panels and their keys stay. **Disconnect** closes
  Connect for all members and refuses MADP's key; nothing is deleted, and the rules for members keep applying.
- Routes for the card: `GET /v1/platform/madp`, `POST` and `DELETE …/code` (`integrations.manage`, in the Console's audit log).
- `PANEL_NETWORK=true` with `PANEL_NETWORK_KEY` does the same without the Console, for tests and local work only.

Tests: `apps/api/test/panel-network.test.ts`, `panel-open.test.ts`, `panel-support.test.ts`, `panel-status.test.ts`, `madp-link.test.ts`, in a browser `apps/web/e2e/connect.spec.ts`, `apps/api/src/panel-network/panel-network.test.ts`. Migrations
`171-panel-network`, `174-panel-knocks`, `175-panel-grievances`, `189-public-statuses`, `198-support-broadcasts`.

The Console lists who came from MADP (**Users from MADP**: name, panel, type, state, last active; no contact details). It only
reads: every action on a member is taken in MADP.
