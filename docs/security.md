# Threat protection

Every file and every link is checked on the server before anyone else can get it, in every section.
The rule: a file that has not finished its required check is never delivered. Bad language and
pictures are a separate layer ([safety.md](safety.md)); logins are in [sign-in.md](sign-in.md).

Code: `apps/api/src/security/` (the gate), `packages/contracts/src/security.ts` (levels, words,
rules), web `components/security/` + `lib/security-gate.ts`, phone `components/security/` +
`lib/securityGate.ts` + `app/settings/threats.tsx`. Migration 170.

## What happens to a file or link

| Level      | Examples                                                                | What happens                                                     |
| ---------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Safe       | nothing known was found                                                 | delivered                                                        |
| Low        | content and file type don't match, short link, web page sent as a file  | the sender is asked first; "send anyway" is written down         |
| Suspicious | macros, damaged file, hidden content, scripts in an archive, new domain | held in quarantine until a security admin decides                |
| Unverified | password, unknown type, too big to check                                | the same: held                                                   |
| High       | programs, disguised files, fake sign-in pages, dangerous downloads      | blocked                                                          |
| Critical   | malware by signature or fingerprint, a threat an admin confirmed        | quarantined; **nobody can release it**, not even a Console Admin |
| Pending    | check still running, or the virus scanner is down                       | waits, tried again every 30 seconds                              |

The person sees one pop-up with the reason, what to do and a reference (`SEC-…`). It never says how
a check could be passed.

## Where it runs

`SecurityGate` is called by the server itself; apps only show its answer.

- Uploads (`/v1/uploads/:id/complete`: chats, posts, status, Vault, creative …), forwarding and
  copying a file, raw uploads (`readRawBody`: covers, booking and calendar files, tones …).
- `SecurityInterceptor`, on every JSON route: files inside a request (`data:` addresses) and all
  links. A new section is covered without doing anything. `NOT_SENT` lists the routes that send
  nothing to people (settings, search …). Live-connection and scheduled messages go through
  `SafetyService.check()`, which asks the gate first.
- `test/security-gate.test.ts` covers the paths; `src/security/coverage.test.ts` fails when new code
  stores bytes without the gate.

## Files

Built in, always on: the real type from the first bytes; names that hide an extension; programs and
scripts, also inside archives and Office files; macros and embedded objects; PDF actions and
JavaScript; HTML and SVG with scripts; nested archives; archive bombs (limits on depth, size, count);
passwords; content stuck to another file; links and QR codes inside the file.

Verdicts are remembered by fingerprint (SHA-256), so forwarding costs nothing. The name is checked
every time.

### ClamAV

The `clamav` service (`deploy/clamav`, ClamAV 1.5, GPL-2.0, its own process) scans every file on your
own server. No file leaves it; it only downloads signatures from `database.clamav.net`.

- Needs about 2 GB of memory. No port is published; the API reaches it as `clamav:3310`.
- **Until it has answered once**, files get the built-in checks only, and the Console says so in red.
  **From its first answer on it is required**: when it is down or too slow, files wait. Only a Console
  Admin (`security.manage`) can take that back, and it is written to the audit log.
- Our own rules: `deploy/clamav/rules`. Settings: `environment/clamav.env` (optional).
- When signatures are updated, files delivered in the last days are scanned again in the background;
  one that is malware after all is taken back everywhere.
- It can't read files over 2 GB.

## Links

Read: hidden characters, look-alike letters, names of known companies, numbers instead of names,
`user@host` tricks, dangerous schemes, blocked websites and lists. Opened by the server, never by the
sender's device: redirects are followed step by step (private addresses are refused), and the page it
ends at is checked for fake sign-in forms and downloads. Nothing opens or downloads by itself.

Opening a link in the app first shows the real website and what is known about it. People can trust a
safe website on their own device.

## Who may do what

| Who                                             | Can                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------ |
| Everyone                                        | see their own warnings and incidents, report a file or link as dangerous |
| `security.view` (admins; team managers: a team) | see incidents, pass one on (escalate)                                    |
| `security.manage` (Super admin, can delegate)   | release, confirm, scan again, make the workspace's rules stricter        |
| Console `security.review` (also moderators)     | the same across workspaces                                               |
| Console `security.manage` (Console Admins)      | the platform's rules, scanner, lists, limits                             |

A workspace can only be stricter than the platform. Nobody can switch the checks off. Every decision
is in the incident's history and in the audit log.

Screens: Console → **Security Command Center**; Settings → **Threat protection** (web, and on the
phone under Security).

## Quarantine

Held and blocked bytes are moved to `FILES_DIR/.quarantine`, encrypted with the workspace's key, and
deleted after the days set in the Console (30). They can't be downloaded; releasing sends nothing, it
lets the sender send the file again. Logs hold no file content.

## Outside services (all off)

Console → Integrations, category Security. Each screen says what the service receives.

| Service              | Receives                           | Licence                                                              |
| -------------------- | ---------------------------------- | -------------------------------------------------------------------- |
| Google Web Risk      | 4 bytes of an address' fingerprint | paid; the free Safe Browsing may not be used commercially            |
| VirusTotal           | the fingerprint of a file          | paid key; the free one is not for business products                  |
| Website age (RDAP)   | the website's name                 | free public registry                                                 |
| Lists of bad domains | nothing (they are downloaded)      | check each list: OpenPhish's free feed, for example, is not for this |

## What it can't do

- A signature scanner knows known malware. A new, targeted virus can pass it. The built-in checks
  (no programs, macros held, scripts blocked) lower that risk; they don't remove it.
- There is no sandbox that runs a suspicious file. The Console says "not connected".
- A website can show the server something harmless and a person something else.
- An open, password-protected file can't be read; that is why it is held.
- Files in end-to-end systems outside SampConnect (a Nextcloud of your own) are checked when they come
  in through SampConnect only.

## Trying it

Use the EICAR test file (harmless, every scanner knows it), never real malware. Locally:
`docker compose -f docker-compose.dev.yml --profile antivirus up -d --build`, then Console → Security
rules & scanner → address `127.0.0.1` → Check now.
