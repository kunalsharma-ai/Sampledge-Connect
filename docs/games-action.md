# Action games

| Game           | What you do                                                          |
| -------------- | -------------------------------------------------------------------- |
| Temple Dash    | Run, change lanes, jump and slide; jungle, canyon and frost temples  |
| Star Voyager   | Fly through rings and round rocks to the station; nothing is shot at |
| Sky Bounce     | Bounce from ledge to ledge to a height                               |
| Storm Survivor | Stay away from lightning, rocks and a whirlwind until the storm ends |

Rules: `packages/contracts/src/games-action.ts`. They run like every adventure game
([games-adventure.md](games-adventure.md)): the device plays, the server replays the log once. A test
plays every level to the end with a bot, so every course can be finished.

## Worlds: one description, two pictures

`packages/game-boards/src/world.ts`. A game says once which things stand where (`Thing`: a model name, a
place, a turn, a size). `three/world.ts` draws them with `MODELS`, and `drawWorld` draws the same things
flat with sprites. Score lines and hints are drawn over both. A new game adds an entry in `worlds.ts`, a
model and a sprite for each new thing, and gets 3D, 2D, quality levels and calm movement with it.
