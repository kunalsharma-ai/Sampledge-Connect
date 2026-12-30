# Tournaments and seasons

Stage 4 of the gamification brief (2026-12-17). Builds on the Games hub (`docs/games-hub.md`), the one rewards wallet (`docs/streaks.md`) and competitive points (`docs/game-competition.md`).

## Tournaments

- Set up in Games → Tournaments → New tournament (by default only the owner and admins; the owner can allow everyone). Name, description, one game, format, start time, round or window length (1 day to 1 week), most players and podium prizes (each at most the owner's cap).
- People sign up until it starts. The organiser or owner can start it early or cancel it (audit `games.tournament_created`, `games.tournament_cancelled`). With fewer than two players it cancels itself.
- **Knockout bracket**: players are seeded by this season's points (then who signed up first). Brackets are a power of two, with byes for the top seeds. In each round both players play the game; the better best verified result (`game_scores.points`) goes through. Same best: the earlier one wins. If only one played, they go through. If neither did, the higher seed goes through. Played matches settle once as `tournament` matches with the competitive rules (win/loss points, deductions only when the owner has them on, zero-balance policy). Ledger key `tournament:<id>:r<round>:<userId>`.
- **Best score**: everyone plays during the window and the best single result ranks (ties: earlier).
- When it finishes: 1st, 2nd and 3rd (knockout: final winner, final loser, the semi-final loser with the better result) get the prizes once, ledger key `tournament:<id>:prize:<userId>`.
- The sweep (every 10 s under the Games hub lock) starts tournaments, decides rounds, opens the next round and finishes. Each step is guarded by a revision number, so it never runs twice.
- Notifications: started, next round, knocked out, final result. They open Games → Tournaments.

## Open cups (SampConnect Network)

For everybody on the Network and in the panels, in Games and in Brain Arena. Service `open-cups.service.ts`, migration `204-open-cups`.

- **Weekly cups** are made by the server, once per section and week (`series`, unique): a **weekly cup** (Monday 00:00 UTC to Sunday, the best checked result of the week ranks, sign up at any time) and a **Friday knockout** (sign up until Friday 12:00 UTC, then one round a day, up to 64 players). `weeklyCups()` picks the games in turn from those strangers may play; games switched off in the settings are left out. A server that starts late in the week makes what can still be played.
- **Prizes** 300 / 150 / 75 points (`WEEKLY_PRIZES`), only when at least four people really played (`WEEKLY_MIN_PLAYED`), and only for places of people who played.
- **A cup of one's own**: any member may set one up, two at a time. It is for fun: no prizes, no match points, no description, and the name is checked like the chat of a match.
- **Who may take part** is decided by the rules of Find an Opponent (`MatchPeople`, docs/multiplayer.md): no teens, only sections that are on, closed accounts are taken out when it starts and when places are given. The same holds for the season board and its prizes.
- **Names**: players see each other's player names. Texts that several people read (results in the bell, the moments feed) never hold a real name.
- **Live**: whoever looked at the cups in the last 15 minutes is told when something changes, at most once in 1.5 seconds.
- Nobody gets a message about new cups; they stand on the first page of both sections and in the Gaming Arena.

Tournaments inside a company stay as described above.

## Seasons

- A season is a calendar quarter (default) or month, in UTC. Season points are all verified game points in the season (people who hid themselves from leaderboards are left out).
- `GET /v1/games/seasons/current`: label, dates, prizes, the top N, your own row and past champions.
- When a season ends, the sweep (at most every 10 minutes) pays the top three the owner's season prizes once per workspace (`game_seasons`, unique per workspace and key; ledger key `season:<key>:<userId>`) and notifies them. Past champions feed the Hall of Fame.

## Owner rules

Games → Game settings → Tournaments and seasons (owner only): tournaments on/off, who can set them up, highest prize per place (at most 500), most players, seasons on/off, length, the three season prizes (at most 500 / 300 / 150) and board size. `GET/PUT /v1/games/admin/tournaments`. Each save is versioned (`game_config_versions` area `tournaments`) and audited (`games.tournament_rules_changed`).

## API

`GET/POST /v1/games/tournaments`, `GET /v1/games/tournaments/:id`, `POST /v1/games/tournaments/:id/join|leave|start|cancel`, `GET /v1/games/seasons/current`, `GET/PUT /v1/games/admin/tournaments`. Live updates: socket `games:changed` scope `tournaments`.

## Code

- Contracts `packages/contracts/src/game-tournaments.ts` (pure bracket and season helpers, tested). API `apps/api/src/games-hub/tournaments.service.ts`, migration `127-game-tournaments`. Tests `apps/api/test/game-tournaments.test.ts`.
- Web `components/games/tournaments.tsx` (tab, season card, bracket, standings, create, owner rules), `lib/game-tournaments.ts`.
- Phone `app/games/tournaments.tsx` (season board, lists, sign up/leave, bracket, standings), `lib/gameTournaments.ts`. Setting one up is on web.
