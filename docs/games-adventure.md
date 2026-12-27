# Adventure and style games

Eight original animated games (characters, worlds and art are ours), on web and phone, each with six
levels.

| Game          | What you do                                                              |
| ------------- | ------------------------------------------------------------------------ |
| Coin Quest    | Run, jump and bounce through three worlds, collect coins, reach the gate |
| Sky Glider    | Hold to climb, fly through the cloud gates                               |
| Festive Catch | Catch the good things (Winter, Lights, Harvest and more), dodge the rest |
| Treasure Dive | Find treasure in a cave before the air runs out                          |
| Hop Home      | Take three frogs over roads and rivers                                   |
| Snip Studio   | Wash, trim, colour and style hair and beards to match a picture          |
| Style Match   | Remember a look, then dress the guest                                    |
| Salon Rush    | Give every guest their treatments before they lose patience              |

## Festive Catch

Three waves that get faster and a bonus wave where everything is good and pays double. Move with the
mouse, a finger, the arrow keys or the buttons. Helpers fall too: a magnet, a shield and others listed in
the Game guide. Catches in a row raise the multiplier, and missing nothing in a wave pays a bonus. A miss
in the bonus wave costs nothing. The session's rules name is made only by `soloRulesId`; building it by
hand is what stopped the game from opening before.

## How it works

- Rules: `packages/contracts/src/games-adventure.ts` and `games-style.ts`. Fixed 20 ms steps in whole
  numbers; the course comes from the seed.
- The device plays and logs its inputs. The server replays the log once, at the end. Nothing runs on
  the server while people play, so a game costs it one short request.
- Drawing: `packages/game-boards` (one canvas board used by the web directly and by the phone in a
  WebView). It stops drawing when paused or hidden.
- With other people: arena rooms. Everyone plays the same course and the best score wins. Computers
  don't race in arenas.
- Levels change lives, time, speed and obstacles. The exact numbers are in the Game guide.

Everything that happens in a run goes through the log. The app keeps the latest position in `stateRef` and
never copies React state back into it: a render behind quick key presses would lose a move, and the server
would refuse the finished game.

Add one: rules with `create/apply/status/view`, an entry in `HUB_GAMES`, a board in `game-boards`, words
in `game-guide.ts`. Start it through `assertGame`, as every game does.
