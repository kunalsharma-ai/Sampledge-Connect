# Brain & Skills Arena

> Brain Arena is one half of the [Gaming Center](gaming-center.md), which also brings the puzzles here.

A section of its own on the **Connect** side, next to Games (web menu and phone "Me" tiles / More), for practice and intelligence games: typing, maths, geography, memory, logic and more. It works for work accounts and personal (network) accounts.

## How it fits together

- **Registry** (`packages/contracts/src/brain-registry.ts`): `BRAIN_GAMES` lists every arena game; `BRAIN_RULE_RESOLVERS` / `BRAIN_RULE_TABLES` give each game its pure rules. Arena games are **not** in `HUB_GAMES`, so the Games hub never lists them; their ids start with `brain-`.
- **15 arenas** (`brain-arena.ts` → `BRAIN_CATEGORIES`): iq, training, math, typing, geography, flags, memory, attention, logic, tricky, language, knowledge, reaction, daily, battles. Each has its own colours, emoji and backdrop pattern. A game sits in one `arena` and can appear in others through `also`.
- **Six levels** for every game: beginner, easy, medium, hard, expert, impossible (`DIFFICULTIES`).

## Scoring (one pipeline, one wallet)

Every run goes through the Games solo API: `POST /v1/games/solo` (start, seed) → the device plays the pure rules → `POST /v1/games/solo/:id/finish` with the action log. The server replays the log with the same rules (`replaySolo`), refuses impossible logs, then writes one `game_scores` row (with `variant`, `stats`, `right`, `wrong`, `elapsedMs`) and pays reward points through the one rewards wallet (`computeGameReward`, streaks). Nothing runs on the server while people play. The owner can switch any arena game off in Game settings (`disabledGames`), even when Games are off.

## Typing Master (`brain-typing.ts`)

- Variant `<lang>-<mode>-<secs>`: 8 languages (English, Español, Français, Deutsch, Português, Italiano, Bahasa Indonesia, Hinglish in Roman script), 5 text kinds (words, sentences, paragraph, numbers, punctuation), 30 s / 1 / 2 / 5 min or custom 15-600 s. Texts are original and picked from the seed.
- Numbers: net WPM (correct chars / 5 per minute), raw WPM, CPM, accuracy, errors, words right, speed per second. Score = net WPM × 10. Pass targets per level in `TYPING_TARGETS`.
- Anti-cheat: 8+ keys under 40 ms = pasting (refused); over 260 WPM refused; the log may not run more than 10 s ahead of the server's clock. Expert: corrections only in the current word. Impossible: no backspace, 5 mistakes end the test.
- Own-text practice (web) runs on the device only and is never scored or ranked (said on screen).

## Maths (`brain-math.ts`)

Nine games: Quick Calculation (add/sub/mul/div/mixed), Mental Math Chain, Multiplication Master (×2 to ×25 or mixed), Number Sequence Finder, Missing Number, Percentages, Fractions, Target Number (make the target from given numbers, checked by a safe expression parser) and Advanced. Questions come from the seed; answers faster than 150 ms are refused; timed questions use `{skip}`, sprints `{end}`; Impossible is sudden death. Every wrong answer shows a worked explanation, and the result lists the ones you missed.

## API

- `GET /v1/brain/overview`: per-game and per-arena totals, recent rounds, streak.
- `GET /v1/brain/history?game&variant`: your last rounds (charts).
- `GET /v1/brain/board?game&period=week|month|all&variant`: best per person. In personal (network) accounts only you and your connections are ranked, never strangers.
- `/v1/brain` is allowed for network sessions (`network-gate.ts`).

## Suggestions

"Suggested for you" is rule-based and labelled "Not AI": one game from each arena you haven't tried, then your most played games.

Logos have their own page: [brain-logos.md](brain-logos.md).

## Adding games (other arena threads)

1. Contracts: export a `BrainGame[]` (id `brain-…`, `arena`, `skills`, `howTo`, colours) and add it to `BRAIN_GAMES`; add your rules to `BRAIN_RULE_TABLES` (or a resolver for free-form variants with `variantPattern`).
2. Web: add a lazy board to `BRAIN_BOARDS` in `apps/web/components/brain/registry.tsx` (props `BrainBoardProps`, use `useBrainRun` and `RunFrame`). Without one, the game plays through its scene (`SceneBrainBoard`).
3. Phone: pick a board in `apps/mobile/src/app/brain/play.tsx`; without one it plays through `SceneBrainBoard`.
4. Whole pages (not games) go in `ARENA_EXTRA_TILES` (web `components/brain/arena-tiles.ts`); on the phone, add a row to the page it belongs to in `app/brain/index.tsx`.

Phone links: `/brain`, `/brain?category=<id>`, `/brain/game?id=<brain-id>`, `/brain/play?id=&level=&variant=`. Web: `/app?s=brain`.

## Daily Practice (`brain-daily.ts`)

`GET /v1/brain/daily` gives today's set of 4 games (typing and maths first, then other arenas; picked per person and day by a seeded hash, so every device sees the same set). The day follows the person's time zone (`streaks.tzFor`). Each item has a level from `adaptiveLevel`, a plain rule, **not AI**, and the screen says so: no runs → Easy; the last two runs at the current level both passed → one level up; both failed → one level down; otherwise stay. Every item carries its reason in words. An item is done when the person finished a run of that game today (any level). When all 4 are done, `POST /v1/brain/daily/claim` gives `DAILY_BONUS` (20) points once a day, through `giveXp` with key `brain-daily:<day>`, so a second claim (any device) gives nothing. `streak` counts days in a row with the full set.

## Brain battles (`brain-battle.ts`)

Every arena game can be played as a battle: room kind `brainbattle` in the Games rooms (two players or a group up to 8, invites, room chat, rematch, standings all come from Games). Settings `{ game, difficulty, variant }` fix one rules id and one seed, so everyone gets exactly the same round. Moves: `{begin}` (server notes the start), `{live}` (progress for standings), `{log}` (the whole run, once), `{forfeit}`. The server replays each log with the same `brainRules` the solo pipeline uses and refuses a run that is faster than its own clock allows (`BATTLE_SLACK_MS`), a second run, or a run that "started over". The room ends when everyone has played, given up, or after 15 minutes; the best checked score wins. Battle rounds give no solo points (the room result counts in Games as any room does). On web and phone the run plays on the game's own board through `BattleSourceContext` in `useBrainRun`; boards did not change.

The Brain Arena ranking, per skill and per game: see [rankings.md](rankings.md).

Find an Opponent uses these battles too, with a shorter clock and for people who don't know each other: [multiplayer.md](multiplayer.md).

## Content packs (`brain-packs.ts`)

Workspace owners (`tenant.manage`) write their own **Company Quiz** (5+ questions, 2-6 answers, optional explanation) and **Company Typing Test** (passages of 20-1,500 characters, 15-600 s) under Arena → Manage arena content (web: full editor; phone: list, publish, unpublish). Rules:

- Drafts are private. A pack is live only after a person presses Publish; publishing freezes a numbered version (last 20 kept). Editing a published pack changes nothing until it is published again. Rounds already started keep the version they began with.
- `source` is `manual`, `import` or `ai`. Nothing is ever generated or published automatically; an `ai` draft shows a warning to check every item before publishing. (No AI provider is wired in this PR.)
- The variant names the pack version (`<packId>-v<n>`). The server loads it from the player's own workspace on every start, finish and battle move: another workspace's pack is 404, an unpublished or old version cannot start a new run (400).
- Pack games appear only when a pack of that kind is published. Only never-published packs can be deleted (published ones are unpublished so old scores keep their questions).
- API: `GET/POST /v1/brain/packs`, `GET/PUT/DELETE /v1/brain/packs/:id`, `POST :id/publish`, `POST :id/unpublish` (owner); `GET /v1/brain/packs/:id/v/:version` (any member, published versions only, used by devices to load questions). Collection `brain_packs`, migration 127.

## Achievements

Arena badges live in the Brain Performance Center (`brain-performance.ts`, `PERF_ACHIEVEMENTS`): first round, 10/100 rounds, all 7 areas, Hard/Impossible passes, perfect rounds, 7-day streak, 60 WPM, index 70/85, 10 hours.
