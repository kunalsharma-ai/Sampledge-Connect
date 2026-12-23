# Modules 14 to 29: gap report and build order

Audit of the "Additional advanced features" part of Kunal's brief of 2026-12-23, against `main` at
`0ed4c3d`. It was done by reading the docs and searching the code; the app was not run, and phone
screens were checked less deeply than web and server. Nothing here is built yet.

**Exists** = works today, do not rebuild. **Partial** = extend what is there. **Missing** = no code
found.

## Summary

Most of these modules already exist under other names. The new work is mainly finishing and joining
things up. Five gaps matter most:

1. **The bell is incomplete.** Missed calls, meeting changes and reminders, and "added to a group"
   are sent as pushes only (`pushToUsers`) and never stored in the notification list. Missed calls
   do appear in the Calls log.
2. **Search will not scale.** Messages and notes are searched with unindexed patterns (`$regex`),
   stopped after 2.5 s for messages. Adding more content types on top would make it slower.
3. **No sign-in alerts, and no rule to require two-step verification** for a workspace.
4. **Translation is far from complete.** 785 texts are registered and under half are translated;
   only 62 of 385 web component files use translation at all.
5. **No maintenance mode, system announcements or configuration rollback** in the console.

## Module by module

| Module                                                                                                               | Exists                                                                                                                                                                                       | Partial                                                                                                                                               | Missing                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **14 SampAlert** ([notifications](notifications.md))                                                                 | All/Unread/Active filters, read, done, delete, mark all read, preferences, chat mute, quiet hours, sounds, priority, click to the exact place, live sync                                     | Grouping (pop-ups only, not the list); missed calls, meetings and group adds (push only)                                                              | Mark as unread, archive, Read filter, category filters, document and note sharing kinds, clean-up of old notifications                                   |
| **15 SampFind** ([search](search.md))                                                                                | Messages, people, chats, files, tasks, meetings; sender, date, chat and "has" filters; highlighting; recent searches; search in a chat                                                       | Notes (own search inside Knowledge Hub only); suggestions (people only); file types                                                                   | Games, achievements, announcements, calendar blocks, SampVault, text inside documents                                                                    |
| **16 Profile and presence** ([profiles](profiles.md), [presence](presence.md))                                       | Photo, cover, bio, skills, birthday, time zone, working hours, all six availability states, privacy per part, QR card                                                                        | Department and designation (set, not shown everywhere); privacy choices do not name "external guests" separately                                      | Profile themes and optional profile effects                                                                                                              |
| **17 Chat and social** ([messaging](messaging.md), [groups](groups.md))                                              | Reactions, replies, threads, forward, pin, save, copy, share, search, scheduling, expiry, backgrounds, polls, group roles, invite links, voice and video messages, translation, reminders    | Drafts (stay on one device on web); voice speed (web yes, phone no); group history (lines in the chat, no list); group permissions (three settings)   | Approval to join a group, PDF and Office previews, picture gallery with next/previous                                                                    |
| **18 Communities** ([network](network.md))                                                                           | Create, describe, public/private, roles, groups as channels, announcements, invites, join approval, members, moderation, organization off switch                                             | Polls (from the chat)                                                                                                                                 | Categories, events, activity feed, a separate professional community type                                                                                |
| **19 File collaboration** ([storage](storage.md), [file sharing](file-sharing.md))                                   | Resumable multi-file upload, ZIP download, delete, checksums, quotas, multi-step approvals (Tasks)                                                                                           | Recovery (notes only); versions (notes only); image previews                                                                                          | File versions, compare, tags, duplicates, expiry reminders, activity log, comments, secure links with password/expiry/view-only, ownership transfer, OCR |
| **20 SampCal extras** ([calendar](calendar.md))                                                                      | Availability, find a time, busy warnings, recurring meetings, invites, RSVP, cancellations, colours, booking links, join from calendar, schedule from a chat, outside calendars (busy only)  | Sharing (colleagues see busy times only); time zones; agenda (text only)                                                                              | Several personal calendars, sharing with details, drag to reschedule, agenda files, daily summary                                                        |
| **21 Competitive gaming** ([tournaments](game-tournaments.md), [missions](game-missions.md), [teams](game-teams.md)) | Daily/weekly/monthly missions, tournaments with brackets, seasons, team battles, leaderboards, rooms, rematch, badges, XP, levels, streaks, sharing, personal bests, server-checked scores   | Match history and summaries; recommendations; practice (Brain Arena); department (shown on the board)                                                 | Automatic weekly/monthly tournaments, department competitions, spectator mode, replay viewer                                                             |
| **22 Personalization and accessibility** ([appearance](appearance.md))                                               | Light/dark/system, 22 palettes, own colours, sidebar styles, text size, density, motion setting, sounds, shortcuts, axe checks in CI                                                         | Reduced motion (see risks); date and number formats (follow the language)                                                                             | High contrast, skip link, separate date/time/number choices                                                                                              |
| **23 Multilingual** (`packages/i18n`)                                                                                | 37 languages, right-to-left, synced choice, format helpers                                                                                                                                   | Coverage: header, sign-in and home done; most other screens English                                                                                   | Translated pushes and emails, console language management                                                                                                |
| **24 Security** ([sign-in](sign-in.md), [safety](safety.md))                                                         | Authenticator and email codes, recovery codes, password reset, device list and sign-out, other devices signed out on password change, block, report, spam rules, rate limits, session policy | Fuller sign-in history (a short list was in Sign-in methods); one-tap "sign out everywhere" (admins have it for members, people don't for themselves) | New-device alerts, workspace two-step rule, passkeys                                                                                                     |
| **25 Desktop** ([desktop app](desktop-app.md))                                                                       | Tray, close to tray, start at login, notifications, unread badge, shortcuts, search, single window, background sync, reload after a crash                                                    | Updates (work, but off by default and only a dialog on request)                                                                                       | Quick reply, "update ready, restart now" notice                                                                                                          |
| **26 Help Center** ([help center](help-center.md), [feature help](feature-help.md))                                  | Guides, FAQs, info marks, questions to admins and support                                                                                                                                    | Coverage: no guide for Games, Brain Arena, Streaks or Calendar as sections; short guides, not manuals                                                 | Console editing of articles, getting-started and troubleshooting guides                                                                                  |
| **27 System health** ([monitoring](monitoring.md))                                                                   | Prometheus metrics, health checks, console counts (people, messages, calls, storage), app error reports, games insights                                                                      | Response times and error rates (collected in memory, not shown per module)                                                                            | Daily/monthly active trends, history, feature use, alerts, upload/download activity                                                                      |
| **28 Admin extras** ([entitlements](entitlements.md), [feature allocation](feature-allocation.md))                   | Features by client, plan, role, group and person; limits, storage, file rules, session policy, menus, history with before/after, audit                                                       | Preview (allocation board); theme, calendar and notification rules (workspace settings, not console)                                                  | System announcements, maintenance mode, configuration backup, publish step, one-click rollback                                                           |
| **29 Onboarding**                                                                                                    | Welcome greeting, profile strength, permission prompts, language and theme before sign-in, shortcut tips                                                                                     | –                                                                                                                                                     | First-run setup, feature tour, replay, "new" tips                                                                                                        |

## Duplication to avoid

- **SampAlert** is the Notifications screen renamed, and **SampFind** is Universal Search renamed. No
  second section, store or menu entry for either.
- **Achievements** already live in Streaks, Games and Celebrations. Search and sharing should read
  those, not create a fourth store.
- **Document approvals** must use Tasks & Approvals; **file limits** must use the existing storage
  quotas and file rules.
- **Communities** stay in the network account. A professional community belongs to the workspace
  account, with its own membership, not a flag that mixes the two.
- **System announcements** are console to everyone. They are separate from Business Broadcasts
  (customers) and announcement channels (one workspace).
- **Tournament and mission schedules** extend the existing game settings.

## Risks

| Risk                           | What to do                                                                                                                                                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search leaking private content | Every result type filters by permission in its own query, on the server, and has a test with a user who must not see it. Temporary, deleted and hidden messages stay out.                                                                            |
| Search load                    | Add an index first and compare it on realistic data. MongoDB text indexes match whole words, so partial-word search needs a deliberate choice.                                                                                                       |
| Public file links              | The largest new exposure. Random tokens stored hashed, expiry on by default, password attempts limited, revocation, access log, workspace off switch, legal holds respected. "View only" discourages copying but cannot prevent screenshots; say so. |
| File previews and OCR          | Files are untrusted. Render PDFs in the browser in isolation; run OCR and Office conversion in a separate container with time, page and memory limits. Tesseract is free and self-hosted.                                                            |
| Health figures                 | Current counters reset on restart and are per server copy. Store hourly totals in MongoDB. Counts only, no message content or names.                                                                                                                 |
| Rollback of settings           | Restore must pass the same permission checks as a normal change, never include secrets, and never re-open access that security rules removed.                                                                                                        |
| Maintenance mode               | Console sign-in and health checks must keep working, and queued offline messages must wait, not fail.                                                                                                                                                |
| Notifications                  | Storing more kinds grows the collection, which has no clean-up. Add retention with the new kinds.                                                                                                                                                    |
| Reduced motion                 | The in-app "Reduced" choice does not reach most Motion animations: `providers.tsx` follows only the device setting. A small, real accessibility bug.                                                                                                 |
| End-to-end encryption          | Not provided, and documented as such. It conflicts with search, compliance archive and multi-device history, so it needs its own design decision. Do not advertise it.                                                                               |
| Game spectating and replay     | Must not reveal hidden hands or answers, and must keep the "no server loop" rule.                                                                                                                                                                    |

## Build order

Each row is one pull request, with web and phone together where both apply, targeted tests and
screenshots. "Waits for" names work already running in other threads on the same files.

| PR                                               | Contents                                                                                                                                  | Waits for                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| **Wave 1: safety and foundations**               |                                                                                                                                           |                          |
| 1 ✓                                              | Sign-in protection: new-device alert (bell, push, email), own sign-in history, sign out everywhere, workspace two-step rule               | –                        |
| 2 ✓                                              | SampAlert: store missed calls, meetings and group adds; Read and category filters; mark unread; archive; list grouping; retention; rename | –                        |
| 3                                                | SampFind server: index, notes, games, achievements, announcements, permission tests                                                       | Knowledge Hub sharing    |
| 4                                                | SampFind screen: suggestions, file-type filter, history controls, rename                                                                  | 3                        |
| 5                                                | Accessibility: reduced-motion fix, high contrast, skip link, date/time/number choices, wider axe checks                                   | UI overlap fixes         |
| **Wave 2: running the platform**                 |                                                                                                                                           |                          |
| 6                                                | System health: hourly totals, response times and errors per module, active-people trends, feature use                                     | –                        |
| 7                                                | Health alerts with thresholds, sent to console admins                                                                                     | 6                        |
| 8                                                | Maintenance mode and system announcements                                                                                                 | Console admin control    |
| 9                                                | Configuration snapshots, preview as a workspace, publish, rollback                                                                        | 8, Console admin control |
| **Wave 3: everyday features**                    |                                                                                                                                           |                          |
| 10                                               | Chat gaps: join approval, group activity list, voice speed on phone, synced drafts, gallery                                               | Chat layout fixes        |
| 11                                               | PDF preview in chat, Files and SampVault (one shared viewer)                                                                              | SampVault                |
| 12                                               | SampVault versions, tags, duplicates, activity, ownership transfer                                                                        | SampVault                |
| 13                                               | Secure links: password, expiry, view only, access log                                                                                     | 12                       |
| 14                                               | Document comments, approvals through Tasks, expiry reminders                                                                              | 12                       |
| 15                                               | SampCal: more calendars, sharing levels, drag to reschedule, agenda files, daily summary                                                  | SampCal                  |
| 16                                               | Desktop: quick reply, update notice, idle RAM and CPU measured                                                                            | –                        |
| **Wave 4: social and play**                      |                                                                                                                                           |                          |
| 17                                               | Communities: categories, events, activity feed                                                                                            | –                        |
| 18                                               | Professional communities inside a workspace                                                                                               | 17                       |
| 19                                               | Automatic weekly/monthly tournaments, department competitions, match history                                                              | Brain Arena              |
| 20                                               | Spectator and replay for games with no hidden information                                                                                 | 19                       |
| 21                                               | Profile themes and optional effects                                                                                                       | –                        |
| **Wave 5: finish once names and screens settle** |                                                                                                                                           |                          |
| 22                                               | Help: missing guides, getting started, troubleshooting, console editing (cleaned HTML, versions)                                          | New sections             |
| 23                                               | First-run setup, skippable tour with replay, "new" tips                                                                                   | 22                       |
| 24                                               | OCR and Office previews in a separate container                                                                                           | 11, 12                   |

**Translation runs alongside:** about one batch per wave (chat and calls; settings and calendar;
files and knowledge; games, then pushes and emails), with a CI check that new screens use it. Until
a language is complete, show its progress in the picker.

## Decisions for Kunal

None blocks wave 1. These defaults will be used unless Kunal says otherwise:

1. The two-step rule is **off** by default, and each workspace owner turns it on.
2. Public file links are **off** by default for each workspace.
3. Read notifications are removed after **90 days**; unread ones are kept.
4. Passkeys, document comparison and end-to-end encryption are left for a later, separate decision.
