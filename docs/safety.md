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

Stored in MongoDB and edited in **Console → Trust & Safety Management**: `safety_terms` (word or phrase,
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

Words with an innocent and a bad meaning (`ambiguous`) are never blocked as abuse on their own: the
message is held back, the writer is told and can reword it, and a reviewer can allow it, after which
the same text goes through.

## Enforcement: three stages

Set in **Console → Trust & Safety Management → Enforcement settings** (`settings.enforcement`):

1. **First violation:** the text is never delivered and an animated red warning opens (web, desktop,
   phone), with an email.
2. **Second violation:** the account is suspended for 48 hours, on every device at once. Only the
   suspension screen opens, with the case number, the time left, the support address and the appeal.
3. **After that:** suspended again and sent to a Console Admin for a permanent decision. A permanent
   ban is never automatic.

Critical categories and severity 5 skip the first stage. Mild words count as one violation only when
several come within 24 hours. The same send tried again is not a second violation. Critical cases
carry a note that legal reporting duties may apply; nothing is reported outside automatically.

**When the 48 hours are over the account stays locked until a Console Admin approves** (Kunal,
2026-12-28). `restore: 'auto'` opens it by itself instead.

**Only a Console Admin with `safety.ban` can reinstate, ban or reactivate.** Locks live in
`safety_accounts` (`lock`, `banned`), not in a workspace's own user records, so a workspace owner,
admin or connected app can't undo them. Both the work and network accounts of one person are
covered, and joining two organizations carries them along (`partner/org-merge.ts`). `gate.ts` is
asked on sign-in, refresh and every request.

## Connected apps

SampForce, SampBidx, SampCrew and SampTrek can lock the same person. In **Console → Partner links**
each app has an address that receives a notice (`partner/partner-safety.service.ts`):

```
POST <address>
sampledge-event: account.access_changed          ("test" for the Console's test)
sampledge-signature: t=<unix seconds>,v1=<HMAC-SHA256 of "<t>.<raw body>" with the signing secret>

{ "event": "account.access_changed", "at": "2026-12-28T10:51:00.000Z", "externalOrgId": "org_1",
  "person": { "externalUserId": "u_9", "access": "suspended", "until": "2026-12-30T10:51:00.000Z",
              "caseNo": "SC-7K2M9Q" } }
```

`access` is `active`, `suspended` or `banned`. The app answers 2xx; anything else is tried again
(10 s, 1 min, 5 min, 30 min, 2 h, 6 h, then the Console shows it as given up, and a test that works
sends it again). Each try says what is true at that moment. Never sent: the text, the category, the
reason or who reported it.

What the app has to do on its side:

- Check the signature and refuse one older than 5 minutes.
- `suspended` or `banned`: end the person's sessions and refuse sign-in until `active` comes, also
  after `until`. Point them to SampConnect's appeal. Keep their business records as they are.
- `active`: let them in again with everything they had.
- On sign-in, or if a notice may have been missed, ask with the partner key:
  `GET /v1/partner/orgs/{org}/people/{person}/safety`, or `GET /v1/partner/orgs/{org}/safety` for
  everyone who is locked now.

Without that, SampConnect still refuses the person inside the app: a launch does not open.

## Cases, reports and appeals

- Blocks that need a person, reports (`POST /v1/safety/reports`, also mirrored from network
  reports) and ban reviews become cases with numbers like `SC-7K2M9Q`, prioritised (child safety
  and help-seeking are urgent; people with many dismissed reports get low priority).
- Evidence is encrypted (`SETTINGS_ENCRYPTION_KEY`), hashed, and revealed only on request, which
  is logged. Closed cases drop it after the retention period; child-safety cases keep it under
  legal hold until a Console Admin clears it.
- People see their standing in **Settings → Security → Account standing** and can appeal. Someone who
  is locked appeals from the suspension screen or the link in the email (`/appeal`): reason,
  screenshots or documents, a reference such as `AP-…`, the status and the conversation with the
  Console. The key for it (`safety_tokens`, stored hashed) opens that page and nothing else.
- Everything is recorded in the safety audit log (`safety_audit`), searchable in the Console.

## Emails

Six templates through the shared layout (docs/email.md): warning, suspension, appeal received, appeal
answered, account open again, and the Console Admin notice with the person's details. They name the
category and case number, never the text; evidence is read in the Console.

## Where to look

Console group **Trust & Safety Management** (`web/components/platform/safety*.tsx`): dashboard,
library, languages, categories, cases, violations, suspended, banned, appeals, notifications,
settings, audit log, reports. Tests: `api/test/{trust-safety,partner-safety,safety,company-doubles}.test.ts`.

## Not done

Pictures, video and voice are not scanned (report and human review only). The starter lists need
native-speaker review.
