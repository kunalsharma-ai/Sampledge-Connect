# Brain & Skills Arena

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

## Adding games (other arena threads)

1. Contracts: export a `BrainGame[]` (id `brain-…`, `arena`, `skills`, `howTo`, colours) and add it to `BRAIN_GAMES`; add your rules to `BRAIN_RULE_TABLES` (or a resolver for free-form variants with `variantPattern`).
2. Web: add a lazy board to `BRAIN_BOARDS` in `apps/web/components/brain/registry.tsx` (props `BrainBoardProps`, use `useBrainRun` and `RunFrame`). Without one, the game plays through its scene (`SceneBrainBoard`).
3. Phone: pick a board in `apps/mobile/src/app/brain/play.tsx`; without one it plays through `SceneBrainBoard`.
4. Whole pages (not games) go in `ARENA_EXTRA_TILES` (web `components/brain/arena-tiles.ts`, phone `components/brain/arenaTiles.ts`).

Phone links: `/brain`, `/brain?category=<id>`, `/brain/game?id=<brain-id>`, `/brain/play?id=&level=&variant=`. Web: `/app?s=brain`.

## Not in this stage

Daily Practice with rule-based adaptive difficulty, brain battles (rooms + room chat), arena badges (Typing Master, Math Champion…), and admin content management (AI drafts never auto-published) come in the next stages.
