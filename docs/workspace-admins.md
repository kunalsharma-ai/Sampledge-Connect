# Admin powers

Who has which role, user capacity and the archive: [hierarchy.md](hierarchy.md). This page is about
the powers of an **admin**.

- A super admin gives an admin any of the groups in `ADMIN_PERMISSION_GROUPS` (or single powers in
  them) with presets for common cases. Stored on the membership as
  `adminAccess { level: 'custom', permissions, groupIds, grantedBy, grantedAt }`.
- `SessionService` computes `ctx.delegated` on every request; `tenantCan()` lets a non-owner use an
  owner-only permission only when it is in there. Role rules can't grant those powers.
- With `groupIds`, powers over people are in `ctx.teams` instead and only `mayManagePeople()` reads
  them, so every organization-wide check refuses. `admins.delegate` can't be limited to teams.
- Nobody grants, changes or takes away more than they hold, and nobody changes themselves.
- `POST /v1/admin/super-admins/:userId/primary` (primary super admin only) hands over the
  organization; the old one stays a super admin.
- Audit: `admin.promoted`, `admin.access_changed`, `admin.demoted`, `admin.primary_transferred`,
  each with the role before and after.
- `GET /v1/workspace/access` tells each app the role, powers and teams of the signed-in person.
  Web menus use `needs` in `modules.ts` / `admin-screen.tsx`; the phone uses `OwnerOnly`.

Tests: `apps/api/test/workspace-admins.test.ts`, `apps/api/test/hierarchy.test.ts`.
