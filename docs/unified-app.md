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

## Not changed

- Security and privacy: each account keeps its own session, permissions and privacy rules.
  External chats still follow Network blocking and message rules.
- Admin delegation, integrations, tasks, calls quality, games, calendar invites and SampForce
  belong to other work streams.
