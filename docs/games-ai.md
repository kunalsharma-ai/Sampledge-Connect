# Computer opponents (Games hub)

Kunal, 2026-12-21: "the computer isn't playing properly in all levels, fix it for all games".
This page is how every computer opponent works, per level, and how it is tested.

Code: `packages/contracts/src/games-ai.ts` (the computers), `botSeat` / `botMove` in
`games-hub.ts` (turns and the safety net), the "vs computer" effect in
`apps/web/components/games/play.tsx` and `apps/mobile/src/app/games/play.tsx`.

## What was wrong (root causes)

1. **The computer often never moved (web and phone).** The play screen built a new rules object
   on every render, which gave `apply` a new identity, which restarted the computer's 450-850 ms
   "thinking" timer. The header clock re-renders every second, so the timer was cancelled again
   and again and the game sat on the computer's turn (seen live on Four in a row, Impossible).
   Rules are now memoised per game and the timer no longer depends on `apply`.
2. **The move was worked out before the pause, from the state at that moment.** Now the screen
   waits, then works it out from the latest position (no stale or double moves).
3. **Freezes.** Chess, Four in a row and Checkers searched with no time limit (2-5 s on a laptop,
   far more on a phone, with the screen frozen). Every search now has a node budget plus a
   wall-clock cap per level (`BOT_THINK_MS`: 0.15 s Beginner … 1.4 s Impossible).
4. **Cheating computers.** Memory looked at face-down cards; Guess the word read the hidden word
   and "solved" it. Both now use only what a player at the table sees.
5. **Levels that didn't differ.** Ludo, Dominoes, Fleet strike and Dots played the same on
   Medium, Hard and Impossible; Chess Impossible was a 3-ply search cut short by a tiny budget.
6. **No safety net.** An illegal or failed computer move stopped the game. `botMove` now checks the
   move against the rules and, if refused, plays another legal move (`BOT_CANDIDATES`).

## Rules every computer follows

- Runs on the device; the server only replays the log (unchanged, keeps server load at zero).
- Seat 0 is always the player; `botSeat` never returns 0, so it can't move for you or interfere
  with two people playing.
- **Rooms** can seat 1 to 3 computers (`roomComputersOk`, `maxComputers`): Ludo, Dominoes, Memory match and Dots and boxes, the
  group games with bots. The server makes their move with the same bots, from the same view a
  player would get, on the room's own `tick` from a player's device. No timers on the server.
- Beginner/Easy make deliberate mistakes (`BOT_SLIP` 50 % / 30 % random moves, missed wins and
  blocks); Medium 12 %; Hard 4 %; Expert and Impossible never throw a move away.
- Searches deepen 1, 2, 3… and keep the deepest finished answer (`deepen`), so a slow phone just
  plays a shallower, still sensible move.

## Per game

| Game                | Beginner → Easy                                  | Medium                                      | Hard                                           | Expert → Impossible                                                        |
| ------------------- | ------------------------------------------------ | ------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------- |
| Tic-tac-toe         | random, sees wins/blocks only sometimes          | always wins/blocks, 30 % loose              | perfect, 10 % loose                            | perfect (memoised minimax); Impossible picks lines that set traps          |
| Four in a row       | depth 1-2                                        | depth 4                                     | depth 6                                        | depth 9 / 12, never misses a win or block                                  |
| Chess               | 1-2 plies, large noise, 35 % / 14 % random moves | 3 plies, 25,000 positions, opening book     | 5 plies, 60,000 positions                      | 8 plies / as deep as 1.2 million positions or the time cap allow, no noise |
| Checkers            | depth 1-2                                        | depth 4                                     | depth 6                                        | depth 8 / 10 with multi-jumps                                              |
| Flip                | depth 1                                          | depth 2                                     | depth 3                                        | depth 5 / 6, last 8 / 12 moves solved exactly                              |
| Seed sow            | depth 1-2                                        | depth 4                                     | depth 6                                        | depth 9 / 12 with extra turns                                              |
| Dots and boxes      | misses boxes, random                             | takes boxes, safe lines, hands over least   | + exact endgame (13 lines left)                | exact endgame from 16 / 19 lines left (double-crosses)                     |
| Memory              | remembers seen cards 30-45 %, forgets fast       | 70 %, turns unseen cards                    | 88 %                                           | 96 % / never forgets; never peeks                                          |
| Guess the word      | frequent letters                                 | words from the hint list that fit the board | 90 % best letter                               | best letter, solves when one word fits                                     |
| Fleet strike        | random, follows hits sometimes                   | hunt + target, checkerboard                 | + line direction, skips squares ships can't be | probability map of every ship still afloat                                 |
| Ludo                | random / grabs captures                          | progress                                    | + keeps tokens out of reach                    | + average of the next player's best reply; Impossible plans bonus rolls    |
| Dominoes            | random / heaviest                                | keep tiles for open ends                    | + starve the other player of matching numbers  | Impossible blocks harder near the end                                      |
| Rock paper scissors | random                                           | counters your favourite                     | what you play after the same pick              | whichever habit guess has been right lately                                |

Rock paper scissors and the dice/tile games (Ludo, Dominoes) stay partly luck by nature: against
a truly random player no level can do better than chance at RPS; higher levels win by learning
real people's habits (tested with a cycling and a rock-heavy player).

### Chess

`games-chess-engine.ts`: 0x88 board, iterative deepening alpha-beta with a transposition table, quiet
search of captures, and a small opening book of our own lines. The numbers per level are
`CHESS_STRENGTH`. The level names people see are `CHESS_LEVELS` (Beginner, Casual, Club player,
Advanced, Master, Grandmaster); they are names for our six levels, not a measured rating. On the web
it thinks in a worker (`lib/game-bot-worker.ts`) and in the phone app inside the board's WebView, so
the page never freezes. The server never searches; it only checks that every move is legal.
`games-chess.test.ts` compares move counts with the published perft numbers and checks that each level
up to Hard beats the one below. The matrix below was measured before this engine.

## Tests

- `games-ai.test.ts` (CI, ~45 s): every game × all 6 levels plays whole games (twice; the
  top two levels of the five search games play their opening) against a random player; checks
  every computer turn is taken with a legal move, nothing moves for the player, think time
  stays within the cap, the server replay gives the same result; restart/new game, RPS
  simultaneous turns, game over, the safety net (illegal/null/throwing computer), fairness
  (Memory, Guess the word) and that levels differ (Tic-tac-toe never loses on Impossible and
  draws itself; Hard beats Easy in six games; RPS learns habits).
- `games-ai.matrix.test.ts` (on demand, ~30 min):
  `BOT_MATRIX=out.md [BOT_GAMES=chess] npx vitest run src/games-ai.matrix.test.ts`.

## Test matrix (2026-12-21)

The computer always moves second. Score = wins + half the draws. Think times on a 4-core cloud
container running four matrices at once.

### Chess (`chess`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 8-0-0 (100%)                   | 0-0-8 (0%)                       | 1 ms      | 14 ms   | 0                   | 0           |
| easy       | 8-0-0 (100%)                   | 0-0-8 (0%)                       | 2 ms      | 20 ms   | 0                   | 0           |
| medium     | 8-0-0 (100%)                   | 2-3-3 (44%)                      | 8 ms      | 70 ms   | 0                   | 0           |
| hard       | 8-0-0 (100%)                   | 8-0-0 (100%)                     | 83 ms     | 725 ms  | 0                   | 0           |
| expert     | 4-0-0 (100%)                   | 3-1-0 (88%)                      | 704 ms    | 1031 ms | 0                   | 0           |
| impossible | 4-0-0 (100%)                   | 4-0-0 (100%)                     | 1114 ms   | 1418 ms | 0                   | 0           |

### Checkers (`checkers`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 4-0-4 (50%)                    | 0-0-8 (0%)                       | 0 ms      | 5 ms    | 0                   | 0           |
| easy       | 7-0-1 (88%)                    | 0-0-8 (0%)                       | 0 ms      | 5 ms    | 0                   | 0           |
| medium     | 8-0-0 (100%)                   | 4-1-3 (56%)                      | 1 ms      | 14 ms   | 0                   | 0           |
| hard       | 8-0-0 (100%)                   | 6-0-2 (75%)                      | 20 ms     | 248 ms  | 0                   | 0           |
| expert     | 4-0-0 (100%)                   | 4-0-0 (100%)                     | 234 ms    | 1005 ms | 0                   | 0           |
| impossible | 4-0-0 (100%)                   | 4-0-0 (100%)                     | 722 ms    | 1435 ms | 0                   | 0           |

### Four in a row (`fourinrow`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 8-0-0 (100%)                   | 0-0-8 (0%)                       | 0 ms      | 7 ms    | 0                   | 0           |
| easy       | 8-0-0 (100%)                   | 0-0-8 (0%)                       | 0 ms      | 1 ms    | 0                   | 0           |
| medium     | 8-0-0 (100%)                   | 4-1-3 (56%)                      | 4 ms      | 17 ms   | 0                   | 0           |
| hard       | 8-0-0 (100%)                   | 6-0-2 (75%)                      | 44 ms     | 190 ms  | 0                   | 0           |
| expert     | 4-0-0 (100%)                   | 4-0-0 (100%)                     | 549 ms    | 1016 ms | 0                   | 0           |
| impossible | 4-0-0 (100%)                   | 4-0-0 (100%)                     | 934 ms    | 1428 ms | 0                   | 0           |

### Memory match (`memory`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 18-2-4 (79%)                   | 2-2-20 (13%)                     | 0 ms      | 2 ms    | 0                   | 0           |
| easy       | 19-1-4 (81%)                   | 5-6-13 (33%)                     | 0 ms      | 4 ms    | 0                   | 0           |
| medium     | 23-0-1 (96%)                   | 9-5-10 (48%)                     | 0 ms      | 6 ms    | 0                   | 0           |
| hard       | 23-1-0 (98%)                   | 16-5-3 (77%)                     | 0 ms      | 0 ms    | 0                   | 0           |
| expert     | 24-0-0 (100%)                  | 23-0-1 (96%)                     | 0 ms      | 0 ms    | 0                   | 0           |
| impossible | 24-0-0 (100%)                  | 22-2-0 (96%)                     | 0 ms      | 4 ms    | 0                   | 0           |

### Flip (`flip`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 7-0-1 (88%)                    | 1-0-7 (13%)                      | 0 ms      | 5 ms    | 0                   | 0           |
| easy       | 8-0-0 (100%)                   | 3-0-5 (38%)                      | 0 ms      | 6 ms    | 0                   | 0           |
| medium     | 7-0-1 (88%)                    | 6-0-2 (75%)                      | 0 ms      | 4 ms    | 0                   | 0           |
| hard       | 8-0-0 (100%)                   | 8-0-0 (100%)                     | 3 ms      | 17 ms   | 0                   | 0           |
| expert     | 4-0-0 (100%)                   | 4-0-0 (100%)                     | 48 ms     | 309 ms  | 0                   | 0           |
| impossible | 4-0-0 (100%)                   | 4-0-0 (100%)                     | 197 ms    | 1422 ms | 0                   | 0           |

### Seed sow (`seedsow`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 4-1-3 (56%)                    | 0-0-8 (0%)                       | 0 ms      | 1 ms    | 0                   | 0           |
| easy       | 8-0-0 (100%)                   | 1-0-7 (13%)                      | 0 ms      | 0 ms    | 0                   | 0           |
| medium     | 8-0-0 (100%)                   | 3-0-5 (38%)                      | 0 ms      | 2 ms    | 0                   | 0           |
| hard       | 7-0-1 (88%)                    | 6-0-2 (75%)                      | 4 ms      | 16 ms   | 0                   | 0           |
| expert     | 4-0-0 (100%)                   | 3-0-1 (75%)                      | 115 ms    | 405 ms  | 0                   | 0           |
| impossible | 4-0-0 (100%)                   | 1-1-2 (38%)                      | 424 ms    | 1179 ms | 0                   | 0           |

### Tic-tac-toe (`tictactoe`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 16-2-6 (71%)                   | 0-4-20 (8%)                      | 0 ms      | 0 ms    | 0                   | 0           |
| easy       | 18-3-3 (81%)                   | 0-7-17 (15%)                     | 0 ms      | 0 ms    | 0                   | 0           |
| medium     | 16-7-1 (81%)                   | 4-14-6 (46%)                     | 0 ms      | 0 ms    | 0                   | 0           |
| hard       | 17-7-0 (85%)                   | 4-17-3 (52%)                     | 0 ms      | 0 ms    | 0                   | 0           |
| expert     | 17-7-0 (85%)                   | 4-19-1 (56%)                     | 0 ms      | 0 ms    | 0                   | 0           |
| impossible | 19-5-0 (90%)                   | 6-18-0 (63%)                     | 0 ms      | 0 ms    | 0                   | 0           |

### Ludo (`ludo`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 10-0-14 (42%)                  | 8-0-16 (33%)                     | 0 ms      | 4 ms    | 0                   | 0           |
| easy       | 8-0-16 (33%)                   | 6-0-18 (25%)                     | 0 ms      | 12 ms   | 0                   | 0           |
| medium     | 17-0-7 (71%)                   | 12-0-12 (50%)                    | 0 ms      | 5 ms    | 0                   | 0           |
| hard       | 16-0-8 (67%)                   | 17-0-7 (71%)                     | 0 ms      | 11 ms   | 0                   | 0           |
| expert     | 19-0-5 (79%)                   | 18-0-6 (75%)                     | 0 ms      | 9 ms    | 0                   | 0           |
| impossible | 20-0-4 (83%)                   | 20-0-4 (83%)                     | 0 ms      | 11 ms   | 0                   | 0           |

### Dominoes (`dominoes`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 12-2-10 (54%)                  | 8-0-16 (33%)                     | 0 ms      | 2 ms    | 0                   | 0           |
| easy       | 14-0-10 (58%)                  | 7-0-17 (29%)                     | 0 ms      | 5 ms    | 0                   | 0           |
| medium     | 8-1-15 (35%)                   | 12-0-12 (50%)                    | 0 ms      | 4 ms    | 0                   | 0           |
| hard       | 15-1-8 (65%)                   | 17-0-7 (71%)                     | 0 ms      | 5 ms    | 0                   | 0           |
| expert     | 16-0-8 (67%)                   | 17-0-7 (71%)                     | 0 ms      | 3 ms    | 0                   | 0           |
| impossible | 18-0-6 (75%)                   | 17-0-7 (71%)                     | 0 ms      | 0 ms    | 0                   | 0           |

### Guess the word (`wordguess`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 14-1-9 (60%)                   | 0-0-24 (0%)                      | 0 ms      | 0 ms    | 0                   | 0           |
| easy       | 12-5-7 (60%)                   | 1-0-23 (4%)                      | 0 ms      | 0 ms    | 0                   | 0           |
| medium     | 23-1-0 (98%)                   | 10-0-14 (42%)                    | 0 ms      | 0 ms    | 0                   | 0           |
| hard       | 24-0-0 (100%)                  | 14-0-10 (58%)                    | 0 ms      | 0 ms    | 0                   | 0           |
| expert     | 24-0-0 (100%)                  | 14-0-10 (58%)                    | 0 ms      | 0 ms    | 0                   | 0           |
| impossible | 24-0-0 (100%)                  | 14-0-10 (58%)                    | 0 ms      | 0 ms    | 0                   | 0           |

### Rock paper scissors (`rps`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 10-0-14 (42%)                  | 10-0-14 (42%)                    | 0 ms      | 2 ms    | 0                   | 0           |
| easy       | 10-0-14 (42%)                  | 10-0-14 (42%)                    | 0 ms      | 0 ms    | 0                   | 0           |
| medium     | 14-0-10 (58%)                  | 12-0-12 (50%)                    | 0 ms      | 3 ms    | 0                   | 0           |
| hard       | 13-0-11 (54%)                  | 10-0-14 (42%)                    | 0 ms      | 0 ms    | 0                   | 0           |
| expert     | 10-0-14 (42%)                  | 13-0-11 (54%)                    | 0 ms      | 1 ms    | 0                   | 0           |
| impossible | 8-0-16 (33%)                   | 14-0-10 (58%)                    | 0 ms      | 3 ms    | 0                   | 0           |

### Fleet strike (`fleet`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 18-0-6 (75%)                   | 1-0-23 (4%)                      | 0 ms      | 18 ms   | 0                   | 0           |
| easy       | 23-0-1 (96%)                   | 1-0-23 (4%)                      | 0 ms      | 6 ms    | 0                   | 0           |
| medium     | 24-0-0 (100%)                  | 14-0-10 (58%)                    | 0 ms      | 6 ms    | 0                   | 0           |
| hard       | 24-0-0 (100%)                  | 22-0-2 (92%)                     | 0 ms      | 8 ms    | 0                   | 0           |
| expert     | 24-0-0 (100%)                  | 24-0-0 (100%)                    | 1 ms      | 13 ms   | 0                   | 0           |
| impossible | 24-0-0 (100%)                  | 24-0-0 (100%)                    | 1 ms      | 16 ms   | 0                   | 0           |

### Dots and boxes (`dots`)

| Level      | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |
| ---------- | ------------------------------ | -------------------------------- | --------- | ------- | ------------------- | ----------- |
| beginner   | 11-1-12 (48%)                  | 1-0-23 (4%)                      | 0 ms      | 4 ms    | 0                   | 0           |
| easy       | 19-2-3 (83%)                   | 0-1-23 (2%)                      | 0 ms      | 0 ms    | 0                   | 0           |
| medium     | 24-0-0 (100%)                  | 7-2-15 (33%)                     | 0 ms      | 6 ms    | 0                   | 0           |
| hard       | 24-0-0 (100%)                  | 17-1-6 (73%)                     | 0 ms      | 19 ms   | 0                   | 0           |
| expert     | 24-0-0 (100%)                  | 21-0-3 (88%)                     | 2 ms      | 87 ms   | 0                   | 0           |
| impossible | 24-0-0 (100%)                  | 21-2-1 (92%)                     | 8 ms      | 409 ms  | 0                   | 0           |

## Word chain, Scramble battle, Team Sudoku and the live games (31 Dec 2026)

- **Word chain** and **Scramble battle** have a computer rival, **Team Sudoku** a computer partner: you
  win together, and only when at least a fifth of the squares are yours.
- `botWait(state, seed, now)` is how long the computer thinks. In games with a clock it depends on the
  level, so a weak computer is also a slow one.
- The live games (docs/games-live.md, docs/games-duels.md) have the same six levels, on the device alone.
- Sketch, Two truths, Guess the colleague and This or that have no computer: they live from what
  people themselves write, draw or choose.
