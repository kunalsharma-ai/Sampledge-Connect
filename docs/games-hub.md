# Games hub

The **Games** section (Social side of the menu, `ModuleId 'games'`, phone `/games`) is a
LinkedIn-style games corner: daily challenges, solo puzzles, games against the computer and
real multiplayer rooms with colleagues (work) or connections (personal account), with
leaderboards, badges and stats. In-chat games (docs/games.md) keep working as before and share
the same board engines.

All games are original. Names and looks are our own (for example _Four in a row_, _Fleet strike_,
_Sketch and guess_, _Number merge_, _Block drop_).

## Catalogue

43 games in six categories (`HUB_GAMES` in `packages/contracts/src/games-hub.ts`):

| Category             | Games                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Brain & puzzles      | Sudoku, Mine finder, Number merge, Memory match, Word search, Light switch, Mini crossword, Slide puzzle, Sequence memory, Pattern match |
| Trivia & knowledge   | General knowledge, Science, Business, Technology, Sports and History quizzes, Rapid fire, Word power                                     |
| Multiplayer & social | Tic-tac-toe, Four in a row, Ludo, Dominoes, Word chain, Guess the word, Sketch and guess, Scramble battle                                |
| Strategy             | Chess, Checkers, Fleet strike, Dots and boxes                                                                                            |
| Quick & casual       | Quick maths, Rock paper scissors, Reaction time, Number guess, Word scramble, Block drop, Solitaire                                      |
| Team building        | Workplace quiz, Team quiz battle, Two truths and a lie, Guess the colleague, This or that, Team Sudoku                                   |

Modes shown per game are only the ones it supports: Solo, Vs computer (Easy/Medium/Hard), Two
players, Group, Team vs team. Daily challenges: Sudoku, Light switch, Mini crossword, Word
scramble (same puzzle for everyone in the workspace that day, one try, streaks).

## How it keeps the server light

Kunal's requirement: games must not load the server's RAM or CPU.

- **Solo and vs-computer games run on the device.** The phone or browser keeps a short move log.
  The server stores only a small session row and, once, at the end replays the log with the same
  pure rules (`replaySolo`) to check the score. The computer opponent also runs on the device;
  its moves are in the log and only checked for legality. The log is deleted after scoring.
- **Rooms have no server loop and no in-memory state.** A room is one MongoDB document. Each
  action loads it, applies the pure `applyRoomAction`, and saves with a version check
  (optimistic concurrency, no locks). Timers are deadlines: devices send `tick` when one passes,
  and a 10 s sweep (one instance, Redis lock) moves stale rooms on.
- **Sketch strokes live in Redis** for 3 hours (capped list), never in MongoDB.
- **Cleanup is automatic**: lobbies expire after 24 h, idle games end after 7 days, finished rooms
  and sessions are removed by TTL indexes after 30 days. Scores are compact rows.
- Rate limits: `game_action`, `game_create`, `game_draw`.

## Rooms

`POST /v1/games/rooms` (idempotent on `clientId`), `POST /v1/games/rooms/:id/actions` with
`join | decline | leave | start | cancel | invite | remove | team | move | tick | rematch` and the
`version` the device saw (stale or duplicate moves are refused with 409). Two-player rooms start
when the invite is accepted; group and team rooms start when the host presses Start. Each member
gets their own view (hidden fleets and hands stay hidden). Live updates: `game-room:updated`,
`game-room:draw`, `games:changed`.

Invites follow the account: colleagues in a workspace, connections in the personal account.
People can turn off "Let people invite me to games" and "Show me on leaderboards".

## Notifications

Category **Games** (its own tone and on/off in notification settings). Kinds: `game_invite`,
`game_joined`, `game_declined`, `game_start`, `game_turn` (only when you are away, at most once a
minute), `game_result`, `game_achievement`. There is **one notification per person per room**:
a newer one replaces the older. When an invite is accepted, declined, the game starts without you
or ends, the notification is marked done (`doneAt`, `doneLabel` such as "Accepted") and is no longer
shown as something to act on (`notification:done`).

## Scores, leaderboards, badges

Points per result (`pointsFor`): solo win 10 (+5 Medium, +10 Hard), daily 20, vs computer win
10+, multiplayer win 15 (team win 12), draws and plays earn a little. Leaderboards: this week,
this month, all time, per game (best score), people or teams. 15 badges (`ACHIEVEMENTS`).

## Owner controls

Games → Game settings (workspace owner only, `tenant.manage`): Games on/off, daily challenges,
leaderboards, open games, hide categories, switch off single games, lower player limits per game,
30-day activity totals (no individual results), and reports from players (dismiss or end the game).
Plan features: `games.hub`, `games.rooms` (docs/entitlements.md).

## Code

- Contracts: `games-scene.ts` (scene model), `games-solo.ts` + `games-solo-quick.ts` (single-player
  rules), `games-party.ts` (room games), `games-ai.ts` (computer players), `games-hub.ts`
  (catalogue, rooms, sessions, scores, settings), `games-hub-content.ts` (questions and words).
- API: `apps/api/src/games-hub/`, migration `096-games-hub`.
- Web: `apps/web/components/games/` (`games-hub-screen.tsx`, `play.tsx`, `scene-view.tsx`),
  `apps/web/lib/games-hub.ts`.
- Phone: `apps/mobile/src/app/games/` (`index.tsx`, `game/[id].tsx`, `play.tsx`, `room/[id].tsx`),
  `components/games/SceneView.tsx`, `lib/gamesHub.ts`.
