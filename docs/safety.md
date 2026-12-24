# Platform safety

SampConnect checks what people write with its own rule engine, on its own server. There is no
AI, no machine learning and no outside moderation service, and nothing people write is sent
anywhere else. Pictures, videos and voice notes are not scanned: people report them and a
SampConnect reviewer decides.

## Where it runs

One pipeline, `SafetyService.check()` (`apps/api/src/safety/safety.service.ts`), is called on the
server before anything is saved:

| Where                                                                                    | Surface                                             |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Chat messages, edits, forwards, polls (DMs, groups, channels, community groups)          | `chat_direct`, `chat_group`, `channel`, `community` |
| Status updates and their comments                                                        | `status`, `comment`                                 |
| Posts (title, text, hashtags, alt text, poll options, event place, links) and comments   | `post`, `comment`                                   |
| Work profile and network profile (name, title, headline, bio, handle)                    | `profile`                                           |
| Group and channel names and descriptions                                                 | `group_info`                                        |
| File names, and file types that can't be shared at all (`.exe`, `.bat`, `.ps1`, `.lnk`…) | any                                                 |

My Personal Space is not checked: nobody else reads it. Clients never decide; a blocked send
answers `422 CONTENT_BLOCKED` with `details.safety` (category, severity, case number, standing),
which is not retried by the offline outbox.

## How text is read

`engine/normalize.ts` and `engine/matcher.ts`:

- Unicode NFKC, lower case, accents and Indic/Arabic marks stripped, zero-width characters removed.
- Look-alike letters (Cyrillic, Greek, full-width), numbers and symbols for letters (`sh1t`, `$h!t`),
  spaced or dotted letters (`s h i t`, `s.h.i.t`), stretched letters (`shiiiit`), masked words (`f**k`).
- Words split over several messages in the same chat (Redis, 2 minutes, up to 6 parts).
- The same text sent to many chats in a few minutes counts as spam.
- Chinese, Japanese, Korean and Thai are matched inside the text (no spaces between words).
- Built-in checks: card numbers (Luhn), Aadhaar (Verhoeff), PAN and SSN on public surfaces only,
  blocked web addresses, bare IP links and look-alike (punycode) hosts.

## Dictionaries and rules

Stored in MongoDB and edited in **Console → Platform safety**: `safety_terms` (word or phrase,
language, category, severity 1–5, whole-word, context-sensitive, aimed-at-someone, help-seeking,
variants), `safety_rules` (combinations such as "I will" + "kill" + "you" within a few words, or a
safe regular expression), `safety_allow` (always-allowed phrases). Import and export as CSV or
JSON. Every change bumps the policy version; all API instances rebuild within seconds.

The starter set (`seed/terms.ts`, about 4,300 entries in 46 languages, 15 categories, and
`seed/rules.ts`, 15 combination rules) is a base for review by native speakers. Removing a starter
word leaves a tombstone so it isn't re-added on the next start. Test fixtures are deliberately
mild; harmful material is never stored as test data.

## Context

Words in news, medical, academic, reporting or quoting context ("the report said…", "symptoms
of…", "according to…") are not punished; high-severity ones still go to a reviewer. Someone
asking for help ("I want to die, I need help") is never blocked or given points: they see the
support message set in the Console (Tele-MANAS 14416, KIRAN, 112 by default) and an urgent
support case opens. Child-safety words are excused only for reporting, news or research, and
always go to review.

## Enforcement

Each severity has an action (allow and log, block, block and review) and points. Points add up
over a window (default 90 days) and the ladder applies: warning (1), no publishing 24 h (6),
no messaging 72 h (12), suspension 7 days (20), sent for a ban review (30). A permanent ban is
never automatic. Suspensions and bans sign the person out everywhere and refuse sign-in
(`safety_suspended`, `account_banned`); both the work and network accounts of one person are
covered.

**Only a Console Admin with `safety.ban` can ban or reactivate.** Bans live in `safety_accounts`,
not in a workspace's own user records, so a workspace owner or admin can't undo them.
Platform roles: owner and admin have `safety.review`, `safety.manage`, `safety.ban`; moderator
has `safety.review`.

## Cases, reports and appeals

- Blocks that need a person, reports (`POST /v1/safety/reports`, also mirrored from network
  reports) and ban reviews become cases with numbers like `SC-7K2M9Q`, prioritised (child safety
  and help-seeking are urgent; people with many dismissed reports get low priority).
- Evidence is encrypted (`SETTINGS_ENCRYPTION_KEY`), hashed, and revealed only on request, which
  is logged. Closed cases drop it after the retention period; child-safety cases keep it under
  legal hold until a Console Admin clears it.
- People see their standing in **Settings → Security → Account standing** and can appeal.
  Banned or suspended people appeal from the sign-in page with email + case number
  (`POST /v1/safety/appeals/public`, rate limited, same answer whatever the details).
- Everything is recorded in the safety audit log (`safety_audit`), searchable in the Console.

## Not in this stage

Workspace-level moderation powers (`workspaceDefaults`), broadcast and meeting-chat surfaces,
and file content checks (signatures, document text) are planned next.
