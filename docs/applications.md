# My Applications and single sign-on

**My Applications** (Work menu, web and phone) lists the workspace's other apps (SampForce,
SampCrew, SampCode, SampBidx, SampTrek, Talk2Tax, SampConnect and any app added later) and opens
each one already signed in. SampConnect is the sign-in server (an OpenID Connect provider): the
other apps trust it, so people sign in once, to SampConnect, and never type a second password.

Admin side: **Settings → Workspace → My Applications** (owner, or a super admin given
`integrations.manage`). Plan feature: `apps.hub`.

## What people see

- One card per app they are allowed to open: logo, name, description, status, address, how it
  signs in, last opened, **Open**, favourite star, menu (copy address, sign out of this app,
  settings for admins).
- Search, status filter, sort (my order, name, recently opened), views (All, Favourites, Recently
  opened, each category), drag to reorder (web). Order and favourites are per person and synced.
- **Sign out of all apps** and **Sign out of this app** end the sign-ins SampConnect gave out
  (refresh tokens revoked; the app's short access token runs out within 10 minutes).

## Statuses are facts, never guesses

| Status                  | When                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| Connected               | Someone really signed in through SampConnect, or Test connection passed with sign-in set up |
| Not connected           | Sign-in not set up yet (every pre-filled Samp app starts here)                              |
| Authentication required | Set up, but nobody has signed in yet                                                        |
| Connection error        | The last Test connection or sign-in failed (plain reason shown)                             |
| Disabled                | Switched off by an admin                                                                    |
| Maintenance mode        | Admin marked it under maintenance                                                           |

**Test connection** really calls the app's website, sign-in page, start-sign-in address and API
endpoint (8 s timeout; private cloud metadata addresses refused) and checks the sign-in setup.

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

Apps that can't do OIDC yet use **Opens sign-in page**: Open takes the person to the app's own
sign-in page and says so. SampConnect never stores those passwords. A signed-launch adapter is
stage 2.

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
`org_name`, `role`, `name`, `title` (profile), `email` (email scope). No duplicate accounts: the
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
deleted, failed secret. Security events also go to the workspace audit log as `app.<kind>`. Kept
one year.

## Code

- Contracts: `packages/contracts/src/applications.ts`.
- API: `apps/api/src/applications/` (service, OIDC provider, controllers, address check),
  migration 118, tests `apps/api/test/applications.test.ts`.
- Web: `apps/web/components/apps/`, `apps/web/app/oidc/`, `apps/web/lib/apps.ts`.
- Phone: `apps/mobile/src/app/applications.tsx` (Me → My Applications).

## Stage 2 (planned)

Signed launch adapter for apps without OIDC, back-channel logout, scheduled health checks,
signing key rotation, optional encrypted credential vault (off by default).
