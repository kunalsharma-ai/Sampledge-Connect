# Storage quotas and Manage storage

Every workspace has a storage capacity, set by SampConnect in the console. The owner shares it
out to members. Every person can see what uses their space, download it and free it up, the way
WhatsApp and Teams do. Personal (Network) accounts get their own size.

## Where files live

Files are **not** stored inside MongoDB. The API writes them to a folder store on disk
(`FILE_STORAGE=disk`, the default; `FILES_DIR`, default `/data/files` in production, which is the
`files-data` Docker volume):

```
/data/files/<workspace id>/<person id>/<Photos|Videos|Audio|Voice notes|Documents|Recordings|Status|Posts|Other>/<YYYY-MM>/<file id>
/data/files/<workspace id>/Booking files/<file id>
```

MongoDB keeps only the file's details (name, size, type, who sent it, which chat). Writes go to a
`.part` file and are renamed when complete, so a crash never leaves half a file in place. Byte
ranges are served for audio and video seeking. Back up the `files-data` volume together with the
database.

- Files that are already in GridFS keep working. A background job (every 10 minutes, under a
  Redis lock so only one API instance runs it) moves them into the folders, 200 at a time.
- Nextcloud (docs/storage.md) still works on top: in live mode files are copied there.
- Deleting a workspace in the console removes its whole folder.
- `FILE_STORAGE=gridfs` keeps the old in-database store (not recommended).
- **The files folder must be a mounted volume in production.** If `FILES_DIR` sits inside the
  container, every file uploaded since the last update disappears when the container is
  recreated (old Feed photos and videos turn into "can't be shown" tiles). The API logs an
  ERROR at start-up when it detects this, and pauses moving files out of GridFS so their only
  safe copy isn't lost. A file whose bytes are missing answers 404 (with a warning in the log
  naming the file) instead of a broken download.

## Who sets what

| Who                                        | Where                                                        | What                                                                            |
| ------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| SampConnect team                           | Console → Organizations → a workspace                        | **Storage capacity** for that workspace, or "use default"                       |
| SampConnect team                           | Console → Organizations → Storage defaults                   | Default capacity for new workspaces (1 GB) and the personal-account size (1 GB) |
| Owner / Super Admins with `storage.manage` | Administration → Storage                                     | **Everyone's share**, one person's own share, Share equally, auto-delete        |
| Everyone                                   | Settings → Manage storage (web), Me → Manage storage (phone) | Own usage, download, delete                                                     |

`storage.manage` is owner-only and can be delegated to a Super Admin (docs/workspace-admins.md).
The owner can never give out more than the capacity: the server answers 409 "That gives out
more than…".

## How the limit works

- Only original files count. Forwarding a file makes a free copy (`copyOf`), like WhatsApp.
- Usage counters live in `storage_usage` per person (migration `101-storage-quotas`) and are
  recounted every 10 minutes, so they cannot drift.
- An upload that is still in progress reserves its size, so two big uploads at once cannot both
  slip under the limit.
- Every upload (chat, status, posts, profile pictures, recordings, booking files) is checked on
  the server. When it does not fit, the answer is **413** with
  `details: { reason: 'storage', scope: 'me' | 'workspace' | 'personal', limitBytes, usedBytes, neededBytes }`.
  The web shows a "Storage is full" dialog with a **Manage storage** button; the phone shows the
  same message.
- At 80 % the meter turns amber, at 95 % red.
- **Full storage never deletes anything** (Kunal, 2026-12-23): only new uploads are refused. The
  person gets a notification at 80 %, 95 % and 100 % (kind `storage_alert`, once per level) and
  the Vault shows a notice with Back up and Free up space ([vault.md](vault.md)). The owner's
  optional auto-delete below is separate, off by default, and never takes files uploaded to a Vault.
- Live updates: `storage:changed` (to the person) and the `storage` area (admins, console) keep
  every open screen and device current.

## Manage storage

`GET /v1/storage/me` returns your quota, usage by type of file, by chat and the workspace bar.

- `GET /v1/storage/me/files?kind=&conversationId=&sort=largest|oldest|newest&minBytes=&olderThanDays=&offset=&limit=`:
  your files, biggest first by default.
- `POST /v1/storage/me/clear` with a selection (`attachmentIds`, or `conversationId`, `kinds`,
  `olderThanDays`, `minBytes`). `dryRun: true` returns what would go and how much space it frees;
  the screens always show that first and ask "Delete N files, free X?". Files under a legal hold
  are skipped and counted (`held`). Deleted files show as "This file was deleted" in chat.
- `POST /v1/storage/me/export`: a ZIP of the selection, or of a whole chat (`chatId`) with
  `chat.txt` first and the media in type folders. Returns a short-lived link
  (`GET /v1/storage-exports/:token`). Same rules as the chat export: you must be able to open the
  chat.

Download first, then delete: both screens offer "Download first" in the delete confirmation.

## Auto-delete (retention)

Off by default. The owner can turn on "Delete files older than N days" (at least 7), optionally
only for some types of file. It runs in the same 10-minute job. Files under a legal hold
(docs/compliance.md) are never deleted, and the admin screen says when a hold is active.

## Personal accounts

Personal (Network) accounts have no workspace pool. Each person gets the console's
**personal size** (default 1 GB). Manage storage works the same.

## Code

- Contracts: `packages/contracts/src/storage.ts`.
- API: `apps/api/src/storage/` (quota service, Manage storage, jobs, controllers),
  `apps/api/src/attachments/disk-storage.ts`, migration `101-storage-quotas`.
- Web: `components/workspace/storage-screen.tsx`, `storage-admin.tsx`,
  `components/platform/storage-console.tsx`, `lib/storage.ts`.
- Phone: `src/app/manage-storage.tsx`, `src/app/admin/storage.tsx`.
- Tests: `apps/api/test/storage-quotas.test.ts`.
