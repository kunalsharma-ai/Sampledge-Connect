# LIVE NOW

Who is online in SampConnect at this moment: a section of its own, the same in the full app and inside the dashboards of the
panels. Everybody who is online is in it, connected or not, as far as they let it be seen. Every number and every name comes from
real connections ([presence](presence.md)); there is no sample person and no made-up number.

**Nobody is notified that somebody came online**: no bell, no pop-up, no sound, no push. The list only changes for whoever
has it open.

## Who is shown

`apps/api/src/network/live-now.service.ts`. The counts are made from the very list the viewer gets, so the two never disagree.

- **Online**: at least one device is connected, on any browser, tab or phone. Several devices are one person.
- **Recently active**: closed their last device within the last 30 minutes (`LIVE_RECENT_MINUTES`). The exact time is never sent.
- **Not shown**: the viewer themselves, people either side blocked or restricted, suspended, closed and waiting accounts, everybody
  under 18, colleagues-only accounts, organizations that closed themselves off, whoever hid themselves, and members who can't
  open LIVE NOW.
- A **stranger** is shown only if they are seen by everyone and can be found in search. Their card holds what their profile shows to
  everyone, from the same code as the Network's cards.
- **Activity**: the name of the game, only where the viewer has that section and the player doesn't hide from other
  players. That somebody is in a call is shown to their connections only. Never with whom, and never what is written.
- **Order**: connections first, then available, busy, away; within that shuffled anew for every viewer each hour, so it isn't
  always the same people on top. A list that was begun keeps its order to the end.

A connection gets **Message** (the existing chat) and, in the full app, a call. A stranger gets **Connect**, the
same request as in Network, with its limits, "Pending", Accept and Decline. Nothing connects two people by itself, and there
is no message before Accept.

## Keeping up

- When somebody closes their last device, the server waits 15 seconds (a reload is not leaving), then they are gone from the
  list. A device that vanishes without a word (no network, flat battery) drops out within 90 seconds.
- Somebody whose SampConnect is open but untouched for `liveAwayMinutes` leaves the list, and comes back with the first touch.
- Each server looks at everybody once in 4 seconds, however many screens are open; blocks, connections and privacy are applied
  for every viewer on every request. Pages of 24, a cursor, exact totals. Tested with 5,000 people online.
- An open, visible screen asks `beat` every 10 seconds: the numbers, and how the people on it are now. A hidden one asks
  nothing. Up to 50 people the list is refreshed quietly; further down a button offers the new list, so nothing jumps.
- Limit: 150 questions a minute for each person (`live_now`).

## The screen

`apps/web/components/live-now/`, data in `apps/web/lib/live-now.ts`. The top with the faces of people who are online, the
numbers, search and filters (country, language, interest, and in the full app your communities), the groups All online, Available,
Connections, New people and Recently active, the cards, and beside them **Community Pulse** and your requests.

Interests to filter by, and those named in the Pulse, are only the ones of the open list (`OPEN_INTERESTS`): what somebody typed
in themselves could say something about their health. The Pulse holds totals only; an interest is named when at least 3 people
online share it (`LIVE_TOPIC_MIN`), and what there is none of is left out.

Movement stands still for people who ask for less motion, and every status is also written in words. The phone app
has no screen for it yet; whoever uses the phone app is listed like everybody else.

## Privacy

**Who sees me here** on the screen itself, in Settings of a panel and in Privacy & visibility of the full app:

| Choice               | Kept in                                    | What it does                                                              |
| -------------------- | ------------------------------------------ | ------------------------------------------------------------------------- |
| Show me in LIVE NOW  | `presenceSettings.liveNow` = `nobody`      | Not listed and not counted, for anybody                                   |
| Who finds me there   | `liveNow` = `everyone` or `connections`    | With "connections", strangers never see them                              |
| Show what I am doing | `presenceSettings.liveActivity`            | Game and call are left out                                                |
| Available for a chat | my status Available / Busy                 | Shown as busy; connections can still write                                |
| Appear offline       | my status                                  | As everywhere: others see offline, and nothing says when they really left |
| Connection requests  | the privacy choice "who can send requests" | Off: people they don't know can't ask                                     |

Somebody whose badge is shown to nobody (`showOnline`) isn't listed either. What holds for members who chose nothing is
`liveVisibility`; for everybody else it is `everyone`. The [Terms](panel-network.md) and the questions say who sees it, for how
long, and how to leave it.

## MADP

MADP → SampConnect → LIVE NOW (`PATCH /v1/panel-network/admin/settings`):

| Setting                       | Usual      | What it does                                                                                     |
| ----------------------------- | ---------- | ------------------------------------------------------------------------------------------------ |
| `sectionsOff` with `live-now` | on         | The section and its routes are closed, and no member is listed. Also per group                   |
| `liveVisibility`              | `everyone` | `everyone` or `connections`, for members who chose nothing. Their choice wins                    |
| `liveAwayMinutes`             | 30         | 5 to 240 minutes without use until somebody leaves the list                                      |
| `requestsPerHour`             | 15         | 1 to 40 connection requests an hour, from any screen. The lower of this and the Console's counts |

New requests altogether (`connectionRequests`), reports and suspending people are the switches that were already there. In the full
app the Console switches it under Network settings (part `liveNow`), also for single accounts.

## API

| Route                            | Answers                                                                                       |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `GET /v1/network/live-now`       | counts, a page of people, the total, what there is to filter by, how you appear yourself      |
| `GET /v1/network/live-now/beat`  | the counts, and the state of up to 100 people on the screen (`null`: gone or no longer shown) |
| `GET /v1/network/live-now/pulse` | totals of games, cups, new members, jobs, communities, and shared interests                   |

Tests: `apps/api/test/live-now.test.ts`, `apps/web/lib/live-now.test.ts`, `apps/web/e2e/live-now.spec.ts`.
