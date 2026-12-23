# Vault

One place for a person's own documents and every file from their chats, on web and phone. It
replaced the Files screen. Vault is its own section (Work menu); it is never part of Connect.

## What is in it

- **My uploads**: files put straight into the Vault. They are normal attachments with scope
  `vault:<userId>`, count towards storage, and nobody else can open them, admins included.
- **Received / Sent**: files from the person's chats, listed live from `attachments`. Nothing is
  copied, so they use no extra space and disappear if the message or chat access goes.
- What a person does to a file (folder, star, tags, end date, last opened, Trash) is kept in
  `vault_marks`, one row per person and file. It never changes the file for anyone else.
- Folders are in `vault_folders`. Copying a file makes a `copyOf` (free, like forwarding).

Each account has its own Vault. With both signed in, Work | Personal in the header switches
account; the server never reads across them.

## Deleting

- **Move to Trash** hides a file or folder and can always be undone. Trash is not emptied by itself.
- **Delete for good** (only from Trash, always with a count and size first) erases the person's
  own uploads. A chat file only leaves the Vault; it stays in the chat. Legal holds are kept.
- **Full storage never deletes anything.** New uploads are refused, the person is notified at
  80 %, 95 % and 100 %, and the Vault offers Back up and Free up space
  ([storage-quotas.md](storage-quotas.md)).

## Backup

`POST /v1/vault/backup` returns signed ZIP links with the Vault's folders inside, split into parts
when large. The backup date is only saved once a ZIP has been downloaded. Reminders: never,
weekly, monthly (default) or every 3 months.

## API

All under `/v1/vault`, for the signed-in person only.

| Route                                                       | What it does                                       |
| ----------------------------------------------------------- | -------------------------------------------------- |
| `GET /`                                                     | Counts, folders, ending soon, backup state         |
| `GET /files`                                                | List: view, folder, type, sender, tag, dates, `q`  |
| `GET /duplicates`                                           | The person's own uploads with the same content     |
| `POST /uploads`, `POST /uploads/:id/complete`               | Upload (bytes go to `PUT /v1/uploads/:id/content`) |
| `POST /files/move\|copy\|favourite\|trash\|restore\|delete` | Bulk actions                                       |
| `GET/PATCH /files/:id`, `POST /files/:id/opened`            | Details, rename, tags, end date                    |
| `POST /files/:id/share`                                     | A copy to send in a chat the person belongs to     |
| `/folders…`                                                 | Create, rename, move, copy, Trash, restore         |
| `PUT /backup`, `POST /backup`                               | Reminder choice, ZIP links                         |

Live sync: `vault:changed` goes to the person's own devices.

Notifications (`storage_alert`, `vault_backup`, `vault_expiry`) open the Vault. End dates remind a
week before and on the day; the file is never removed.

## Console

`vault.hub` (add and change), `vault.collect` (list chat files) and `vault.sharing` (send to a
chat) are feature switches checked on the server. With Vault off, people can still open, restore,
delete and back up what they have.

## Phone

`src/app/vault.tsx`, `src/state/useVault.ts`. The last lists open offline; changes need a
connection. `/files?conversationId=` still lists one chat's files; `/files` alone opens the Vault.

## Not yet

- Share links outside SampConnect (password, end date, view only).
- Version history, comments, approvals, comparison, text search inside scans, changing the owner.
- Uploading while offline.
