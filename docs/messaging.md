# Messaging: profile cards, links and search in a chat

## Where every chat option lives (one place each)

Kunal (2026-12-17): no option is offered twice. Each action has one home; the table is the rule
for new features too. Add a new chat action to the right row instead of a new button.

| Place                                                             | What it holds                                                                                                                                                                                                               |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat list header                                                  | New chat (+), Select chats, Recently Deleted                                                                                                                                                                                |
| Chat list row menu (⋯ on hover, right-click, long-press on phone) | Mark as unread/read, Hide/Show chat, Rename for me, Move to section, Pin, Favourite, Archive, Clear chat, Delete chat                                                                                                       |
| Chat header                                                       | Name/photo (opens the profile or group/channel info), Search in this chat, voice and video call, Pinned messages, Notifications (bell), ⋮ menu, and the layout buttons (hide list, focus, details)                          |
| Chat header ⋮ menu                                                | Schedule a meeting here, Chat theme (yours), Export chat, Disappearing messages                                                                                                                                             |
| Chat tabs (under the chat header)                                 | Chat, Files, Media, Links (phone: Details → Media, links and files)                                                                                                                                                         |
| Details panel (wide screens)                                      | About, members, Group/Channel info button, settings for everyone (announcement channel, forwarding, shared theme, shared picture)                                                                                           |
| Group/Channel info dialog                                         | Members (Add people), Settings (invite link, permissions), Leave                                                                                                                                                            |
| Message hover bar                                                 | React, Reply, and ⋯ for the rest                                                                                                                                                                                            |
| Message ⋯ menu                                                    | Reply in thread, Forward, Share; Copy, Copy link; Pin, Save, Remind me, Labels; Create task, Request approval, Translate; Message info, Edit; Report, Delete                                                                |
| Composer bar                                                      | Format (Aa), emoji, ready-made messages (docs/ready-messages.md), GIF (docs/gifs.md), stickers, attach files, Loop (docs/loop-components.md), voice message, + (add), temporary, schedule, send. Mentions start by typing @ |
| Composer format toolbar (Aa)                                      | Bold, italic, underline, strikethrough, highlight; bulleted list, numbered list, quote; link, inline code, code snippet (docs/chat-display.md); clear formatting                                                            |
| Composer + menu                                                   | Record a video message; Record your screen; Poll; Game; Greeting card                                                                                                                                                       |
| Settings → Chats                                                  | Workspace-wide chat management (archive rules, backups, Recently Deleted overview)                                                                                                                                          |

Phone app: the chat ⋮ sheet keeps Search and Disappearing messages; Delete chat is on the chat
list (long-press) and Recently Deleted in Chat management.

## Formatting

Messages stay plain text with light markers, so formatting survives sending, forwarding,
editing, search, export, the compliance archive and every device. One set of rules
(`packages/contracts/src/formatting.ts`) parses them on the web and on phones:

| Style         | Type it as             | Toolbar / keys                       |
| ------------- | ---------------------- | ------------------------------------ |
| Bold          | `**words**`            | B, Ctrl+B                            |
| Italic        | `_words_` / `*words*`  | I, Ctrl+I                            |
| Underline     | `++words++`            | U, Ctrl+U                            |
| Strikethrough | `~~words~~`            | S, Ctrl+Shift+X                      |
| Highlight     | `==words==`            | highlighter                          |
| Inline code   | `` `code` ``           | `<>`                                 |
| Link          | `[words](https://…)`   | link (web form; bare links work too) |
| Bulleted list | `- item` (or `*`, `•`) | list                                 |
| Numbered list | `1. item`              | numbered list                        |
| Quote         | `> words`              | quote                                |
| Code snippet  | ``` fences             | snippet (docs/chat-display.md)       |

Markers only count when they hug words, so `2 * 3`, `a == b`, `C++` and `snake_case` stay as
typed. Only http(s) links become clickable. **Clear formatting** removes every marker in the
selection (or the whole message), keeping the words and the link addresses. Previews,
notifications and search use `stripFormatting` (lists become `•` / `1.` lines).

Web: the **Aa** button opens the toolbar above the box. Phone: the + sheet has a row of format
chips (the link form is web only; pasted links are clickable anyway).

## The message box

The message box sits fixed at the bottom of the chat on web and phone: only the messages above it
scroll, and it grows upwards (up to 200px, 320px for code) instead of pushing anything aside.
Browser extensions such as password managers and writing helpers can pin their own icons onto
text boxes, which looked like stray app icons over the box's left edge. Every chat message box on
the web (chats, threads, call chat, game chats) spreads `EXTENSION_OPT_OUT`
(`apps/web/lib/extension-optout.ts`), the documented opt-outs for 1Password, LastPass, Bitwarden,
Dashlane, Proton Pass and Grammarly. Extensions without an opt-out can still add icons; turn them
off for the SampConnect site in the browser.

## Long chats

A chat with thousands of messages opens on the newest ones. Older ones are drawn as you scroll up,
first from this device and then from the server, and what you were reading stays in place. Back at
the bottom the old rows leave the page again. A jump (search result, reply, unread line) always
draws down to its target. Rows are remembered (`memoLatest`), so one new message redraws one row,
and typing dots live in their own small store instead of redrawing the chat list.

Code: `lib/message-window.ts`, `timeline.tsx`.

## Drafts

Unsent text stays with its chat: switch chats, reload or close the tab and it is still there.
Thread replies keep their own draft. On the web drafts live on the device only
(`apps/web/lib/drafts.ts`, 30 days, 200 chats at most) and signing out removes them; phones keep
them in their database. @mentions in a restored draft still notify the people named.

## Reactions: who reacted

Under a message, each reaction chip adds or removes yours and its tooltip names the first
people. The people button after the chips (web) or a long-press on a chip (phone) opens
**Reactions**: All plus one tab per emoji, with everyone who reacted
(`GET /v1/messages/:id/reactions`, members only; message lists carry only the first 20 per
emoji). It refreshes as people react. Avatar reactions (`avatar:<id>`, each person's own
avatar doing it) work the same way; see docs/avatar-studio.md → Avatar reactions on messages.

## Threads

Teams-style threads. **Reply in thread** (message menu) opens the thread: its first message
and every reply, on the web in a side panel, on the phone in the chat itself with a Thread bar
(close or Back returns to the chat). Replies sent there stay in the thread: the chat shows
**N replies**, who replied and the last reply time under the first message. Turn on **Also send
to chat** to show a reply in the chat too; it stays on for that thread until you turn it off.

- Send: `thread: { alsoInChat }` with `replyToMessageId`. The server stores
  `metadata.thread = { rootId, alsoInChat }`, with `rootId` the thread's first message at any
  depth. Older apps simply show these as quote replies.
- `inMainChat`, `threadReplyOf`, `threadReplies`, `threadSummaries` (packages/contracts) are
  shared by web and phone. A plain **Reply** is still a quote reply in the chat.
- Search and notifications opening a reply kept in a thread open that thread (phone too).
- Admin switch: feature `messaging.threads`. Off: no Reply in thread, existing threads stay
  readable, the server refuses `thread` sends; plain replies still work.
- In a thread the phone + menu keeps only what belongs in a reply (files, photos, code,
  temporary message, video message, suggested replies).

## Chat tabs

Teams-style tabs under the chat header on the web: **Chat**, **Files** (the whole history from
the server, search, filter, ZIP download), **Media** and **Links** (from this device's copy of
the chat). Switching chats goes back to Chat; the conversation stays mounted under the other
tabs, so your scroll position and draft are kept. Pinned messages stay on the header's pin
button. On the phone, **Details → Media, links and files** opens the same three
(`conversation-shared/[id]`).

## Work and Social mode

With a colleague who shares a Samp app with you, the switch shows the apps too: [app-chats.md](app-chats.md).

A chat with someone in your network has two sides, switched at the end of the Chat/Files/Media/Links
row (phone: under the chat's name). The thumb slides, the row takes the Social colours, and a
badge shows what is waiting on the other side.

|                                                  | Work                          | Social                                                                                                           |
| ------------------------------------------------ | ----------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| What it is                                       | The chat in your organization | A separate chat between the same people's SampConnect Network identities                                         |
| History, files, theme, notifications, games      | Its own                       | Its own                                                                                                          |
| Organization admins, compliance archive, exports | As before                     | Out of reach: it is not in the organization's tenant, and the organization isn't told it exists (no audit entry) |
| After someone leaves the organization            | Stays with the organization   | Stays with the people                                                                                            |

- **When the switch shows.** The other person accepted your connection and neither blocked the
  other. A group: at least one person in it is in your network. A chat where you already have a
  Social history keeps the switch, so old messages stay reachable. Chats with people outside your
  organization have no Work side and only say "Social".
- **Groups.** The first person to switch starts the Social group with the people of the group they
  are connected with. Anyone else in the work group joins by switching, once they are connected
  with someone inside. No invite link, no adding from outside. A Social group everyone left is
  closed; the next switch starts a new one.
- **One row in the list.** Both sides fold into one row (docs/unified-app.md → One chat per
  person). It opens the side with something new, else the side you left it on (web).
- **Server.** `GET /v1/network/social-side/:workConversationId` and `POST /v1/network/social-side
{ workConversationId }`, with the Network session only (`social-side.service.ts`). The caller's
  linked organization identity proves they are in the work chat. A Social group carries
  `socialOf: { conversationId }`; migration `134-social-side` allows one live one per work group.
  `GET /v1/network/colleagues` says who is `connected`.
- **Switching it off.** Feature `messaging.social_mode` (plans, or the workspace owner per role,
  group or person). Off stops new Social sides; it never takes away or opens up existing ones,
  because they belong to the people.
- **Code.** Web `lib/social-side.ts`, `chat-mode-toggle.tsx`; phone `ChatModeToggle.tsx`.

## Layout of a chat

- Messages and the message box share one side padding, `CHAT_GUTTER` (web `helpers.ts`): content
  is centred at 1120px on wide screens and in full screen. Pop-ups (emoji, GIF, mentions, typing)
  are placed from that same box.
- Bubbles hug their text. Loop components and polls keep a steady width (`LOOP_WIDTH`). One picture
  shows whole, in its own shape; several make a two-column grid.
- Your ticks show at the end of a run of your messages, not under each one.
- Scrolled up, a button takes you back to the newest message and counts what arrived. Sending
  always takes you there.
- `apps/web/e2e/chat-modes.spec.ts` checks at five widths that nothing overlaps or runs off.

## Your chat list (mark unread, hide, rename, sections)

Teams-style, private to you and synced to all your devices (`PUT /v1/conversations/:id/my-view`,
`conversation:upsert` to your devices only, queued offline on web and phone):

- **Mark as unread**: the chat shows bold with a dot and counts under the Unread chip until you
  open it again. **Mark as read** also reads what's new. Mark as unread on one message, the
  unread line, Read/Personal chips, swipe and bulk actions: see [read-unread.md](read-unread.md).
- **Hide chat**: out of your list until the next message arrives (`isHiddenChat`); search and
  the Hidden chip (shown when you have hidden chats) still find it.
- **Rename for me**: your own name for the chat, used everywhere you see its name. Others keep
  the real name.
- **Move to section**: your own sections (up to 20) sit under Pinned, A to Z, while you browse
  All. "clients" joins an existing "Clients".

Phone: the fields are kept as one JSON column (`my_view`, cache v24).
Admin switch: feature `messaging.chat_sections` covers Rename for me and sections (clearing
always works); mark unread and hide are always on.

## Stickers

Composer → **Stickers** opens the one sticker picker (web dialog, phone screen): **Recent**,
**Favourites**, four built-in packs (Work & office, Reactions, Celebrate, Greetings; 48
original word stickers in `packages/contracts/src/stickers.ts`), **My avatar** (the avatar
stickers from docs/avatar-studio.md), and a search box across all of them. Tap sends; star
(web) or long-press (phone) adds a favourite.

- A library sticker is a message whose text is its emoji and caption (so previews, search,
  notifications and older apps read it) plus `metadata.sticker = { id }`. The apps draw it from
  the shared list, so there are no image files to store or download.
- Recents (24) and favourites (60) live in your appearance value (`appearance.stickers`), so
  they follow you to every device, queue offline and arrive live (`appearance:changed`).
  Avatar stickers are kept there as `avatar:<id>`.
- Sending is queued like any message (works offline). The server refuses a sticker that is
  also a forward, card, avatar sticker, temporary message or carries files.
- Admin switch: feature `messaging.stickers` (console plans, workspace owners per role or
  person). Off hides the library tabs and the server refuses library stickers; avatar
  stickers keep their own switch.
- Your own uploaded sticker packs are not built yet.

## Voice message waveform

Voice messages on the web show a waveform you can click or drag to seek. It is worked out on
the viewer's device from the audio (`apps/web/lib/waveform.ts`) when the player scrolls into
view, kept in memory, and skipped when the browser asks to save data. The phone keeps its
progress bar.

## Copy, Copy link and Share

The message ⋯ menu (phone: long-press) has **Copy** (the words without markers), **Copy link**
(`/app?space=…&c=<chat>&m=<message>`, the same link format as notifications, which opens the
chat at that message, and only for people in the chat) and **Share** (the system share sheet,
where the browser or phone has one). A temporary message offers them only when its sender
allowed forwarding.

## Tap a photo or name: the profile card

Tapping someone's photo or name anywhere in messaging opens a first-glance profile card
(Instagram, WhatsApp and LinkedIn style), in both the work account and the personal account,
on the web and on phones:

- Web: the chat header (photo and name), each message's photo and name, the photo in the chat
  list, and member lists in the details panel. `useProfileViewer().previewProfile(userId)`
  opens it; `/app?profile=<userId>` opens it from a shared link.
- Phone: the chat header photo and name (DMs), the sender's photo and name above messages, and
  the photo in the chat list. `useProfilePreview().preview(userId)` from
  `components/ProfilePreviewSheet.tsx` (mounted in the root layout).

The card shows the cover, the photo with the person's status ring (tap it or **View status**
to watch; without a status, the web opens the photo full size), name, Connect ID, pronouns,
presence / last seen (their privacy applies), headline, counts (connections, followers,
following in the personal account; department, local time and joined date at work), mutual
connections, "Follows you", bio with Read more, location, and social links.

Buttons: **Message**, **Voice**, **Video** (opens or creates your chat with them, then starts
the call there), **Share** (system share sheet, or copies the link), **Connect** /
**Accept** / **Follow** / **Unfollow** (personal account), **Report** and **Block**
(personal account), and **View full profile**, which opens the full profile page
(`openProfile` on the web, `person/[id]` or `network/person/[id]` on phones).

Message, Voice and Video only show when you can chat with them (connected, or in the same
organization) and you haven't blocked them; the card offers Unblock instead.

## Links in messages

Links (`http(s)://…` and `www.…`) are clickable in every message, and the first link in a
message gets a preview card (site, title, description, picture). One shared rule finds links:
`splitLinks` / `findLinks` in `packages/contracts/src/links.ts`.

`GET /v1/link-preview?url=…` (signed in; allowed in the personal account) returns
`{ preview: LinkPreview | null }`:

- The server fetches the page (`apps/api/src/link-previews/safe-fetch.ts`) with protection
  against server-side request forgery: http(s) on ports 80/443 only, no credentials in the
  link, every address the name resolves to must be public (checked again when connecting, so
  DNS rebinding can't swap in a private address), redirects followed by hand (3 at most) and
  checked the same way, 5 s timeout, 512 KB of HTML at most.
- Open Graph, Twitter card and plain `<title>` / description tags are read.
- The page's picture (PNG, JPEG, GIF, WebP, AVIF; never SVG; 2 MB at most) is stored in Redis
  and served from our own origin at `/v1/link-preview/images/<key>`, so a viewer's device never
  contacts the site and the web CSP stays `img-src 'self'`.
- Previews are cached in Redis for a day per link (a page with nothing to show for 30
  minutes); devices keep them for a day too, so chats open offline. Fetching new links is
  rate-limited (`link_preview`, 60 a minute per person).

## Search in a chat

The magnifier in the chat header searches this chat's messages on this device (works offline):
matches as you type, text and file names, newest first, Enter / Shift+Enter or the arrows to
step through them, and the timeline jumps to and highlights each match.

On the phone, open it from the chat's **⋮** menu → **Search in this chat**.

## Deleting messages

Choose **Delete** on any message you sent (or **Delete for me** on anyone's):

| Option                  | Who it affects                           | Can it come back?                                                                                      |
| ----------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Delete for me**       | Only you, on all your devices            | Undo for `undoSeconds`, then from **Recently Deleted** for `recentlyDeletedDays`                       |
| **Delete for everyone** | Everyone sees "This message was deleted" | Undo for `undoSeconds` only. After that the original is erased on the server and nobody can restore it |

- **Delete for everyone** is offered on your own messages within `deleteWindowMinutes` of sending
  (0 = no limit). People with the `message.delete.any` permission (admins) can remove anyone's
  message at any time.
- **Undo** shows after every delete. It only works while the server confirms the delete is still
  reversible: the original is kept in `message_trash` for `undoSeconds`, then a sweeper drops it.
  If the delete hadn't left the device yet (offline), Undo just cancels it.
- Several messages can be deleted together (`POST /v1/conversations/:id/messages/delete`).
- The rules live in **Admin → Messages → Deleting messages**: time limit for "for everyone"
  (default 60 minutes), Undo seconds (default 10), days in Recently Deleted (default 30).
  They are stored in the database with the other message editing rules.

## Recently Deleted

A private list of the messages and chats you deleted **for yourself**, kept for
`recentlyDeletedDays`. Filter by kind (messages, photos and videos, voice, documents, links, polls, chats); restore one,
restore all, or remove for good (**Empty**). Open it from the chat list header (phone: Chat
management).
API: `GET /v1/recently-deleted`, `POST /v1/recently-deleted/restore`, `POST /v1/recently-deleted/purge`.

Messages deleted for everyone never appear here, so nobody can bring one back after the Undo time.

## Clear a chat

**Clear chat** (the chat-list row menu, Chat management; phone: long-press the chat) removes the
messages so far from all your devices and keeps the chat in your list. Others keep their messages
and aren't told. The confirmation says so and points to Delete for everyone for taking a message
back. With a Social side you choose Work, Social or both (phone: both). It is in Recently Deleted
like a deleted chat, with Undo. `POST /v1/conversations/:id/clear { through? }`: `through` is the
newest message the device had, so one that arrived meanwhile is kept. Web clears offline and syncs
later; the phone needs a connection.

## Delete a chat

**Delete chat** (the chat-list row menu; phone: long-press the chat) removes the chat and its messages from your
devices only. Others keep theirs and aren't told. A new message brings the chat back without the
old messages. Restore it from Recently Deleted to get the messages back.

It works for every chat kind except your Personal Space: one-to-one chats, groups and channels,
and also the chats of your other account that show in the one inbox (web row menu; phone
long-press → Delete chat). Deleting a chat never touches anyone's account. Admins who need a
person's chats gone for both people use Settings → Members → Manage → Delete chats
(docs/account-management.md), which also keeps the account.

## Disappearing messages

Chat ⋮ menu → **Disappearing messages**: Off, 24 hours, 3, 7, 13, 14, 17 or 30 days, or a custom
time (5 minutes to 1 year). New messages and their files vanish for everyone after that time.

- The **server** removes them (a sweeper every 30 seconds), erasing text, attachments, files,
  thumbnails and edit history. Devices that were offline drop them when they sync; devices also
  hide anything past its time straight away.
- In a direct chat either person can change it. In a group only admins can. Everyone sees a notice
  in the chat ("Disappearing messages are on…") and a timer badge in the header; each message that
  will disappear shows a small timer.
- Messages sent before the change keep their old setting.

For one message at a time (view once, limited views, timed view, expires after), see
[Temporary messages](temporary-messages.md).

## Theme for both

When you apply a theme to **one chat** (web: Appearance & Personalisation → Apply to → one chat,
or the chat's details → My chat theme → Change; phone: chat details → My chat theme), you're asked:

- **Apply only for me**: personal, as before. Nobody is told.
- **Apply for both** (groups: **Apply for everyone**): the chat gets a shared theme. Everyone in
  it sees it on all their devices, gets a notice in the chat and a notification (in-app, live and
  push). Anyone who picked their own theme for that chat keeps theirs; your own theme for that chat
  is cleared so you see what they see.
- **Cancel**.

Either person can share a theme in a one-to-one chat; in groups only owners and moderators can.
The chat details show **Theme for both / for everyone** with who set it, **Change** and **Reset
shared theme**. Library themes and your own (colours, gradients, emoji, pictures) can be shared;
the organization's theme rules and the pictures switch still apply to everyone.
API: `PUT /v1/conversations/:id/theme {theme}` (`theme` is a full theme definition, null removes
it), `DELETE /v1/conversations/:id/theme`. The conversation carries `sharedTheme`. Order of what a
chat shows: your own theme for that chat → the shared theme → the shared picture → your all-chats
theme → the organization default. Changing disappearing messages now notifies the others the same
way.

## Chat management

Web: **Chat management** in the side menu (both accounts). Phone: the sliders button in the
Messages header. Tiles for Recently Deleted, Archived chats, Favourite chats, Starred (saved)
messages, Disappearing messages, Chat themes, Media and documents (storage) and Privacy and
security, each with a count where it has one. Below, every chat with its settings as badges
(favourite, archived, muted, disappearing timer, shared or own theme), filters, a search, and
quick actions: notifications/mute, disappearing timer, chat theme, archive, favourite, delete chat.
Export a chat from its details on the phone. Chat backup beyond that is not available yet.

## End-to-end encryption

SampConnect chats are not end-to-end encrypted today. If they become so, this design needs no
plaintext archive: hides are only ids and dates, and the short-lived trash row would hold whatever
the server already stores for that message (the ciphertext), and only for the Undo seconds.
