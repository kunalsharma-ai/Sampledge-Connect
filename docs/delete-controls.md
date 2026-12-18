# Delete controls

Full delete control across SampConnect (Kunal's brief, 2026-12-18, section 6). This page lists what
can be deleted where, what each word means, who may do it, and how restore and legal holds work.

## The four words

Every screen uses them the same way (`DELETE_ACTION_WORDS` in `packages/contracts/src/delete-controls.ts`):

| Word                   | Meaning                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Archive**            | Hidden or read-only. Nothing is lost, and you can restore it.                                                    |
| **Remove**             | Taken off this list only (a person from a group, a call from your log). The item and other people's copies stay. |
| **Delete**             | Gone from the app. Where a restore period applies, it waits in a Deleted list first.                             |
| **Permanently delete** | Erased now, no restore. Legal holds still keep what they cover.                                                  |

Every confirmation names how many items and what kind first ("Delete 3 calls?", `deleteConfirmTitle`).
Web uses `components/workspace/delete-confirm.tsx`; the phone uses `components/DeleteConfirm.tsx`
(a Modal, because `Alert` does nothing on the phone's web build). Both export `useSelection` for
Select / Select all / bulk bars.

## What can be deleted

| What                              | Where (web / phone)                                         | Single                | Selected                | All                  | Restore                                                      |
| --------------------------------- | ----------------------------------------------------------- | --------------------- | ----------------------- | -------------------- | ------------------------------------------------------------ |
| Messages, for me or everyone      | chat (Select)                                               | yes                   | yes                     | –                    | Undo + Recently Deleted (docs/messaging.md)                  |
| Chats, for me                     | Chat management                                             | yes                   | **yes (new)**           | –                    | Recently Deleted                                             |
| Groups and channels, for everyone | Group/Channel info → Delete for everyone                    | **new**               | **new (restore/erase)** | –                    | **30 days** in Chat management → Deleted groups and channels |
| Notifications                     | Notifications → Select, row trash (web), long-press (phone) | **new**               | **new**                 | **new**              | none (permanent)                                             |
| Calls in your log                 | Calls → Select, call details                                | yes                   | **yes (new)**           | yes (Clear call log) | none                                                         |
| Recordings, transcripts, notes    | Calls → Recordings                                          | yes                   | –                       | –                    | docs/call-records.md                                         |
| Files and shared media            | Files, Manage storage                                       | yes                   | yes                     | –                    | none (docs/storage-quotas.md)                                |
| Channel/group members             | Group info → Members                                        | Remove                | –                       | –                    | add back                                                     |
| Members and admin accounts        | Settings → Members                                          | suspend/remove/delete | –                       | –                    | docs/account-management.md                                   |
| People groups                     | Settings → Groups                                           | yes                   | –                       | –                    | none                                                         |
| Broadcast templates, audiences    | Business → Broadcasts                                       | yes                   | –                       | –                    | none                                                         |

Stage 2 (planned): remove contacts (single, selected, duplicates) with restore, bulk delete of shared
media from group info, and one Deleted items page for admins.

## Groups and channels deleted for everyone

- `POST /v1/conversations/:id/delete-for-everyone` (`{ dryRun: true }` answers member, message and
  file counts for the confirmation). Groups, public and private channels only; DMs and Personal
  Space are delete-for-me only; game rooms, community announcement channels and project chats refuse
  with a reason.
- Who: the group/channel **owner**, or a workspace **owner/admin** who is in it. Workspace
  owners/admins can also delete any **public** channel. Permission `conversation.delete`
  (`conversationCan`), checked on the server.
- What happens: the member list moves to `deleted_conversations` (migration 115), memberships are
  removed and every member's devices get `conversation:revoked` (public channels: the whole workspace).
  The conversation keeps `deletedAt`, so `authorize` answers 404 and lists skip it. Its channel name is
  free again; a restore that would clash answers 409 ("rename it first").
- `GET /v1/conversations/deleted`: owners/admins see all; others the ones they deleted.
  `POST /v1/conversations/deleted/:id/restore` puts back every member who is still active
  (history intact). `POST /v1/conversations/deleted/purge { conversationIds }` erases now.
- An hourly sweep (`conversations.purgeDeleted`, index `purge_due`) erases those past `purgeAfter`.
  Erasing removes files through `StorageService.eraseFile` (quota freed), messages, hides/trash rows
  and the conversation. A legal hold covering the conversation keeps it (never erased while held).
- Audit log: `conversation.deleted_for_everyone`, `conversation.restored`, `conversation.purged`
  (`automatic: true` for the sweep), `conversation.chats_deleted_for_me`.

## Notifications

`POST /v1/notifications/delete` with `{ notificationIds }` (≤200) or `{ all: true }`. Only the caller's
own; another person's ids delete nothing. Devices drop them through `notification:deleted` and pick up
the unread count from `notification:read`. Web queues it while offline (`notif-read|delete|…`); the
phone deletes from SQLite at once and queues `{ notificationIds, deleted: true }` in
`notification_reads`.

## Several chats for me

`POST /v1/conversations/delete-for-me { conversationIds }` runs Delete chat for each and answers
`{ deleted, failed }` (for example a chat you aren't in).

## Tests

`apps/api/test/delete-controls.test.ts` (roles, cross-workspace isolation, restore, purge, sweep,
name clash, notifications), `apps/mobile/src/db/deleteNotifications.test.ts`.
