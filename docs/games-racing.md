# Racing games

Seven original races (`packages/contracts/src/games-racing.ts`), each by day, at night, in rain and in
snow, with six levels, in 3D and 2D, on web and phone.

| Game           | What makes it different                                          |
| -------------- | ---------------------------------------------------------------- |
| City Circuit   | Laps of a city against computer drivers                          |
| Formula Sprint | The fastest cars and the sharpest bends                          |
| Highway Rush   | Traffic, three lives, checkpoints that add time; near misses pay |
| Moto Rush      | A motorcycle between the lanes, with rivals                      |
| Drift Pass     | Points for the drift, more the longer it lasts                   |
| Dune Rally     | Off-road: rocks, sand and jumps                                  |
| Time Trial     | You against the medal times                                      |

- One simulation, seven sets of numbers (`RACES`). The sky changes the grip as well as the picture.
- Each computer driver has a fixed skill. Far behind they push 5% harder, and far ahead they ease off (not
  on Impossible), so the race stays close.
- Nitro fills by drifting, near misses and pick-ups.
- Drawing: `packages/game-boards/src/racing.ts` (2D) and `src/three/` (3D). The cars are our own shapes,
  with no maker's name.
- Racing with other people is an arena: everybody drives the same road and the best checked run wins.
  It is not a race side by side; that would need a server that runs the race live.
