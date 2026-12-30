# Threat protection

Every file and every link is checked on the server before anyone else can get it, in every section.
The rule: a file that has not finished its required check is never delivered. Bad language and
pictures are a separate layer ([safety.md](safety.md)); logins are in [sign-in.md](sign-in.md).

Code: `apps/api/src/security/` (the gate), `packages/contracts/src/security.ts` (levels, words,
rules), web `components/security/` + `lib/security-gate.ts`, phone `components/security/` +
`lib/securityGate.ts` + `app/settings/threats.tsx`. Migration 170.

## What happens to a file

Links have their own three levels: [Links](#links).

| Level      | Examples                                                         | What happens                                                     |
| ---------- | ---------------------------------------------------------------- | ---------------------------------------------------------------- |
| Safe       | nothing known was found                                          | delivered                                                        |
| Low        | content and file type don't match, web page sent as a file       | the sender is asked first; "send anyway" is written down         |
| Suspicious | macros, damaged file, hidden content, scripts in an archive      | held in quarantine until a security admin decides                |
| Unverified | password, unknown type, too big to check                         | the same: held                                                   |
| High       | programs, disguised files                                        | blocked                                                          |
| Critical   | malware by signature or fingerprint, a threat an admin confirmed | quarantined; **nobody can release it**, not even a Console Admin |
| Pending    | check still running, or the virus scanner is down                | waits, tried again every 30 seconds                              |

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

The rule (Kunal, 30 December 2026): restrict dangerous links, not normal communication. Phone numbers, e-mail addresses,
handles, codes, OTP text and program code are never stopped or hidden.

| Level     | What it is                                                                | What happens                                                                                         |
| --------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Trusted   | our own address, a website on the trusted list                            | sent, opens at once                                                                                  |
| Unknown   | everything else, also short links, new or unreachable websites            | sent; before it opens: "This website is not verified", the real address, Continue or stay            |
| Dangerous | on a list, blocked by an admin, a fake sign-in page, a dangerous download | only the link is taken out, the rest is delivered; both sides see a sign, the sender gets the reason |

- `isolate.ts` replaces a dangerous link **in place** by one of `REMOVED_LINKS` ("⛔ [Link removed: …]"). It is plain text, so
  e-mails, notifications and older apps show it too; new apps draw it as a chip. Nothing is replaced silently.
- A field that is only an address (a profile's website) can't be emptied quietly: it is refused with the reason.
- The sender gets the socket event `security:changed`, kind `link_removed`. There they can say "this was a mistake".
- "Report link" is on every message with a link and in the question before a link opens: suspicious link, scam website, phishing
  attempt or malicious content. A report never removes a link by itself; an admin decides.
- Text that shows one website and opens another gets a line that says so.
- Somebody who is asked for an OTP or PIN sees "Never give your OTP or PIN to anyone". The message itself is sent.
- A person's decision beats a downloaded list: a trusted website stays open even when a list names it, but single pages on it that
  a list names still count. Services where anybody can make a page (`sites.google.com` …) are never blocked as a whole.

How a link is judged: hidden characters, look-alike letters, names of known companies, `user@host` tricks, dangerous schemes,
blocked websites and lists. Our server opens it, never the sender's device: redirects are followed step by step (private
addresses are refused) and the page it ends at is checked for fake sign-in forms and downloads. Messages are never sent to
anybody outside.

The settings (checks on or off, the warning, reports, how many days records are kept, trusted and blocked websites, and what
short links, new websites, unreachable websites and downloads do) are in **MADP → SampConnect → Link security** and in the
Console. Records hold the address and a reference to the message, never its words. MADP's lists show only the website;
opening one record shows the full address and is written to the audit log. Tests: `test/smart-links.test.ts`. Migration 199.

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

## Outside services

All are off except the free lists of [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database) (MIT):
they are downloaded every few hours, and nothing is sent to anybody.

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
- No list knows every dangerous website. A new one passes as unknown, with the warning, until it is reported or listed.
- A website can show the server something harmless and a person something else.
- An open, password-protected file can't be read; that is why it is held.
- Files in end-to-end systems outside SampConnect (a Nextcloud of your own) are checked when they come
  in through SampConnect only.

## Trying it

Use the EICAR test file (harmless, every scanner knows it), never real malware. Locally:
`docker compose -f docker-compose.dev.yml --profile antivirus up -d --build`, then Console → Security
rules & scanner → address `127.0.0.1` → Check now.
