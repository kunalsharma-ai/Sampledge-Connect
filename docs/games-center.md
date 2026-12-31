# The new games of the Gaming Center

| Game               | What you do                                                                    | Won when                                          |
| ------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------- |
| Brick Breaker      | Keep the ball in the air and break the wall                                    | no brick is left                                  |
| Bubble Shooter     | Three or more alike pop, what hangs below falls                                | the board is empty                                |
| Maze Chase         | Collect the lights; a big light turns the chase around for a while             | every light is collected                          |
| Space Defender     | Your ship shoots by itself: move, clear the waves, beat the mothership         | the mothership is gone                            |
| Tap Flyer          | One tap, one flap, through the gaps                                            | the end of the course                             |
| Stack Tower        | Drop each floor on the last one; what hangs over is cut off                    | the last floor                                    |
| Quick Tap          | Tap the stars, leave the ✖                                                     | enough hits in 45 seconds                         |
| Timing Challenge   | Stop the hand in the green                                                     | enough hits with a life left                      |
| Parking Challenge  | Drive the car into the green bay and stop                                      | every lot is done                                 |
| Archery            | Nine arrows, a swaying sight and the wind                                      | enough rings                                      |
| Target Range       | Throw at moving targets, spare the owls                                        | enough hits in 50 seconds                         |
| Jungle Adventure   | Run, jump the logs, swing from vine to vine over the rivers                    | the temple                                        |
| Island Exploration | Uncover the map with a compass that counts steps; ⚠ counts the pits beside you | every relic is found and you are back at the boat |
| Card Peaks         | Play cards one higher or one lower, clear three peaks                          | enough cards are cleared                          |

Rules: `packages/contracts/src/games-center.ts`, and `games-explore.ts` for the last three. They run like every canvas game
([games-adventure.md](games-adventure.md)): the device plays, the server replays the log once, and
nothing about the score is taken from the device. `games-center.test.ts` plays every game on every level
to the end with a bot, replays it, and checks that doing nothing never wins.

## Ways to play

Solo, against the computer (a score to beat), two players and a group. With others everybody plays the
**same round** (same wall, same maze, same wind) and the best score wins. These are not live games: you do
not see the other player's ball. The live ones are in [games-live.md](games-live.md).

## Picture and controls

`packages/game-boards/src/center.ts` and `explore.ts`, drawn flat on one canvas, so there is no 3D switch: `CENTER_IDS` tells
the board and the game's own screen. Everything is drawn with shapes by our own code. Colour is never the
only sign: bubbles carry a mark each, traps a ✖, tough bricks lines.

Every game works with a finger, a mouse and the keyboard alone. `Painter.moves` are buttons that send one
move with their own keys (Space, Enter); without a label they are keys only. `Painter.tools` puts the look and sound button
beside the buttons below, never over the picture.

## Fair rounds

A vine leans towards you and waits, so there is never a moment to be missed before you reach it. Every relic can
be reached without stepping in a pit. Card Peaks looks through deals until a simple player, one card ahead, reaches
the level's goal.

## Adding one

Rules in `CENTER_RULES`, a `canvasGame` card in `games-hub.ts`, a page in `game-guide.ts`, a picture in
`games-art.ts`, a painter in `center.ts`, six numbers (one per level) in `games-computer.ts` from bot runs
(`SHOW=1 npx vitest run src/games-center.test.ts --reporter=verbose` prints them), and a bot in the test.

## Brain Arena: five new games

`packages/contracts/src/brain-center.ts`. Algebra Challenge and Sentence Builder are runs of questions
([brain-arena-games.md](brain-arena-games.md)). The other three have rules of their own and play through
their scene, so the web, the phone and the panels show the same:

- **Code Breaker**: a hidden row of colours, each with its number. ✓ is the right place, ↔ the right colour elsewhere.
- **River Crossing**: who may stay with whom, small boats, or one torch and minutes. `riverPath` solves every
  crossing before it is given, and the level says how many detours are left (none on Impossible).
- **Logic Grid**: clues are added until one answer is left, then the ones that say nothing new are taken out.
  The test checks that exactly one answer fits.

All five are battles too, on the same puzzle for everybody. The numbers they report (`stats.right`) count the
things that had to be worked out, so one long puzzle weighs as much in a skill as a run of questions.
