# Account management (console and workspace)

Roles, user capacity and the archive are in [hierarchy.md](hierarchy.md).

One service (`apps/api/src/workspace-admins/account-management.service.ts`) handles every account
action from both the console and the workspace, so the rules match on both sides.

## What each action does

| Action                                          | Signs out everywhere | Can sign in              | Seat  | Role, groups, admin access | Data                                                            | Undo                       |
| ----------------------------------------------- | -------------------- | ------------------------ | ----- | -------------------------- | --------------------------------------------------------------- | -------------------------- |
| Sign out everywhere                             | yes                  | yes                      | kept  | kept                       | kept                                                            | n/a                        |
| Suspend                                         | yes                  | no (`account_suspended`) | kept  | kept                       | kept                                                            | Lift suspension            |
| Lock (optional auto-lift: 1 h / 1 day / 7 days) | yes                  | no (`account_locked`)    | kept  | kept                       | kept                                                            | Unlock, or the time passes |
| Deactivate                                      | yes                  | no                       | freed | kept                       | kept                                                            | Reactivate                 |
| Terminate (console only)                        | yes                  | no                       | freed | kept                       | kept                                                            | Reactivate (console only)  |
| Archive (the Delete button)                     | yes                  | no                       | freed | kept                       | kept                                                            | Restore                    |
| Delete permanently                              | yes                  | never                    | freed | gone                       | personal details erased; messages and audit show "Deleted user" | can't be undone            |

Permanent delete is only possible from the archive, needs the person's name typed to confirm, and is
refused while a legal hold covers the person. It also erases the Social identity that belongs to a
work account. A personal account someone linked to their work is theirs, so it stays and is unlinked.

## Delete anyone from the console

**Console → Users & identity** is one search over everyone: members, admins and Super Admins of every
organization, and personal accounts. Each row has **Delete**. An archived person has **Restore or
delete** instead (filter: Archived). Deleting needs a reason, always. `orgs.manage` archives and
restores; `orgs.delete` also erases. Console Admins themselves are removed under Console Admins.

- **Primary Super Admin**: Delete asks who takes over (`replacementId`) and hands the role over in the
  same step. With nobody left to take it, add someone or delete the organization.
- **Personal accounts** belong to no organization. While one is archived, its profile, posts and
  statuses are hidden (`network_profiles.accountOff`). This is separate from a moderator's suspension,
  which Restore doesn't lift. Deleting for good erases posts, comments, statuses, files never sent in a
  chat, connections, notes, games and settings (`network/social-accounts.service.ts`; add new personal
  tables to its list). A community they own goes to its most senior member, or closes when empty.
  Messages stay for the people who got them. The email can sign up again.

- **Connect side of a work account**: a work account that opened Connect has a second row, marked "Connect
  side of a work account" with the same name and email. It is not a duplicate. Deleting it closes
  Connect for that person and leaves their work account alone; the dialog says so first. They then see
  that it was switched off in the console and to ask SampConnect support, never "suspended".

**Someone can't open Connect.** The message names the cause, and Insights and Feed show it in place of
the Join button (`GET /v1/network/link`: `allowed: false` with the `reason`):

1. "deleted or switched off in the SampConnect console": Users & identity, state **Archived**, find
   their name, **Restore or delete**, then **Restore**.
2. "A SampConnect moderator suspended": Platform safety, **Network reports**, the Suspended list,
   **Restore**. The moderator's note is only shown there.

API: `GET /v1/platform/orgs/:tenantId/accounts/:userId` (account, who can take over, legal hold), then
the same `actions` and `DELETE` routes as for an organization. For a personal account, `:tenantId` is
the one in the search result.

## Delete chats (the account stays)

Kunal (2026-12-21): deleting someone's chats must never require removing their account.
**Manage → Delete chats** (web) / **Admin → Users → a person → Delete chats (keep account)**
(phone) lists the person's one-to-one chats in this workspace with message and file counts. Pick
some or **Select all**, add a reason, and confirm ("Delete 3 chats?"). The confirmation says how
many messages go, that the account is not deleted, deactivated or removed, and which chats a legal
hold covers.

- Each chat is deleted **for both people** (it leaves every device live, `conversation:revoked`).
  The person's account, role, groups, seat and sign-in don't change, and the two people can start
  a new chat straight away.
- **Restore** within 30 days from Administration → Deleted items (phone: Admin → Deleted items).
  After that the hourly sweep erases the messages and files. If the two people started a new chat
  in the meantime, restore is refused (409) so a pair never has two chats.
- **Legal holds**: a held chat can leave the app but is never erased while the hold is active
  (marked "Legal hold" in the list and the confirmation). Holds on a person also cover the chats
  deleted this way.
- Who: the owner or a Super Admin with full access (like Delete permanently); never on yourself
  or the owner. Groups and channels aren't here: they have Delete for everyone in their own info.
  The console has no chat access, so this is workspace-only.
- Audit: `member.chats_deleted` on the person plus `conversation.direct_chat_deleted` per chat
  (with the reason), both in the deletion history.
- API: `GET /v1/admin/people/:userId/chats`, `POST /v1/admin/people/:userId/chats/delete`
  `{ conversationIds, reason }` → `{ deleted, held, failed, restoreDays }`.

## Who may do what

## History and sync

Each action writes `member.<action>` (`member.deleted_permanently`, `member.created`; ownership moves are
`admin.primary_transferred`) to the workspace audit log with before/after `fields`. Console actions
also go to the console audit as `platform.member_<action>`. Sessions are cut at once over the live
connection. The workspace and console people screens refresh live (`tenant:updated` area `access`,
`platform:changed` area `orgs`).

## Screens

- Workspace: Settings → Workspace admin → **Users** → Role, Activity or **Manage**.
- Console: Organizations → a client → **Users** → **Manage**.
- Phone: Administration → **Users** → a person.
