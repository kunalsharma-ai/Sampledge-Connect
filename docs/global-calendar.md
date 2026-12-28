# Global events, clock and world clock

Part of [My Calendar](my-calendy.md): events shared with everyone, an organization, a team or chosen
people, next to a person's own private calendar. Web, phone and desktop, in work and personal
accounts.

## Where things are

| Tab                         | What                                                                              |
| --------------------------- | --------------------------------------------------------------------------------- |
| Calendar                    | Day, Week, Month, Year, Agenda, Timeline, Schedule, List; own and shared together |
| What's Happening Worldwide? | Search, trending, soon, by country and region, holidays by country                |
| World clock                 | Cities of your choice, up to 12                                                   |

The row under the date shows one calendar at a time (All, My Calendar, Global, Organization, Team,
Shared). Settings hides a whole layer. Neither deletes anything.

## Publishing

_Publish_ opens four steps: what, when, who, extras. One event is one record in `world_events`.
Nobody gets a copy: every calendar reads the same record, so an edit or a cancellation is there at
once. `world_event_people` holds a row only for somebody who did something (answered, saved, was
invited, asked to be reminded).

| Who sees it   | Meaning                                              |
| ------------- | ---------------------------------------------------- |
| Public        | Everyone on SampConnect, and anyone who has the link |
| Organization  | Everyone in the workspace                            |
| Department    | People whose profile names that department           |
| Team          | Members of a group                                   |
| Chosen people | Those invited by name, up to 200                     |

A private event is a personal one (_New event_). It is kept in `calendy_events`, apart from shared
events, so no setting can make it public.

Seats, answers, comments, invitations by guests and the guest list can each be switched off by the
organizer. The last seat goes to one person, however many press at once.

An event can have one video meeting. It is an ordinary meeting ([calendar](calendar.md)), moves and is
cancelled with the event, and is shown once.

## Who may publish

The stricter of two sets of rules wins (`CalendarPolicyService`).

- **SampConnect** (Console → Platform configuration → Global calendar): public events by admins,
  members and personal accounts are each at once, after approval, or off. At first: admins at once,
  the others after approval, 5 a day per person. Also comments on public events, and holidays by
  country.
- **The organization** (My Calendar → Settings, Super Admins): who may publish to the organization
  (at first admins), to a team or department (at first its members), and to everyone.

An approved event goes back to review when its words change, not when only its time does. The console
approves, refuses or takes down **public** events, also from people's reports. It can't open
organization, team, chosen-people or personal events.

Only the organizer changes an event; the organization's admins can also change or cancel what was
published to their organization, a team or a department. Chosen-people events are the organizer's alone.
The server checks this on every request; the apps only hide the buttons.

Audit log: `calendar.event_published`, `event_changed`, `event_cancelled`, `event_deleted`,
`comment_removed`, `policy_changed`.

## Sharing

A share is a link, `/e/<id>`. In a chat it becomes a card that is read for each reader, so it is always
up to date, and somebody the event isn't for sees no title or time. Outside the app `/e/<id>` shows
public events only; every other id answers the same "This event isn't public".

## Clock

Styles: digital, rings, analog, minimal, flip, glass. The clock follows the person's chosen time zone,
12 or 24 hours, date format and the colours in Settings. City times come from the device's time zone
data, so daylight saving is right on every date. The moving parts stop with reduced motion.

An event keeps the time zone it was made in and is shown in the reader's own.

## Holidays by country

From the open [date-holidays](https://github.com/commenthol/date-holidays) tables (CC BY-SA) that
ship with the server; no outside service is asked. Each country has its own list and nothing is
assumed for another. The screen names the source. The dates are updated with the package. These are
apart from the [special days](my-calendy.md#special-days) a person follows in their calendar.

## Reminders

Whoever answers, saves or asks is reminded, at the times they choose or the organizer suggested.
Every 30 seconds one server sends what came due and moves repeating events on to their next day
(`WorldJobs`). Someone who can no longer see the event isn't reminded.

## Files

Up to 5 files of 10 MB on personal and shared events. A file opens for whoever can open its event.
Files of an event that was never saved are removed.

## Notifications

Kinds `calendar_event` (new event for you, or from an organizer you follow), `calendar_invite`,
`calendar_update` (change, cancellation, answer, comment, review) and `calendar_reminder`. Each opens
its event. A public event is announced to the organizer's followers, not to everyone.

## API

| Route                                                 | What                                           |
| ----------------------------------------------------- | ---------------------------------------------- |
| `GET /v1/calendy/world/feed?from=&to=`                | Shared events for the calendar (400 days most) |
| `GET …/world/home`, `…/discover`, `…/holidays`        | The Worldwide tab, search in pages, holidays   |
| `GET …/world/options`, `PUT …/world/policy`           | What I may publish; the organization's rules   |
| `POST …/world/events`, `GET`, `PATCH`, `DELETE …/:id` | Publish, read, change, delete                  |
| `POST …/events/:id/cancel`, `/invite`, `/report`      | Cancel, invite, report                         |
| `PUT …/events/:id/me`                                 | My answer, reaction, saved, reminders, rating  |
| `GET …/events/:id/people`, `GET`, `POST …/comments`   | Participants, comments                         |
| `PUT`, `DELETE …/world/follows/:organizerId`          | Follow an organizer                            |
| `POST`, `GET /v1/calendy/files`                       | Files                                          |
| `GET`, `PUT /v1/platform/calendar`, `…/events`        | Console: rules and review                      |

`…/discover?list=work` is everything shared inside my organization, as Teams & Channels shows it
([community hub](community-hub.md)). A rating is one to five stars, for people who said they would go, once it has
started; the event shows the average.

On or off per plan or workspace in Feature management: `calendar.world` and `calendar.publish`.
Migration `154-global-calendar`.

## Limits

- Tested with 5,000 public events in one month: the calendar shows the busiest of them, and search
  finds the rest.
- Reminders while the app is closed need push set up ([notifications](notifications.md)).
