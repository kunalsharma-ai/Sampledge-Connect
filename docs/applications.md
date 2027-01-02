# My Applications and single sign-on

**My Applications** (Work menu, web and phone) lists the workspace's other apps (SampForce,
SampCrew, SampCode, SampBidx, SampTrek, Talk2Tax, SampConnect and any app added later) and opens
each one already signed in. SampConnect is the sign-in server (an OpenID Connect provider): the
other apps trust it, so people sign in once, to SampConnect, and never type a second password.

Step-by-step guide for owners and admins, app by app: [connecting-apps.md](connecting-apps.md).

Admin side: **Settings → Workspace → My Applications** (owner, or a Super Admin given
`integrations.manage`). Plan feature: `apps.hub`.

**Our own Samp apps need none of the setup below**: see One-click opening. Single sign-on and signed launch are for
outside apps, and for a Samp app that isn't ready for one-click opening yet.

## One-click opening

Kunal, 2027-01-01: one click in My Applications opens the app in the account the person already has there. No second
sign-in product, no setup per company or per person.

It runs over the connection the app's chat already uses (**Console → Connected apps**, one connection code):

1. The app says it is ready and where: `PUT /v1/partner/me/open` `{ "openUrl": "https://<app>/sampconnect/open" }` with
   its partner key (`null` turns it off). https only, no query.
2. **Open** checks the access rule, the plan and the person's saved account link, and makes a 60-second ticket.
3. SampConnect's `/oidc/launch` page swaps the ticket for a one-time code and form-POSTs it (field `code`) to the app. A
   browser signed in to SampConnect as somebody else is asked first.
4. The app's server sends the code to `POST /v1/partner/open/exchange` with its key and gets
   `{ externalOrgId, externalUserId, sampconnectUserId, email, twoStep }`: its own ids of the company and person. It
   starts its normal session. Access, account link and connection are checked again at this moment.

Rules:

- Who somebody is comes from the saved link (`identity_links`), never from an email at the moment of the click.
- When a person has more than one link to the app, the one the app last sent for this company wins (each people sync
  notes its connection and company on the link); links from before that note count only when there is none, newest
  first. A link another company of the app sent, or one left from an account the app deleted and made again, is never
  opened.
- A code works once, for 60 seconds, with that one connection's key. Only its hash is kept. A wrong key spends it.
- No account in the app: the card says **No account yet** and who to ask. A click never makes an account. If an admin set
  up single sign-on by hand, that keeps working for such a person.
- Samp360 DIY, MADP and SampBuzz are starter entries too. Workspaces from before they came get them once (`later` in
  `SEEDED_APPLICATIONS`, `ensureLater`); a deleted one stays deleted. MADP starts for admins only. It has two connections: the
  **MADP team** card in the Console for this, and the MADP card for the panels' members
  ([panel-network.md](panel-network.md)).
- The app's own Console accounts (`operator:` ids) and guests are never opened.
- Cards come by themselves: the starter entry of a Samp app turns ready, and an app added in the Console gets a card once.
  An admin can still hide, restrict or delete it.
- **Every client company is covered.** One installation of an app serves many companies over one connection
  (`externalOrgId` tells them apart). A client with its own copy of the app gets its own code
  ([connecting-apps.md](connecting-apps.md)); codes of one connection are worthless to another.
- Signing out of SampConnect doesn't sign people out of apps opened this way.
- `/oidc/launch` sends `Referrer-Policy: strict-origin`: with `no-referrer` the browser would post `Origin: null`, which
  the apps refuse.

Code: `apps/api/src/applications/one-click.service.ts`; tests `apps/api/test/one-click-open.test.ts` and
`apps/web/e2e/one-click-open.spec.ts`.

## What people see

- One card per app they are allowed to open: logo (official animated logos for the Sampledge apps, see [app-logos.md](app-logos.md)), name, description, status, address, how it
  signs in, last opened, **Open**, favourite star, menu (copy address, sign out of this app,
  settings for admins).
- Search, status filter, sort (my order, name, recently opened), views (All, Favourites, Recently
  opened, each category), drag to reorder (web). Order and favourites are per person and synced.
- **Sign out of all apps** and **Sign out of this app** end the sign-ins SampConnect gave out
  (refresh tokens revoked; the app's short access token runs out within 10 minutes).

## Statuses are facts, never guesses

| Status                 | When                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------- |
| Connected              | Opens with one click, or someone really signed in through SampConnect with this setup |
| Not connected          | Sign-in not set up yet (every pre-filled Samp app starts here), or disconnected       |
| Configuration required | Started, but a detail is missing (address, redirect address or secret)                |
| Pending verification   | Set up, waiting for the first real sign-in. A passed test alone never says Connected  |
| No account yet         | One-click app, but this person has no account in it. The card says who to ask         |
| Own sign-in page       | The app has no single sign-on: Open goes to its own sign-in page                      |
| Connection failed      | The last Test connection failed (plain reason shown)                                  |
| Disabled               | Switched off by an admin                                                              |
| Maintenance            | Admin marked it under maintenance                                                     |

**Test connection** really calls the app's website, sign-in page, start-sign-in address and API
endpoint (8 s timeout; private cloud metadata addresses refused) and checks the sign-in setup. The start address is tried exactly as Open does
(`checkSignInStart`): the app must send people to this SampConnect's `/authorize` with this app's
client ID and a saved redirect address. Otherwise the reason is shown (other client ID, other
callback, other sign-in server, unknown workspace, the app can't reach SampConnect).

## Adding an application (five steps)

**Add application** (or **Set up** on a card): App details → Sign-in → Connect → Test → Done.
Known apps need one or two details; the callback, start and sign-in addresses are worked out from
the app's guide. A first client secret is made in Connect and shown once; an existing one is only
replaced after a question. Done comes by itself after the first real sign-in.

**SampConnect issues the client ID and secret and they are pasted into the app**, not the other way
round. App API keys and webhooks are not asked for: signing in doesn't use them.

## Made by SampForce (no admin steps)

When a SampForce Super Admin presses **Connect SampConnect**, SampForce's partner call
(`PUT /v1/partner/orgs/:id` with `sso: { websiteUrl, workspace, issueSecret? }`) does what the
Connect SampForce wizard does: the organization's SampForce entry gets the callback and start
addresses worked out from SampForce's address and sign-in name, keeps its client ID, and gets a
client secret the first time (or when `issueSecret` is sent). The answer carries the issuer, client
ID and that secret (once); SampForce saves them as its own single sign-on. Access rules and health
checks an admin chose stay as they are, and the card still says Connected only after a real
sign-in. People are the same people: provisioning links accounts by email, and single sign-on then
matches on the SampConnect `sub`.

## Connection guides (details needed for each app)

`packages/contracts/src/application-guides.ts` holds, for each app: what it supports today, the
details needed and who has them, its address patterns, the steps in the app, what its team must
still build, how it matches accounts and common problems. It drives the steps above, the
**Details needed** tab and the PDF checklist (`GET /v1/admin/apps/guides/:key/checklist`). The facts
were read from each app's code on the date in `checkedOn`: update the guide when an app changes.

| App                          | Today                                                    |
| ---------------------------- | -------------------------------------------------------- |
| SampForce                    | Ready, no code change                                    |
| SampBidx                     | Ready, but one sign-in server for the whole installation |
| SampCrew, Talk2Tax, SampCode | Accept SampConnect; need a GET start link for one click  |
| SampTrek                     | Needs a custom OpenID Connect provider (and ES256) first |

First single sign-on into an app: Open also says which email needs an account there and who to ask.

## How Open works (no passwords, no tokens in the browser)

1. Open asks the API (`POST /v1/apps/:id/launch`). The server checks the access rule and plan.
2. For an OIDC app it returns the app's **start sign-in address** (`initiate_login_uri`) with
   `iss` and `target_link_uri`. The app starts a normal OIDC sign-in back to SampConnect.
3. SampConnect's `/api/oidc/authorize` checks the client, exact redirect address and PKCE, then
   sends the browser to `/oidc/continue`, which approves with the person's SampConnect session.
4. The app gets a one-time code (60 s), swaps it server-to-server for tokens, and is signed in.

Phone: Open asks for a hand-off link (60 s, single use, sent in the `#` part so it never reaches a
server log). The phone's browser swaps it for a 10-minute cookie limited to `/api/oidc` and that
one app, then continues the same flow.

Apps that can't run an OIDC sign-in use **Signed launch** (below). Apps with neither use **Opens
sign-in page**: Open takes the person to the app's own sign-in page and says so. SampConnect never
stores those passwords (no credential vault, on purpose).

## Signed launch (apps without OpenID Connect)

1. Open returns `/oidc/launch#t=<ticket>` (60 s, single use, in the `#` part only).
2. That page calls `POST /api/oidc/launch {t}`. The server checks the app, access, account and
   plan again and returns a token signed with SampConnect's keys: `typ: sc-launch+jwt`, `aud` =
   the app ID, `sub`, `name`, `email`, `org_id`, `org_name`, `role`, `target_link_uri`, `jti`,
   valid **60 seconds**.
3. The page form-POSTs it to the app's **Launch address** as `sampconnect_token` (never in an
   address). Only this page's CSP allows posting to other sites.
4. The app calls `POST <issuer>/launch/verify` with `token=…`. It answers the claims once and
   refuses a second use (replay); the first confirmation turns the card Connected. The app then
   starts its own session for `sub`. (Checking the signature against `<issuer>/jwks` is fine too,
   but then the app must keep used `jti` values itself, and the card stays "Authentication
   required".)

## Sign-out everywhere (back-channel logout)

Give an app a **Sign-out address** and SampConnect POSTs a `logout_token` (OpenID Connect
Back-Channel Logout 1.0: `typ: logout+jwt`, `aud`, `sub`, `events`, `jti`, 2 minutes) when that
person uses **Sign out of this app** / **Sign out of all apps**, or loses access to the app. The app
ends their sessions for `sub`. Every result is in the history (App told about sign-out / Couldn't
tell the app). Refresh tokens are revoked in the same step, so an app that misses the call still
loses the session within 10 minutes.

## Health checks

Each app (website, sign-in page, start or launch address, API) is checked every 30 minutes, a few
apps per run, one server at a time (Redis lock). The last 48 results (one day) and the pass rate
show in the app's settings; a change to failing and back is in the history. Switch it off per app
with **Scheduled health checks**. Test connection adds to the same history.

## Signing keys

ES256 keys, private half encrypted in the database. A new key is made every 90 days; the old one
stays in the JWKS for 7 days so tokens already given out still verify. Servers reload keys hourly.

## Who can open an app

Each app has an access rule: everyone (not guests), selected people/groups/roles, or admins only.
**Block** beats everything; the owner can't be blocked. The rule is checked on the list, on Open,
on every sign-in approval and on every token refresh, so a hidden app can't be reached by URL or
API. Taking someone's access away revokes their sign-ins to that app.

## For app teams: connect an app to SampConnect

Settings → My Applications shows the **issuer** and discovery address to give the app team.

| Setting       | Value                                                                 |
| ------------- | --------------------------------------------------------------------- |
| Discovery     | `<issuer>/.well-known/openid-configuration`                           |
| Issuer        | `https://<your SampConnect>/api/oidc` (or `PUBLIC_API_URL` + `/oidc`) |
| Flow          | Authorization code + PKCE (S256, required)                            |
| Client auth   | `client_secret_basic`, `client_secret_post`, or none (public client)  |
| Scopes        | `openid` (required), `profile`, `email`, `offline_access`             |
| Signing       | ES256, keys at `<issuer>/jwks`                                        |
| Access token  | JWT (`at+jwt`), 10 minutes                                            |
| Refresh token | Opaque, rotates on every use; reusing an old one ends the whole chain |
| Logout        | `<issuer>/logout?id_token_hint=…&post_logout_redirect_uri=…`          |
| Revocation    | `<issuer>/revoke` (RFC 7009)                                          |

Claims: `sub` (stable SampConnect user id: match accounts on this, not on email), `org_id`,
`org_name`, `role`, `name`, `title` (profile), `email` and `email_verified` (email scope;
`true` for members, left out for guests). No duplicate accounts: the
app links the SampConnect `sub` to its existing user once.

Steps for each app team:

1. Admin creates/edits the app: auth type **Single sign-on**, adds the exact redirect address
   (`https://app.example.com/auth/callback`), the start sign-in address
   (`https://app.example.com/auth/sampconnect`) and optional after-logout addresses.
2. Admin presses **Create secret** (shown once; only its hash is stored) and gives the client ID
   and secret to the app team, or ticks **Public client** for a phone/single-page app.
3. The app adds an OIDC client with those values. Its start sign-in address must begin a normal
   authorization request when called with `iss` (check it equals the issuer).
4. Admin presses **Test connection**, then Open. The first real sign-in turns it Connected.

`scripts/sso-example-app.mjs` is a zero-dependency reference app that does all of the above
(`node scripts/sso-example-app.mjs` with `SC_ISSUER`, `SC_CLIENT_ID`, `SC_CLIENT_SECRET`, `APP_URL`).

## History

Settings → My Applications → Access history: added, changed, access changed, secret created,
tested, opened, sign-in approved/denied, signed in, refreshed, signed out, disconnected,
deleted, failed secret, signed launch confirmed/refused, app told about sign-out (or not),
scheduled check failed/passed again. Security events also go to the workspace audit log as `app.<kind>`. Kept
one year.

## Code

- Contracts: `packages/contracts/src/applications.ts`.
- API: `apps/api/src/applications/` (service, OIDC provider, controllers, address check),
  migration 118, tests `apps/api/test/applications.test.ts`, `applications-stage2.test.ts` and
  `application-connect.test.ts`.
- Web: `apps/web/components/apps/`, `apps/web/app/oidc/`, `apps/web/lib/apps.ts`.
- Phone: `apps/mobile/src/app/applications.tsx` (Me → My Applications).

## Not built (on purpose)

A vault for other apps' passwords: storing them would break the "no passwords" rule. Apps that
can do neither OIDC nor signed launch keep their own sign-in page.

SAML: apps that only speak SAML can't use SampConnect sign-in yet; add them with their sign-in page.
Adding apps on the phone: the phone opens apps, setup stays on the web.
