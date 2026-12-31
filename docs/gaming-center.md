# Gaming Center

One place for every game, with two halves (divisions): **Your Games** and **Brain Arena**. It is built once, for the
full app and for SampConnect inside the panels.

## Parts

| What                                      | Where                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| Names, tabs, categories, filters, sorting | `packages/contracts/src/gaming-center.ts`                                        |
| Which half a game belongs to              | `packages/contracts/src/brain-puzzles.ts` → `sectionOfGame`                      |
| The top: name, card, halves, five tabs    | `apps/web/components/gaming-center/head.tsx`                                     |
| Search, filters, shelves, cards           | `browse.tsx`, `game-card.tsx` in the same folder                                 |
| Your Games                                | `apps/web/components/games/games-hub-screen.tsx`                                 |
| Brain Arena                               | `apps/web/components/brain/brain-arena-screen.tsx`                               |
| A game's own screen                       | `apps/web/components/games/game-detail.tsx`; Brain Arena's own games: `GamePage` |

## One entry in the menu

`withGamingCenter` (`workspace/modules.ts`) lists the two sections as one entry, "Gaming Center". It opens Your Games;
Brain Arena is one press away, and the entry stays highlighted. Someone who has only one of them gets that one under the
same name. Links to `?s=games` and `?s=brain`, MADP's two switches and the plan's locks work as before.

## The five tabs

- **Play**: find an opponent, search and filters, what you left unfinished, today's challenges, a shelf per category.
- **Multiplayer**: players and rooms, party, watch live; My games, Challenges and Teams (Your Games), Brain battles.
- **Tournaments**: the weekly cup, cups and the season.
- **Achievements**: rank and achievements of this half, and those both halves count for (`achievementsIn`); the
  Performance centre; Missions, Trophies and Hall of Fame (Your Games).
- **Leaderboard**: this half, Maths and IQ (Brain Arena), one game, tournaments and overall; by rank, this week, this
  month and all time. The company's board is in Your Games.

The open tab stays when you go from one half to the other. Search and filters stay while a game is open.

## The puzzles belong to Brain Arena

Sixteen puzzles (`BRAIN_PUZZLES`: Sudoku, crossword, chess puzzles, mazes…) run on the Games engine but are listed,
counted and ranked in Brain Arena, with everything played before. SampCoins and the best rank ever reached are not
touched. The Games rank uses Your Games only, so it can change for somebody who mostly played puzzles. People who have
only Games (teens in a panel) keep the puzzles there: `gamesOfDivision` and `gameOpenIn`.

## The card

`GET /v1/games/match/me` gives each half its own `people` record: **finished matches against other people**, nothing
else. Rounds alone, against the computer and daily challenges are never in the win rate. Leaving a match is a loss for
the one who left. The win rate is wins out of the matches that had a winner; a draw counts as played. Until there is
such a match the card shows a dash, never a made-up number. Brain Arena adds practice days in a row, practice days and
the best score.

The two halves have cards of their own, fed by the same numbers (`games/match/gaming-header.tsx`):

- **Your Games**, `arena-card.tsx`: a neon arena. Light runs around the edge, a floor of lines runs towards you, rays
  turn behind the emblem, and each number has its own tile.
- **Brain Arena**, `mind-card.tsx`: a crystal with three orbits in a web of thoughts, light in light themes and deep
  in dark ones. The ten ranks are a row of steps; practice, best score and achievements come before the matches.

Both follow the width of their own place (container queries), not of the screen, so they also fit beside a panel's
menu. With reduced motion they stand still and look complete. The phone app has the same two: `ArenaCard.tsx`,
`MindCard.tsx`.

The photo and real name on the card (`self`) are for its owner only. Others see the player name and avatar.

## Performance and boards

`GET /v1/games/match/me/progress?section=` gives the last twelve weeks of one half: finished games, and won, drawn and lost
matches against people. Brain Arena keeps its own Performance centre and has these weeks next to it.

`GET /v1/games/match/boards?board=&scope=`: `week`, `month`, `ever` and `cups` count what `scope` says (`all`, `games`,
`brain`, `math`, `iq`, or `game` with `game=`). Maths and IQ have no rank, so no board by rank. The board over all time is
kept for ten minutes, the others for one.

Achievements that came with the Gaming Center (Arcade Hero, All-rounder, Sharp Mind, Curious Mind, Number Cruncher) pay no
SampCoins until MADP sets some.

## Rules for new screens here

Medium weight at most, no bold. Only transform and opacity move. No card or button floats over a game.

## Phone app

The same two halves and five pages: `apps/mobile/src/app/games/index.tsx` and `brain/index.tsx`, with
`src/components/games/center/` (`Head.tsx`: name, card, halves, pages; `Browse.tsx`: search, filters and shelves
from the same `filterCenter`). Pages that are long on their own (arena, teams, tournaments, trophies) open from a
row on their page instead of a second row of tabs. The menu has one entry, Gaming Center.
