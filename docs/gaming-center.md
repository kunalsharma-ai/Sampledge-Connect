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
- **Achievements**: rank and achievements; Missions, Trophies and Hall of Fame, or the Performance centre.
- **Leaderboard**: by rank, week, month and cups; the company's board.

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

The photo and real name on the card (`self`) are for its owner only. Others see the player name and avatar.

## Rules for new screens here

Medium weight at most, no bold. Only transform and opacity move. No card or button floats over a game.
