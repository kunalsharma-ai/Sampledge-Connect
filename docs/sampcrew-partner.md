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
  can be linked to several Samp apps, once each ([company-chat.md](company-chat.md)).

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

## Workplace mode (one account, two views)

SampCrew shows SampConnect in two ways. Both use the same SampConnect account, conversations, calls and
meetings; nothing is copied.

| View          | Opened by                                                                     | What the session reaches                                                                                                                                                                                                                                                                                       |
| ------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Workplace** | The SampConnect button inside SampCrew (`mode: 'workplace'`, `view: 'embed'`) | The organization only: chats, groups and channels, calls, meetings, files, contacts, search. The server refuses the Network (friends, connection requests, communities, posts), games, Brain Arena, streaks and rewards, social publishing and the social profile (`refusedInWorkplace` in `network-gate.ts`). |
| **Full**      | "Open full SampConnect" (`mode: 'full'`, `view: 'tab'`)                       | The whole app, with the person's own notification settings.                                                                                                                                                                                                                                                    |

- The launch code carries the mode. A workplace code makes a session marked `context: 'workplace'` on its device row; the
  guard reads it with every request and socket, so hiding a button is never the only check.
- The web app keeps the workplace session apart from the full one (its own sign-in store, device id and broadcast
  channel, `apps/web/lib/workplace.ts`), so opening one never signs the other out. The workplace view leaves the
  personal sections out of its menu and never links the Network, and has no Connect side: the switch is hidden and its sections open Messages.
- A launch without `mode` stays `full` (SampForce is unchanged).

### What SampCrew may show: `GET /v1/partner/orgs/{org}/people/{person}/workplace-activity`

For one person, with the partner key. SampCrew asks only for the person signed in to SampCrew, and SampConnect stores
nothing about the request.

- **Verified colleagues only.** A sender counts only when SampCrew itself linked them (`identity_links`, module
  `sampcrew`), their account is active and not on hold, and they are not a guest. Someone added in SampConnect directly,
  someone SampCrew removed, and anyone from another organization are left out. The Network is another tenant and is
  never read, so personal friends, personal chats, games and posts can never appear.
- `chats`: unread messages per direct chat, group and channel (read state is SampConnect's own: reading anywhere clears
  it), with the last sender and time. `preview=1` adds the last message's text (never for disappearing chats).
- `calls`: calls ringing for the person now, started by a colleague.
- `meetings`: invitations waiting for an answer, meetings in the next 24 hours, and changes in the last day, organized by
  a colleague.

### Switches from SampCrew

`PUT /v1/partner/orgs/{org}` and each person in `PUT …/people` accept
`features: { chat, voiceCalls, videoCalls, meetings, fullApp }` (absent keys change nothing).

- chat, voiceCalls, videoCalls and meetings become feature rules (`messaging.chat`, `calls.voice` + `calls.group_voice`,
  `calls.video` + `calls.group_video`, `meetings.schedule`): the organization's rule for the company, a `member` rule for
  one person. Only those keys are written; other rules the organization's admins set stay. On again removes SampCrew's
  "off" (SampConnect's plans and console rules still apply).
- `fullApp: false` (company or person) refuses a full launch with 403. The workplace view still opens.

Tested in `apps/api/test/sampcrew-workplace.test.ts`.

## Support conversations (SampCrew Help & Support)

SampCrew's Help & Support keeps each question's ticket (type, status, internal notes, who handles
it). The conversation about it happens here, in the organization's SampConnect, like any other
group: people read and answer it in SampConnect and get SampConnect's own notifications. SampCrew
never reads it.

- **`PUT /v1/partner/orgs/{org}/support-conversations/{ref}`** (partner key) with
  `{ title, topic?, ownerExternalUserId, memberExternalUserIds[] }`. `ref` is SampCrew's id for the
  question. The first call makes a group owned by the person who asked (made directly, so it works
  even where members may not start groups); later calls add people who are not in it yet (someone
  the question was assigned or escalated to) and never remove anyone. One conversation per `ref`,
  even when two calls race. Answers `{ conversationId, created, added, missing }`: `missing` are
  people with no active account yet.
- **`POST …/support-conversations/{ref}/messages`** with `{ clientMessageId, externalUserId, text }`:
  a message from a member of the conversation (anyone else: 403), or with `externalUserId: null` a
  notice (status changes). A `clientMessageId` is posted once: sending it again answers
  `duplicate: true`. SampCrew uses this for what people wrote while SampConnect was unreachable.
- **Opening it**: the launch call takes `conversationId`, so SampCrew opens SampConnect straight in
  the conversation.
- **SampCrew Support**: questions a Super Workspace sends to SampCrew's own team are answered by a
  "SampCrew Support" account in the company's organization, made with the people call and
  `role: 'guest'`. A guest uses no seat, is not put in #general and sees only the conversations it is
  added to. A member's account is never turned into a guest or the other way round.

Data: `partner_conversations` (`partnerId`, `tenantId`, `ref` → `conversationId`; migration
`142-partner-conversations`).

## A separate chat for each app (2026-12-27)

Inside the app people see only the direct chats of that app, and `conversationId` of another app's chat answers 404 at
launch. What to check on the app's side: [app-chats.md](app-chats.md).

## Suspended people (2026-12-28)

SampConnect tells this app when Trust & Safety suspends, bans or reinstates someone, so it can lock
or open the same person. What to build is in docs/safety.md → Connected apps.
