# Game guide

A page for every game in the hub and the Brain Arena: objective, how to win, rules, controls, scoring,
levels, time, playing with others, the computer and tips.

- Web: Games → Game guide, Brain Arena → Game guide, and "Full guide" under How to play on each game,
  also while playing and for guests. Phone: the same places (`/games/guide`).
- Words are in `packages/contracts/src/game-guide.ts`.
- Numbers that depend on the level come from the rules: the guide deals a fresh game on each level and
  reads its lives, time, board size and so on. Change a rule and the guide follows.
- `game-guide.test.ts` fails when a game has no page, or a page has an empty part.

A new game needs one entry there.
