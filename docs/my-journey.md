# My Journey

One private place for habits, goals and personal growth, on the Connect side of the web and phone apps (section `journey`). Both of a person's linked accounts show the same journey: it belongs to the network identity, like streaks, so an employer's workspace never holds it.

| Part                              | Where                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------- |
| Rules, types, request schemas     | `packages/contracts/src/journey.ts`, `journey-logic.ts`, `journey-view.ts`      |
| API `/v1/journey/…`               | `apps/api/src/journey/`, migration `160-my-journey`                             |
| Web                               | `apps/web/components/journey/`                                                  |
| Phone                             | `apps/mobile/src/components/journey/`, one route `/journey?section=…&id=…`      |
| My Calendar, MySpace, Tasks, menu | a calendar layer, a widget, "Send to Tasks" on a goal's steps, the Connect menu |

Sections: Overview, Habits, Goal Studio, Planner, Calendar, Streaks, Focus Zone, Growth Garden, Life Balance, Future Me, Vision boards, Journal, Challenges, Sharing and groups, Achievements, Analytics, Reports, My Year, Settings.

## Privacy

Everything is private until its owner shares one thing with named people or groups. No admin and no Console account can read a habit, goal, journal page, plan or picture: there is no path in the API for it, and every query is held to the caller's own records. Notifications name a habit or goal only to its owner. "Take out my data" is always available, whatever the plan, and "Delete my journey" removes every record and file. The journal can never be shared.

## What counts

- **One record per habit and day** (unique index). A change sends the day's whole value, not "+1", so retries and two devices can't count twice.
- **Late entries**: up to 7 days back. Streaks and history take them; points only come for today and yesterday.
- **Changing a habit** keeps the old plan for the days before (`past`), so history is never rewritten.
- **Streaks**: rest, protected, paused and unplanned days are stepped over, never counted as done. "Times a week/month" habits count whole weeks or months. A missed day is covered only when the person presses Protect, while the month's credits last, and shows as protected.
- **Points** go through a ledger (`journey_events`, unique key): each thing once, taken back when it is undone, at most 200 a day. Levels, badges and frames follow from it and are cosmetic. A badge stays once earned.
- **Goals**: progress comes from milestones, steps, a number, linked habits or by hand, as the person chose. Finishing a part never marks the goal reached; the person does.
- **Growth Score** (0 to 100): habits, goals, milestones, the week, the month and challenges, with the person's own weights. A part with nothing to measure is left out. No score is shown until something can be measured. It is a personal measure, not a medical or psychological one, and the app says so.
- **Focus** minutes are measured by the server between start, pause and finish.
- **Challenges** count each person's real finished days in the linked habit.
- **Points in the SampConnect streak system**: a day in My Journey adds the Console's points there once a day (see [streaks.md](streaks.md)).

## Offline

Changes go through each app's queue. `overlayJourney` (contracts) draws the waiting ones over the last saved state with the same rules the server uses. Past days, badges and points wait for the server's answer. Every change ends with one live event (`journey:changed`), so other devices reload.

## Sharing

A share holds only what it points at, never a copy. What it shows is read from the owner's records each time, so making it private, archiving or deleting it ends it at once. Only connections and colleagues can be invited. Only people who joined a group see what is shared to it, and people taken off see nothing any more. Someone in a challenge can hide their own progress from the others.

## Files

Pictures (PNG, JPEG, WebP, GIF) for boards, habits and the journal, and documents for goals; 10 MB each, within the tier's storage. Large photos are made smaller by the web app first. A file is uploaded, then belongs to what uses it; one that is taken off is deleted, and one never used goes after a day. Files are served only through a signed-in request.

## Reminders

A sweep each minute, on one replica, reads only rows whose time has come (partial indexes). Habits remind at their own times and stay silent once the day is done; goals before each date; the evening for an open streak and for the week's, month's or year's review. A reminder more than 3 hours late (the server was down) is skipped. They follow the person's notification settings and quiet hours; email is off until switched on. Opening one leads to the thing it is about (`journeyTarget`).

## Console

- **Plans → features**: `journey.hub` turns the section on or off. The parts are `journey.habits`, `goals`, `planner`, `focus`, `growth`, `journal`, `vision`, `challenges`, `sharing`, `analytics`, `export`, `themes` and `plus`. They follow the usual order: Console, then the workspace, then the person ([feature-control.md](feature-control.md)). Turning a part off hides it and keeps its data.
- **Features → My Journey**: limits of the two tiers (`journey.plus` picks the higher one), protection credits a month and the daily points. It shows totals only.

## Not included

Home-screen widgets of the phone (outside the app) need a native module and a new store build. The quick action widgets are in MySpace on the web and phone. No AI is used anywhere: the SMART helper is a set of questions.

## Tests

`packages/contracts/src/journey-logic.test.ts` and `journey-view.test.ts` (rules, offline drawing, links), `apps/api/test/journey.test.ts` (API, privacy, sharing, reminders, limits), `apps/mobile/src/lib/notification-routes.test.ts`.
