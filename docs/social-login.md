# Social sign-in (Google, LinkedIn, Facebook, X, Apple, Microsoft…)

"Continue with …" buttons on every sign-in and sign-up screen, web and phone, for work and
personal accounts. The providers are **brokered by the platform's own OpenID Connect server**
(Keycloak or any OIDC broker). SampConnect is one OIDC client of that server and never holds a
Google, LinkedIn or Facebook key. Add, remove, turn off or rename a provider on the OIDC server
and the buttons follow within about a minute, with no SampConnect release.

When the OIDC server is Sampledge's own, the browser follows [sampledge-account.md](sampledge-account.md)
instead, and no personal accounts are created from it.

This is separate from per-organization single sign-on (`sso.oidc`, Admin → Integrations), which
an organization uses for its own identity provider. Both can be on at once.

```
Person → SampConnect sign-in → OIDC server (kc_idp_hint=google) → Google → OIDC server
       → SampConnect callback (code + PKCE, ID token checked) → SampConnect session
```

## Setup (Console Admin)

1. On the OIDC server, create a client for SampConnect (details in "What the OIDC server must
   provide" below) and register the redirect URIs shown in **Console → Social sign-in**.
2. **Console → Integrations → Social sign-in (your OIDC server)**: issuer URL, client ID,
   client secret, where the provider list comes from, then **Test**. Stored encrypted in the
   database like every integration; nothing in env.
3. **Console → Social sign-in** shows the providers offered right now, sign-ins in the last 30
   days, failures in the last 24 hours, the last successful sign-in per provider and recent errors.
   A Console Admin can also hide a provider or change the button order in SampConnect only.

| Setting                         | Default                | Notes                                                                    |
| ------------------------------- | ---------------------- | ------------------------------------------------------------------------ |
| Issuer URL                      | –                      | `https://id.example.com/realms/sampconnect`; discovery is read from it   |
| Client ID / secret              | `sampconnect` / –      | Secret empty = public client (PKCE only)                                 |
| Provider list source            | `keycloak`             | `keycloak`, `endpoint` (a URL your OIDC team serves) or `manual`         |
| Provider-list URL / token       | –                      | `endpoint` only; optional Bearer token                                   |
| Providers (typed)               | –                      | `google:Google, linkedin:LinkedIn`; used for `manual` and as fallback    |
| Provider hint parameter         | `kc_idp_hint`          | Sent with the provider alias so the OIDC server skips its own picker     |
| Provider claim in the ID token  | `identity_provider`    | Which upstream provider was used; falls back to the button pressed       |
| Scopes                          | `openid email profile` |                                                                          |
| “More ways” button              | empty (hidden)         | Opens the OIDC server's own page with every option                       |
| Create personal accounts        | on                     | Off: only people who already linked a provider can use it                |
| Sign out of the OIDC server too | off                    | On: signing out after a social sign-in also ends the OIDC server session |
| Terms / Privacy URL             | `/terms`               | Shown on the create-account step                                         |

## The provider list (no hard-coded buttons)

`GET /v1/auth/social/providers` (public) returns only display data:
`{ enabled, providers: [{ id, name, icon, iconUrl }], otherLabel, signUp, termsUrl, privacyUrl }`.
The API reads the list from the OIDC server and caches it for 60 seconds per API node. If the
server can't be reached, the last good list keeps showing (then the typed list), and the password
form always works.

- **Keycloak**: `GET {base}/admin/realms/{realm}/identity-provider/instances` with this client's
  service account (client credentials; realm-management role `view-identity-providers`).
  Enabled providers only, `hideOnLogin` ones left out, ordered by `guiOrder`.
- **Endpoint** (any other OIDC product): a URL your OIDC team serves, optionally behind a Bearer
  token, returning

  ```json
  {
    "providers": [
      { "id": "google", "name": "Google", "enabled": true, "display_order": 1, "icon": "google" },
      { "id": "linkedin", "name": "LinkedIn", "enabled": true, "display_order": 2 },
      { "id": "acme-id", "name": "Acme ID", "enabled": true, "icon_url": "https://…/acme.svg" }
    ]
  }
  ```

  `id` is the value sent as the provider hint. `icon` picks a built-in brand mark (google,
  linkedin, facebook, x, apple, microsoft, github, gitlab, discord, …); otherwise `icon_url`
  (https) or a generic key.

- **Manual**: the typed list in the settings.

Brand marks live in `packages/contracts/src/sign-in-glyphs.ts` (Simple Icons, CC0, plus the
four-colour Google G and Microsoft squares).

## Flow and API

| Route                                | Auth          | What it does                                                                 |
| ------------------------------------ | ------------- | ---------------------------------------------------------------------------- |
| `GET /v1/auth/social/providers`      | public        | Buttons to show                                                              |
| `GET /v1/auth/social/start`          | public        | `?provider&intent=login\|signup&returnTo&deviceId&codeChallenge` → 302       |
| `GET /v1/auth/social/callback`       | public        | OIDC server returns here; 302 to `returnTo#social=<code>` or `#social_error` |
| `POST /v1/auth/social/exchange`      | public        | `{ code, codeVerifier? }` → `SocialOutcome`                                  |
| `POST /v1/auth/social/choose`        | public        | `{ ticket, slug, device }`: pick an account when linked in several spaces    |
| `POST /v1/auth/social/email-code`    | public        | `{ ticket, email }`: confirm an email the provider didn't verify             |
| `POST /v1/auth/social/register`      | public        | `{ ticket, displayName, acceptTerms: true, email?, emailCode?, device }`     |
| `GET /v1/auth/social/logout-url`     | public        | OIDC end-session URL when “Sign out of the OIDC server too” is on            |
| `GET /v1/me/identities`              | signed in     | Linked accounts, has password, primary, providers to connect, activity       |
| `POST /v1/me/identities/link`        | signed in     | `{ provider, returnTo, codeChallenge? }` → `{ url }` (Settings → Connect)    |
| `POST /v1/me/identities/claim`       | signed in     | `{ ticket }`: link a pending social sign-in after a password sign-in         |
| `PUT /v1/me/identities/primary`      | signed in     | `{ primary: 'password' \| <identity id> }`                                   |
| `DELETE /v1/me/identities/:id`       | signed in     | Disconnect (refused if it's the only way in)                                 |
| `GET /v1/platform/social`            | Console Admin | Health, providers, stats, redirect URIs, errors                              |
| `PUT /v1/platform/social/overrides`  | Console Admin | `{ hidden: [], order: [] }`                                                  |
| `GET /v1/platform/social/events`     | Console Admin | Sign-in log: `?provider&result&q&before&limit` (`activity.view`)             |
| `GET /v1/platform/social/identities` | Console Admin | Linked accounts: `?provider&q&skip&limit` (`activity.view`)                  |

`SocialOutcome` is one of:

- `session`: the identity is linked to exactly one usable account → signed in.
- `mfa`: that account has two-step verification → finish with `POST /v1/auth/mfa/verify`.
- `choose`: linked in several spaces (for example a work and a personal account) → pick one.
- `signup`: not linked yet → create a personal account (name, terms, email code if needed), or
  "I already have a SampConnect account": sign in with the password once, then the app calls
  `/v1/me/identities/claim` and the provider is linked.

### Security

- Authorization code flow with PKCE (S256), `state` (single use, 10 min, Redis) and `nonce`.
  The ID token is checked with `jose` against the server's JWKS: signature, issuer, audience,
  expiry, nonce, and `azp` when there are several audiences.
- The browser only ever gets a single-use 60-second code in the URL fragment, never tokens. The
  app return (`sampledge://social`) needs app-side PKCE too; a wrong verifier revokes the session
  that was minted.
- `returnTo` is limited to this site's `/login`, `/signup` and `/app…`, or the app scheme.
- **Identity = issuer + subject** (`social_identities`, unique per space). Email is never used to
  match or merge accounts (a second account with the same mailbox is refused, see
  [One e-mail, one account](network.md#one-e-mail-one-account)): an unlinked sign-in whose email belongs to an existing account is
  told to sign in once to link it.
- New accounts need a verified email: when the provider didn't verify one (or sent none, like X
  often does) the person confirms an address with a 6-digit code (needs platform SMTP).
- Organizations that require their own SSO (`allowPasswordLogin` off) refuse social sign-in for
  members, as they refuse passwords. Two-step verification still applies.
- SampConnect stores no provider access or refresh tokens; it issues its own device sessions
  (rotating refresh tokens, session policy in Admin → Devices & sessions).
- Rate limits: start/exchange/choose use `login_ip`, register/email-code use `register_ip`.
- Settings changes are in the platform audit log; sign-ins, links and unlinks are in the
  account's audit log and in `social_auth_events` (kept 180 days).

## Sign-in log and linked accounts (Console Admin)

Console → Social sign-in has a **Sign-in log** (every social sign-in, new account, link,
unlink and failure across all organizations and the Network, with person, organization, reason,
IP and device; search by name or email, filter by provider and result, CSV export) and
**Linked accounts** (who has which provider linked, primary, linked and last used). Needs the
`activity.view` platform permission. Events are kept 180 days (`social_auth_events` TTL).

## Turning a provider off or removing it

- It disappears from every sign-in screen within a minute; starting a sign-in with it, or
  finishing one that was already started, is refused with "Signing in with X is turned off".
- Accounts and their links are kept. Settings shows the link as "Turned off for now".
- Sessions already signed in keep working until they end normally (SampConnect sessions don't
  depend on the provider). To end them, use Devices & sessions or Console Admin.
- People who only had that provider: "Forgot password" on the sign-in page sends a reset link to
  their account email, which sets a password; or re-enable the provider.

## Accounts

- New social accounts are personal (SampConnect Network) accounts with no password
  (`users.passwordUnset`), until "Forgot password" sets one.
- Work accounts link a provider from **Settings → Sign-in methods → Connect another** (or via
  "I already have an account"); after that the provider signs them in to the work account.
- The only way in can't be disconnected; set a password or connect another provider first.

## Code

- API: `apps/api/src/auth/social.service.ts`, `social-providers.ts`, `social-settings.ts`,
  `social.controller.ts`; migration `074-social-login`; test `apps/api/test/social-login.test.ts`.
- Contracts: `packages/contracts/src/social-login.ts`, `sign-in-glyphs.ts`.
- Web: `components/auth/social-sign-in.tsx` (buttons + create/choose steps on /login and
  /signup), `components/workspace/sign-in-methods-card.tsx` (Settings), `components/platform/social-sign-in.tsx`
  (Console Admin), `lib/social.ts`.
- Mobile: `components/auth/SocialSignIn.tsx` on the sign-in screen, `auth/socialFlow.ts`,
  `lib/social.ts`, `app/settings/sign-in-methods.tsx` (Privacy and security → Sign-in methods),
  `app/social.tsx` (return route).

## Instagram

Meta has no consumer "Log in with Instagram" for third-party apps (the Instagram Basic Display API
ended in December 2024; the Instagram API with Instagram Login is for business and creator
accounts managing their own content). Use Facebook Login for Meta accounts. If your OIDC server
adds an Instagram provider anyway, SampConnect shows it like any other.
