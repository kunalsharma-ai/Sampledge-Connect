# Temporary messages (view once, limited, timed, expiring)

Snapchat-style limits on a single message: text, photos, videos, audio, voice notes, documents
and any other file. Works in one-to-one chats and groups, on web, the desktop app and the phone.
Different from per-chat **Disappearing messages** (docs/messaging.md), which time out every new
message in a chat; the two combine (a temporary message never outlives the chat's timer).

## Modes (sender picks one per message)

| Mode              | What recipients get                                                                     |
| ----------------- | --------------------------------------------------------------------------------------- |
| **View once**     | One opening, then it's gone.                                                            |
| **Limited views** | 2 to 10 openings (sender's choice).                                                     |
| **Timed view**    | Each opening lasts 3 to 60 seconds with a countdown ring (1 opening, more with replay). |
| **Expires after** | Opens as often as they like until the time (5 minutes to 30 days).                      |
| **Standard**      | An ordinary message (chat retention rules apply).                                       |

Sender switches: **Allow replay** (one extra opening), **Allow download**, **Allow forwarding**,
**Allow keeping** (a recipient can keep it in the chat: no more view limit for them, and it can be
saved/starred). Unopened view-limited content expires after 30 days unless the sender picks a
shorter time. The setting applies to the next message only, then the composer is back to standard.

Web/desktop: the flame button in the composer. Phone: **+ → Temporary message**. A pill above the
box shows the mode while it's on.

## What people see

- **Recipient**: a sealed bubble ("View once photo · 1 view left · 30d left"). Tapping opens the
  viewer (full-screen on the phone). Closing it, the countdown, or the server's session end closes it.
  Afterwards: "Opened · No views left", "Kept in chat" or "Expired".
- **Sender**: "Not opened yet", "Opened by Sara", "Kept by Leo", group counts, time left. The sender
  can open their own any time without using a view.
- When everyone used every view the content is erased (bubble: "Opened · Everyone has seen it");
  when time runs out: "Expired".

Apps say plainly that screenshots and screen recordings can't be blocked on every device.

## How it is enforced (server)

- `metadata.temporary` holds the limits and the per-person view counts (`TemporaryInfo` in
  `packages/contracts/src/temporary-messages.ts`). Every listing (sync, history, live events,
  bookmarks, webhooks) is **sealed** in `message.mapper.ts`: no text, no files.
- `POST /v1/messages/:id/view` counts a view under the chat lock and opens a viewing session
  (`viewSessions` on the message, never returned). Reopening during an open session is free (a
  reload doesn't spend a view). Answers `TemporaryView` with the text and file links.
- File links of temporary files carry the session id in the signature (`v=`) and work only while
  that session is open; ordinary attachment links, batch links, ZIPs, Files, Search and AI all
  refuse or skip temporary files (`attachments.temporary`). Download links exist only when allowed;
  temporary files are sent `Cache-Control: no-store`.
- `POST /v1/messages/:id/view/close` ends the session; `POST /v1/messages/:id/keep` keeps it.
- Forwarding, bookmarking and editing are refused server-side unless allowed (editing never).
- `metadata.expiresAt` + the existing 30-second sweeper: `TemporaryMessagesService.end` erases text
  and files and leaves the ended bubble. Expired or used up answers `410 GONE`.
- Temporary messages never show in search, Files, AI summaries or translations, and their
  notification and push previews never include the content ("Sent you a view once photo").

## Notifications

- Received: the normal message notification with a sealed preview.
- Opened / kept: the sender gets "Opened your view once photo" (in-app, live, push, Messages tone).
- Expired: the sender ("expired before everyone opened it") and recipients who never opened it.
  One notification per person per message, updated as it changes; clicking opens the chat at the message.

## Not covered

- Screenshot blocking (not possible everywhere; never promised).
- The compliance archive (docs/compliance.md) keeps what the law requires, like disappearing messages.
- Scheduled sends can't be temporary yet.
