# Super admins, admin delegation and workspace limits

A super workspace has exactly one **primary super admin** (the workspace owner, role `owner`).
The owner can make other members **super admins** with **full access** or **custom access**,
within the limits SampConnect's console set for that workspace.

## Console limits (SampConnect team)

Console → Organizations → a workspace → **Features & limits** → **Workspace limits**, or the
optional "Super admins" / "Admins" boxes in **New client**. Stored on `tenants.limits`
(`WorkspaceLimits` in `packages/contracts/src/workspace-admins.ts`); empty = no limit.

| Limit                 | Meaning                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `maxSuperAdmins`      | Includes the primary super admin. 5 = owner + 4.                                               |
| `maxAdmins`           | Members with role `admin` who are not super admins (moderation).                               |
| `maxMembers`          | Everyone except guests (invites and reactivation are refused past it).                         |
| `maxIntegrations`     | Integrations switched on at the same time.                                                     |
| `allowedIntegrations` | Integration ids this workspace may use (`null` = all); others show "Not in your plan".         |
| `allowDelegation`     | Off = only the owner has admin powers; every delegated power pauses at once.                   |
| `allowFullDelegation` | Off = only custom access can be given; full-access super admins pause (feature-allocation.md). |

API: `GET/PUT /v1/platform/orgs/:tenantId/limits` (`orgs.view` / `orgs.manage`), audited as
`platform.org_limits_changed` in the platform log and `tenant.limits_changed_by_platform` in the
workspace log. Limits are cached in Redis for 30 s and invalidated on save.

## Full and custom access

- **Full**: every owner-only power (`OWNER_ONLY_PERMISSIONS` = `DELEGABLE_PERMISSIONS`), now and later.
- **Custom**: a chosen subset, shown as groups (Members & invitations, Make other admins,
  Share features, Integrations, Workspace settings, Reports & audit) with presets (Member management, Integration
  management, Settings & reporting).
- Stored on the membership: `role: 'admin'` + `adminAccess { level, permissions, grantedBy, grantedAt }`.
- `SessionService` computes `ctx.delegated` on every request; `tenantCan()` lets a non-owner use
  an owner-only permission only when it is in `delegated`. Saved permission policies still cannot
  grant owner-only powers (unchanged from docs/navigation.md).

## Rules the server enforces

- Promoting needs `admins.delegate`; you can't promote yourself, the owner, guests or deactivated people.
- Nobody grants more than they have: custom ⊆ caller's powers; full only if the caller has full.
- A super admin can only change or remove super admins whose powers they cover.
- The limit is checked on every promotion: "Your workspace has used all N super admin places…".
- Demotion (`DELETE /v1/admin/super-admins/:userId`) or deactivation takes effect on the next
  request (member cache invalidated) and on every device (`tenant:updated` area `access`).
  Removed people lose their personal SampForce keys and group memberships.
- The primary super admin can't be demoted or deactivated. **Make primary**
  (`POST /v1/admin/super-admins/:userId/primary`, owner only, target must have full access)
  hands over ownership; the old owner stays a full super admin, so there is never zero owners.
- Every change is in the audit log: `admin.promoted`, `admin.access_changed`, `admin.demoted`,
  `admin.primary_transferred`.

## Where it shows

- `GET /v1/workspace/access` tells each app what the signed-in person may manage.
- Web: Workspace admin menus, admin tabs and integration screens follow those powers
  (`needs` in `modules.ts` / `admin-screen.tsx`). Admin → **Super admins** (meters, add, change,
  make primary, remove) and **Groups & teams**. Members tab shows Primary super admin / Super admin.
- Phone: More → Workspace admin, Admin → Super admins, Members → "Make super admin or change
  admin access". `OwnerOnly` takes `needs` and lets delegated super admins in.

Tests: `apps/api/test/workspace-admins.test.ts` (console limits and acceptance cases 1–7).
