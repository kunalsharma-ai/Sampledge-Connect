# Hierarchy, users and archive

One set of rules for every organization, on web, phone and every connected application.

```
Console Admin (SampConnect team)
  └─ Super Admin (one of them is the primary Super Admin)
      └─ Admin
          └─ Member
```

Rules live in `packages/contracts/src/workspace-admins.ts` and `account-management.ts`; the server
checks every action and the apps only follow it.

## Who does what

| Role                | Can                                                                                                                                                                                                                                                                                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Console Admin       | Creates an organization and its primary Super Admin; sets the subscription, the **total number of users** and the capabilities; suspends, terminates, archives and restores. Can also add people, change any role or team and take permissions away, and the client can't undo it ([console-control.md](console-control.md)). Never sets numbers per role. |
| Super Admin         | Everything in the organization: adds people, gives and takes any role, teams, features, settings, reports. No limit per role.                                                                                                                                                                                                                              |
| primary Super Admin | A Super Admin who can't be demoted, deactivated, archived or deleted until they hand it over (Users → Manage → Make primary). For recovery, the console can name a new one, with a reason.                                                                                                                                                                 |
| Admin               | Only the powers a Super Admin switched on, for everyone or for chosen teams. By default can't create admins. With **Create other admins** they can give roles, never more than they have; only somebody with every power can create or change a Super Admin.                                                                                               |
| Member              | Uses what they were given. No admin powers.                                                                                                                                                                                                                                                                                                                |

An admin of chosen teams manages only people in those teams who have no more powers than they do, and has no organization-wide
power over people. A person they add joins one of their teams.

**Outside guest** is not a role: it marks an outside account (such as a partner app's support
contact) that only sees chats it was added to. New ones can't be made in the Users screen. Job
titles sent by partner applications (HR, Manager, Executive) are labels, never powers.
Other people never see a role ([role-privacy.md](role-privacy.md)).

## How it is stored

`memberships.role` is `owner` for the primary Super Admin; `admin` with
`adminAccess.level: 'full'` for a Super Admin; `admin` with `level: 'custom'` (`permissions`,
optional `groupIds`) or no `adminAccess` for an admin; `member`; `guest`. `orgRoleOf()` is the only
place that turns this into a role. Don't read `role` directly for a label.

A role change clears the session cache and is sent to every device, so it applies on the next request.

## Counting users

One number, `tenants.limits.userCapacity`, in any mix of roles. Empty = what the plan includes
(its seats), or no limit.

| State                                        | Takes a place |
| -------------------------------------------- | :-----------: |
| Active (also while suspended or locked)      |      yes      |
| Invited (added, never signed in)             |      yes      |
| Inactive (deactivated), archived, or deleted |      no       |
| Outside guest                                |      no       |

Adding, reactivating and restoring are checked one at a time per organization (`withUserSlot`), so
two people adding at once can't pass the limit. Lowering the number below the people there removes
nobody; it only stops new ones. The Business seat limit (`maxBusinessSeats`) stays, because it is
part of that application's subscription.

## Delete means archive

**A client (console):** Delete moves it to the archive (`tenants.archive` = when, who, why).
Everyone is signed out, nobody can sign in, and accounts, records, files, subscription and history
stay. **Restore** brings it back as it was. Both are in the audit logs. A client that pays online
must cancel that subscription first, so nobody is charged for a closed account.

**Permanent deletion** is separate: only from the archive, with the `orgs.delete` console
permission, the organization's address typed and the Console Admin's own password. It is erased after
30 days and can be cancelled until then.

**A user:** Delete moves them to Archived with role, teams and history kept, and frees the place.
Permanent deletion is only possible from there, by a Super Admin, with the name typed.

## API

| Route                                                                     | Use                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------ |
| `GET /v1/admin/people`                                                    | The user directory, capacity and what you may do |
| `POST /v1/admin/people/:id/actions`                                       | `set_role`, `archive`, `reactivate`, ...         |
| `GET /v1/admin/people/:id/activity`                                       | A person's history                               |
| `GET/PUT /v1/admin/role-permissions`                                      | What admins and members may do (Super Admins)    |
| `GET/PUT /v1/platform/orgs/:id/limits`                                    | Total users and integrations (console)           |
| `POST /v1/platform/orgs/:id/archive`, `/restore`; `POST/DELETE /deletion` | Archive, restore, permanent deletion             |

## Migration 151 and going back

Migration `151-universal-hierarchy` runs by itself when the new API starts. It deletes no account,
role or record:

- the old member limit becomes the total number of users; an organization already above it keeps everyone and only can't add more;
- limits per role and the console's delegation switches go, so Super Admins the console had paused
  are active again;
- role rules the console kept move into each organization;
- clients that were waiting to be erased go to the archive instead;
- each changed value is first copied to the `hierarchy_backup` collection.

Take a normal database backup before updating. To go back:

1. Stop the API.
2. `docker compose run --rm api node dist/database/hierarchy-rollback-cli.js --yes`
3. Start the previous version.

People, chats and files added since are kept. Clients archived since then stay closed (suspended),
and admins of chosen teams become plain admins, because the old version would give them power over
everyone.

Tests: `apps/api/test/hierarchy.test.ts` (every role in two organizations, isolation, capacity,
archive, migration and going back), `packages/contracts/src/hierarchy.test.ts`.
