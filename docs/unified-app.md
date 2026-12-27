# One app: your organization and the people outside it

SampConnect no longer has a Work and a Network "space" to switch between. You sign in once and
see one app. Your organization's tools and your connections outside it sit side by side, and
everyday places (Messages, Calls, Contacts, Notifications) list both together.

Behind the scenes there are still two accounts: your organization account, and your SampConnect
Network identity that is linked to it. People never pick between them. The app opens the right
one for whatever they tap.

## What people see

- **No Work/Network switch.** The header toggle, the side-rail switch and the phone's Me-tab and
  More switch are gone.
- **People in the main menu** (web, after Contacts; phone, a tile in Me and a row in More). It
  finds, tracks and connects with people outside your company. **Communities** sits next to it.
- **Internal or external is worked out automatically.** Someone in your own organization is a
  colleague (Internal). Everyone else is External. Colleagues in SampConnect Network still count
  as Internal: their network profile carries the same home organization as yours.
- **One Messages inbox.**
  - Newest first, so groups and channels move up when there is new activity instead of sitting
    at the bottom.
  - **Pinned** chats stay on top (up to 5, latest pin first). Pin from the row menu (web) or
    hold a chat (phone).
  - Labels on every row: **Internal**, **External**, or **Group** / **Channel**.
  - Filter chips: All, Unread, Internal, External, Groups, Pinned, Favourites, Muted, Archived.
    Internal and External appear once you have chats outside your organization.
  - External chats sit in the same list but are treated as outside chats: they open in your
    Network identity, with its privacy, blocking and message rules.
  - A chat with a colleague is a normal work chat.
- **One notification centre.** The bell (web) and Notifications tab (phone) merge both accounts,
  newest first, labelled Internal or External.
- **Calls and Contacts** list both accounts in the same sections. Calling back or messaging an
  external person opens it in Network.
- **Client Inbox** is out of every menu (web rail, More sheet, phone More and Me). Its data,
  routes and admin screens stay, so nothing is lost and it can come back.

## How it works

### Web

`app/app/page.tsx` mounts both accounts at once when your organization account has a linked
Network identity: `<Account slot="current">` and `<Account slot="network">`. Each has its own
sync engine, presence, calls and notification preferences (`AccountScope` in `lib/auth.tsx`).
Only one is drawn. The other stays mounted with `.sc-account-hidden`, so its socket keeps
running and its incoming calls and banners (`[data-account-overlay]`) still show.

Because both accounts are mounted, every dialog host exists twice, and dialogs render in a portal
outside `.sc-account-hidden`. A dialog opened by an app-wide event (`window.dispatchEvent`) must
listen with `useOnScreenEvent` (`lib/account-events.ts`), which only answers in the account on
screen. A plain `window.addEventListener` there opens two copies of the same dialog on top of
each other (this was the "Recently Deleted opens twice" and "Change opens the menu twice" bug).

`lib/accounts.ts` is a small registry where each account publishes its database, engine,
conversations, unread counts, notifications, missed calls and colleagues. The inbox, bell, calls
and contacts screens read the other account from there. Opening something of the other account
goes through `openTarget` and `queueOpen`: the other account comes forward and opens it.

The menu is `unifiedMenu()` in `components/workspace/modules.ts`. `accountOf()` says which
account draws each entry: People and Communities are Network, everyday places are "current"
(they merge both), and the rest belong to your organization.

If this browser has no Network identity yet but the server says you are linked, the app links
it quietly (`linkNetwork()`). Nothing switches on its own.

### Phone

The phone keeps one local database open at a time. `state/useOtherAccount.ts` reads the other
account from the server with its own token every 30 seconds and when the app returns to the
foreground. It reads your chats, people, the latest 30 notifications, and colleagues. Connect
and Notifications merge it with the local list.

Tapping something of the other account calls `openInAccount()` (`lib/accountSwitch.ts`). It
brings that account on screen and opens the chat or screen once it is ready. It does this both
from the sign-in bounce and from `PendingAccountOpen`.

Pinned chats are stored locally (SQLite v21: `my_pinned_at`, `pending_pin`) and queued offline
like archive and favourites.

### Server

- `GET /v1/network/colleagues` (Network session) returns the network users whose home
  organization is yours, each with their work user id.
- `Relationship.colleague` and `workUserId` are set on profiles and People results. "Message"
  on a colleague opens the work chat.
- `POST /v1/conversations/my-pins` with `{ conversationIds, pinned }` pins or unpins, and is
  private to you. It allows at most 5 pins (`MAX_PINNED_CHATS`); more gets a 400 with a clear
  message. The conversation DTO carries `myPinnedAt`.
- Ordering and filters are shared in contracts: `compareInbox`, `inInboxFilter`,
  `INBOX_FILTERS`.

## One chat per person

One row per person still holds when the two of you have a chat in several Samp apps: [app-chats.md](app-chats.md).

A colleague can reach you two ways: from your organization (a work chat) and from their linked
SampConnect Network identity (a Network chat, for example a reply to their status). They are the
same person, so they get one chat, never one Internal and one External.

- **Inbox:** a colleague's Network chat folds into your work chat with them (`foldSamePerson` in
  `packages/contracts/src/same-person.ts`, used by web `conversation-list.tsx` and phone
  `(tabs)/messages.tsx`). The row is the work chat, labelled Internal, with both chats' unread
  counts and the latest activity of either. Archiving it archives both.
- **Work and Social side:** the two chats are the Work and the Social side of one conversation,
  with a switch in the chat (docs/messaging.md → Work and Social mode). A work group and its
  Social side (`socialOf`) fold the same way. Nothing is copied between them.
- **No new duplicates:** starting a Network DM with a colleague from the app gets a 409 with
  `{ reason: 'colleague', workUserId }` (`NetworkRules.assertNotColleagueDm`), and web and phone
  open the work chat instead. A colleague's Network chat
  without a work chat opens on its Social side; switching to Work starts the work chat.
- **Who counts as the same person:** only Network identities linked from your own organization
  (`homeTenantId`/`homeUserId`, `GET /v1/network/colleagues`). Never a guess by name or email: a
  personal Network sign-up email is not verified, so it could impersonate a colleague.
- **Same name, different people:** when two rows have the same name, each shows who it is
  instead of the usual second line: `@ConnectID · headline or company` outside, or
  `Job title · Your organization` for a colleague (`clashingNames`; Network directory now
  carries `handle`).
- Web fix: the colleague list is now kept by the Network workspace and republished with the rest
  of its account entry. Before, re-registering the account dropped it for up to 10 minutes, so
  a colleague's Network chat showed as a second, External chat.

## Switching chats

The chat you pick stays open. Nothing else (MySpace, My Personal Space, an older pick) may take
its place on its own.

- A chat of the other account (an External chat from the work list, a work chat from the
  network list) is queued with `queueOpen` (`apps/web/lib/accounts.ts`). The queue fires
  `PENDING_OPEN_EVENT`, and the owning account switches to Messages on that chat while it is
  still hidden, so it comes on screen already there. The visible account then takes the queued
  target and opens it as before.
- The newest pick wins: a pick in the visible account's own list (`selectChat`) clears anything
  still queued, a new queue replaces the old one, and a queued pick expires after 15 seconds.
- MySpace belongs to the network account. The work account hands its `'home'` over to MySpace
  only while it is on screen and nothing is queued for it (`homeHandover` in
  `apps/web/lib/chat-switch.ts`); hidden, it rests on Messages. Before this rule, a refresh on
  MySpace left the hidden work account on `'home'`; picking a work chat later brought it on
  screen and the hand-over replaced the queued chat, so the person landed on MySpace.
- With no chat open on a wide screen, the top inbox row opens (`defaultChatOf`): never My
  Personal Space, an archived chat or a deleted one.
- Tests: `apps/web/lib/chat-switch.test.ts` (rules) and `apps/web/e2e/chat-switching.spec.ts`
  (refresh on MySpace, External then work chat, rapid switching, Connect still opens MySpace).

## Not changed

- Security and privacy: each account keeps its own session, permissions and privacy rules.
  External chats still follow Network blocking and message rules.
- Admin delegation, integrations, tasks, calls quality, games, calendar invites and SampForce
  belong to other work streams.
