# My Calendar

Called My Calendy until 23 December 2026. The code, API paths and links still say `calendy`.

Each person's own calendar: personal events, reminders, birthdays, repeats, invitations and the
festivals and special days that matter to them. It is on the **Connect** side of the menu (web and
desktop: _My Calendar_; phone: Menu → Connect → _My Calendar_). It is separate from the work
[Calendar & Meetings](calendar.md), which it can show as a layer.

People with a work and a personal account always see the work account's My Calendar, so events never
seem to vanish when they move between the two.

## What it does

- **Views:** Day, Week, Month, Year, Agenda, Timeline, Schedule and List, with Back, Forward, Today,
  search and filters. Things at the same time sit side by side and never cover each other, and a
  new event says when it clashes. Drag an entry to another day or time (hold it on the phone).
- **Shared events, clock and world clock:** see [global events](global-calendar.md).
- **Done and put away:** mark a reminder done, postpone, duplicate, archive or export any event.
- **Look:** colours, background, compact rows, clock style, 12 or 24 hours, date format, first day of
  the week.
- **Events:** title, type (meeting, appointment, birthday, anniversary, deadline, personal, special
  occasion, reminder, something else), colour, date or several days, time, length, place, link,
  notes. Birthdays and anniversaries start as yearly, all day.
- **Repeats:** daily, weekly (chosen days), monthly, yearly, every N, until a date or a number of
  times. Edit or delete one day or all days. The 31st is skipped in shorter months; 29 February is
  kept on the 28th in other years.
- **Reminders:** up to 5 per event: at the start, 5, 15 or 30 minutes, 1 hour, 1 or 2 days, 1 week,
  or any custom time up to 4 weeks. All-day events remind at 9:00.
- **Invitations:** up to 50 people of the same workspace (personal accounts: connections). Guests
  see the event in their own calendar and answer Accept, Maybe or Decline; only the owner can change
  or delete it.
- **Meetings:** a "Meeting" event offers _Schedule a video meeting_, which opens the normal meeting
  scheduler. Meetings from Calendar & Meetings show here (Settings → Show my work meetings).
- **Birthdays** of people who share theirs come from [Celebrations](celebrations.md).

## Special days

`packages/contracts/src/special-days.ts` lists the days and `special-days-dates.ts` the dates of
those that follow the moon, from 2026 to 2035. There is no outside service. Each is one of:

| Mark    | Kind                     | Examples                       |
| ------- | ------------------------ | ------------------------------ |
| Dot     | Official holiday         | Republic Day (India)           |
| Ring    | Cultural occasion        | Diwali abroad, Valentine's Day |
| Diamond | International observance | Women's Day, Environment Day   |

The same day can be official in one country and cultural in another, so the mark follows the
countries the person chose (India, US, UK, Canada, Australia, UAE, Singapore; the first is guessed
from the time zone). Settings has a switch per category, regions of India, single hidden days, and
when to be told: the big ones (default), all or never; a week before, the day before (default), on
the day (default).

Dates that depend on sighting the moon can move by a day locally. **Before 2036** add the next
years to `special-days-dates.ts`.

## How it works

- An event is stored once with its rule. Devices and the server work out the days with the same
  code (`calendy.ts`, `calendy-view.ts`), so the calendar opens and works offline. Changes are queued
  and sent in order; a new event carries its own id, so it is never saved twice.
- The server keeps only the next reminder (`calendy_events.nextRemindAt`) and the next special-day
  reminder (`calendy_prefs.nextSpecialAt`), and checks every 30 seconds under a Redis lock. It writes
  the notification, sends it live, and pushes to every device, which is what arrives when the app is
  closed. A reminder is claimed before it is sent, so two servers never send it twice; reminders of
  events that are over are dropped.
- Live: `calendy:changed` (`events`, `prefs`, `seasons`) to the person's own devices and to guests.
- Notification kinds: `calendar_reminder`, `special_day` (category Reminders), `calendar_invite`,
  `calendar_update` (category Meetings). Tapping opens the event on its day.

## Privacy

Every read is filtered to the owner and the people they invited. Workspace owners, admins and
Console Admins have no screen or API to read anyone's events. The console controls availability.

## API

| Route                          | What                                                         |
| ------------------------------ | ------------------------------------------------------------ |
| `GET /v1/calendy?tz=`          | Your events, invitations and settings                        |
| `POST /v1/calendy/events`      | Add (`eventId` from the device)                              |
| `PATCH`, `DELETE …/events/:id` | Change or delete (owner)                                     |
| `POST …/events/:id/skip`       | Remove one day of a repeat                                   |
| `PUT …/events/:id/rsvp`        | Answer an invitation                                         |
| `PUT …/events/:id/done`        | Mark done, or not done                                       |
| `PUT /v1/calendy/prefs`        | Settings                                                     |
| `GET /v1/calendy/seasons?tz=`  | Occasion theme rules ([occasion themes](occasion-themes.md)) |

Features the console can turn on or off per plan or workspace: `calendar.personal`,
`calendar.reminders`, `calendar.invites`, `calendar.special_days`. Migration `134-my-calendy`.

## Limits

- 5,000 events per person, 50 guests per event.
- A work account can't invite someone from another organization to a personal event. Use a meeting
  with a guest link for that.
- Closed-app reminders need push set up ([notifications](notifications.md)) and notifications
  allowed on the device.
