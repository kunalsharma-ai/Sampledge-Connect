# SampCrew partner link (SampConnect inside SampCrew)

Kunal, 2026-12-23: SampCrew's own team chat is replaced by SampConnect. SampCrew uses the same
partner link as SampForce ([sampforce-partner.md](sampforce-partner.md)) with its own key and its
own module, `sampcrew`. When SampCrew's Console Admin creates a Super Workspace (a client company),
or the Super Workspace adds HR and Employee Workspace logins (one at a time or by bulk import), the
SampConnect organization and accounts are made automatically. Nobody registers or gets an
invitation. The SampConnect button in SampCrew opens the whole SampConnect app, already signed in.

**Who owns what:** SampCrew is the source of truth for who people are (names, emails, workspace
level, whether they still work there). SampConnect owns every message, call, meeting, file, post
and the Network. SampCrew never reads conversations.

## Set up (once)

1. **SampConnect Console → Partner links → SampCrew link → Make the SampCrew key**
   (`pk_sampcrew_…`, shown once). Under _SampCrew addresses_ list SampCrew's web address(es)
   (e.g. `https://sampcrew.yourcompany.com`); only these may show SampConnect inside their pages.
2. **SampCrew Console Admin → Integrations → SampConnect:** paste the SampConnect address and the
   key, Test connection, switch on. SampCrew then provisions every company by itself.

## What is different from SampForce

|                                          | SampForce                         | SampCrew                        |
| ---------------------------------------- | --------------------------------- | ------------------------------- |
| Key / module key                         | `pk_sampforce_` / `sk_sampforce_` | `pk_sampcrew_` / `sk_sampcrew_` |
| Identity links (`identity_links.module`) | `sampforce`                       | `sampcrew`                      |
| Extra integrations granted               | `sampforce.calendar`              | none                            |
| Device name after launch                 | "SampForce (inside the app)"      | "SampCrew (inside the app)"     |

Keys made before 2026-12-23 have no `product` and stay SampForce keys.

## New for both partners

- **`POST /v1/partner/orgs/{org}/people/{person}/sign-out`** (partner key): ends the sessions the
  partner opened for that person with launch codes (`signInMethod: 'launch'`), for example when
  they sign out of SampCrew. Their phone app and their own sign-ins stay. Answers
  `{ externalUserId, ended }`.
- **Linking an organization that used SampConnect before the partner** (Console → Partner links →
  _organizations_ → Link existing organization; `POST /v1/platform/partners/{id}/orgs`
  `{ tenantSlug, externalOrgId }`, `GET` lists them with `origin: created | adopted`). Nothing in
  the organization changes. The partner's next `PUT /v1/partner/orgs/{org}` with
  `issueModuleKey: true` gets its launch key, and its people calls link to the accounts that
  already have that email in the organization (`linked`), never a second account. An organization
  can belong to one partner only.

- **Incoming calls inside the partner page**: besides `{ type: 'sampconnect:unread', count }`, the
  embedded app now posts `{ type: 'sampconnect:call', ringing: true, callId, caller, media }` when a
  call rings and `{ type: 'sampconnect:call', ringing: false }` when it stops, to the embedding
  origin only (`apps/web/lib/embed.ts`). SampCrew uses it to bring its SampConnect panel into view.
  Only the caller's name and voice/video are sent.
- **Who notifies inside SampCrew**: the same rule as inside SampForce
  ([sampforce-partner.md](sampforce-partner.md) → Inside SampForce), for the organization's SampCrew
  people. SampCrew must post `{ type: 'sampconnect:shown', shown }` to the frame when it opens or
  closes the panel; until it does, SampConnect treats the panel as closed: no message sounds or
  pop-ups inside it, only `sampconnect:notify` messages for SampCrew to show.

## Existing personal SampConnect accounts

Someone who had a personal SampConnect Network account before their company joined keeps it:
Profile → Privacy → _Already have a personal SampConnect account?_ → sign in to it once
(`POST /v1/network/link/existing`, see [network.md](network.md)). Their connections, chats,
communities and posts become their work account's Network side. A matching email alone never links
anything.
