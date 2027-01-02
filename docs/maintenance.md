# Maintenance mode and announcements

What Console Admins tell the people who use SampConnect. In the console:
**System management → Maintenance & announcements**. Everyone with a console role can look; only
admins who manage the system (`system.manage`: Console Admin and Console Admin) can change it. Every
change is in the audit with who, when, and the settings before and after.

## Maintenance mode

Turn it on now, or plan it: with a start time, people see "Planned maintenance" from the moment it
is saved and SampConnect pauses by itself at that time. **Expected end** is what people are told.
It opens again by itself only with **Open again by itself at that time**; otherwise it stays on
until an admin presses **Open again now**, however late it gets.

While it is on:

- **The apps behave as if they were offline.** Saved chats stay readable. What people write is
  kept on the device and sent when it is over, however long that takes: a refusal because of
  maintenance never uses up one of the attempts a queued change has.
- **Still working for everyone:** signing in and staying signed in, health checks, and calls from
  other systems that would lose something (Stripe, LiveKit, connector webhooks, broadcast links).
  The list is `OPEN` in `apps/api/src/system/maintenance.service.ts`.
- **The console keeps working**, and so do the workspaces chosen under **Workspaces that keep
  working**, so you can check everything before opening again. They still meet every normal
  permission check.
- Calls already running go on; nobody can start or join one. Background jobs keep running.
- The public website and the price list stay open.
- It isn't counted as errors in System health, so it sends no health alerts.

The server refuses everything else with `503 UNAVAILABLE` and `details.reason: 'maintenance'`,
over REST and the live connection. Each API server looks at the setting every two seconds and
keeps the last known one while the database is away. `retryAfterMs` (1 to 10 minutes) is for apps from
before this feature: they count attempts, so they are asked to come back far apart.

## Announcements

A strip at the top of the app: title, text, an optional https link, and when it shows. For
everyone, every workspace, every personal account, chosen workspaces or chosen plans. One shows at
a time. Closed once, it stays closed on all of the person's devices; changing its title or text
shows it again. The console counts how many people closed it, not who.

The texts you type are shown as typed. The standard text around maintenance is translated.

## For developers

| What                                                 | Where                                                                                                    |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `GET /v1/system/status`                              | Public: maintenance on or planned (sign-in pages)                                                        |
| `GET /v1/system/notices`                             | Signed in: maintenance and your announcements                                                            |
| `POST /v1/system/announcements/:id/dismiss`          | Close one                                                                                                |
| `GET /v1/platform/notices`                           | Console: everything                                                                                      |
| `PUT /v1/platform/notices/maintenance`               | Console: turn on, plan, turn off                                                                         |
| `POST, PUT, DELETE …/platform/notices/announcements` | Console                                                                                                  |
| `system:changed`                                     | Live event to everyone; apps refetch after a random wait of up to 5 seconds                              |
| Data                                                 | `platform_settings` (`maintenance`), `platform_announcements`, `announcement_dismissals` (migration 145) |

A new route that must work during maintenance needs an entry in `OPEN`. A new client queue must
use `isMaintenanceError` (web) or `failureKind` (phone), so it waits without counting attempts.
