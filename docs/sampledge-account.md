# One Sampledge account

A client signs in to every Samp app with one Sampledge account, at SampConnect's own address or from
the Sampledge website. The accounts live on Sampledge's identity server (Keycloak). SampConnect is one
OIDC client of it and keeps its own accounts, passwords, two-step verification, roles and workspaces.

## Switch it on

1. In the Master Console, open SampConnect → OIDC and save the identity server with "New accounts"
   **off**. That is the same record as Console → Integrations → Social sign-in; `sampledge` marks it
   ([social-login.md](social-login.md)). With any other value the earlier rules stay.
2. The identity server's client needs these addresses. The manifest tells the Master Console the last two:
   - callback: `<API address>/v1/auth/social/callback`
   - after signing out: `https://<SampConnect>/login`
   - start: `https://<SampConnect>/sampledge` (takes `return`, a place in this app, and `login_hint`)
   - back-channel logout: `<API address>/v1/auth/sampledge/backchannel-logout`
3. Once the new Sampledge website is live, set `SAMPLEDGE_WEBSITE_URL` in the API's settings file. Until
   then the "Create a Sampledge account" and "Get SampConnect" links are hidden.

Switching it off again leaves every account and link. People then use their passwords.

## Who gets in

| The Sampledge account                                       | What happens                                                                     |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Is linked                                                   | Signed in (two-step verification is still asked)                                 |
| Same email, confirmed in SampConnect                        | Linked once, signed in, told on the page and by email                            |
| Same email, never confirmed here                            | The SampConnect password once, or its "Forgot password?" link                    |
| Same email in several workspaces                            | The person picks one of their own                                                |
| No account                                                  | "You have no access yet". Nothing is created. Signing in the old way connects it |
| Suspended, or the workspace requires its own single sign-on | Refused, with the reason                                                         |

An account of the Console is never linked, listed or opened. A link is one row in `social_identities`
with `provider: 'sampledge'`: one per Sampledge account and workspace, and one per SampConnect account
(migration 245). Settings → Sign-in methods connects and disconnects it; without a password of its own
an account can't disconnect it.

## How it is kept safe

- The sign-in finishes only in the browser that started it: a secret stays in that tab, and the
  one-time code is worth nothing without it. A connection from Settings also needs the same account.
- `return` opens only places of this app. Anything else is ignored.
- A suspension from the Master Console (`identity/state`) stops both ways in and ends every session at
  once. The newest message counts, in whatever order they arrive. It never lifts SampConnect's own
  suspensions.
- Back-channel logout accepts only a signed, fresh, unused message for this client, and ends the
  sessions of that Sampledge sign-in. Password sign-ins stay.
- After either of these the web app signs out on that computer too, in every tab, and removes what it kept
  there: messages, drafts, call notes and anything not sent yet. Unsent work is lost on purpose, because the
  next person at a shared computer must not read it. A computer that is offline does this when it is back
  online. An ordinary expired session keeps its copy, as before.
- Signing out of SampConnect also ends the Sampledge session, when it was used to sign in.

## In the code

`auth/sampledge-accounts.service.ts` (the rules), `auth/social.service.ts` (the trip to the identity
server), `master/master-identity.service.ts` (the Master Console's questions), web
`components/auth/sampledge-screen.tsx` and `lib/sampledge.ts`. The phone app keeps the steps of
social-login.md. Tests: `test/sampledge-account.test.ts`, with a stand-in identity server.
