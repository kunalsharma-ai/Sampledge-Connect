# Archived Chats, chat filters and My Personal Space

Three ways to organise the chat list, on web and on the phone, in the work account and in the
personal (SampConnect Network) account alike.

## Chat filters

The chat list has WhatsApp-style chips: **All**, **Unread** (number of chats with unread
messages), **Favourites**, **Groups** (groups and channels, with "N created by you") and
**Archived**. Counts come from one shared rule in `packages/contracts/src/chat-spaces.ts`
(`chatFilterCounts`, `inChatFilter`), so web and mobile always agree.

- Archived chats show only under Archived. Everything else hides them.
- My Personal Space shows at the top of All and, if you star it, in Favourites.
- Public channels you have not joined stay in Browse channels.

The one inbox that lists both accounts (docs/unified-app.md) uses the wider set in the same file
(`INBOX_FILTERS`, `inInboxFilter`, `compareInbox`): All, Unread, Internal, External, Groups,
Pinned, Favourites, Muted, Archived. It is ordered newest first, with pinned chats on top.

### Showing or hiding the chips

The chips are **hidden by default** (Kunal 2026-12-18), for everyone, including people who never
chose. Turn them on with the filter button inside the chat search box (web and phone) or in
Settings → Chats ("Show filters above your chats"). The choice is `chatPrefs.showFilters` on the
person (`PUT /v1/me/chat-prefs`, absent = hidden), cached on each device and synced live through
`chat-prefs:changed`. The PUT sets only the fields it carries, so an older app that sends just
`keepArchived` can't reset it.

Search keeps working while the chips are hidden. If a filter is still on (picked before hiding,
or opened from a link such as `?filter=unread` on the phone), a small "Showing Unread ✕" pill
appears under the search box and the filter button gets a dot; ✕ goes back to All. Archived
stays reachable from the Archived row at the top of the list.

## Pinned chats

Pin up to 5 chats to the top of your list (web: the ⋯ on a row, "Pin to top"; phone: hold the
row). Pins are private to you and synced, and the latest pin shows first.

`POST /v1/conversations/my-pins` `{ conversationIds: string[], pinned: boolean }`
→ `{ conversations }`. The DTO carries `myPinnedAt`. Going over 5 returns 400
`VALIDATION_FAILED` with a message to unpin one first.

## Favourites

Star any chat from its menu (web: the ⋯ on a row or right-click; phone: hold the row or swipe it
right, or the chat's details screen). Favourites are private to you and synced to all your
devices.

`POST /v1/conversations/my-favourites` `{ conversationIds: string[] (1-100), favourite: boolean }`
→ `{ conversations }`. The DTO carries `myFavouriteAt`.

## Archived Chats

- **Archive** from a chat's menu, the chat header (web), the details screen (phone), by swiping
  a row left (phone) or by selecting several chats (**Select chats**, then Archive or Restore).
- Archiving is **private**: nobody else is told, and the chat keeps all its history and files.
  It is separate from "Archive for everyone" on channels, which makes a channel read-only.
- The **Archived** view lists them, with search over chat names (on the device) and message
  text (`GET /v1/conversations/my-archive/search?q=` on the server; the phone falls back to its
  own copy offline). Open a chat to read or reply; **Unarchive** puts it back.
- **Archive settings** (gear in the Archived view): **Keep chats archived** (default, like
  WhatsApp) or restore a chat when a new message arrives. Stored per person in
  `users.chatPrefs`, `GET/PUT /v1/me/chat-prefs`, live event `chat-prefs:changed`.
- My Personal Space cannot be archived.

`POST /v1/conversations/my-archive` `{ conversationIds, archived }` → `{ conversations }`. The DTO
carries `myArchivedAt`. Stored on the member row (`conversation_members.archivedAt`).

## My Personal Space

A private chat with yourself, named **My Personal Space** ("Private space for your messages,
files and reminders."), shown with your own photo and a **Personal Chat** label. Everyone gets
one, created on first list (`conversations.kind = 'personal'`, `dmKey = self:<userId>`, a single
member). It works like any chat: notes, photos, videos, documents and PDFs, voice notes, audio,
links, contacts and meeting details; forward any message into it (it is first in the forward
picker); pin, edit and delete; search; save for later.

- **Saved items** (web: the panel button in the header; phone: the albums button) lists what is in
  it by type (Photos, Videos, Documents, Links, Voice notes, Audio, Pinned, Reminders), by label,
  by text, newest or oldest first, plus upcoming reminders.
  `GET /v1/personal-space/items?filter=&q=&label=&order=&cursor=&limit=`.
- **Labels**: any message in your Personal Space can carry up to 5 labels (30 characters each),
  for example Important, To do, Ideas. `PUT /v1/messages/:id/labels` `{ labels }`; stored in
  `message.metadata.labels`.
- **Privacy**: no one else can read, search, join, be added to or forward from it. Every endpoint
  checks ownership and answers 404 to anyone else. Analytics and the AI assistant leave it out.

## Reminders

**Remind me** on any message you can read (any chat, not only your Personal Space): in 30
minutes, in 1 hour, this evening, tomorrow morning, next Monday, or a day and time you pick.
When it is due the server posts a reminder card in your Personal Space (with **Open message**
and **Snooze**) and sends a `reminder` notification (bell, push and sound, following your
notification settings). A reminder fires once even with several servers running.

- `POST /v1/reminders` `{ clientReminderId, messageId, remindAt, note? }` (idempotent on
  `clientReminderId`), `GET /v1/reminders?status=scheduled|fired|all&messageId=`,
  `PATCH /v1/reminders/:id` `{ remindAt }` (move or snooze), `DELETE /v1/reminders/:id`.
- At least 30 seconds and at most 2 years ahead; up to 500 at once per person.
- Live event `reminder:updated` to your devices.

## Sync and offline

| Action                         | Live event                          | Web offline   | Phone offline                    |
| ------------------------------ | ----------------------------------- | ------------- | -------------------------------- |
| Archive / restore, favourite   | `conversation:upsert` (own devices) | Queued        | Shown at once, batched on resume |
| Archive setting                | `chat-prefs:changed`                | Queued        | Queued (`chat.act`)              |
| Set / move / cancel a reminder | `reminder:updated`                  | Queued        | Queued (`chat.act`)              |
| Labels                         | `message:updated`                   | Queued        | Shown at once, queued            |
| Saved items, archived search   | —                                   | Needs network | Cached list / device search      |

A reminder set offline and cancelled before it was sent never reaches the server. Restoring on a
new message is done by the server, so every device sees it.

## Both accounts

Everything here works in the work account and in the personal (Network) account. The Network
gate allows `/v1/personal-space` and `/v1/reminders`, and archive search uses the
`/v1/conversations/my-archive/search` path so it is allowed there too.
