# Internal roles are private

Who is a Super Admin, an admin or an owner decides what somebody may do
([hierarchy.md](hierarchy.md)). It is never part of how other people see them, and the server
enforces that: a hidden badge would still be in the answer a browser receives.

## What members get

- **Directory, profile card and search** (`GET /v1/users`, `/v1/users/:id`, `/v1/search`): `role`
  is `member`, or `guest` for an outside account, unless it is the reader's own or the reader
  manages people (`shownRole`). `superAdmin` is only sent to those who manage people.
- **Groups**: `adminIds` and `ownerId` only go to the group's own admins. **Channels and
  communities**: the same for who runs them. Everybody always gets their own role (`myRole`),
  because the app needs it to know what to offer.
- **Titles, headlines, names and positions** can't be such a designation. `withoutInternalRole`
  (`packages/contracts/src/internal-roles.ts`) runs in every schema that saves one: "Super Admin",
  "Admin", a bare "Manager" or "Executive", and the workspace names partner apps send as a title
  ("Manager Workspace · Sales" becomes "Sales"). A profession stays: "Sales manager" is a job.

Migration 191 cleaned what was stored and kept the old text in `internalRoleText`, which nothing
sends out. It changes no role and no permission.

## Where roles do show

Users, Access and the Console, for those who manage people. A person sees their own.

`apps/api/test/role-privacy.test.ts` reads the raw answers of the member-facing addresses and fails
on any role in them. A new address that returns people belongs in its list.
