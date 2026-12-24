# Integrations hub and per-person access

Workspace admin → **Integrations** is a hub of cards (logo, status, who can use it, last sync,
Manage). Statuses: Connected, Pending, Needs attention, Available, Off, Not in your plan.
Each integration opens with tabs: Overview, Connect (guided steps), People access, Group access,
Synchronization, Permissions (features), Activity log.

## Four separate things

1. **Workspace connection**: the settings an admin saves once (integration settings store,
   encrypted, docs/integrations.md). Nothing in env.
2. **Who may use it** (`integration_access`, one rule per integration): `everyone` (members, not
   guests), `selected` (people and/or groups) or `admins` (owner, Super Admins, admins), plus an
   on/off switch and features switched off for everyone. **Blocked people**
   (`excludedUserIds`, People access → Block) never get it, whatever their groups or the mode
   say, so a person's own restriction can't be bypassed by group or workspace access. The
   primary Super Admin can't be blocked, and nobody blocks themselves. No rule = everyone, every feature (how it
   worked before).
3. **Each person's own connection**: a personal SampForce key or their own calendar link. Never
   shared and never used for anyone else.
4. **Feature permissions**: e.g. SampForce `meetings` and `availability`; calendars `busy`.

The single check is `IntegrationAccessService.canUse(tenantId, userId, integrationId, feature?)`
(Redis 30 s, invalidated on save and on group changes). It is used by the SampForce API (personal
keys are refused for people without access), outbound SampForce sync (organizers without
`meetings` are skipped), free/busy (people without `availability` are left out) and calendar
links (adding is refused; existing links pause and their busy blocks are removed).

## Plans and console health

- Integrations are features too: `integrations.sampforce` and `integrations.calendars` sit in the
  feature catalogue, so a plan, add-on or console override can include or leave them out. When a
  workspace's plan leaves one out, its card shows Locked, saving access is refused (403 reason
  `plan`) and `IntegrationAccessService.canUse()` says no for everyone, owner included.
- Console → Platform configuration → Workspace integrations (`GET /v1/platform/integration-health`,
  needs `orgs.view`) lists every client workspace's integrations: status, who may use them, last
  sync and the last error, with "Only problems" and search.

## Off by default (SampForce)

Kunal, 2026-12-18: SampForce must not be visible to anyone unless they were given it. Integrations
listed in `INTEGRATIONS_OFF_BY_DEFAULT` (contracts, today only `sampforce.calendar`) work like this:

| Control                                   | Who                                             | Where                                                                              | Effect                                                                                                                                               |
| ----------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visibility + activation for the workspace | SampConnect console                             | Organization → Workspace limits → integration chips (`limits.grantedIntegrations`) | Not granted = the card is missing from Integrations and the hub, `/v1/admin/calendar/*` answers 403, SampForce keys stop working, nothing is synced. |
| Switch on/off for the whole workspace     | Owner / Super Admins with `integrations.manage` | Integrations → SampForce → People access (rule `enabled`)                          | Off = nobody uses it; the connection stays saved.                                                                                                    |
| Authorization (who)                       | Owner / Super Admins / delegated admins         | People access: selected people, groups, administrators or everyone                 | No saved rule = **nobody** (other integrations: everyone).                                                                                           |
| Sync                                      | Same                                            | Permissions tab: Meeting sync / Free and busy                                      | Feature off = no sync for anyone.                                                                                                                    |
| Personal account                          | Person with access                              | Settings → My integrations (personal key)                                          | Only reaches their own calendar.                                                                                                                     |
| Own sync                                  | Person with access                              | Calendar header chip → Send my meetings to SampForce                               | Their own on/off.                                                                                                                                    |
| Revoke                                    | Console or admin                                | Untick the chip / remove the person                                                | Server refuses at once; personal keys are revoked; `calendar:changed {area:'sync'}` removes the chip and panel live.                                 |

Every check is on the server (`IntegrationAccessService.canUse`, `workspaceAllowed`,
`SampforceSyncService.mine/setMine/syncNow/authenticate`); the screens only follow. Console changes
are in platform audit (`platform.org_limits_changed` with field diffs), workspace changes in the
integration Activity tab (`integration.access_changed`, `integration.access_revoked`), syncs in the
SampForce sync log.

Migration `115-sampforce-off-by-default` keeps existing SampForce workspaces working: it writes the
console grant for them, and where no access rule was saved it gives SampForce only to the owner and
people who already had their own key.

## Groups

Admin → Groups & teams (`/v1/admin/groups`, needs `members.manage` or `integrations.manage`).
Integration rules can name groups; removing someone from the last group that gave them SampForce
turns their personal keys off.

## SampForce connect flow

The hub card and detail header show SampForce's official animated logo, and the wizard opens
with a SampConnect ⇄ SampForce banner ([app-logos.md](app-logos.md)).

1. Create the connection key: SampConnect checks its own public address first. A localhost or
   unreachable address shows what to fix (`PUBLIC_WEB_URL` / `PUBLIC_API_URL`) instead of a key
   SampForce can't use.
2. Paste address and key into SampForce; "check again" turns green when SampForce calls in.
3. Paste SampForce's webhook address and secret (a single paste of both is split automatically).
4. Save and test: errors are in plain words (address not found, refused, certificate, secret
   mismatch, timeout).
5. Choose who uses it.

## My integrations (every member)

Settings → **My integrations** (web) and More → **My integrations** (phone), from
`GET /v1/me/integrations`: what the admin gave you and your own connection. People with SampForce
access create their own key (`POST /v1/me/integrations/sampforce/keys`, max 3) that only reaches
their own calendar, and can turn it off.

Audit: `integration.access_changed`, `integration.personal_connected`,
`integration.personal_disconnected`, `integration.access_revoked`, `integration.key_created`,
`group.created/updated/deleted`. Live sync: `tenant:updated` areas `access` and `integrations`.
