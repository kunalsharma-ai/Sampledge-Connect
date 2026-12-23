# Read and unread

WhatsApp / Instagram / Teams-style control over what you have read, on web and phone, in work
and network chats. Built on top of the receipts, ticks, Seen by and chat-level "Mark as unread"
that already existed (docs/messaging.md, docs/groups.md, docs/presence.md).

## Two separate things

|                       | What it is                                                           | Who sees it                                      | Where it lives                                                                                          |
| --------------------- | -------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| **Read receipt**      | `readUpTo` / `deliveredUpTo` watermarks, only move forward           | Others (unless you turned **Read receipts** off) | `message_receipts`, `receipt:updated`                                                                   |
| **Your unread marks** | `markedUnreadAt` (whole chat) and `unreadFrom` (from one message on) | Only you, on all your devices                    | `conversation_members`, `PUT /v1/conversations/:id/my-view`, `conversation:upsert` to your devices only |

Rule: marking something unread never touches `message_receipts` and sends nothing to anyone
else, so a sender never sees a read message "become unread". Tested in
`apps/api/test/read-unread.test.ts`.

## How "unread" is worked out

`personalReadCursor(readUpTo, unreadFrom)` = the lower of your receipt and `unreadFrom - 1`.
Messages from others with a higher `serverSequence` (not deleted) are unread
(`isUnreadMessage`). The same rule feeds the list counts (web `useUnreadCounts`, phone SQL in
`listConversations`), the Unread / Read chips and the badge. A chat marked unread with nothing
new counts as one in the web badge.

## What you can do

- **Message menu** (web "More", phone long-press sheet): **Mark as unread** on a read message
  from someone else (unread from that message on); **Mark as read** on one you marked
  (`unreadFromAfterRead` moves the start to the next message from others, or clears it).
  Your own, system and unsent messages offer neither (`messageReadAction`).
- **Chat list**: row menu (right-click / ⋯ / long-press) Mark as read / unread; bulk select
  with a Read/Unread button; touch swipe right for Read/Unread (web on tablets and phones, and
  the phone app where right swipe shows Read + Favourite), swipe left to archive.
- **Filters**: All, Unread, **Read**, **Personal** (one-to-one chats), Groups, … Archived
  (`inInboxFilter`). The chips stay hidden until you turn them on.
- **Opening a chat** clears both of your marks (`{ markedUnread: false }` clears `unreadFrom`
  too) on every device. Marking while you are in the chat keeps the mark until you open it again.

## The unread line

"N unread messages" sits above the first unread message from someone else (`unreadDivider`).
Its position is taken once when the chat opens, before reading moves your receipt on, so it
stays while you read; Mark as unread on a message moves it there. Web scrolls to the line on
open (`apps/web/lib/unread.ts`, `Timeline` prop `unread`); phone draws it in the inverted list.

## States of your own messages

A change while you watch (sent → delivered → read) pops in softly, on web and phone. It stays still
with reduced motion.

Sending (clock) → Sent (one tick, the server has it) → Delivered (two ticks, a device of theirs
acked `delivered`) → Read (blue ticks, they read it and receipts are on). Groups: Message info
shows Read by / Delivered to / Waiting with times. Nothing shows as delivered or read before the
matching ack arrives. Settings → Privacy → **Read receipts** turns yours off (you then don't see
others' either, as on WhatsApp).
