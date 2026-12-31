# Plans, features and limits (entitlements)

SampConnect's Console Admins decide what every plan includes, feature by feature: on, locked
(shown with an upgrade prompt) or off, how much of it people may use (per day, week, month or
a custom number of days), and which app icons and colour themes may be picked. Nothing about
plans is hardcoded in the apps: they read each person's entitlements from the server, and the
server refuses what a plan doesn't allow.

**Nothing changes until a Console Admin sets a rule.** With no plan, or a plan that doesn't
mention a feature, the feature is on and unlimited, exactly as before.

## Two kinds of plans

| Plan                                   | Assigned to                    | Applies to                          |
| -------------------------------------- | ------------------------------ | ----------------------------------- |
| **Enterprise** (`audience: workspace`) | A workspace (Console → org)    | Every member, automatically         |
| **Social** (`audience: personal`)      | One personal (Network) account | That person's personal account only |

A person with a work account and a personal account has two independent sets of
entitlements: the workspace plan never changes their personal experience, and the other way
round. Personal plans are never offered to workspaces (Billing, checkout and plan assignment
refuse them).

One plan per audience can be the **default**: everyone of that audience without a plan gets it.

## Where things are

- **Console → Features & modules → Feature management**: one screen for every feature, with its
  status, clients, plans, usage and last change, bulk changes and order. See
  [feature-control.md](feature-control.md).
- **Console → Features** (feature control centre): every feature by category, whether the
  server enforces it, how many plans include, lock or turn it off, how many people used it in
  the last 30 days, and its status: **Live**, **Beta** or **Off everywhere** (wins over every
  plan). **Add a feature** registers new capabilities (`custom.*`); they become plan options at
  once and apps read them from entitlements. Custom features can be deleted; built-in ones can
  only be switched off.
- **Console → Plans & billing → Plan studio**: plan cards (Enterprise / Social), then the
  chosen plan's features with Included / Locked / Off, limits and choices. **Compare plans**
  shows every plan side by side. Duplicate, delete (only when nobody is on it), default plan,
  card label and colour. Prices, seats and trials stay in **Prices, seats and trials**.
- **Plans & billing → Add-ons**: extras on top of a plan. An add-on unlocks features and adds
  to matching limits (same unit, period and scope), times its quantity.
- **Organization page → Features & limits**: the workspace's plan and add-ons, live usage
  against every limit, the owner's restrictions, and SampConnect's own override for this
  workspace only (grant a pilot, or take something away). The same exists per person
  (`/v1/platform/people/:tenantId/:userId/entitlements`).
- **Settings → Plan & usage** (web) and **Profile → Plan and usage** (phone): your plan, usage
  meters with what's left and when it resets, and what a higher plan unlocks.

## How a rule is worked out

For each feature, in order:

1. The plan's rule (absent: the feature's default, which is on and unlimited for everything
   except the Business features, which default off; see [business.md](business.md)).
2. Add-ons: unlock, add to matching limits, widen choice lists.
3. Console Admin overrides (workspace, then person): replace the rule.
4. The workspace's sharing (person, then groups, then role; most specific wins), clamped to
   steps 1-3 (docs/feature-allocation.md). Owners and full Super Admins get everything.
5. Off everywhere wins; a feature also follows the features it depends on.

**Looks are in every plan** (Kunal, 31 December 2026): the built-in features of the category
`personalisation` (app icons, themes, backgrounds, avatars, text designs) ignore the plan
(`inEveryPlan` in contracts). The emergency switch, a rollout, and rules the console or a workspace
sets for its own people still count.

Rules are cached for 30 seconds per person; every change bumps a version, so all API
instances recompute on the next request, and `entitlements:changed` tells every affected
device to refetch (full sync rule).

## Limits and usage

A limit is `{ amount, unit: uses|minutes, period: day|week|month|custom, days, scope:
member|workspace }`. Several limits can apply at once (for example 20 a day and 200 a month);
all must have room. `member` gives each person their own allowance, `workspace` is one shared
pool for the whole workspace.

- Windows are in UTC: days start at midnight, weeks on Monday, months on the 1st; custom
  windows are consecutive blocks of N days.
- Uses are counted after the action succeeds (`usage_counters`, kept 400 days after their
  window). A daily per-person counter is always kept for adoption reports.
- Call minutes come from the calls themselves (calls the person started, or anyone in the
  workspace for a shared pool; live calls count up to now). A new call is refused once the
  minutes are used up; a call already running is not cut off.
- At 80% and at 100% the person's devices (or the whole workspace, for a shared pool) get
  `entitlements:changed` with reason `usage`, so meters and warnings update live.

## What the server enforces

Only actions that create or use something are gated; reading is never refused, so nobody loses
what they already have. The route table is `ROUTE_RULES` in
`apps/api/src/entitlements/entitlements.interceptor.ts`. Highlights:

| Feature                                                    | Gated action                                                                                                                                                              |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `calls.voice` / `calls.video`                              | Starting a one-to-one call (by `media`)                                                                                                                                   |
| `calls.group_voice` / `calls.group_video`                  | Starting a call in a conversation of three or more                                                                                                                        |
| `calls.*` (everything else)                                | See [feature-control.md](feature-control.md) → Calling permissions                                                                                                        |
| `calls.recording`, `calls.captions`                        | Starting a recording, live captions                                                                                                                                       |
| `vault.hub`, `vault.collect`, `vault.sharing`              | Changing the Vault, listing chat files in it, sending from it (docs/vault.md)                                                                                             |
| `messaging.*`                                              | Sending, groups, polls, scheduled, reactions, export…                                                                                                                     |
| `social.*`                                                 | Posts, comments, reactions, reposts, status, requests…                                                                                                                    |
| `ai.*`                                                     | Assistant, summaries, replies, translate, transcripts                                                                                                                     |
| `personalisation.app_icons`                                | Picking an app icon (choice: icon group)                                                                                                                                  |
| `personalisation.app_themes`                               | Picking an app colour theme (choice: palette)                                                                                                                             |
| `storage.uploads`                                          | Starting an upload                                                                                                                                                        |
| `creative.studio`, `creative.fonts`, `creative.animations` | Posting a Studio status design (choices: fonts, animations); see docs/text-studio.md                                                                                      |
| `avatar.studio`, `avatar.stickers`, `avatar.animated`      | Making an avatar; avatar stickers and reactions in chats, comments and status replies (choice: avatar packs); animation (app). See docs/avatar-studio.md → Admin controls |

Voice notes, screen share, read receipts, presence, forwarding, editing, call history and call
notifications are now refused by the server too. The few features still marked **In app** are hidden or
locked by the apps from `GET /v1/me/entitlements`; **Catalogue** features are listed for plans
and reports and wired when they ship.

A refusal is `403 FORBIDDEN` with `details: PlanBlockDetails` (`reason: 'plan'`, the feature,
`kind: locked|limit`, the limit and who can upgrade). The web shows the upgrade prompt for any
such error; the phone shows an alert that opens Plan & usage.

## Console layout

The console (`/console`, docs/console-admin.md) is grouped into Kunal's sections A–H, with the
earlier product-area groups merged into **Features & modules**; every earlier tab is still
there, inside its section. Each section has its own colour and 3D icon tile.

| Section                 | Holds                                                                         |
| ----------------------- | ----------------------------------------------------------------------------- |
| Overview                | Command centre (real counts only), people and growth, charts                  |
| Organizations           | Client workspaces (New client), Who creates workspaces                        |
| Users & access          | Users & identity, Console Admins, Permissions                                 |
| Subscriptions & billing | Plans & billing (studio, add-ons, prices, payments), Features                 |
| Features & modules      | Social, chat/calls/alerts, professional, workspace, AI, looks features        |
| Platform configuration  | Integrations, Content rules, storage and uploads                              |
| Security & compliance   | Audit log, Activity, Moderation (legal hold and compliance screens join here) |
| System management       | System health: database, cache and live updates, migrations, requests         |
| Support & notifications | Help requests from workspaces                                                 |

The feature sections are the feature catalogue filtered to those categories (rollout, plans,
adoption), so a feature is managed in one place whichever section you open it from.

## Archiving custom features

Custom features are never deleted in one step. Archive (`DELETE /v1/platform/features/:key`) turns
the feature off everywhere but keeps every plan rule, so Restore
(`POST /v1/platform/features/:key/restore`) brings it back exactly as it was. Only an archived
feature can be deleted for good (`DELETE …?permanent=true`). Each step is audited
(`platform.plan_feature_archived` / `_restored` / `_removed`). Built-in features can be switched off
everywhere but not archived.

## Workspace owners: Administration → Plan & features

Owners (and admins with workspace management) see their plan, live usage against every limit,
and **Who can use what**: share features with Admins, Members, Guests, a group or one person.
The most specific rule wins (person, groups, role), never beyond what SampConnect allocated.
See [feature-allocation.md](feature-allocation.md).

## Dashboard and Users & identity

- **Console → Overview** now opens with _People on SampConnect_: work vs personal accounts,
  active today / 7 / 30 days (people with a device seen), new people per day for 30 days,
  how people sign in (password, company SSO, each social provider), people per plan (default
  plans count everyone not on another), the most used features, and the largest workspaces
  with their owner. The older platform figures and health stay below it.
- **Console → Users & identity**: everyone, work and personal, searchable by name, email
  or phone and filterable by account type, sign-in method, activity and role. Each row shows
  the workspace (owner marked with a crown), every way the person can sign in (password,
  company SSO, linked social accounts from `social_identities`), last sign-in and how, last
  seen, live devices and plan.
- **Organization page → Owner & members**: the same list for one workspace, owner card first.
- Opening a person shows sign-in methods, password _status_ (set or not, when changed, must
  change), linked social accounts, profile, recent sign-ins and failures with IP, devices,
  their audit trail, the linked work or personal account, and Features & limits. Opening it is
  written to the Console Admin audit log (Support) and to the organization's own audit log.
- Passwords, hashes, MFA secrets and tokens are never read out: the queries project only the
  fields shown. Needs the `support.view` platform permission (dashboard: `overview.view`).

## API

| Route                                                        | Who                |
| ------------------------------------------------------------ | ------------------ |
| `GET /v1/me/entitlements`                                    | Everyone           |
| `GET /v1/admin/entitlements`                                 | Workspace owner    |
| `PUT /v1/admin/entitlements/roles/:role` · `members/:id`     | Workspace owner    |
| `GET/POST /v1/platform/features`, `PUT/DELETE …/:key`        | Billing permission |
| `GET /v1/platform/plans`                                     | Billing permission |
| `PUT /v1/platform/plans/:id/entitlements`                    | Billing permission |
| `POST /v1/platform/plans/:id/duplicate`, `DELETE …/:id`      | Billing permission |
| `GET/POST /v1/platform/addons`, `PUT/DELETE …/:id`           | Billing permission |
| `GET/PUT /v1/platform/orgs/:tenantId/entitlements`           | View / billing     |
| `PUT /v1/platform/orgs/:tenantId/addons`                     | Billing permission |
| `GET/PUT /v1/platform/people/:tenantId/:userId/entitlements` | View / billing     |
| `PUT /v1/platform/people/:userId/plan`                       | Billing (personal) |
| `GET /v1/platform/dashboard`                                 | Overview           |
| `GET /v1/platform/people` (q, space, method, activity, role) | Support view       |
| `GET /v1/platform/people/:tenantId/:userId`                  | Support view       |

Every change is in the Console Admin audit log (Billing area); workspace overrides are also
written to the organization's own audit log.

## Not yet

- Online payment for personal plans and add-ons (assign them in the console for now; workspace
  plans pay through Stripe as before).
- Storage in GB as a limit (the plan's existing storage and recording-hour limits still show
  in Billing).
