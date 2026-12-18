# Games control centre, insights and alerts

Stage 6 of the gamification brief. Everything here reads verified data only (scores, matches, wallet lines, settings versions); nothing is estimated.

## Owner control centre (web: Games → Game settings)

`GamesControlService` (`apps/api/src/games-hub/control.service.ts`), owner only (`tenant.manage`).

- `GET /v1/games/admin/overview`: one status row per module (games, competitive points, deductions, disputes, missions, Game of the Day, teams, battles, tournaments, seasons, trophy room, mystery box, feed/Hall of Fame) with on/off, its rules version and the anchor of its editor on the page, plus the latest changes from `game_config_versions` (area, version, who, when).
- `GET /v1/games/admin/insights`: last 30 days: members, players (7 and 30 days) and participation, games played, a weekly series, top games, points (play, won, lost, prizes), competition counts (matches, disputes, battles, tournaments, teams, cheers) and wellbeing (people with more than 40 games in 7 days, share of points taken away vs given).
- Web: `components/games/control-centre.tsx` sits first in the Game settings tab; module chips scroll to the matching editor (`games-settings`, `competition-admin`, `missions-admin`, `teams-admin`, `tournaments-admin`, `fame-admin`). Rule edits stay in those editors (versioned + audited as before).

## Alert preferences (per person, web + phone)

`GamePrefsSchema` adds `competitionAlerts` (team invites, battles, tournaments, seasons) and `cheerAlerts` (cheers on your moments), both on by default. `notifyGame(..., { pref })` drops people who turned that kind off. Saved with `PUT /v1/games/me/prefs`.

## Plan feature

`games.competitive` ("Teams, tournaments and rewards") in the feature catalogue. When a workspace's allocation turns it off, the server refuses: creating teams and battles, creating or joining tournaments, claiming missions, opening the mystery box and cheering. Reading boards and history keeps working. No rule means allowed.

## Phone

Captains invite people from the team page (same people list as room invites, `GET /v1/games/invitable`, server keeps only active workspace members). Owner editors and the control centre are web only for now.
