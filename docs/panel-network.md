# Connect for MADP's panels

SampConnect as one centralized module of MADP: the members of Turn2Opinion, MyFrequentRewards and MyHealthOpinions open
**Connect** from the menu of their dashboard. Asked for by Kunal on 28 December 2026.

It is a **separate installation** of the same code (`PANEL_NETWORK=true`, its own database), so panel members and the
people of the public SampConnect never meet. On a normal installation all of this is off and answers 404.

## One account, made by MADP

- Nobody signs up, signs in with a password or gets an invitation here. Those routes do not exist on this installation.
- MADP sends its people in batches of up to 200 (`POST /v1/panel-network/admin/people`). The document id is MADP's person
  id, so repeating a batch, or two batches at the same moment, still gives one account per person.
- One person can have accounts on several panels; each opens the same Connect account.
- `mergedFrom` carries the account over when MADP merges two people. If both already had one, the older id's account closes
  (its chats and connections are not joined together).
- Every row has its own outcome (`created`, `updated`, `unchanged`, `failed` with a reason). `dryRun: true` counts and
  writes nothing.
- No e-mail address, phone number, panel name or health category is stored on the account. Groups are neutral codes
  (`g3`); MADP alone knows what they mean. `panel_accounts` holds the member id per panel, needed to open Connect, and no
  route ever returns it.

## States

| State       | When                                                                              | Can open Connect |
| ----------- | --------------------------------------------------------------------------------- | ---------------- |
| `listed`    | Joined, or on a `notice` panel with the notice given and `noticeDays` (14) passed | Yes, everything  |
| `waiting`   | Has an account, not joined, notice not given or still running                     | Only to join     |
| `left`      | Opted out on a panel or left inside Connect. A later Join wins                    | Only to join     |
| `teen`      | Under 18 with a guardian's yes                                                    | The teen side    |
| `guardian`  | Under 18 without a guardian's yes                                                 | No               |
| `suspended` | Suspended in MADP                                                                 | No               |
| `off`       | Closed in MADP, merged into somebody else, or on no panel                         | No               |

Panels are `notice` (T2O, MFR) or `join` (MHO). Everybody who is not `listed` is hidden everywhere, with the same mechanism
as closed accounts (`accountOff`), and a moderator of SampConnect can't lift it.

## What the server enforces

- **Routes:** `panel-routes.ts` is the complete list of what this installation answers. Anything else is 404, also for
  features added to SampConnect later.
- **Messages:** only between two listed people with an accepted connection. A follow or a waiting request is not enough, a
  request carries no note, and removing the connection closes the chat at once. The same check runs on the live
  connection.
- **Files:** 1 MB for every upload, chat files and pictures alike, refused before the bytes are read. MADP can lower it.
  Types, programs and malware: [file sharing](file-sharing.md) and [security](security.md).
- **No calls:** no route, no menu entry (`calls.*` is off and hidden).
- **Teens:** games against the computer and official posts. No people, messages, uploads, presence or live connection, and
  nobody finds them. MADP can give less, never more.
- **Members don't publish:** no posts, statuses, communities, broadcasts or chats in games.

## The 16 sections

Names and order are in `packages/contracts/src/panel-network.ts`. `BUILT_CONNECT_SECTIONS` says which of them the API
serves; **Vibe** and **Publish** are not built yet and stay closed whatever MADP switches on.

## API

MADP's key is `PANEL_NETWORK_KEY`; the header `X-Madp-Actor` names the admin for the audit log. Each panel has its own key,
made by MADP and shown once.

| Route                                                        | Who    | What                                              |
| ------------------------------------------------------------ | ------ | ------------------------------------------------- |
| `GET, PATCH /v1/panel-network/admin/settings`                | MADP   | Main switch, sections, messaging, files, notice   |
| `GET /v1/panel-network/admin/panels`, `PUT …/:panel`         | MADP   | Panels, their addresses, `join` or `notice`       |
| `POST /v1/panel-network/admin/panels/:panel/key`             | MADP   | A new key for the panel                           |
| `POST /v1/panel-network/admin/people`                        | MADP   | Accounts, with `dryRun`                           |
| `POST /v1/panel-network/admin/people/:id/suspend`, `restore` | MADP   | Moderation                                        |
| `GET /v1/panel-network/admin/counts`                         | MADP   | People per state and per panel                    |
| `POST /v1/panel-network/launch`                              | Panel  | A one-use address for its signed-in member (60 s) |
| `GET /v1/panel-network/me`, `POST …/join`, `…/leave`         | Member | State and sections, joining, leaving              |

## Setting it up

1. A new database and `PANEL_NETWORK=true`, `PANEL_NETWORK_KEY=<openssl rand -base64 48>` in `environment/api.env`.
2. In MADP: the address, the key, then the three panels. The main switch starts **off**.

Tests: `apps/api/test/panel-network.test.ts`, `apps/api/src/panel-network/panel-network.test.ts`. Migration
`171-panel-network`.
