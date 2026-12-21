# Drag-and-drop file sharing

People share documents, photos, videos, audio and archives in any chat (one-to-one, group,
channel, Personal Space, either side of the app) by dragging them in from the computer, picking
them, or pasting them. Everything goes through the existing chat upload pipeline
(`POST /v1/uploads` → bytes → `complete` → `attachmentIds` on the message), so files are tied
to the conversation, checked against storage quotas (docs/storage-quotas.md) and downloaded
through signed links (docs/storage.md).

## Web and desktop app

- **Drop anywhere on the open chat.** The whole chat column is the drop area
  (`components/workspace/chat-drop.tsx`, `useChatDrop`). While files are dragged over it an
  overlay says "Drop N files here to share", who they go to, the size limit, and which dragged
  kinds the workspace refuses. In a read-only chat or offline it says why files can't be shared.
  Only drags that carry files react, so selecting text, scrolling and every other gesture in the
  chat are untouched. A file dropped elsewhere in the app no longer makes the browser open it.
- **Drop onto a chat in the list** to open that chat with the files ready to send.
- **Drag a file out of a message (or the chat's Files tab) onto another chat in the list** to
  share it there. It becomes a copy that shares the original's bytes, like a forward
  (`POST /v1/attachments/:id/share { conversationId }`); it does not use storage again. Chats
  with forwarding turned off refuse it.
- **Preview tray** (`components/workspace/draft-tray.tsx`): each file shows a type icon (PDF red,
  Word blue, Excel/CSV green, PowerPoint orange…) or a photo/video thumbnail, name, size,
  progress with speed for big files, and Pause / Resume / Retry / Remove. Files the rules refuse
  stay in the tray with the reason and are left out when sending. The message box is the
  caption; Send (or Enter) sends once uploads finish ("send when ready").
- **No duplicates.** The same file (name and size) dropped or picked again is not added twice;
  the tray says so. Up to 10 files per message; extra files are named in a note.
- **Uploads never block the chat.** Three files upload at a time, the rest wait in line;
  progress updates at most ~8 times a second; pieces are read straight from disk.

## Resumable uploads (pause, resume, lost connections)

`lib/uploads.ts` `startUpload()` sends a file in 8 MB pieces:

- `PUT /v1/uploads/:id/content` with `Content-Range: bytes <start>-<end>/<total>`. Pieces arrive
  in order; a piece the server already has is acknowledged without writing; a gap answers 409
  with `{ received }`. The pieces go to a spool file (`FILES_DIR/.upload-spool/<tenant>/`); the
  last one moves the whole file into storage with the usual size/checksum checks.
- `GET /v1/uploads/:id` → `{ received, sizeBytes, status }`, so Retry and Resume carry on from
  the last piece.
- A resumable upload stays open for 24 hours after its last piece. Leftover spool files are
  removed by the storage jobs.
- Offline, an upload waits for the connection and carries on; server errors and dropped
  connections are retried with back-off.
- A plain `PUT` without `Content-Range` still works (phone app, older clients).

## Workspace rules (Settings → Storage → File sharing rules)

Stored on the tenant (`fileSharing`, `FileSharingPolicySchema` in contracts), read with
`GET /v1/file-sharing`, changed with `PUT /v1/file-sharing` by people with `storage.manage`
(the owner, or a super admin given storage). Changes emit `tenant:updated` area `files`, so every
open app picks them up. Audit: `files.rules_updated`.

- **Largest file**: 1 to 2000 MB (default 100 MB).
- **Kinds of files**: Documents, Images, Videos, Audio, Archives, Other, each on or off
  (`fileGroupOf` decides by extension, then type). Recorded clips only have to fit the size.
- **Extra blocked extensions** on top of the built-in list (programs and scripts: exe, msi, bat,
  cmd, scr, ps1, vbs, js, jar, sh, app, dmg, apk…), which is always refused.
- The server refuses a file before a byte is sent (`fileRejectReason`, the same words on web,
  phone and server); `details.reason` is `file-rules`.

## Security checks

Run when an upload completes, before the file is stored for good (`FileSharingService.scan`):

- **Built-in, always on:** a compiled program (Windows, Linux, macOS, Java) is refused whatever
  its name, and so is a script (`#!`) named like a document, picture, video, song or archive.
  Formats are not otherwise second-guessed (phones often save a PNG as .jpg). Downloads are
  always served with `nosniff` and a sandbox CSP, so a file can't run inside the app.
- **ClamAV (optional, self-hosted):** turn on "Scan files with ClamAV", give the clamd address
  and port (default 3310) and press Test connection (`POST /v1/file-sharing/scanner/test`,
  clamd `PING`). Files are streamed to clamd `INSTREAM`. When the scanner can't be reached the
  file is shared after the built-in checks, unless "Refuse files when the scanner can't be
  reached" is on. Mind clamd's `StreamMaxLength` (25 MB by default) if you allow bigger files.
- A refused file is deleted, the upload answers 400 with `details.reason: 'scan'`, and
  `files.blocked` is written to the audit log.

## Shared files in each chat

- Every chat: the **Files** tab under the chat header (web), or **Details → Media, links and
  files** on the phone (one place per chat, docs/messaging.md → Chat tabs).
- Search by name, filter Documents / Images / Audio & video / Other, download one, or **Select**
  several (or all) and download them as one ZIP. Online it reads the whole history
  (`GET /v1/files?in=<conversation>`); offline the files saved on the device.
- Access follows the chat: only people who can open the conversation see or download its files.

## Phone app

The phone keeps its attachment menu (Photos, Camera, **Documents and files**, recordings) with
the system pickers, which accept several files at once. Before a file is queued it is checked
against the same workspace rules (size, kinds, blocked extensions) and the same file picked
twice is added once; refused files are listed with the reason. The menu shows the workspace's
size limit. Files from other apps arrive through the system pickers. The phone uploads through
the offline outbox (sent when the connection is back). Per-chat files: the conversation's
details → Files (search and type filters), as before.

Not yet on the phone: in-app pause/resume of a single upload and resumable pieces (the outbox
retries the whole file), and iPad/Android split-screen drag and drop into a chat.
