# File storage and Nextcloud

Chat files and recordings are stored behind one `FileStorage` interface. Since PR 101-storage-quotas
the default store is a **folder store on disk** (`fs:` keys), not the database: one folder per
workspace, then per person, then per type of file (see [storage-quotas.md](storage-quotas.md)).
Files already in MongoDB GridFS are moved into the folders by a background job and keep working
while they wait. `FILE_STORAGE=gridfs` keeps the old in-database store. An organization can also keep its files in its own Nextcloud, set up from
**Admin → Integrations → Files & storage → Nextcloud**. Nothing is configured through env.

## Settings

| Field             | Notes                                                                        |
| ----------------- | ---------------------------------------------------------------------------- |
| Nextcloud address | e.g. `https://cloud.example.com`                                             |
| User name         | The Nextcloud account that owns the files (a dedicated service user is best) |
| App password      | Settings → Security → Devices & sessions. Encrypted at rest, never returned  |
| Folder            | Default `SampConnect`; created if missing, one subfolder per tenant          |
| Mode              | `test` (default) or `live`                                                   |

**Test connection** writes a small file, reads it back, deletes it, and reports how many files
have been copied or stored so far.

Platform operators can set a platform-wide Nextcloud that every tenant without its own
settings inherits.

## Modes

Every upload is written to the folder store (or GridFS with `FILE_STORAGE=gridfs`) first, so size and checksum checks always run the same way.
Once a file is complete:

- **Off:** it stays in the folder store. Nextcloud is never called.
- **Test mode:** it stays in GridFS and is copied to Nextcloud in the background. Downloads are
  always served from GridFS, so a Nextcloud outage or a wrong password cannot break chat. Each
  copy's outcome (`copied` or `failed`, with the reason) is recorded on the attachment.
- **Live:** it is copied to Nextcloud, then removed from GridFS, and downloads stream from
  Nextcloud (including byte ranges for audio and video seeking). If Nextcloud cannot be
  reached, the file stays in GridFS, the upload still succeeds, and the failure is recorded.

Files remember where they live (`nc:` keys are in Nextcloud), so switching modes or turning the
integration off never strands an existing file. Files already in Nextcloud keep using the
saved credentials even after the integration is turned off.

## Layout in Nextcloud

```
<folder>/<tenantId>/<attachmentId>
```

File names are attachment ids. The original names, types, sizes, checksums and access rules stay
in Connect, and downloads always go through Connect's signed links.

## Uploads

Drag and drop, the preview tray, resumable uploads (pause/resume), the workspace's file sharing
rules and the security checks are in [file-sharing.md](file-sharing.md).

## Downloads

- File links are stable for 5 minutes at a time (`stableExpiry`), so the browser and phone caches
  keep photos across chat switches and refreshes instead of downloading them again.
- A chat asks for all its file links in one request: `POST /v1/attachments/urls`
  `{ attachmentIds }` → `{ items }` (files you can't read are left out). The web client batches
  requests made within ~12 ms (`attachmentUrl` in `lib/uploads.ts`).
- Download all: `POST /v1/attachments/bundle` `{ attachmentIds }` (up to 200) returns one signed
  link, `GET /v1/file-bundles/<tenant>?ids=…&exp&sig[&name]`, that streams a ZIP. Files are
  stored, not recompressed, so it starts at once; duplicate names become "name (2).ext".
  Shown under a message with several files and as "Download N as ZIP" on the Files screen.
- Web: file cards download in the app with a progress bar and the Downloads tray (percentage,
  speed, Cancel). Files over 300 MB go to the browser's downloader, which can pause and resume
  (the server supports byte ranges). Code: `apps/web/lib/downloads.ts`, `download-tray.tsx`.
- Phone: tapping a file downloads it with progress into the app cache, tap again to pause and
  again to resume; a saved file opens instantly, also offline, through the system sheet.
  Code: `apps/mobile/src/lib/fileDownloads.ts`.
- Photos in chat keep their shape with a shimmer while loading and fade in, so the chat doesn't
  jump.

## Planned

- Moving files that are already stored into Nextcloud (today only new files move).
- Sharing links and opening files inside Nextcloud.

## Files API

The Files screen became the **Vault** ([vault.md](vault.md)). `/v1/files` still serves the Files
tab of a conversation (web group details, phone conversation details).

`GET /v1/files?q=&kind=documents|images|media|other&in=&from=&recordings=true&before=&limit=` lists
files shared in conversations the caller can open (members, plus public channels in their
workspace), newest first, with a `nextBefore` cursor. Each item carries `kind`, the `messageId` it
was sent in and `storage` (`connect` or `nextcloud`). Unsent uploads, deleted files and recordings
(unless `recordings=true`) are left out. Downloads use the usual signed URL.

### Deleting files

`POST /v1/files/delete` with `{ attachmentIds, dryRun }` deletes files from the Files screen, for
everyone in the chat. It reuses Manage storage's erase (docs/storage-quotas.md): the bytes are
removed, the uploader's quota is freed (`storage:changed`), and the message shows "This file was
deleted" on every device through the usual `message:updated` sync. Answer:
`{ deleted, bytes, held, denied, dryRun }` (ids). Audit action `files.deleted`.

- Who: the same rule as deleting the message it came in. Your own files (`message.delete.own`),
  or anyone's in a chat you moderate (`message.delete.any`: group admins, channel moderators,
  workspace owner/admins who are in it). In a DM only the sender. Archived chats: nobody.
- Legal holds (docs/compliance.md): held files are never deleted; they come back in `held`.
- Each `GET /v1/files` item carries `canDelete` and `held`, so the screens only offer Delete
  where it will work and show a "Held" lock that explains why.
- Web: a Delete button on each file, **Select** for several (Select all, bulk Delete), and a
  confirmation that checks first (dry run), lists held/refused files and offers "Download a copy
  first". Phone: a Delete button per file, **Select** in the header (or long-press), the same
  confirmation. Both take deleted files off the list at once and refetch.

The web Files screen refetches when a message with files arrives on the device and on reconnect.
Offline it shows the last synced list merged with files in messages cached on the device.

The mobile app has the same screen (More, then Files; or a conversation's details for its files
only), with type filters, name search and image thumbnails. It refetches shortly after any
message changes on the phone (from any device) and on reconnect. Offline it lists the files in
messages saved on the phone, and files sent from the phone that are still waiting to upload show
at the top until they reach the server.
