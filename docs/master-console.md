# Connection to the Master Samp Console

The Master Samp Console manages all Samp applications from one place. SampConnect answers it under
`/api/v1/master/v1`. This is an addition beside the SampConnect Console ([console-admin.md](console-admin.md)),
whose screens, routes, accounts and sign-in are unchanged, like the sign-in of people to other applications.

- **Off by default.** Until `MASTER_CONSOLE_KEYS` is set, every route answers 404.
- **Reads and changes, each approved apart.** A Master Owner ticks what the connection may see, and
  separately what it may change. Without an approval the route answers 403.
- **Signed.** Every request is signed by the Master Console for one route and one minute, and accepted
  once. SampConnect holds only the public key, which is not secret. Console and workspace sign-ins do
  not work here, and a signed request works nowhere else.

## Switch it on

1. In the Master Console, register an application with the key `sampconnect`, the environment this
   server runs in (`NODE_ENV`) and the API address `https://<your SampConnect address>/api/v1`.
2. Copy the line for `MASTER_CONSOLE_KEYS` from its Connection page into `environment/api.env` and
   restart the `api` service.
3. In the Master Console, test the connection, approve what it may read, and switch it on.

To replace the key, put both keys in the setting, separated by a comma, and remove the old one
afterwards. To switch the connection off from this side, empty the setting and restart. If the setting
has a mistake, SampConnect starts normally, the connection stays off, and the API log says why.
It keeps working during maintenance, so maintenance can be ended from there too.

## What it can do

The same as in the Console, under the same headings. Each row is approved in parts: see, and change.

| Part                      | See                                                                            | Change                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Organizations             | List, archive, company, contacts, subscription, invoices, people               | New client, invitation again, details, suspend, reactivate, lockdown, terminate, archive, restore |
| Subscriptions             | When plans end                                                                 | Plan, extend, renew, trial, suspend, resume, end, unlock, message                                 |
| Users                     | List, devices, history                                                         | Add, edit, suspend, lock, deactivate, terminate, reactivate, sign out, two-step off, new password |
| Console Admins            | List, with email and status                                                    | Add, role, remove (never the last one)                                                            |
| Plans                     | Plans, prices, add-ons                                                         | New, edit, duplicate, delete (not when in use)                                                    |
| Features                  | State, and rules per plan and client                                           | For everyone, one plan or one client; emergency off and on                                        |
| Support requests          | What was written, and the answers                                              | Reply, note, status, priority                                                                     |
| Website requests          | Who wrote, and what                                                            |                                                                                                   |
| Audit log, activity       | Both                                                                           |                                                                                                   |
| Settings                  | Announcements, maintenance, sign-up, plan expiry, passwords, copying, activity | The same                                                                                          |
| Safety                    | Cases, appeals, accounts, violations, words, exceptions, rules                 | Decide cases and appeals; warn, restrict, suspend, block, give back; words, phrases and rules     |
| Dangerous files and links | Records and rules                                                              | Release, confirm, scan again; rules, blocked and trusted websites                                 |
| Network                   | Reports, suspensions, unusual activity, rules                                  | Decide reports, suspend, restore, pause requests, rules                                           |
| Content                   | Live, calendar, streak requests, rewards, achievement reports, rules, ideas    | Stop a broadcast, decide events and requests, points, every rule, publish ideas                   |
| Storage                   | Limit per organization                                                         | Own limit, no limit, the default                                                                  |
| Connected apps            | Apps, connections, integrations of organizations                               | Add, edit and remove an app                                                                       |
| Health, versions          | Alerts, saved versions of the settings                                         | Take an alert; save and delete a version                                                          |
| Free trials               | What a trial includes                                                          | Days, plan, features, places, storage                                                             |

"Users" in the counts are the people in organizations, as on the Overview. The Users list also has
personal SampConnect Network accounts, so its total can be higher.

Left to SampConnect's own Console: keys and secrets, links and temporary passwords to pass on by hand,
deletes that ask for a password, and a look inside a client's workspace. Also the text, files and full
addresses kept as evidence, legal requests and holds, comparing and restoring setting versions, drafts,
menus and app layouts, the website, the creative library, learning, and role permissions. None of these
ever reaches the Master Console.

## Changes

`commands.ts` and `section-commands.ts` list every change. Each one calls the service behind the same button of the Console, so the
same checks answer and nothing is decided twice.

- **Preview.** SampConnect has no database transactions to undo. So a preview runs the same service with a
  database it can only read, and stops at the first write (`acting-as.ts`). Nothing is saved, sent or told.
- **Once.** The Master Console's id of a change is written to `master_commands` before the change starts.
  The same id gets the first answer. If the server stops in the middle, the change stays "not confirmed"
  and is never made a second time; a person then looks at the record.
- **No overwriting.** A change carries the version that was previewed. If the record changed since, it is refused.
- **Who did it.** The Console's audit log says "Master Console: <name>". What a client reads still comes
  from "The SampConnect team".

## One sign-in

"Open SampConnect console" in the Master Console opens `/console` already signed in.

1. A Master Owner links a Master admin to one Console Admin of the list. SampConnect makes no account and no role.
2. `POST /v1/master/v1/launch` makes a random code. Redis keeps only its hash, for 60 seconds.
3. The page `/console/open` takes the code from behind `#`, removes it from the address bar and swaps it
   once, at `POST /v1/console/open`, for that account's own session with its own role. It ends after 24 hours.

A switched-off account is refused at both steps, and every bad code gets the same answer. Both steps are in
the audit log. Two-step verification was done in the Master Console, so it isn't asked for again. Signing
in at `/console` directly is unchanged.

## Email

The Master Console shows and saves the same record as Console → Email ([email.md](email.md)), through the
same service. The password is never sent back, and has to be typed again when the server, port, encryption
or username changes. The invitation is the one SampConnect already sends to a new client's first Super
Admin. The new switch for it is on until someone switches it off, and nobody who is a client already gets it.
Companies that sign up by themselves choose a password there, so they get no invitation.

## Free trials

A visitor of the Sampledge website asks for a trial and confirms the address there. The Master Console then
asks SampConnect to start it. Public sign-up stays as it is, open or closed.

- **What it includes** is chosen in the Master Console and kept here in `master_settings`: days, plan, user
  places, storage, and the features in which a trial differs from its plan. Only features the server itself
  enforces are shown. A change reaches trials that start later; a running one is changed on its own page.
- **Starting one** uses the same "New client" as the Console, with a trial end date. What differs from the
  plan becomes the client's own rules, and the invitation is sent last. When the trial ends, the plan expiry
  rules apply ([plan-expiry.md](plan-expiry.md)).
- **Answers of the website's form** that SampConnect has a place for are kept with the client: website,
  industry, company size and job title.
- **Once.** The request's id is kept in `master_trials`. The same id always gets the first answer. An email
  address that has any account gets nothing new, and nothing is sent to it.
- **All or nothing.** If a step fails, everything of the new organization is removed again. If the server
  stopped in the middle, the next request with that id, after two minutes, clears it and starts again.
- **Not without email.** No trial starts while email is not set up, the invitation is switched off, or the
  chosen plan is gone.

## Sign-in providers (OIDC)

The Master Console shows and saves the same record as Console → Social sign-in
([social-login.md](social-login.md)). How people sign in and sign up there is unchanged. When the list of
buttons is read from the OIDC server it can't be edited in the Master Console. A new issuer or client ID
needs the secret again, and on a live server the issuer must be a public https address.

## One Sampledge account

While an organization is suspended, locked or closed, the web app shows why instead of the workspace, and
looks again every minute. It keeps the session and unsent work on the device, so people go on without signing
in once it is active again. (A suspended Sampledge account removes them: [sampledge-account.md](sampledge-account.md).)

`identity/find` lists a person's accounts here and `identity/state` suspends or reactivates them. Started
trials with an `identity` are linked and need no password. See [sampledge-account.md](sampledge-account.md).

## Plans

`GET` and `POST /plan-catalogue` read and change the plans, features and prices that SampConnect itself
enforces and charges, with the same services as the Console's own plan screens. Both websites show them:
the Sampledge website through the Master Console, and SampConnect's `/pricing` through
`GET /v1/public/plans`, within a minute. No price is written in the website; when the plans can't be read,
it says so and offers contact.

- A plan has one currency, with a price by the month, by the year, or both. Stripe charges exactly these.
  A new price counts for clients who take the plan later; features and user places count for everybody on it.
- A plan without a price, or with a text such as "On request", can't be bought alone. It is never free by accident.
- Features: those the server really refuses, except hidden ones and those switched off for everyone. Looks
  belong to every plan. A feature that needs another one goes off and comes back with it.
- Limit: users. Storage and recording hours of a plan are kept, but nothing enforces them, so they are not offered.
- The default plan can't be made inactive. Plans for personal accounts are shown, and changed in the list of plans.

## Switches

`GET` and `POST /controls` switch SampConnect as a whole, one kind of access, a module, a feature or an
integration. Everything starts switched on. The state is in the database (`master_settings`, `_id: 'switches'`),
so a restart changes nothing, and every server looks at it every two seconds. Each change is in the Console
audit log with the name of the person and the reason.

| Switch                               | While it is off                                                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `application`                        | Every route answers 503 with the message, for apps, API keys and public pages. Live connections, calls and live videos end. Background jobs wait, and nothing due is lost |
| `login`                              | No new sign-in on any way. Sessions go on                                                                                                                                 |
| `registration`                       | Nobody makes a workspace or a personal account. Invitations by a company go on                                                                                            |
| `client-access`                      | People of client organizations are refused. Personal accounts are not                                                                                                     |
| `super-admin-access`, `admin-access` | The same for these people of client organizations                                                                                                                         |
| `notifications`                      | No push and no emails about meetings, plans, voice and cards, and no broadcasts. Sign-in, invitations and security go out, and the bell in the app still fills            |
| `module.*`, `feature.*`              | Refused for every organization, whatever plans say. Plans and client rules are not touched                                                                                |
| `integration.*`                      | Nothing is exchanged. Planned posts, webhooks and calendar updates wait                                                                                                   |

`maintenance` is the other way round and is the maintenance mode of the Console itself (docs/maintenance.md);
`feature.*` is its **Emergency off**. Features that only the apps decide about, not the server, are not listed.

- **Who is closed out keeps the session.** Renewing it is refused, not ended, so messages not sent yet stay on
  the device and work goes on without a new sign-in once the switch is on again.
- **Always open:** `/health`, `/v1/master/v1`, and SampConnect's own Console with its sign-in. No switch stops a
  Console Admin.
- The refusal is `503 UNAVAILABLE` with `details.reason: 'maintenance'`, so apps wait as in maintenance, and
  `details.closed` names the switch.
- **Without the Master Console** everything opens again within seconds after deleting the document `switches`
  from the collection `master_settings`. Maintenance and single features end in SampConnect's own Console.
- An open page of the web server answers 503 with the message as well, apart from `/console`.

Code: `system/app-switches.service.ts` holds the state and refuses; `master/master-controls.service.ts` is the
route. Work that runs by itself and sends or calls something goes through `runJob`, or asks the switch itself.

## How it works

Code: `apps/api/src/master`. `signing.ts` is a copy of the Master Console's own file. Lists and changes come
from the Console's services. They ask `MasterOperators` instead of `PlatformAdmins` what the request may do,
and get only the permissions listed for its scope in `manifest.ts`. Used requests are remembered in Redis
for about a minute. There is no migration: `master_commands`, `master_settings` and
`master_trials` are new collections, and `email_settings.inviteNewClients` a new optional field.

Outside that folder only these were touched: the one line in `PlatformService.createClient` that asks the
invitation switch, the switch itself in `AccountMailService`, the maintenance exception, the link check, which treats these
requests like the Console's own, `OrgPurgeWorker.erase`, which a failed trial also uses, audit labels, and the
new page `/console/open`.

Tests: `apps/api/test/master-console.test.ts` (who gets in, lists), `apps/api/test/master-manage.test.ts`
(changes, one sign-in, email, sign-in providers),
`apps/api/test/master-sections.test.ts` (safety, security, Network, content, apps),
`apps/api/test/master-trial.test.ts` (free trials) and
`apps/api/test/master-controls.test.ts` (switches, on two servers). `test/master-contract` is a copy of the Master Console's checks.
