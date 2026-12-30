# Missions, Game of the Day and the gaming dashboard

Stage 2 of the gamification brief (2026-12-17). Builds on the Games hub (`docs/games-hub.md`), the rewards wallet (`docs/streaks.md`) and competitive play (`docs/game-competition.md`).

## Missions

- 23 original templates in `packages/contracts/src/game-missions.ts` (`MISSION_TEMPLATES`): daily, weekly and monthly, each with a difficulty, target and points.
- Each person gets a stable pick per period (`pickMissions`, seeded by person + period key). The Game of the Day mission is always first when it is on. Nothing is stored until a claim.
- Progress is counted on the server when someone looks, from verified results only: `game_scores` (play, wins, difficulty, daily challenges, perfect runs, points, variety, together, team, beat your best, Game of the Day), `game_matches` (1v1 challenge wins), `game_achievements` (new badges) and play days (streak).
- Claiming (`POST /v1/games/missions/claim {key}`) re-checks progress and pays once into the wallet via `StreaksService.giveXp` with ledger key `mission:<template>:<period>` (category `game`, ref kind `mission`). A repeat claim pays 0.
- Owner budget: most mission points per person per calendar month (at most and by default 1500). A claim over the budget pays what is left.
- Missions are optional: no reminders, nothing is taken away for skipping, periods follow the Games hub (UTC days, weeks from Monday, calendar months).

## Game of the Day

- A stable pick per workspace and day from games you can play alone or against the computer (`gameOfTheDay`). Owners can pin a game for a date.
- `GET /v1/games/game-of-the-day`: game, minutes, points per difficulty (Console → Game rewards base), mission bonus, players today, today’s top 10 (people who hid themselves from leaderboards are left out), your best and rank, and when it ends.

## Gaming dashboard

`GET /v1/games/dashboard`: your week/month rank (company boards), available and lifetime points, competitive net, playing streak, open missions, Game of the Day, recent badges and wins, 1v1 record, fair opponents for your most played two-player game, this week vs last week and this month vs last month, and plain-language insights that compare you only with your own past.

## Owner settings

Games → Game settings → Missions and Game of the Day: switches, missions per period, monthly budget, per-mission on/off and points (less than the template, never more), Game of the Day pins. `GET/PUT /v1/games/admin/missions`, `POST /v1/games/admin/game-of-the-day {day, game|null}`. Each save is a new version in `game_config_versions` (area `missions`) and an audit entry `games.missions_changed`. Owner only (`tenant.manage`).

## Screens

- Web: Game of the Day card at the top of Play, Missions tab, My dashboard tab (dashboard above the existing stats), owner settings. `components/games/missions.tsx`, `lib/game-missions.ts`.
- Phone: Missions tab opens `/games/missions` (Game of the Day, dashboard summary, missions with claim). `lib/gameMissions.ts`.
- Live: screens re-read on `games:changed`, `gameRoom` and streak changes.

## Tests

`packages/contracts/src/game-missions.test.ts`, `apps/api/test/game-missions.test.ts`.
