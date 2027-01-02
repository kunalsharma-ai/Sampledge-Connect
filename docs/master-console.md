# Connection to the Master Samp Console

The Master Samp Console manages all Samp applications from one place. SampConnect answers it under
`/api/v1/master/v1`. This is an addition beside the SampConnect Console ([console-admin.md](console-admin.md)),
whose screens, routes, accounts and sign-in are unchanged, like the sign-in of people to other applications.

- **Off by default.** Until `MASTER_CONSOLE_KEYS` is set, every route answers 404.
- **Read-only.** There is no route that changes anything.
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
It keeps answering during maintenance.

## What it can read

Each part is approved separately in the Master Console.

| Part             | Same as in the Console                                    | Left out                                                          |
| ---------------- | --------------------------------------------------------- | ----------------------------------------------------------------- |
| Organizations    | Organizations                                             | Archived ones, contact details, money                             |
| Users            | Users & identity, with email addresses                    | Phone numbers, devices, sign-in history                           |
| Console Admins   | Console Admins                                            |                                                                   |
| Plans            | Plans and prices, also personal plans                     |                                                                   |
| Features         | Features & modules                                        | Rules of single organizations                                     |
| Support requests | Your Voice sent to the SampConnect team                   | What was written, and requests a workspace's own team looks after |
| Website requests | Not in the Console: tickets of its Website → support page | What was written, and tickets made by the team or from a chat     |
| Audit log        | Audit log                                                 | Before, after and reason; what people do in their organization    |
| Counts           | Overview and Plan expiry, by the same rules               | Archived organizations; approvals, which SampConnect doesn't have |

"Users" in the counts are the people in organizations, as on the Overview. The Users list also has
personal SampConnect Network accounts, so its total can be higher.

## How it works

Code: `apps/api/src/master`. `signing.ts` is a copy of the Master Console's own file. The lists come from
the Console's services. They ask `MasterOperators` instead of `PlatformAdmins` what the request may do,
and get only the permissions listed for its scope in `manifest.ts`. Used requests are remembered in Redis
for about a minute, so there is no new collection and no migration.

Tests: `apps/api/test/master-console.test.ts`.
