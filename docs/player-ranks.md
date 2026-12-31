# Ranks, streak titles and achievements

> The 16 puzzles count for the Brain Arena rank, not for Games ([Gaming Center](gaming-center.md)).

Three separate things. None can be bought with SampCoins, and none is worked out from a SampCoin balance.

| What             | Moves with                               | Goes down?            | SampCoins       |
| ---------------- | ---------------------------------------- | --------------------- | --------------- |
| Games rank       | rated matches against people             | yes, with the rating  | none            |
| Brain Arena rank | rounds the server has checked            | yes, with the rating  | none            |
| Streak title     | days in a row ([streaks.md](streaks.md)) | no, kept once reached | once, per title |
| Achievement      | counts of checked results                | no, kept once earned  | once, per item  |

Code: `player-ranks.ts`, `game-achievements.ts`, `rank-art.ts` and `rank-settings.ts` in `packages/contracts/src`;
`PlayerRanksService` in `apps/api/src/games-hub`; web `components/ranks`, phone `src/components/ranks`.

## Games rank

The rating is the best rating among somebody's games with at least `placement` (3) rated matches. The ten ranks are
Rookie, Challenger (1,050), Contender (1,100), Fighter (1,160), Elite Player (1,230), Champion (1,310), Master (1,400),
Grand Champion (1,500), Legend (1,620) and Apex Legend (1,750). The rank is also held at 2 + the number of different
people played with, so two friends can't lift each other to the top.
The Games rank card shows "1 of 3" for the nearest game (`towards`), what counts, and a button for a rated match.

## Brain Arena rank

A rating from 0 to 1,000, one rank every 100: Mind Rookie, Puzzle Explorer, Logic Strategist, Brain Challenger,
Cognitive Master, Mind Architect, Grand Intellect, Brain Legend, Supreme Thinker, Eternal Genius.

- Every checked round is worth a part of its level's top (`BRAIN_RATING_TOP`: Beginner 180, Easy 300, Medium 500, Hard 750, Expert 900, Impossible 1,000). The rating moves a part of the way there.
- A miss, or a round that was left, costs at most 12, and nothing on a level below the rating.
- One game alone opens 300; every other game opens 70 more.

## Keeping them

`player_ranks` holds the Brain rating and, for both, the best rank reached with its date. Rounds played before this came
are counted the first time somebody's rank is read, without a celebration. Each rank is celebrated once, even when
the rating falls and climbs again. `GET /v1/games/my-ranks` works in the full app and inside the panels.

## Emblems

`rankEmblem(system, art, uid)` draws them as SVG, the same for web, phone and MADP: a shield that grows wings and a crown
for Games, a crystal in a net for Brain Arena, a growing flame for streak titles. A rank wears one of ten (`art`).

## Achievements

24, in five groups. Each counts one thing in the stored results (`AchievementFacts`), so nothing sent by the app is
believed. It pays once under the key `achievement:<id>`, within the week and month limits
([sampcoin.md](sampcoin.md) → Limits). One that is switched off is not given any more; whoever has it keeps it.

## Settings

**MADP → SampConnect → Rewards & benefits → Ranks & achievements** (`GET/PUT /v1/panel-network/admin/benefits/ranks`):
names, ratings and emblems of both ladders, streak titles, and each achievement's name, target, SampCoins and switch.
Every save needs a reason and is one new version of the rules in Console → Streaks & rewards, where the streak titles
can be edited too. What was earned stays; ranks follow the new ratings from the next time they are read.
