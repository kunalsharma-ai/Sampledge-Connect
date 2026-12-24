# Feature management (the console controls every feature)

Console → **Features & modules → Feature management** is one list of every feature in
SampConnect. It works on the same engine as plans and limits ([entitlements.md](entitlements.md)),
so web, phone, desktop and every workspace, existing or new, follow it at once. It manages what
the product offers. It never opens anyone's messages, notes, files or calls.

## The dashboard

Each row shows the feature, its module, its status, how many clients and plans have a rule for
it, how much it was used in the last 30 days, and when it last changed and by whom. Search, sort
and filter by module, status or plan. Select several to change them together.

| The brief says              | Here                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| Enable, disable             | Status Live, Beta or **Off everywhere**; or on/off for chosen plans or clients                            |
| Lock, unlock                | **Locked**: still visible, and using it explains how to get it                                            |
| Hide, show                  | **Hidden**: the apps leave its buttons out. The rule itself stays, so switch it off to stop its use       |
| Rename, edit                | Name and description, shown everywhere the apps name the feature                                          |
| Reorder                     | Arrows inside a module; plan editors and lists follow                                                     |
| Mandatory, optional         | **Mandatory**: a workspace can't take it away from its people (the console still can)                     |
| Limits, access, permissions | Rules per plan, client, role, group and person: uses or minutes per day, week, month or N days            |
| Subscription availability   | Which plans include it, straight from the feature                                                         |
| Add, remove                 | **Add a feature** (`custom.*`), archive, restore, delete for good. Built-in ones are switched off instead |

Open a feature for **Settings**, **Clients**, **Plans** and **History** (each change with who,
when, before and after). Seeing needs `overview.view`; changing needs `billing.manage`. Every
change is in the console's audit log.

## Emergency switch

Turns a feature off for everyone at once, with a reason. The rollout and every rule for plans and
clients are kept and come back when it is switched on again. See
[console-control.md](console-control.md#apps).

## Calling permissions

Voice and video are on for everyone until a rule says otherwise. Each of these can be set for
everyone, a plan, a client, a role, a group or one person:

| Feature                                                                                        | What the server does when it is off                                                                                |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `calls.voice`, `calls.video`                                                                   | Starting is refused. Someone without either isn't rung and can't join; with voice only, they join without a camera |
| `calls.group_voice`, `calls.group_video`                                                       | The same for calls in a chat of more than two, or with more than two people in the call                            |
| `calls.screen_share`                                                                           | The media token carries no screen source                                                                           |
| `calls.recording`, `calls.transcription`                                                       | Starting is refused; a transcript alone needs only `calls.transcription`                                           |
| `calls.history`                                                                                | The call log is refused                                                                                            |
| `calls.notifications`                                                                          | No call or missed call push. The ring inside an open app stays                                                     |
| `calls.add_people`, `calls.notes`, `calls.captions`, `calls.voicemail`, `calls.voice_effects`… | Their actions are refused, or their buttons are left out                                                           |

`CallJoin.can` (`voice`, `video`, `screenShare`) tells the apps what to show inside a call. Guests
have no plan of their own: they get what the person who started the call has.

Examples (each is just a rule on the client): voice and video for client A; `calls.video` and
`calls.group_video` off for B; everything for C; `calls.recording` off for D.

Limits to know:

- A change applies when someone next starts, joins or switches a call. A call already running is
  not cut.
- Jitsi calls hide the camera and share buttons and mark the token, but a Jitsi server doesn't
  check each kind of media itself. LiveKit calls do.

## New sections

Vault (`vault.*`), My Calendar (`calendar.*`), Knowledge Hub (`knowledge.*`) and the games are in
the catalogue. A screen plugs in by: adding its feature keys in `entitlements.ts`, its section in
`sections.ts` (drop `planned`), its routes in `ROUTE_RULES`, and reading
`useFeatureShown(key)` (`apps/web/lib/features.tsx`, `apps/mobile/src/lib/features.ts`).

## API

| Route                                          | Does                                           |
| ---------------------------------------------- | ---------------------------------------------- |
| `GET /v1/platform/feature-control`             | The dashboard                                  |
| `GET /v1/platform/feature-control/:key`        | One feature: clients, plans, history           |
| `POST /v1/platform/feature-control/bulk`       | Change several, for everyone, plans or clients |
| `PUT /v1/platform/feature-control/order`       | Order inside a module                          |
| `GET/PUT /v1/platform/orgs/:tenantId/sections` | One client's own menu                          |

Changes are kept in the `feature_changes` collection (migration 140). Tests:
`apps/api/test/feature-control.test.ts`, `apps/api/src/entitlements/resolve.test.ts`.
