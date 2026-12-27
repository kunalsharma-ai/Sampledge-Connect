# Phone and web: feature checklist

Kept up to date with every stage of the phone redesign (Kunal 2026-12-27). First filled in on
2026-12-27 by opening about 80 phone screens in the phone's web preview and reading the code.

**Status**: Full = the phone does what the web does · Partial = works, with the gaps named ·
Missing = not on the phone · Looks broken · Doesn't work · By permission = shown only to some roles.

**Checked**: Preview = opened in the phone's web preview, with no overlaps or controls off the
screen at 320, 390 and 430 px. Flow = also used step by step there. Device = on a real phone
(nothing yet). A Full status comes from the code and the preview, not from a device.

## Navigation and home

| Feature                                 | Status  | Checked    | Gaps / next                                                        |
| --------------------------------------- | ------- | ---------- | ------------------------------------------------------------------ |
| Five fixed tabs, Connect hub, shortcuts | Full    | Flow       | Android Back key and gestures need a device                        |
| Opening a chat of the other account     | Full    | Flow       | Was broken: threw people to Home or My Space                       |
| Notification opens its exact item       | Full    | Unit tests | Was broken: old taps replayed; push needs a device                 |
| Home cards, mood, search                | Full    | Preview    |                                                                    |
| Search over everything                  | Full    | Preview    |                                                                    |
| Notification centre                     | Partial | Preview    | Comments, likes, events and reminders are not filters of their own |

## Talk

| Feature                                                               | Status  | Checked | Gaps / next                                                                              |
| --------------------------------------------------------------------- | ------- | ------- | ---------------------------------------------------------------------------------------- |
| Chats: replies, reactions, edit, delete, pin, star, forward, schedule | Full    | Preview |                                                                                          |
| Chat list                                                             | Partial | Flow    | Rows of the other account show "Work chat" or "Outside chat", not the last message       |
| Files, photos, voice, video                                           | Partial | Preview | No pause and resume of one upload (file-sharing.md)                                      |
| Typing                                                                | Partial | Preview | No "recording audio" or "sending a file"                                                 |
| Groups and channels, roles, invite links                              | Full    | Preview |                                                                                          |
| Voice and video calls                                                 | Partial | Preview | No floating call window over the app, no system call screen (CallKit, ConnectionService) |
| Call log, recordings, transcripts, minutes                            | Full    | Preview |                                                                                          |
| Contacts, team status                                                 | Full    | Preview |                                                                                          |

## Work

| Feature                                | Status  | Checked | Gaps / next                                            |
| -------------------------------------- | ------- | ------- | ------------------------------------------------------ |
| Projects                               | Missing |         | Tile led to a "planned" page; hidden until it is built |
| Tasks and approvals                    | Full    | Preview |                                                        |
| Calendar, meetings, booking pages      | Full    | Preview |                                                        |
| Work Analytics                         | Full    | Preview |                                                        |
| Knowledge Hub                          | Partial | Preview | Simple editor; web has the full one                    |
| Vault, storage                         | Full    | Preview |                                                        |
| My Apps (SampForce, SampCrew and more) | Full    | Preview | Sign-in hand-over needs a real workspace app           |

## Social

| Feature                                       | Status        | Checked | Gaps / next                                       |
| --------------------------------------------- | ------------- | ------- | ------------------------------------------------- |
| Feed, posts, reels, my content                | Full          | Preview |                                                   |
| Stories                                       | Full          | Preview |                                                   |
| People, requests, followers, invites          | Full          | Preview |                                                   |
| Communities                                   | Full          | Preview |                                                   |
| My Calendar, celebrations                     | Full          | Preview |                                                   |
| Publishing, Avatar Studio, streaks, insights  | Full          | Preview |                                                   |
| Games, Brain Arena                            | Partial       |         | Owner editors and the control centre are web only |
| Your Voice (feedback)                         | Partial       | Preview | Team numbers and settings are web only            |
| VibeLive, Learning Hub, new Games, My Journey | Other threads |         | Connect already has a place for them              |

## You and your workspace

| Feature                                                | Status        | Checked | Gaps / next                                            |
| ------------------------------------------------------ | ------------- | ------- | ------------------------------------------------------ |
| Profile, Scan Profile, availability                    | Full          | Preview |                                                        |
| Settings, appearance, themes, icons, language          | Full          | Preview | About a third of the words are translated per language |
| Privacy, two-step, devices, sign-in methods            | Full          | Preview | App lock needs a device                                |
| Admin: members, audit, branding, integrations          | By permission | Preview | Owner and super admins; the server checks too          |
| Business inbox, CRM, campaigns, broadcasts, automation | By permission |         | Shown to people given them                             |

## Speed

Measured 2026-12-27 in the web preview, light test account, before and after:

| Step                        | Requests before | After | Limit |
| --------------------------- | --------------- | ----- | ----- |
| Open the app, first seconds | 118             | 84    | 85    |
| Open Connect                | 14              | 0     | 0     |
| Open Messages               | 9               | 8     | 8     |
| Open a chat                 | 11              | 5     | 6     |
| Open Notifications          | 5               | 0     | 0     |

- Your plan and Business seat are read once per account and shared (`lib/sharedLoad.ts`), not once
  per button. Use it for anything many components read.
- The same read asked twice at one moment is one request (`HttpTransport`), unless the server sent
  news in between.
- The other account's chats are re-read at most every 15 seconds, and not in the background.

## Stages

1. Navigation, jumps, off-screen controls (this one).
2. Speed: list tuning, repeated requests, moving pictures at rest, time to open a chat.
3. Chats and calls: last message for every row, richer typing, floating call.
4. Notification filters, Projects.
5. Feed, communities, calendar, settings polish.
6. Full regression, large text, screen readers, real Android and iPhone.
