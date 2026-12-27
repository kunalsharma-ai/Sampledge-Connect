# Sports games and Mahjong Pairs

| Game              | What you do                                                          |
| ----------------- | -------------------------------------------------------------------- |
| Pocket Pool       | A frame against the computer: plain balls for you, stripes for it    |
| Carrom Club       | Flick the striker, clear your six pieces first; the queen is a bonus |
| Mini Golf         | Nine holes with sand, water, slopes and moving gates                 |
| Tenpin Bowling    | Ten frames with real scoring; the lane pulls the ball                |
| Hoop Hero         | 75 seconds of shots from changing places                             |
| Bean Bag Bullseye | Twelve throws at a board, with wind                                  |
| Table Tennis      | First to seven against the computer                                  |
| Badminton         | First to seven, with the whole court to cover                        |

Penalty shootout and Super over (cricket) were there already and stay in the same category.

- Rules: `packages/contracts/src/games-table.ts` (pool, carrom, golf, bowling) and `games-throw.ts`.
  Balls are moved in fixed 20 ms steps with only + − × ÷ and square roots, so the server's replay gives
  exactly the same result.
- The computer player is part of the rules and gets less steady on easier levels.
- Three missed turns in a row lose a frame of pool or carrom, so nobody wins by waiting.
- With other people these are arenas: the same start for everyone, the best checked result wins.

## Aiming

`packages/game-boards/src/aim.ts`, the same in every game with a shot: pull back on the picture and let
go; or ← → to aim, ↑ ↓ for power, A D to move and Space to play; or the buttons and sliders under the
picture.

## Mahjong Pairs

`packages/contracts/src/games-tiles.ts`. Three tables of 80, 90 and 140 tiles. A tile is free when nothing
lies on it and its left or right side is open. Every deal is built backwards from the empty table, so it
can always be solved. When no pair is left, a shuffle is used by itself; with none left the game is over.
In 3D the tiles stand on a green table (`three/tiles.ts`); in 2D they are drawn with depth. The faces are our own
drawings.
