# Sign-in security

Social sign-in (Google, LinkedIn, Facebook, X, Apple, Microsoft… through the platform's own
OIDC server) is described in [social-login.md](social-login.md).

## Password sign-in

`POST /v1/auth/login { tenantSlug?, email, password, device }`.

- **Workspace is optional.** The email (or a personal account's Connect ID, `@handle`) is looked
  up in every space: each organization and the personal SampConnect Network. If the workspace is
  left empty, mistyped, or "Personal account" was picked for a work login, the sign-in still
  works once the password matches. Another space is only used after its password matched, so a
  wrong password learns nothing about other workspaces. If the same email and password fit
  several workspaces, the answer is `409` with `details.reason: 'choose_workspace'` and
  `details.workspaces: [{ slug, name, personal }]`; the client shows the list and signs in again
  with the chosen slug.
- Emails are trimmed and lowercased before lookup (migration `063-normalize-emails` fixed
  accounts stored with capitals).
- **Every failure says why**, in `error.details.reason`. Clients show the shared wording from
  `loginErrorMessage` (`packages/contracts/src/login.ts`), so web and mobile always agree:

  | `reason`                 | HTTP | Shown                                                     |
  | ------------------------ | ---- | --------------------------------------------------------- |
  | `wrong_password`         | 401  | The password you entered is incorrect.                    |
  | `account_not_found`      | 401  | No account was found with these details.                  |
  | `workspace_not_found`    | 401  | We couldn’t find that workspace…                          |
  | `account_deactivated`    | 403  | This account has been deactivated…                        |
  | `organization_suspended` | 403  | This organization’s access… is suspended…                 |
  | `sso_required`           | 403  | This workspace uses single sign-on…                       |
  | `choose_workspace`       | 409  | Your account is in more than one workspace…               |
  | no answer / timeout      | –    | Unable to connect. Please check your internet connection. |
  | 5xx / gateway page       | –    | Something went wrong. Please try again.                   |

  A network, timeout or server failure is never reported as a wrong password.

- **Rate limits:** 30 attempts a minute per IP, and 10 _failed_ attempts per email or Connect ID
  in 15 minutes (a successful sign-in clears the count, so people signing in on many devices are
  never locked out). Distinct "wrong password" and "no account" messages were asked for by the
  product owner; the per-identifier failure limit is what holds back guessing.

## Staying signed in

- Access tokens last 15 minutes (`ACCESS_TOKEN_TTL_SECONDS`). Refresh tokens rotate on every use
  and are stored only as SHA-256 hashes. Clients renew quietly a minute before expiry, every 30
  seconds while open, and when the app comes back to the screen or back online.
- **Several tabs or retries:** the refresh token just replaced is accepted for 2 more minutes
  (`REFRESH_REUSE_GRACE_SECONDS`) and returns the _same_ current token (it is sealed with the old
  token, so only its holder can read it). Concurrent refreshes no longer revoke each other. After
  the grace, presenting a replaced token means it was copied, and the whole device session is
  revoked. In the browser, tabs also take turns with a Web Lock, always use the newest token in
  IndexedDB, and share new tokens and sign-outs over a BroadcastChannel.
- **Only the server ending the session signs you out.** Offline, timeouts, rate limiting and
  server or gateway errors keep the session and retry with backoff. "Your session needs to be
  renewed" appears only after a 401 from the refresh call (signed out, password changed, device
  signed out by an admin, account deactivated, or the limits below).
- **Session policy** (Administration → Devices & sessions, owners and admins; stored in
  `tenant_settings.sessionPolicy`, never env): sign in again after _N_ days without using
  SampConnect (30, 90, 180 or 365; default 365), and optionally always after a fixed time from
  sign-in (default never). `GET/PUT /v1/auth/session-policy`. Changes apply at each device's next
  refresh. No token is ever permanent.
- **Work or Network stays where you put it.** The space (Work or SampConnect Network) changes
  only when you switch it. It is remembered per device (`sampledge.space`) and kept through token
  renewals, reconnects, other tabs and restarts; a fresh sign-in returns to the last one chosen.
  If only the Network session is turned down (for example signed out from another device), the
  app opens it again from the Work session (`POST /v1/network/link`) and stays in Network; it goes
  back to Work only if your organization no longer allows the network. Before this, the web app
  reset to Work at every 15-minute token renewal.

### Remember me

Every password sign-in page has **Remember me** (on by default) and **Forgot password?**: the
workspace and personal sign-in at `/login`, the console at `/console`, and the phone app's
sign-in. `/forgot-password` (web) and the phone's Forgot password screen email a reset link
through the SMTP settings saved in the database (docs/email.md; an account that was never
activated gets its invitation again); the answer never says whether the account
exists. Meeting guest pages (`/join/…`) have no password, so they have neither.

- **On:** the session follows the session policy above (default: a year without use).
- **Off:** `POST /v1/auth/login { remember: false }`. The server ends the session
  `NOT_REMEMBERED_HOURS` (24) after sign-in however much it is used (stored as
  `devices.remember: false`, applied at every refresh, capped by the policy too), and the browser
  also ends it as soon as it is closed (a session cookie). The choice rides through two-step
  verification and is recorded in the `auth.login` audit entry (`metadata.remember`).

## Two-step verification (TOTP)

Two-step verification is **optional** unless a workspace owner turns on the
[two-step rule](#two-step-rule) (off by default; console accounts are never forced). Anyone who signs in with a password can turn it
on, and off again, from **Settings → Two-step verification** (web), **Settings → Privacy and
security → Two-step verification** (phone) or **My account** in the console. It works with any authenticator app that supports RFC 6238 time-based codes
(Google Authenticator, Microsoft Authenticator, 1Password, Authy and others).

1. **Set up** shows a QR code and the key for manual entry. The secret is stored sealed with
   `SETTINGS_ENCRYPTION_KEY` and stays pending until confirmed.
2. Entering the first code turns it on and shows **ten recovery codes** once. Only their SHA-256
   hashes are stored. Each one works once.
3. From then on, `POST /v1/auth/login` with a correct password answers
   `{ mfaRequired: true, challengeId, methods, expiresAt }` instead of a session. The client
   finishes with `POST /v1/auth/mfa/verify { challengeId, code }`, which returns the session.

Rules:

- A challenge lasts 5 minutes, works once, and is dropped after 5 wrong codes (the person
  enters their password again). Codes are also rate limited per account.
- A code is never accepted twice: the last used 30-second step is stored, and only later
  steps count. One step of clock drift either way is allowed.
- Turning it off needs the password and a current code (or a recovery code). New recovery
  codes need a current authenticator code, and they replace the old ones.
- Admins can **Reset 2-step** for someone who lost both their phone and their codes
  (Administration → Members). They then sign in with their password and set it up again.
- Every step is audit logged: `auth.mfa_enabled`, `auth.mfa_disabled`, `auth.mfa_challenge`,
  `auth.mfa_failed`, `auth.mfa_recovery_code_used`, `auth.mfa_recovery_codes_regenerated`,
  `auth.mfa_reset_by_admin`. Logins record their method (`password` or `password+totp`).

### API

| Route                              | Who            | Does                                    |
| ---------------------------------- | -------------- | --------------------------------------- |
| `GET /v1/auth/mfa`                 | signed in      | Status and recovery codes left          |
| `POST /v1/auth/mfa/totp/setup`     | signed in      | New pending secret, otpauth URL, QR SVG |
| `POST /v1/auth/mfa/totp/enable`    | signed in      | Confirms with a code; recovery codes    |
| `POST /v1/auth/mfa/disable`        | signed in      | Needs password and code                 |
| `POST /v1/auth/mfa/recovery-codes` | signed in      | Replaces recovery codes                 |
| `POST /v1/auth/mfa/verify`         | public         | Second login step                       |
| `POST /v1/users/:id/mfa/reset`     | members.manage | Clears someone's two-step setup         |

## Two-step rule

**Administration → Devices & sessions → Require two-step verification** (web and phone, owner
only, **off by default**). It is saved with the session policy (`requireTwoStep`,
`twoStepDueAt`) through `PUT /v1/auth/session-policy`; an older app that leaves it out keeps it.

- The owner must have two-step on themselves first, so a workspace never depends on an owner who
  can't get in.
- People get `TWO_STEP_GRACE_DAYS` (7) days with a dated reminder. After that, everyone without
  it sees only the set-up: the auth guard answers `403` with `reason: two_step_required` to
  everything but `/v1/auth/*`, their own devices, and `GET /v1/me` and `/v1/branding`. Live
  connections are refused too. Nobody is signed out, and turning two-step on opens the app at once.
- Someone who joins later, or whose two-step an admin reset, sets it up at their next sign-in.
- While required, it can't be turned off (`409`).
- **Not covered:** single sign-on sessions (your provider's rules apply), module chat widgets,
  the console, personal SampConnect accounts (no owner), and the SampConnect Network session
  of a work account. Sessions remember how they signed in (`devices.signInMethod`).

## New device alert

The first time an account is used on a device it was never used on, the person gets a
notification in the bell (kind `security_sign_in`, category Sign-in and security), a push to their
other devices, and an email when email is set up for the workspace. It opens Settings → Sign-in
and security. A person's very first sign-in says nothing, and a device is new only once, also
after signing out there. A private window counts as a new device each time. The alert runs after
the sign-in has finished, so a mail problem never holds it up. The push can be turned off in
notification settings; the email can't.

## Your devices and sign-in history

**Settings → Sign-in and security** (web) and **Privacy and security → Devices and sign-in
history** (phone) list where you are signed in and what happened to your sign-in in the last 90
days (at most 50 entries): sign-ins and how, failed tries, password, two-step and sign-in method
changes. It reads the audit trail and only ever shows your own account; an admin's address is
never included. **Sign out all other devices** keeps this device and ends every other session of
the person: the work account and its linked SampConnect Network identity together.

| Route                           | Who       | Does                         |
| ------------------------------- | --------- | ---------------------------- |
| `GET /v1/auth/sign-ins`         | signed in | Your own sign-in history     |
| `POST /v1/auth/sign-out-others` | signed in | Signs out your other devices |

## Single sign-on (OIDC)

Any OpenID Connect provider works: Microsoft Entra ID, Google Workspace, Okta, Keycloak,
Auth0. It is set up per organization in **Administration → Integrations → Sign-in & identity →
Single sign-on (OIDC)**, stored in the database like every other integration (the client secret
is encrypted). Nothing goes in env.

1. In your provider, create a web application and register the redirect URI
   `https://<your-domain>/api/v1/auth/sso/callback`. **Test connection** shows the exact URI.
   Set `PUBLIC_WEB_URL` so it doesn't depend on the request's host header.
2. In Connect, enter the issuer URL (for Entra ID:
   `https://login.microsoftonline.com/<tenant-id>/v2.0`), client ID and client secret, then
   **Test connection**. It reads `<issuer>/.well-known/openid-configuration`.
3. Choose the options:
   - **Allowed email domains**: only these addresses can sign in. Empty accepts any address
     the provider marks as verified.
   - **Add people on first sign-in**: off by default, so only existing members can use SSO.
     On, new people join as members of the default workspace and #general.
   - **Also allow password sign-in**: turn it off to make the organization SSO-only. The owner
     can always sign in with a password, so a broken provider can't lock you out.

When the workspace has SSO on, the login page shows the button as soon as the workspace name
is typed.

How it works:

- Authorization code flow with PKCE (S256), a random `state` (10 minutes, single use) and a
  `nonce` checked in the ID token. The token request uses `client_secret_basic`.
- The ID token is verified against the provider's JWKS: signature, issuer, audience (the client
  ID) and expiry. Connect matches people by their verified email.
- Connect then issues its own device session, exactly like a password login. The browser gets
  it through a one-time code in the URL fragment (`/login#sso=…`, valid 60 seconds, single use),
  never the tokens themselves. Errors come back as `/login#sso_error=…`.
- People are only sent back to the web app's own origins (`PUBLIC_WEB_URL`).
- Connect's own two-step verification isn't asked for SSO logins. Your provider's MFA policy
  applies instead.
- Audit log: logins record method `sso`; failures are `auth.sso_failed` with the reason;
  people added on first sign-in are `member.created_by_sso`.

| Route                          | Does                                      |
| ------------------------------ | ----------------------------------------- |
| `GET /v1/auth/sso/:slug`       | Whether SSO is on, button label, password |
| `GET /v1/auth/sso/:slug/start` | Redirects to the provider                 |
| `GET /v1/auth/sso/callback`    | Provider returns here; redirects to web   |
| `POST /v1/auth/sso/exchange`   | One-time code → session                   |

### From the mobile app

The app opens the same flow in the system browser (`expo-web-browser`
`openAuthSessionAsync`) and gets the code back on its own URL scheme. Because another app on the
phone could register the same scheme, the app adds its own PKCE on top:

1. The app makes a random `codeVerifier` (43–128 chars, `A-Z a-z 0-9 - . _ ~`) and
   `codeChallenge = base64url(sha256(codeVerifier))`.
2. It opens
   `GET /v1/auth/sso/:slug/start?returnTo=sampledge://sso&codeChallenge=…&deviceId=…&deviceName=…&platform=ios|android`.
   `codeChallenge` is required for an app return (400 without it).
3. After the provider, Connect redirects to `sampledge://sso#sso=<code>` or
   `sampledge://sso#sso_error=<message>`.
4. The app calls `POST /v1/auth/sso/exchange` with `{ code, codeVerifier }` and gets the usual
   session. A wrong or missing verifier answers 401 and revokes the session that code was for.

In the app, the sign-in screen asks `GET /v1/auth/sso/:slug` once the server and workspace are
typed. When SSO is on it shows the button with the admin's label. An SSO-only workspace hides the
password form behind "Workspace owner? Sign in with a password". Closing the browser just returns
to the sign-in screen, and the server's reason for a refusal (for example, not a member) is
shown under the button. The helpers are in `apps/mobile/src/lib/sso.ts`, the browser flow in
`apps/mobile/src/auth/ssoFlow.ts`, and `scripts/e2e-sso.cjs` runs the whole flow against a small
test identity provider.

Allowed app schemes: `sampledge://` always; `exp://` (Expo Go) only when `NODE_ENV` isn't
`production`. Any other scheme is treated as an unknown web origin and sent to the web login
page. No setting is needed at your identity provider: it still only redirects to
`/v1/auth/sso/callback`.

## Planned

- SAML 2.0 and SCIM provisioning.
- Passkeys and security keys (WebAuthn).
