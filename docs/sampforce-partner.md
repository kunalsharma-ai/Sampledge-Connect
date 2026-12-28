# SampForce partner link (accounts made for you, SampConnect inside SampForce)

Kunal, 2026-12-23: SampForce's own team chat is replaced by SampConnect. When SampForce's Console
creates a client, or a client's Super Workspace adds Managers and Executives (one at a time or many
at once), their SampConnect organization and accounts are made automatically. Nobody registers, gets
an invitation or sets up anything in SampConnect. The SampConnect icon in SampForce opens the whole
SampConnect app, already signed in.

**Who owns what:** SampForce is the source of truth for who people are, their names, emails, roles
and whether they still work there. SampConnect owns every message, call, meeting, file and the
Network. SampForce never reads conversations.

## Set up (once)

1. **SampConnect Console → Platform → SampForce link → Make the SampForce key.** The key
   (`pk_sampforce_…`) is shown once. List SampForce's web address(es) under _SampForce addresses_
   (e.g. `https://sampforce.yourcompany.com`); only these may show SampConnect inside their pages.
2. **SampForce Console → Providers → SampConnect:** paste the SampConnect address and the key, then
   _Test connection_. From then on SampForce creates organizations and people by itself.

Turning the key off stops new accounts at once; existing accounts keep working (they are normal
SampConnect accounts).

## Partner API (`Authorization: Bearer pk_sampforce_…`)

| Call                                          | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/partner/me`                          | Checks the key: partner name, allowed addresses, organizations made, and `webUrl` (the web address the partner frames).                                                                                                                                                                                                                                                                                                                         |
| `PUT /v1/partner/orgs/{externalOrgId}`        | Creates or updates the organization for SampForce's client `externalOrgId`. A new one gets its owner (no password anyone knows, no email), the SampForce module switched on and `sampforce.calendar` granted, and the answer carries its module key **once** (`moduleKey`). Body: `name`, `owner {externalUserId, email, name}`, optional `module {baseUrl, apiKey}`, `issueModuleKey` (new key, old one stops), `status` `active`/`suspended`. |
| `GET /v1/partner/orgs/{externalOrgId}`        | The organization and how many people are linked.                                                                                                                                                                                                                                                                                                                                                                                                |
| `PUT /v1/partner/orgs/{externalOrgId}/people` | Up to 100 people per call: `externalUserId`, `email`, `name`, `title`, `phone` (E.164), `role` `admin`/`member`, `status` `active`/`deactivated`/`removed`. Each answers `created`, `linked` (an account with that email already existed: linked, never duplicated), `updated`, `unchanged`, `deactivated` or `failed` with the reason.                                                                                                         |

- **Idempotent:** the same call twice changes nothing the second time. Retries are safe.
- **One partner, its own organizations:** another partner's (or any other) organization answers 404.
- **Removed or deactivated** people are deactivated, never deleted: their sessions end at once and
  their messages stay. The organization's owner is never deactivated or demoted by the partner.
- People made this way have no password anyone knows (`passwordUnset`). They sign in through
  SampForce; _Forgot password_ lets them choose one for the phone app.
- Seat and member limits still apply: a person over the limit comes back `failed` with the reason.

## Launch (module key, `sk_sampforce_…`)

`POST /v1/integration/launch` `{ user: { externalUserId }, conversationId?, view: 'embed' | 'tab' }`
returns a one-use code valid for one minute and the address to open:
`{PUBLIC_WEB_URL}/launch#code=…&u=…[&c=…][&embed=1]`. The code is in the fragment, so no server, log
or referrer sees it. The page swaps it (`POST /v1/auth/launch/exchange`) for a normal device session
(method `launch`, listed under the person's devices, revocable, exempt from the two-step rule like
single sign-on). If the browser is already signed in as the same person, the code is left to expire
and no new session is made.

### One section inside SampForce (`section`)

`section: 'meetings'` opens **Calendar & Meetings** after sign-in (`#…&s=meetings`). With `view: 'embed'` the section
is pinned (`/app?s=meetings&pin=meetings`): SampConnect shows only that section, without its menu and top bar, as part
of SampForce's own **Meetings** page. Join, Open chat and the other links still work; a _Back to Calendar & Meetings_
bar brings the person back. A pinned frame never sends `sampconnect:unread` or `sampconnect:notify` (SampForce's
SampConnect panel does that), shows no welcome greeting, and stays quiet like the closed panel. Only sections listed
in `LAUNCH_SECTIONS` (contracts) can be asked for; anything else answers 400.

### Calendar sync with no admin steps (`calendar` on `PUT /v1/partner/orgs/{id}`)

`calendar: { webhookUrl, signingSecret, issueKey }` turns on [SampForce calendar sync](sampforce-calendar.md) for the
organization: the webhook address and secret are saved, sync is switched on, and everyone in the organization may use
it unless an admin already chose who may (`integration_access` is only created when missing). With `issueKey: true`
the answer carries `calendarKey: { key: 'sck_…', apiBaseUrl }` once. Settings an admin chose (who emails attendees,
scope, busy titles) are kept. SampForce asks for this once, when it has no calendar connection for that client.

## Guests (the SampForce Console)

People with `role: 'guest'` (SampForce sends its Console team this way, `externalUserId` `operator:<id>`) take no seat,
are not added to #general, see only their own chats and cannot browse the directory. `dmWith` (partner ids of people
in the organization) gives them a direct chat with each of those people at once, made once and kept, so the Console
and each client's Super Workspace admins find each other in their chat lists with nothing to set up. Someone already
in the organization who is also listed as a guest keeps their own role.

## Inside SampForce

- The web server sets `frame-ancestors` per request (`apps/web/proxy.ts`): `'none'` everywhere,
  except the addresses listed under _SampForce addresses_ (read from
  `GET /v1/public/embed-origins`, kept a minute). If the API can't be asked, it stays `'none'`. The
  console and the sign-in pages are never framed.
- A page that isn't on the list gets a short text page instead of the browser's blocked picture. It names
  the exact address to add in Console → Connected apps. Nothing of SampConnect loads there. The list is
  asked again before refusing, so a newly saved address works at once. If the browser's own blocked picture shows
  instead, the page hides its address (`no-referrer`), the web image is older than this, or a proxy in front adds
  its own `Content-Security-Policy`.
- Sessions live in IndexedDB with the access token in memory, so SampConnect works inside the frame
  (the browser keeps the frame's storage separate per site).
- Shown inside SampForce, the app posts `{ type: 'sampconnect:unread', count }` to the SampForce page
  (only to the address that embeds it), so SampForce's icon shows the unread count. It also posts
  `{ type: 'sampconnect:ready' }` once loaded.
- SampForce posts `{ type: 'sampconnect:shown', shown }` when it opens or closes its SampConnect panel.
- The app posts `{ type: 'sampconnect:conversation', id }` (the open chat's id, or null; never names or text) whenever
  the open chat changes. SampForce's **Open full SampConnect** passes it as `conversationId` with `view: 'tab'`, so the
  full app opens on the same chat: it is the same account and the same chat (on the SampForce side of the chat's app
  switch, [app-chats.md](app-chats.md)), never a copy. A pinned frame does not send it.
- **Only SampForce people notify inside SampForce.** `GET /v1/me/partner-circle` (session) lists the other active people
  of your organization that SampForce, or another Samp app of the same company, linked
  ([company-chat.md](company-chat.md)). Inside SampForce, tones, rings,
  vibration, pop-ups and the unread count on SampForce's icon come only from them (a chat counts when everyone else in
  it is one of them). Friends, Network and anyone else stay silent there, and your other account never alerts. The
  chats themselves stay open to everyone in the panel. Never a system notification inside SampForce.
- Panel closed: a circle notification goes to SampForce as `{ type: 'sampconnect:notify', id, title, body, kind }`
  (`kind` message or call; the body follows your preview settings). SampForce shows it as its own card; clicking it
  opens the panel and posts `{ type: 'sampconnect:open', id }`, and SampConnect opens only targets it handed over.
- SampConnect opened on its own (its own tab or app) notifies for everyone, as always (`apps/web/lib/embed.ts`).

## Since 2026-12-23

SampCrew is a partner too ([sampcrew-partner.md](sampcrew-partner.md)). Both partners gained
`POST /v1/partner/orgs/{org}/people/{person}/sign-out` and Console → Connected apps → _Link existing
organization_ for an organization that used SampConnect before the partner.

## Not in this change

- Copying SampForce's old team chat history into SampConnect (SampForce keeps it read-only).

## Communication only (2026-12-24)

SampForce opens SampConnect inside its page with `mode: 'communication'` on `POST /v1/integration/launch`. The
session is a workplace session (no Network, personal chats, games or social; the server refuses those routes) and
the web shows only Messages, Teams & Channels (groups), Calls, Call records, Contacts, Team status, Calendar &
Meetings and their settings, opening on Messages (`apps/web/lib/workplace.ts` → `COMMUNICATION_MODULES`).
`conversationId` still opens that exact conversation, and `withUser {externalUserId}` opens (making it once) the
direct chat with that colleague, for SampForce's chat buttons on a person. Standalone SampConnect is unchanged.

## Linking an existing account (2026-12-24)

A matching email alone no longer links an account in the organization. People sync links it only when the
address is proved: the account opened a link we emailed (`emailVerifiedAt`), signed in with a provider that
vouched for that address, was made with no password anyone chose (by a partner or an admin), or is the owner of an
organization a SampConnect Console Admin joined to the partner ("Link existing organization", "Same company?" or
"Here twice"; since 2026-12-28 every member of it, not only the owner; guests still prove theirs). Otherwise that
person answers `failed` with "email is not verified yet"; once they verify it (Forgot password), the next sync
links them. When no account uses the email, one is created silently, as before. A person's personal SampConnect
account (another organization) is never touched.

## Same email, one account (2026-12-28)

SampForce now says when it has proved a person's address (`emailProved` on the owner of `PUT /v1/partner/orgs/{id}`
and on each person of `PUT …/people`): they opened an invitation link, a password-reset link or a sign-in code
SampForce emailed, or signed in through single sign-on. Then:

- **Organization.** If that owner already runs the company here (an open organization without SampForce yet, where an
  active account with the same email is the `owner`, or an `admin` when the address is a company domain, and that
  account's address is proved here too), SampForce joins it by itself, as if a Console Admin had pressed "Same
  company": no second organization, no second account, and every chat, meeting and calendar stays where it is. Exactly
  one such organization, or nothing happens by itself: none, or several, and the Console decides as before; so does a
  company a Console Admin already called "A different company". Not proved by SampForce: the Console decides, as before.
- **Person.** An account in the organization with the same email whose address was never verified here is linked when
  SampForce proved it. Because someone else might have made that account, it is handed to the address's owner: the
  address counts as verified, any password chosen before and every session stop working, and the person gets in
  through SampForce (or Forgot password). Not proved by SampForce: `failed`, "email is not verified yet", as before.
- A company already here twice (made before this) is put together once in the Console ("Here twice").

## A separate chat for each app (2026-12-27)

Inside the app people see only the direct chats of that app, and `conversationId` of another app's chat answers 404 at
launch. What to check on the app's side: [app-chats.md](app-chats.md).

## Suspended people (2026-12-28)

SampConnect tells this app when Trust & Safety suspends, bans or reinstates someone, so it can lock
or open the same person. What to build is in docs/safety.md → Connected apps.
