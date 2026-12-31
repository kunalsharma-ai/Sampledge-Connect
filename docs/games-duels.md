# The live duels

Games for two on the live engine (docs/games-live.md). Two people play them through Find an
opponent, a room code or a challenge; one person plays them with the computer on six levels. They are
in the full app, the panels and the phone app from the same code.

| Game          | View  | What it is about                                                           |
| ------------- | ----- | -------------------------------------------------------------------------- |
| Tag Titans    | Side  | A pair each: change fighters, who is outside gets power back               |
| Blade Duel    | Side  | High cut beats low, low beats the parry, the parry beats high; five hearts |
| Wizard Clash  | Side  | Fire, ice and lightning over a gorge; a shield in time throws a spell back |
| Tank Arena    | Above | Shells bounce twice, also back at you; mines and three grounds             |
| Sky Joust     | Side  | Dragon riders: who is higher when they meet wins the joust, first to five  |
| Fort Fight    | Side  | Catapults and wind; four hits on the crown, or the fort that stands better |
| Monster Mash  | Side  | Giants in a toy town: throw houses, fill the rage, breathe the beam        |
| Dodge Storm   | Above | Three balls: throw, step aside or catch; three hearts                      |
| Tug Titans    | Side  | Tug of war on a beat: pull, dig in, heave                                  |
| Orbit Duel    | Above | Two ships round a planet that bends every shot                             |
| Paint Wars    | Above | Colour the floor; more of it after a minute wins                           |
| Head Football | Side  | Two big heads, first to five goals                                         |
| Tower Guard   | Above | A road each: towers hold it, raids go to the other side                    |
| Army Lanes    | Side  | Three roads, four kinds of soldiers that beat each other in a ring         |
| Kingdom Cards | Side  | Open cards that need a moment: answer them in time                         |
| Hex Empire    | Above | Lead soldiers over hexagons, take the castle or more land                  |
| Kitchen Rush  | Above | One kitchen, shared orders: stars together, coins against each other       |
| Escape Rooms  | Above | Six rooms, the same for both: key, levers, lights                          |
| Shadow Heist  | Above | Thieves and guards with lamps; loot counts in the own van                  |
| Beat Stage    | Side  | The same song for both, four lanes; long runs count more                   |

## Code

- Rules and computers: `packages/contracts/src/games-duel-<name>.ts`, one file a game, on
  `games-duel-kit.ts`; the list is `DUELS` in `games-duels.ts`, the ids `DUEL_IDS` in
  `games-live-base.ts`. Equal steps, 60 a second, no chance that both sides don't share.
- Pictures: `duel-paint-side.ts`, `duel-paint-field.ts`, `duel-paint-team.ts`, `duel-paint-plan.ts`,
  `duel-paint-play.ts`,
  `duel-art.ts` in `packages/game-boards`;
  buttons, keys and hints: `DUEL_BOARDS` in `duel-boards.ts`. Everything is drawn in code.
- Card, guide and card picture: `games-hub.ts`, `game-guide.ts`, `games-art.ts`.

## Adding one

1. The id in `DUEL_IDS`, the rules file, an entry in `DUELS`.
2. A painter and an entry in `DUEL_BOARDS` (five buttons at most).
3. Card, guide and picture. `games-live.test.ts` then checks it by itself: a match ends, the state
   survives being packed, a stronger computer beats a weaker one, both sides are equal.

A match may differ from the one before: `create` gets the room's `seed` (maps, cards). What a game
keeps small on the way it packs into letters (Paint Wars, Hex Empire).

Music that must fit the clock is played by the board (`play` in `DUEL_BOARDS`), never sent.

The computer sees what the player sees. Levels differ in how late it reacts, how often it picks the
right answer and how well it aims.
