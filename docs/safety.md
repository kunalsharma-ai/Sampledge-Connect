# Platform safety

SampConnect checks what people write with its own rule engine, on its own server. There is no
AI, no machine learning and no outside moderation service, and nothing people write or upload is sent
anywhere else. Pictures, videos and documents are checked on the same server before anyone else can
open them (see Pictures, videos and files).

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
| Pictures, videos, voice messages and documents                                           | `file`                                              |
| Tasks, projects, boards, calendar, meetings, CRM, knowledge, games and everything else   | `work`, `event`, `games`, `media`, `other`          |

The last row is one interceptor over the whole API (`safety.interceptor.ts`): every request that writes
text is read before its handler runs, so a new section is covered without doing anything. Its `ROUTES`
table names the few that are left out (settings, search, passwords, reports and appeals).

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

## Links, numbers and codes

In the shared Network (panel members and everybody's personal side of the full app) people can't send each other what
fraud needs. `TextGuard` (`apps/api/src/safety/text-guard.service.ts`, the rules in `text-guard.ts`) runs first in
`SafetyService.check()`, on the server, for new and edited text alike. A company's own workspace keeps the other checks only.

| Found           | Examples                                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| Unknown website | `https://…`, `site.xyz`, `t.me/x`, `site dot com`, `site[.]com`, `डॉट कॉम`, addresses made of numbers      |
| E-mail address  | `a@b.com`, `a at b dot com`                                                                                |
| Phone number    | Digits in any script, spaced, dotted, spelled out, or split over several messages in the same chat (Redis) |
| Payment details | UPI ids, card and bank account numbers, IFSC, IBAN, crypto wallets                                         |
| Codes           | OTPs and other one-time codes, gift card codes                                                             |
| Program code    | `<script>`, `javascript:`, commands to paste into a computer                                               |

- **Trusted websites** may be sent, with their subdomains and nothing else: MADP keeps the list
  (`DEFAULT_TRUSTED_WEBSITES` to begin with). SampConnect's own address is always trusted.
- **Where:** chats, comments, status, profile, names, basic information, Jobs, game chat, invitations to calendar events
  and booking pages with guests. A link never gets as far as being opened by the server.
- **Not checked:** the chat with the Support Team, what MADP posts, somebody's own calendar and journal. In a job **application**
  a phone number and an e-mail address are allowed, links are not.
- The writer sees what was found, keeps the text and can correct it. It never counts against anyone (no points, no case).
- `text_guard_hits` keeps who, what kind, where and when for 90 days, never the words. MADP shows the last 30: how often and who most often;
  deleting an account removes them.
- `GET /v1/panel-network/admin/text-guard` is that count, `PATCH …/admin/settings` with `textGuard` the switch and the list.
- It is a filter of rules: somebody who tries hard enough will find a way to write a number it does not know, and pictures
  between members of the full app are read by the media check, not by this one.

## Dictionaries and rules

Stored in MongoDB and edited in **Console → Safety & Misconduct Control Center**: `safety_terms` (word or phrase,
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

Names: an uncertain mild word that is written as part of a name ("Max Lund") is let through. By itself, in
small letters or aimed at someone it is still looked at.

## Pictures, videos and files

`media/media-screener.service.ts`, with tesseract, ffmpeg and poppler in the API image (build argument
`SAFETY_MEDIA=0` leaves them out). A file is hidden from everyone else (`attachment.screen`) until its
check ends; the message shows a placeholder without its name.

| File                                                         | How it is read                                                             |
| ------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Pictures                                                     | words in the picture (English, Hindi, Arabic; more languages can be added) |
| Videos and GIFs                                              | words in a frame every 5 seconds, up to 24 frames, and subtitles           |
| Voice messages and the sound of videos                       | only when a speech-to-text server of your own is connected                 |
| PDF (also scanned), Word, Excel, PowerPoint, text, CSV, HTML | their text                                                                 |

- A few clear words in a picture or video count like the same words in a message.
- Documents, speech and pictures with a lot of text (often a screenshot kept as proof) are only held:
  a person allows or blocks them in the review queue. They never count by themselves.
- A file a reviewer blocked is recognised when anyone sends it again, also resized or saved again.
- Mostly skin-coloured pictures are held. That is a rough guess, never proof.

**It can't tell what a picture shows.** Nudity, violence or a weapon without words are found only through
the skin guess, a file blocked before, or a report. Not read: files with a password, damaged files,
very large ones, and old `.doc`, `.xls` and `.ppt`. `holdUnchecked` holds those instead of letting them
through.

## Your Safety Matters

Everything is checked before it is saved, so the person it was meant for never gets the words, picture,
name, preview or notification of something blocked. They get a notice that names the sender and nothing
else about it (`safety/safety-protection.service.ts`, web and phone `components/safety/protection-notice`):

- **Block User**, **Report User**, **Block & Report**, **Dismiss**. A block is the person's own choice: it works
  at once and needs nobody's approval. The report carries the hidden content for the moderators by itself.
- One notice per person for one incident (`safety_incidents`); more attempts within 10 minutes add to it.
  In a group everyone decides for themselves, and can also tell the group's admins without being named.
- Five looks (shield, alert, card, glass, scan) chosen by what was hidden, or one for all. They follow light,
  dark and reduced motion, and people can switch the movement off.
- The bell, push and pop-up only say that something was hidden for your safety. No email is sent for it.
- The same person trying again and again against one other person (3 times in 30 days) opens an urgent
  case. Words, looks and these numbers: Console → Enforcement settings → Your Safety Matters.
- The sender reads that the message was not delivered and why in general, never the word or rule. The
  words stay in their own chat, where they can edit them or remove them.

**My Safety & Privacy** (Settings, web and phone): hidden from you, blocked people, reported people, your reports,
and who may write, call, send files or add you to groups: everyone, or people you know.
`network/contact-rules.ts` is the one place that decides it. An organization's owner and admins always count.
Someone reported never learns who reported them. A personal block is never shown as a suspension.

Limits: in groups you share, messages from someone you blocked are folded away, not removed. Tasks and
meetings at work are not affected by a block. Groups over 200 people get no notice one by one. A post to
everyone has no particular recipient, so nobody is notified.

## Activate or deactivate

A Console Admin can end any suspension at any moment, whatever its length, and also give back a
permanently disabled account. Any account can be closed for 1 day to a year, or until it is
activated, without a report about it. Both ask once, need a reason, are in the audit log and work
at once on every device and in connected apps. Security reviewers can deactivate, but not activate.
The same panel (`components/platform/safety-switch.tsx`) is on the safety dashboard, in Users and
suspensions, and on a person under Users & access.

## Suspended by SampConnect

What other people see when SampConnect restricts an account. It is something else than a personal
block: a block is private, needs nobody's approval and is never shown to anyone as a suspension.

| Status                   | Really in force                                      | Colour |
| ------------------------ | ---------------------------------------------------- | ------ |
| Under Security Review    | Locked, no end (`review`, or a critical incident)    | blue   |
| Temporarily Restricted   | Messaging or publishing limited                      | amber  |
| Suspended by SampConnect | Locked, with an end or until further notice          | red    |
| Permanently Disabled     | Disabled by a Console Admin                          | red    |
| Restriction Lifted       | Given back in the last days, for those who were told | green  |

- `shownStatus()` in `safety/enforcement.ts` reads the status from the real lock, limit or ban, so
  the badge can't differ from what the account may do. Words and colours: contracts
  `account-status.ts`.
- `safety/account-status.service.ts` decides who sees it (`GET /v1/safety/statuses`): colleagues,
  and in the personal network only people who share a chat or connection. An open profile asks for
  that one person with `ids`. Other workspaces get nothing.
- Never sent: the case, the violation, who reported, notes, evidence. A general reason only after a
  Console Admin approves it for that account (`disclose`); a new restriction starts without one.
- Told in the bell (`account_status`, never as a push or email): people with messages in a direct
  chat with the person in the last 90 days. The end is told to exactly those who heard the start.
  The Console can leave it out for each action, or turn it off in the settings.
- Refused by the server: calls with a locked or disabled account, adding it to groups, and new
  direct messages to a disabled one. A message to a suspended person waits until they are back.
- "SampConnect Security Announcement" is never automatic. A Console Admin opens the account, reads
  and changes the words, picks the workspace or everyone, and confirms. It ends by itself when the
  account is given back.
- An appeal changes nothing by itself. A longer suspension is told to the person by email as
  "extended following an administrative review".
- Screens: badge on every `Avatar` with a `userId`, `AccountStatusTag` beside names, the card on
  profiles and the bar in direct chats (web `components/safety/account-status.tsx`, phone
  `components/safety/AccountStatus.tsx`).

## Warnings and suspensions

Set in **Console → Safety & Misconduct Control Center → Enforcement settings** (Kunal, 2026-12-28):

| Confirmed violation | What happens                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------- |
| 1st, 2nd, 3rd       | not delivered, and an official warning: amber, orange, red. It stays until it is acknowledged |
| 4th                 | suspended for 2 days on every device; opens by itself                                         |
| next                | suspended for 7 days; opens by itself                                                         |
| next                | disabled without an end, until a Console Admin confirms it or gives it back                   |

- The number of warnings, the times, every text, the look (danger animation or calm), whether
  suspensions happen by themselves and whether people can appeal are settings.
- Every warning is a row in `safety_violations` with its number, category, case and the time it was
  acknowledged. The same send tried again is not a second violation.
- Violations stop counting after 90 days. Mild words count as one only when several come within 24 hours.
- Child safety and credible threats lock the account at once for review. Such cases carry a note that
  legal reporting duties may apply; nothing is reported outside automatically.
- Several harmless-looking messages that add up open a case for a person; they never count.

In the Console a person's page has **Unblock user** (one question, a reason, done on every device),
**Reset strike counter** (separate: the count goes to 0, nothing is unblocked), warn, suspend, extend or
shorten, stop publishing or messaging, dismiss a violation, notes and disable permanently. Nothing
removes history. Unblocking, shortening, resetting, dismissing and disabling need `safety.ban`.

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

Console group **Safety & Misconduct Control Center** (`web/components/platform/safety*.tsx`): dashboard,
library, languages, categories, cases, violations, suspended, banned, appeals, notifications,
settings, audit log, reports. Tests: `api/test/{trust-safety,safety-protection,safety-media,partner-safety,safety,company-doubles}.test.ts`.

## Not done

The starter lists need native-speaker review. Real phones and real mailboxes are not tried yet.
