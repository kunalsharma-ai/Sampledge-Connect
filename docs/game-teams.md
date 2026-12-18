# Teams, team leaderboard and team battles

Stage 3 of the gamification brief (2026-12-17). Builds on the Games hub (`docs/games-hub.md`), the one rewards wallet (`docs/streaks.md`), competitive points (`docs/game-competition.md`), game-room chat and gaming names.

## Teams

- Anyone can start a team unless the owner limits it to admins. A team has a unique name (3 to 20 characters, case-insensitive per workspace), an emblem (`TEAM_EMOJIS`), a colour (`TEAM_COLORS`), a description and a visibility: **public** (listed under Open teams, anyone can join) or **private** (only invited people see and join it).
- The creator is captain. The captain edits the team, invites people (`/v1/games/invitable` picker), removes members, hands the captaincy over and challenges other teams. When the captain leaves, the longest-standing member becomes captain. When the last member leaves, the team closes. The owner can close any team (audit `games.team_closed`).
- Limits from the owner rules: most members per team, teams per person. Joining is one atomic update with a size guard, so two people can't both take the last place.
- Names shown are gaming names (`game_prefs.gamerName`) or first names.

## Team points and leaderboard

- Team points are the verified game points (`game_scores`) members earned **after joining** that team. Nothing is entered by hand and leaving takes a member's later points with them.
- `GET /v1/games/teams/board?period=week|month|all`: rank, points, games played, wins, members and members who played in the period. Ties go to more points, then more wins, then the team formed first. Cached in Redis for 30 s (`gtb:<tenant>:<period>`) and cleared on every team change.
- A team page shows points this week/month/all time, games played and won, participation this week, the team's playing streak (days in a row at least one member played), battle record (wins, losses, draws, current and best run), ranks and team badges (`TEAM_BADGES`: Full squad, Busy bees, First victory, Battle-hardened, Unstoppable).

## Team chat

`POST /v1/games/teams/:id/chat` opens the team's private channel (reuses `ConversationsService.gameRoomChat` with room id `team:<id>`). Members are kept in line with the team on every join, leave and removal. Web opens it in Messages, the phone opens the conversation.

## Team battles

- A captain challenges another team: one game or every game, stakes (easy/medium/hard), a window (1 day, 2 days, 3 days or 1 week) and a message. Both sides need the owner's minimum members, no person may be in both teams, and each team has a cap on running battles.
- The other captain accepts or declines within 24 hours; the challenger can withdraw. Unanswered challenges expire. On accept the members of both sides are frozen and the window starts.
- Score = verified points members earned in the window (for the chosen game, or all games). Live on both sides with the top players.
- Settling (Games hub sweep every 10 s, under a Redis lock): the battle moves to `settling` once, scores are counted to the end of the window and each member **who played** gets a line from the competitive rules, row `team` (`settleMatch`): win / loss / draw points, deductions only when the owner has them on, zero-balance policy, never below the floor. Members who didn't play gain or lose nothing, and a 0–0 battle pays nobody.
- Points go to the one wallet with ledger key `battle:<id>:<userId>` (kind `match_win`/`match_loss`, ref kind `battle`), so a retry never pays twice. Team records are updated once, guarded by the battle's `result`.
- Notifications: challenge received (`game_invite`), battle started (`game_start`), result (`game_result`). Team invites are `game_invite` with id `team-invite:<id>`. They open Games → Teams on web and phone.

## Owner rules

Games → Game settings → Teams and team battles (owner only, `tenant.manage`): teams on/off, battles on/off, who can start a team, most members, teams per person, members needed to battle, battles at once. `GET/PUT /v1/games/admin/teams`. Each save is a new version in `game_config_versions` (area `teams`) and an audit entry `games.teams_rules_changed`. Battle points follow the competitive rules' team row (`docs/game-competition.md`).

## API

`GET/POST /v1/games/teams`, `GET /v1/games/teams/board`, `GET/POST /v1/games/teams/battles`, `GET /v1/games/teams/battles/:id`, `POST /v1/games/teams/battles/:id/accept|decline|cancel`, `GET/PUT/DELETE /v1/games/teams/:id`, `POST /v1/games/teams/:id/join|leave|decline|invite|remove|captain|chat`, `GET/PUT /v1/games/admin/teams`. Live updates: socket `games:changed` with scope `teams`.

## Code

- Contracts `packages/contracts/src/game-teams.ts`. API `apps/api/src/games-hub/teams.service.ts`, migration `126-game-teams` (collections `game_teams`, `game_battles`). Tests `apps/api/test/game-teams.test.ts`.
- Web `components/games/teams.tsx` (Teams tab, team page, battles, board, owner rules), `lib/game-teams.ts`.
- Phone `app/games/teams.tsx` (teams, invites, battles with accept/decline, board, create, team page with chat and challenge), `lib/gameTeams.ts`. Inviting people and owner rules are on web for now.
