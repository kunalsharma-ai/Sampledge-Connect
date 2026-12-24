# Feature allocation: Console → Super Workspace → Admins → Members / Guests

Every feature SampConnect has flows down one chain, and each level can only pass on what it
received. The server is the single source of truth: every check runs in the API, the apps only
follow what it says, and every change reaches every device at once (`entitlements:changed`).

```
Console (SampConnect team)
  └─ allocates features, limits, admin places to each Super Workspace
      Super Workspace (primary Super Admin = owner)
        ├─ Super Admins with full access: get the whole allocation and every owner power
        ├─ Super Admins with custom access: chosen owner powers
        └─ shares features with roles (Admins, Members, Guests), groups and people
```

## 1. What the console allocates (Console → Organizations → a workspace → Features & limits)

- **Feature allocation board**: every feature with its status for this workspace (**Enabled**,
  **Restricted** = enabled with usage limits, **Locked** = shown with an upgrade prompt but not
  usable, **Disabled** = hidden), its limits and use, how the workspace shares it, when it last
  changed and by whom, and quick **Enable / Lock / Disable** controls. Filters: Available,
  Enabled, Restricted, Locked, Disabled, Set for this workspace.
- Below it, the full rule editor for limits (per day/week/month/custom, per person or shared
  pool) and choice lists, and add-ons. Saving replaces the plan's rule for that feature for this
  workspace only (`PUT /v1/platform/orgs/:tenantId/entitlements`).
- **Workspace limits** (docs/workspace-admins.md): Super Admin places (the owner counts as
  one), admins, members, integrations, and two switches:
  - _Owner can make other super admins_ (`allowDelegation`).
  - _Super admins can get full access_ (`allowFullDelegation`, new). Off: the owner can only give
    custom access; Super Admins who had full access pause (no admin powers, and they follow the
    workspace's sharing like any admin) until it is on again. Promoting someone to full access
    is refused with a plain reason.
- **Allocation history**: every change below, newest first, with the value before and after.

Rules for features are worked out as in docs/entitlements.md (plan → add-ons → console
override). The result for the workspace's owner is the **allocation**: the ceiling for
everyone in the workspace.

## 2. How the Super Workspace shares it (Settings → Plan & features → Who can use what)

The owner, and anyone with the `tenant.manage` power, sets rules for:

| Who        | Meaning                                          |
| ---------- | ------------------------------------------------ |
| A role     | Admins, Members or Guests                        |
| A group    | Groups & teams (Administration → Groups & teams) |
| One person | Wins over their groups and role                  |

Each feature is **As above** (no rule), **Allowed** (optionally with the person's or group's
own extra limits) or **Off**. The most specific rule wins: person, then groups (several groups
give the most generous), then role. The result is always clamped to the allocation:

- A feature the console locked or disabled shows _Locked by SampConnect_ / _Not allocated_ and
  can't be allowed; the API refuses such a save (`403`, `details.reason: 'allocation'`), and the
  engine would clamp it anyway.
- The allocation's limits always stay on top of anything set in the workspace.
- When the console takes a feature away, everyone who had it through a role, group or person
  rule loses it on their next request; their devices refetch at once.
- The owner, and Super Admins with full access (while the console allows it), always get the
  whole allocation.

Only actions that create or use something are refused by the server (`ROUTE_RULES` in
`entitlements.interceptor.ts`); old URLs and cached screens can't get round it.

### Downward only: admins share what they have

Besides the owner, anyone with workspace settings (`tenant.manage`) or the new **Share features**
power (`features.share`, a custom-access group the owner can give to any Super Admin without
billing or branding) can edit the sharing. The server enforces, for every save:

- **Only what you have.** Someone who doesn't get the whole allocation (custom Super Admins) can
  share only features they have themselves; anything else is refused (`403`,
  `details.reason: 'not_yours'`). Turning features off is always allowed. The screen shows those
  rows as _You don’t have this_ (`yours` in `GET /v1/admin/entitlements`).
- **Never yourself.** Nobody changes their own person rule (`reason: 'self'`); their own access
  comes from above them. They are also left out of the "One person" list.
- **Never above you.** Nobody changes the person rule of an admin who holds powers they don't
  hold (full Super Admins, the owner): `reason: 'hierarchy'`.
- Group and role rules are capped the same way, so a group they are in can't be used to give
  themselves more.

## Sections and menus (Console → Features & modules → Sections & menus)

The console renames, reorders and hides the app's menu sections for every workspace, on web
and phone (`GET/PUT /v1/platform/sections`, view: `overview.view`, change: `billing.manage`;
stored in the global `section_layout` collection, audited as `platform.sections_changed` with
before/after). Each side's first section (Messages, MySpace) can be renamed and moved but not
hidden.

The Business side is listed too, with its own six sections; Business Inbox can't be hidden. People
who may arrange their own menu sort on top of this order (docs/navigation.md → Your menu order).

Each section also follows the features it is for (`NAV_SECTIONS` in contracts `sections.ts`,
checked by `sectionState()`): when the plan, the console or the workspace's sharing turns all of
them off for a person the section leaves their menu; when they are locked it shows a lock. The
console's names, order and hidden sections reach apps in `GET /v1/me/entitlements` →
`sections`, so every device updates at once on `entitlements:changed`. The API still refuses
the features' actions whatever a menu shows.

Web: `applySections()` in `components/workspace/modules.ts`, console screen
`components/plans/sections-editor.tsx`. Phone: the Me tab's section tiles.

**One client's own menu:** Console → Organizations → a client → Features → Sections & menus
(`GET/PUT /v1/platform/orgs/:tenantId/sections`). A client's name, place or hidden mark wins over
the one set for everyone, section by section; clearing it goes back to everyone's. Audited as
`platform.client_sections_changed`. A section marked `planned` is listed
with a "Coming" badge until its screens ship.

MySpace follows the same section rules: quick buttons and widgets for a hidden section are left
out, and locked ones show the lock.

**On the phone:** Settings → Administration → Share features is the same sharing editor (roles,
groups, one person; As above / Allowed / Off) with the same server checks.

## 3. History and audit

Each change is one entry in the workspace's own tamper-evident audit log, so the console and
the workspace read the same record:

| Action                                  | Written when                                        |
| --------------------------------------- | --------------------------------------------------- |
| `features.allocated_by_sampconnect`     | The console changes a workspace's or person's rules |
| `features.shared_in_workspace`          | The workspace changes a role, group or person rule  |
| `tenant.limits_changed_by_platform`     | The console changes workspace limits (`fields`)     |
| `admin.promoted` / `access_changed`     | A Super Admin is added or their access changes      |
| `admin.demoted` / `primary_transferred` |                                                     |

Each carries who did it, who or what it applied to, every feature or field with its value before
and after, the note, time and IP. The console's own platform log also records every console
change. `GET /v1/platform/orgs/:tenantId/allocation-history` (console, `orgs.view`) and
`GET /v1/admin/entitlements/history` (`tenant.manage` or `audit.read`), paged with `?before=`.

## API

| Route                                                | Who                                   |
| ---------------------------------------------------- | ------------------------------------- |
| `GET /v1/admin/entitlements`                         | `tenant.manage` (edit) / `audit.read` |
| `PUT /v1/admin/entitlements/roles/:role`             | `tenant.manage`                       |
| `PUT /v1/admin/entitlements/groups/:groupId`         | `tenant.manage`                       |
| `PUT /v1/admin/entitlements/members/:userId`         | `tenant.manage`                       |
| `GET /v1/admin/entitlements/history`                 | `tenant.manage` / `audit.read`        |
| `GET /v1/platform/orgs/:tenantId/allocation-history` | Console `orgs.view`                   |

Deleting a group deletes its sharing rules. Changing a group's members, a Super Admin's access
or the console's switches recomputes everyone's features at once.

Tests: `apps/api/test/feature-allocation.test.ts` (Console Admin, owner, full and custom super
admins, group member, member, guest), `apps/api/src/entitlements/resolve.test.ts`.

## Next stage

User management from both levels (suspend, lock, deactivate, remove, permanent delete with
confirmation, revoke sessions, ownership transfer from the console, last-owner protection).

See also [account-management.md](account-management.md) for suspend, lock, deactivate, remove, delete and ownership transfer.
