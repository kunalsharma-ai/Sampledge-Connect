# Account management (console and Super Workspace)

One service (`apps/api/src/workspace-admins/account-management.service.ts`) handles every account
action from both the console and the workspace, so the rules match on both sides.

## What each action does

| Action                                          | Signs out everywhere | Can sign in              | Seat  | Role, groups, admin access                                            | Data                                                            | Undo                           |
| ----------------------------------------------- | -------------------- | ------------------------ | ----- | --------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------ |
| Sign out everywhere                             | yes                  | yes                      | kept  | kept                                                                  | kept                                                            | n/a                            |
| Suspend                                         | yes                  | no (`account_suspended`) | kept  | kept                                                                  | kept                                                            | Lift suspension                |
| Lock (optional auto-lift: 1 h / 1 day / 7 days) | yes                  | no (`account_locked`)    | kept  | kept                                                                  | kept                                                            | Unlock, or the time passes     |
| Deactivate                                      | yes                  | no                       | freed | kept                                                                  | kept                                                            | Reactivate                     |
| Remove from workspace                           | yes                  | no                       | freed | admin access, groups, feature rules and personal integrations removed | history kept                                                    | Reactivate (as a plain member) |
| Delete permanently                              | yes                  | never                    | freed | gone                                                                  | personal details erased; messages and audit show "Deleted user" | can't be undone                |

Permanent delete needs the person's name or email typed to confirm, and is refused while a legal hold
covers the person.

## Delete chats (the account stays)

Kunal (2026-12-21): deleting someone's chats must never require removing their account.
**Manage → Delete chats** (web) / **Admin → Members → a person → Delete chats (keep account)**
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
- Who: the owner or a super admin with full access (like Delete permanently); never on yourself
  or the owner. Groups and channels aren't here: they have Delete for everyone in their own info.
  The console has no chat access, so this is workspace-only.
- Audit: `member.chats_deleted` on the person plus `conversation.direct_chat_deleted` per chat
  (with the reason), both in the deletion history.
- API: `GET /v1/admin/people/:userId/chats`, `POST /v1/admin/people/:userId/chats/delete`
  `{ conversationIds, reason }` → `{ deleted, held, failed, restoreDays }`.

## Who may do what

- **Console** (`/v1/platform/orgs/:tenantId/accounts…`): `orgs.view` to list, `orgs.manage` to act and
  add people (temporary password shown once; they must change it at first sign-in), `orgs.delete` for
  permanent delete. `POST /v1/platform/orgs/:tenantId/owner` transfers ownership; the old owner stays a
  full super admin.
- **Workspace** (`/v1/admin/people…`): `members.manage`. Nobody acts on themselves or the owner, and
  a super admin can't act on someone with more powers. Permanent delete: owner or full super admin.
- **Last-owner protection**: the owner can be signed out, suspended or locked, but never deactivated,
  removed, deleted or demoted. Transfer ownership first. A workspace always has exactly one owner.
- Role changes respect the console's admin limit (`maxAdmins`).

## History and sync

Each action writes `member.<action>` (`member.deleted_permanently`, `member.created`; ownership moves are
`admin.primary_transferred`) to the workspace audit log with before/after `fields`. Console actions
also go to the console audit as `platform.member_<action>`. Sessions are cut at once over the live
connection. The workspace and console people screens refresh live (`tenant:updated` area `access`,
`platform:changed` area `orgs`).

## Screens

- Workspace: Settings → Workspace admin → Members → **Manage** (also holds Reset password and Reset
  2-step).
- Console: Organizations → a workspace → Owner & members → **Manage accounts** (Add person, Transfer
  ownership, Manage per person).

Phone: not yet; the phone admin screens keep their current deactivate/reactivate.
