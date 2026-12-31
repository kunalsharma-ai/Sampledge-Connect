# Games hub

> The screens moved into the [Gaming Center](gaming-center.md): one entry, two halves, five tabs.

The **Games** section (Social side of the menu, `ModuleId 'games'`, phone `/games`) is a
LinkedIn-style games corner: daily challenges, solo puzzles, games against the computer and
real multiplayer rooms with colleagues (work) or connections (personal account), with
leaderboards, badges and stats. In-chat games (docs/games.md) keep working as before and share
the same board engines.

All games are original. Names and looks are our own (for example _Four in a row_, _Fleet strike_,
_Sketch and guess_, _Number merge_, _Block drop_).

## Catalogue

The three 3D games (Neon Rush 3D, Color Clash 3D, Mind Matrix 3D, category 3D & WebGL) have their own page: docs/games-3d.md.

60 games in twelve categories (`listedHubGames(HUB_GAMES)` in `packages/contracts/src/games-hub.ts`; retired ids such as `trivia-science`, `rapidfire` and `teamquiz` still start but are no longer listed, see Quiz arena):

| Category             | Games                                                                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3D & WebGL           | Neon Rush 3D, Color Clash 3D, Mind Matrix 3D                                                                                                                                             |
| Adventure            | Coin Quest, Sky Glider, Festive Catch, Treasure Dive, Hop Home (docs/games-adventure.md)                                                                                                 |
| Style & grooming     | Snip Studio, Style Match, Salon Rush (docs/games-adventure.md)                                                                                                                           |
| Arcade               | Glow worm, Pop rush, Gem swap                                                                                                                                                            |
| Jigdi & jigsaw       | Jigdi (Classic, Timed, Rotating pieces, Progressive, Your photo)                                                                                                                         |
| Brain & puzzles      | Nonogram, Block fit, Maze runner, Word connect, Sudoku, Mine finder, Number merge, Memory match, Word search, Light switch, Mini crossword, Slide puzzle, Sequence memory, Pattern match |
| Strategy             | Chess, Flip, Seed sow, Colour flood, Checkers, Fleet strike, Dots and boxes                                                                                                              |
| Sports & racing      | Penalty shootout, Super over, Drag race                                                                                                                                                  |
| Trivia & knowledge   | Quiz arena (3 formats × 8 topics), Word power                                                                                                                                            |
| Multiplayer & social | Tic-tac-toe, Four in a row, Ludo, Dominoes, Word chain, Guess the word, Sketch and guess, Scramble battle                                                                                |
| Quick & casual       | Quick maths, Rock paper scissors, Reaction time, Number guess, Word scramble, Block drop, Solitaire                                                                                      |
| Team building        | Two truths and a lie, Guess the colleague, This or that, Team Sudoku                                                                                                                     |

Modes shown per game are only the ones it supports: Solo, Vs computer (six levels), Two
players, Group, Team vs team. Daily challenges: Jigdi, Sudoku, Light switch, Mini crossword,
Quiz arena, Word scramble (same puzzle for everyone in the workspace that day, one try, streaks).

## Difficulty: six levels

Every game with levels has **Beginner, Easy, Medium, Hard, Expert and Impossible**
(`DIFFICULTIES` in `games-solo.ts`, values per game through `byLevel`). Easy, Medium and Hard
keep their old values, so saved games replay exactly as before. Impossible (Kunal, 2026-12-18)
changes how a game plays, not just its clock, for example:

| Game                           | Impossible                                                        |
| ------------------------------ | ----------------------------------------------------------------- |
| Jigdi                          | 12 × 9 pieces, every piece turned, no reference picture, no hints |
| Sudoku                         | 22 clues, 2 mistakes allowed                                      |
| Mine finder                    | 16 × 16 with 72 mines                                             |
| Number merge                   | 3 × 3 board, half the new tiles are 4s                            |
| Light switch                   | 7 × 7                                                             |
| Word search                    | 15 × 14, words shown only by their first letter                   |
| Nonogram                       | no wrong-fill warnings, you press Check at the end, 1 life        |
| Maze runner                    | 25 × 25 with loops, 3 keys, fog of war, a time limit              |
| Word connect                   | 7 letters, words of 4+ letters only, no hints, a time limit       |
| Trivia                         | 5 s per question, the first wrong answer ends the quiz            |
| Solitaire                      | draw 3, one pass through the deck                                 |
| Chess, checkers, four in a row | deepest search, no random slips                                   |

The server checks Impossible like any other level (replay plus clock check). Its look is a dark
red card with a 💀 badge. Rewards: Console → Game rewards has a column per level; defaults pay
Impossible the most (base 150, bonus 80). Reward versions saved before the six levels are read
with the missing levels filled in (Beginner = half of Easy, Expert = 1.6 × Hard, Impossible =
3 × Hard), so nothing breaks.

## Jigdi and the new puzzles

- **Jigdi** (`games-puzzles.ts`): real interlocking pieces (`jigdiPiecePath`, bezier tabs) cut
  from 18 original pictures in six packs (Nature, Ocean, Cities, Festivals, Space, Abstract),
  drawn in code by `scripts/games/jigdi-art.mjs` (web `public/games/jigdi/*.webp`, phone
  `assets/games/jigdi/*.jpg`). Ways to play: Classic, Timed, Rotating pieces, Progressive (four
  pictures, more pieces each time) and Your photo (the photo stays on the device; only the moves
  are sent). Pick a picture or "Surprise me" before you start; the pick is the first logged move.
  Logged actions: place, miss, rotate, hint, undo, reset. The board: drag and snap with a tray
  beside the board (web, wide screens) or under it (phone), Edges first, Tidy tray, hints that
  light up the piece and its place, show/hide the picture.
- **Nonogram**: a mirrored random picture with enough cells given that line logic alone solves it.
- **Block fit**: place three shapes at a time on a board and clear full rows and columns; stones
  appear on Expert and Impossible.
- **Maze runner**: a perfect maze (loops from Hard), keys to collect, fog of war.
- **Word connect**: make every word from a letter wheel (common-word list: SCOWL sizes 10-20,
  `games-words.ts`), bonus words count too.

## Quiz arena

Ten cards used to be the same four-answer quiz (six topic quizzes, Workplace quiz, Team quiz
battle, Rapid fire and their room versions). They are now one game, **Quiz arena** (`quiz`,
`games-quiz.ts`): pick a **format** and a **topic** (`HubGame.axes`; the variant id is
`<format>.<topic>`, rules `quiz/<format>.<topic>`, 3 × 8 = 24 variants).

- **Classic**: 10 questions, the level sets the clock (none on Beginner, 5 s on Impossible), faster
  right answers score more; Impossible ends on the first mistake.
- **Rapid fire**: as many as you can in 60 seconds, right +10, wrong −5.
- **Survival** (solo only): lives by level (5 → 1), a wrong answer or timeout costs one; every 3
  right in a row raises the multiplier (×1 → ×4); one 50/50 per game takes away two wrong answers
  (none on Impossible). The server replays every answer, the 50/50 and the clock.
- Together (group or teams): the host picks Classic (12 × 20 s) or Rapid fire (15 × 8 s) and the
  topic (`quizRoomSettings`).

The old ids (`trivia-<topic>`, `rapidfire`, `teamquiz`) are `retired: { into: 'quiz' }`: hidden
from the dashboard and the owner's game list (`listedHubGames`) but still playable by link, resumable,
rewarded, and listed in Brain Arena's knowledge area. Switching Quiz arena off switches them off too.

## Arcade, Sports & racing, new Strategy games

All are original rules in `packages/contracts/src/games-arcade.ts`, `games-sports.ts` and
`games-strategy.ts`. Real-time games are clock-driven: every action carries the play clock and
the state first advances to it, so the server replay (once, at the end) gives the same result
and sending fewer ticks cannot slow a game down.

| Game             | How it plays                                                                                                           | What gets harder (Beginner → Impossible)                                                                                   |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Glow worm        | Steer a growing worm on a 15 × 15 field, eat 15 orbs                                                                   | speed 260 → 95 ms a step; Beginner wraps at the edges; stones from Hard; on Impossible orbs fade after 5 s                 |
| Pop rush         | 45 s of tapping bubbles: gold pays more, bombs cost a life, ice needs two taps; combos up to × 4                       | faster, shorter-lived bubbles, more bombs; 5 × 5 board on Impossible                                                       |
| Gem swap         | Swap neighbours to make lines of three on an 8 × 8 board, reach the target in your moves                               | 5 → 7 colours, 30 → 18 moves, target 1200 → 4200; stones from Hard, broken by matches next to them                         |
| Penalty shootout | Pick a corner, then stop the power meter; then dive as keeper                                                          | sweet band narrows; from Hard the keeper learns your favourite side; on Impossible the keeper's tell is a fake             |
| Super over       | Chase a target in 6 balls with 2 wickets: hit at the right moment with the right shot for the line and length          | target 10 → 24, timing window 230 → 75 ms, disguised slower balls from Expert                                              |
| Drag race        | Launch on the lights, shift through 5 gears in the green band, one nitro from 3rd                                      | narrower bands (random per gear on Impossible), faster rival; a jump start is + 0.5 s, or a disqualification on Impossible |
| Flip             | Two players or vs computer: place a disc to turn over the opponent's lines; most discs wins                            | computer searches deeper per level, plays the last 8-12 moves perfectly on Expert/Impossible (docs/games-ai.md)            |
| Seed sow         | Two players or vs computer: sow seeds round 12 pits, last seed in your store plays again, an empty pit captures across | computer looks 1 → 12 moves ahead (docs/games-ai.md)                                                                       |
| Colour flood     | Solo: change the corner region's colour to flood the board within the move limit                                       | board 10 → 16, 4 → 6 colours, fewer spare moves; walls on Impossible                                                       |

## Racing, action, sports and Mahjong Pairs

Twenty games added 2026-12-27: [games-racing.md](games-racing.md), [games-action.md](games-action.md),
[games-sports.md](games-sports.md). Racing has its own category; drag race moved there.

## Look

Card pictures are shapes, not files: `gameArt` in `packages/contracts/src/games-art.ts`. `gameArt3d`
(`games-art-3d.ts`) gives the same shapes a side and a shadow, and the web (`game-art.tsx`) and the phone
(`GameArt.tsx`, `Prize.tsx`) draw them, without a 3D engine, so a list of 80 cards stays light.

- On a computer a card leans towards the mouse (`lean`); not on touch screens and not with calm movement.
- `cardLabel` says how many can play. Live games say _Live_: their boards are flat.
- `Prize` is the cup, medal or two coins of a finished game; `Medal` is a badge; `Coin` stands before points.
- Brain Arena's games stand on a block (`.sc-brain-block`, phone `Block`).

## 3D and 2D

Every game of the hub, every Brain Arena exercise and the games in chats can be played in 3D or in 2D,
on the web and in the phone app. One switch (on the board, or its gear) changes 3D or 2D, quality (Auto,
Low, Medium, High), music and calm movement for all of them; it is kept on the device (`sc.games.look`,
`packages/game-boards/src/look.ts`; phone `lib/gameLook.ts`). A device without WebGL, or a phone with a
screen reader on, gets 2D by itself; "Reduce motion" starts calm; Auto lowers the quality when frames come
late. The server never draws anything: 3D costs it nothing.

3D code is `packages/game-boards/src/three/`, downloaded only when a game opens in 3D. The phone shows the
same code in a WebView (`runtime-core.ts`).

| What                                                                | 3D                                                                               | 2D                                 |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------- |
| Board, card, word, quiz and party games, most Brain Arena exercises | the 3D table (`table.ts`): draws any `Scene`; looks per game in `table-style.ts` | `SceneView`                        |
| Penalty shootout, Super over, Drag race                             | a stadium, a cricket ground, a strip (`arena.ts`) from `scene.stage`             | `SceneView`                        |
| Flags, maps, landmarks, typing, Jigsaw                              | `exhibit.ts` (waving flag, globe to turn, keyboard), `jigsaw.ts`                 | the apps' own                      |
| Maths                                                               | number blocks and a keypad on the table (`mathTable` in `brain-math.ts`)         | the apps' own                      |
| Adventure, action, sports                                           | a world described once (`worlds/`), models in `models*.ts`                       | the same world, or its own drawing |
| Racing, chess, Mahjong, salon games, Festive Catch, Ludo            | a scene each                                                                     | a drawing each                     |
| Neon Rush, Color Clash, Mind Matrix                                 | `neon-rush.ts`, `color-clash.ts`, `mind-matrix.ts`                               | `flat-3d.ts`                       |

A new scene game is on the 3D table without any work; give it a room and pieces in `table-style.ts`.
`apps/web/lib/games-in-3d.test.ts` fails when a game does not fit on the table or a model is missing.

Where 3D adds little: Sketch and guess (you draw on flat paper), Logo Challenge (a logo stays a flat
picture, only the answers are 3D) and long questions, where the words matter.

## Chess

- Boards: walnut, marble, club green, ocean, neon and rose gold. Pieces: classic, modern and royal.
  All drawn by our own code. In 3D, drag beside the pieces to walk round, scroll or pinch to zoom.
- Vs computer: play White, Black or either, six levels, optional clock (1+0 to 30+0). Undo, redo and
  hints work in solo games; each undo or hint takes 10 % off the points, and Grandmaster has neither.
- Online rooms carry the clock in their settings (`settings.clock`). The server decides a loss on time.
- **One device**: two people take turns on one screen (`LOCAL_ROOMS`). Nothing is sent and it earns no
  points.

## Chess puzzles

Our own positions in three sets, run by `games-chess-puzzles.ts` as a canvas game with a daily run.
Each stored puzzle has exactly one winning first move, and `games-chess-puzzles.test.ts` checks this.
Five puzzles a run, three lives, points for speed. The server replays the moves, as for every game.

## Quick match

The Rankings page with the boards of all sections: see [rankings.md](rankings.md).

Playing with people you don't know, the Gaming Arena and room codes: see [multiplayer.md](multiplayer.md).

**Quick match** (games with a Two players mode, when the owner allows public rooms) pairs you with
anyone waiting for the same game: `POST /v1/games/quick {clientId, game}`. The server reuses your
own waiting room, else joins the oldest open public two-player room for that game from the last
10 minutes (people who can't invite you are skipped, the game starts at once), else opens a new
public "Quick match" room and you wait. The answer is the room plus `matched`. Web: the Quick
match button on the game's page; phone: the same button on the game screen. It is one indexed
query, nothing runs in the background.

## Dashboard

The Play tab (`components/games/discover.tsx`, phone `app/games/index.tsx`) shows a featured
carousel (the eight newest featured games), Continue playing, invites, today's challenges, search with players/mode filters and a
sort (Recommended, Most played, Newest, Quickest, A to Z), category chips in each category's own
colours, then rows: Your favourites, Recently played, Recommended for you, Trending this week, Most
played, Recently added, Play in 3D, Play with others, Quick games, Puzzles and brain training and Browse by
category. Every card has its own picture (`gameArt` in `games-art.ts`, the same shapes drawn by
`GameArt` on web and phone) and a star for Favourites.

- `GET /v1/games/hub` → `discover`: `popular` (most played in the workspace, 30 days), `trending`
  (this week vs last), `recent` (your last finished games), `favourites`. Popular and trending are
  one aggregate cached 10 minutes in Redis per workspace.
- `PUT /v1/games/me/favourites` `{ game, on }`: up to 60 favourites, synced (`games:changed`).
- Each category has a look (`CATEGORY_LOOKS`: gradient, pattern, accent, board colours); game
  screens carry their category's colours. New games start with 3 · 2 · 1; a win shows confetti
  and counts the points up. Motion follows the system's reduce-motion setting.

### Kinds of game and the info card

Under the category chips sits a **Kind of game** row: Arcade, Strategy, Puzzle, Brain, Memory,
Multiplayer, Competitive, Trivia & quiz, Word, Casual, Reaction, 3D, WebGL, Racing, Action and Sports (`GAME_GENRES`). A
game can be several kinds (`gameGenres(g)`: a map by id, plus what its modes imply; a game can add
more with `HubGame.genres`, e.g. `['3d', 'webgl']`). Only kinds that have at least one game are
shown (`genresIn`). `filterHubGames(..., { genre })` filters by kind.

Each game's page shows its kinds, then an info card: players, time, levels (six, up to
Impossible, where the game has levels), multiplayer, the reward table and a leaderboard for that
game.

## Player names

Everyone can pick a **player name** ([My Gaming Profile](gaming-profile.md)). It shows instead of the profile
name in rooms, lobbies, scoreboards, the company leaderboard, challenges, match results and
player cards; without one, the profile name shows.

- 3 to 20 characters, letters/numbers/spaces/`.`/`_`/`-`. Unique in all of SampConnect, ignoring case,
  spaces, punctuation and look-alike characters (`gamerNameKey`; unique index `gamer_name`,
  migration 117, and `gaming_identities`, migration 217). Rude words are refused, also when disguised (`gamerNameProblem`, same check on
  web, phone and server); names like Admin or SampConnect are reserved.
- `GET /v1/games/names` → `{ names: { userId: name }, mine }` (cached 60 s per workspace).
  `PUT /v1/games/me/name` `{ name | null }` (null = use profile name; 10 changes an hour).
  `DELETE /v1/games/admin/names/:userId`: the owner removes a name (Game settings → Player names).
  Changes go out as `games:changed` with scope `names`.
- Web `usePlayerName()` / phone `usePlayerName()` and `useGamePeople()` swap names in. Game chat
  can use the same hook.

## How it keeps the server light

Kunal's requirement: games must not load the server's RAM or CPU.

- **Solo and vs-computer games run on the device.** The phone or browser keeps a short move log.
  The server stores only a small session row and, once, at the end replays the log with the same
  pure rules (`replaySolo`) to check the score. The computer opponent also runs on the device;
  its moves are in the log and only checked for legality. The log is deleted after scoring.
  How each computer plays per level, its think-time budget and the test matrix:
  [games-ai.md](games-ai.md).
- **Rooms have no server loop and no in-memory state.** A room is one MongoDB document. Each
  action loads it, applies the pure `applyRoomAction`, and saves with a version check
  (optimistic concurrency, no locks). Timers are deadlines: devices send `tick` when one passes,
  and a 10 s sweep (one instance, Redis lock) moves stale rooms on.
- **Sketch strokes live in Redis** for 3 hours (capped list), never in MongoDB.
- **Cleanup is automatic**: lobbies expire after 24 h, idle games end after 7 days, finished rooms
  and sessions are removed by TTL indexes after 30 days. Scores are compact rows.
- Rate limits: `game_action`, `game_create`, `game_draw`.

## Resume (Continue playing)

Every solo and vs-computer game can be left and picked up later, on any device (Kunal, 2026-12-17).

- **Saved as you play, cheaply.** The device sends only the new moves (`PUT /v1/games/solo/:id {log, from, progress, elapsedMs}`), a few seconds after a move, every 15 s, on pause, when the tab or app goes to the background and on exit. The server appends with a length check (`$size(log) == from`), so two devices can't interleave; a mismatch returns 409 with `logLength` and the device sends its whole log (accepted only if it is not shorter). The progress line (`soloProgress`: %, level, stage, score) is computed on the device; the server never replays during play. The web also keeps a local copy (`sc.game.<id>`) that is sent if it is ahead after a crash.
- **Continue playing** (`GET /v1/games/solo`, `UnfinishedGame[]`, last played first): game, mode, difficulty, progress %, level/stage, last played (your time zone). Shown at the top of Play, on the Me tab and on each game's page. Resume opens the exact position; Restart asks first, then `POST /v1/games/solo/:id/restart` ends the old game (`endedBy: restart`, no points) and starts a new one with the same settings (idempotent `clientId`); End asks first and abandons it.
- Several unfinished games are kept (up to `MAX_UNFINISHED_GAMES` = 30); starting another game never touches the others. Leaving a game (X) saves it rather than ending it, dailies included (until the day is over). Finished games go to history and the result line.
- Survives refresh, sign-out, crash or a dropped connection because the server copy is the truth; at most the last 2.5 s of moves can be lost on a hard crash (web: none, from the local copy).
- Quitting or restarting a game before the end resets the "games finished in a row" streak.

## Statistics

Numbers come only from verified results: the server replays every finished solo game, and scores a
room when it ends. One `game_scores` row per person and game (`outcome`: `win`, `loss`, `draw` or
`left`), so a repeated finish or a retry never counts twice.

- **Win rate** = wins ÷ completed games, draws included. No completed games shows a dash, not 0 %.
- Leaving a solo or computer game doesn't touch the record (it is counted as "left early").
  Leaving a match against people is a loss.
- **Win streak** = wins in a row; a loss or a draw ends it. Kept for all games and per game.
- My stats shows all games, on my own, computer and people, then each game.

Code: `GameStats` / `recordRows` in contracts, `GamesHubService.me`. Migration
`135-game-statistics` corrects older rows (ties stored as a win and a draw at once, left matches
never counted) and works the streaks out again. Points already earned don't change.

## Rooms

A group room can hold 1 to 3 computers (docs/games-ai.md) and guests (docs/game-guests.md).

`POST /v1/games/rooms` (idempotent on `clientId`), `POST /v1/games/rooms/:id/actions` with
`join | decline | leave | start | cancel | invite | remove | team | move | tick | rematch` and the
`version` the device saw (stale or duplicate moves are refused with 409). Two-player rooms start
when the invite is accepted; group and team rooms start when the host presses Start. Each member
gets their own view (hidden fleets and hands stay hidden). Live updates: `game-room:updated`,
`game-room:draw`, `games:changed`.

People can turn off "Let people invite me to games" and "Show me on leaderboards".

### Who you can invite

A room lives in the account you opened Games in, so the people you can invite depend on it.
`GET /v1/games/invitable?q=` lists them (the pickers on web and phone read it, so the list always
matches what the server accepts), each with a reason label:

- **Organization account:** every active colleague in your workspace (not invited-only or
  deactivated people).
- **SampConnect Network account:** your connections, colleagues from your own organization who
  have a Network profile, people who follow you, and people you already share a chat with. This
  mirrors who you can message there.
- Never listed: you, anyone blocked either way, suspended accounts, and people who turned off
  "Let people invite me to games" (the picker says how many).
- Search matches name, @ID and title (`q`, leading `@` optional). Up to 200 results.
- The picker links to the other account ("Play with connections" / "Play with your
  organization"): it brings that account on screen with the same game open. A room can't mix
  people from both accounts.

## Notifications

Category **Games** (its own tone and on/off in notification settings). Kinds: `game_invite`,
`game_joined`, `game_declined`, `game_start`, `game_turn` (only when you are away, at most once a
minute), `game_result`, `game_achievement`. There is **one notification per person per room**:
a newer one replaces the older. When an invite is accepted, declined, the game starts without you
or ends, the notification is marked done (`doneAt`, `doneLabel` such as "Accepted") and is no longer
shown as something to act on (`notification:done`).

## Rewards (points by difficulty)

Every finished game is scored by one rule (`packages/contracts/src/games-rewards.ts`, `computeGameReward`):
the level × how well it was played.

| Level      | Beginner | Easy | Medium | Hard  | Expert | Impossible |
| ---------- | -------- | ---- | ------ | ----- | ------ | ---------- |
| SampCoins  | 3        | 5    | 12     | 25    | 45     | 80         |
| A win pays | 2–3      | 3–5  | 6–14   | 13–35 | 23–68  | 40–120     |

- "How well" is 60% right answers and 40% time (full from half the clock, none at the whole clock). A game without a
  count of right answers goes by the clock alone; one with neither pays the plain level, no more. Games that last as
  long as they last (runners, sports, a fixed round) have no clock (`usualClock`).
- Under the pass mark (40% right) a win pays nothing. Losing, skipping, ending at once and quitting never pay.
- A win against people pays 25% more; a draw 20% of the level. Rooms count as Medium.
- The same level of the same game pays in full 3 times in 24 hours, then half 3 times, then nothing.
- Games and Brain Arena together: 250 SC a day and 1,200 a week (`dailyCap`, `weeklyCap`). The limits for everything
  are in [sampcoin.md](sampcoin.md). Bonus events multiply (100-300%) between two dates; the best running one applies.
- A version saved before 2026-12-30 had other numbers per game. `readGameRewardConfig` reads it with the new table and
  keeps its switched-off games and events.

- One wallet: the game's points are its score row's `points` (leaderboards) and the same amount
  is credited once on the rewards ledger (`reward_ledger`, docs/streaks.md). Game points have their
  own daily cap instead of the XP cap. The result shows how the points were worked out
  (`result.reward.lines`), and each game's page shows its table (`GET /v1/games/rewards/:gameId`).
- Console → Features & modules → Game rewards (permission `games.manage`, owner/admin console
  roles): the table and the limits for every game; per game on/off, a percentage and its clock; bonus events.
  MADP edits the same rules without the per-game part. Saving makes a
  new version with a start date (now or up to a year ahead, never in the past), a note, audit entry
  `platform.game_rewards_changed` with before/after. Finished games keep the points they earned.
  Shows upcoming/earlier versions and points paid per game and level in the last 30 days.
  `GET/PUT /v1/platform/game-rewards`; stored in `platform_settings` `game-rewards`, cached 10 s.

## Company leaderboard

`GET /v1/games/ranks?period=day|week|month|year|all&sort=points|wins|winRate|winStreak|achievements|defeated&game=&difficulty=&ago=0-24`
ranks everyone in the workspace who plays (people who turned leaderboards off are left out).
Each row: avatar, name, job title and department, points, played, completed, wins, losses,
players beaten, win %, badges, longest and current win streak, highest score, best game, and
per-difficulty totals. `ago` reads earlier periods (history). Ties: points, then wins, then win %,
then whoever got there first. Win % lists people with at least 5 finished games. Total points
earned count; spending points never lowers a place.

- Titles, worked out every 5 minutes: Company Champion (all-time #1), Top Performer (week #1),
  Monthly Winner (last month #1), Highest Reward Earner, Most Games Won, Hard-Level Champion,
  Unbeaten Player, Streak Champion, Rising Star, Gaming Master (`PLAYER_TITLE_INFO`).
- Gaming profile: `GET /v1/games/players/:id` (ranks in every period, totals, titles, levels,
  best games, badges, recent games). Private players show as private to others.
- Live: each finished game bumps the workspace's board version (Redis `grkv:`; boards cached
  30 s under `grk:`) and, at most every 5 s per workspace, sends `games:ranks` so open boards
  refetch, then compares this week's top 10 with what each person was last told
  (`game_prefs.lastRank`): `game_rank` (entered the top 10 or reached #1) and `game_overtaken`.
  `game_points` is one quiet notification per person per day ("You earned 50 reward points…").
  Each can be turned off in Games → My stats (`pointAlerts`, `rankAlerts`); categories in
  Settings → Notifications → Games.
- Win streaks come from `game_scores.run` (wins in a row including that game).
- The old `GET /v1/games/leaderboard` still serves the Teams board and the hub's weekly top.

## Game chat

Every game has its own players' chat: a public channel of the workspace tied to the game
(`conversations.gameId`, unique per workspace), created on first use. `POST /v1/games/chat/:gameId`
joins you quietly (no announcement) and answers the conversation id, member count, the game's top
players this month and whom you muted. Because it is an ordinary channel it has everything chats
have, live on every device and offline-queued: emoji, reactions, replies, @mentions, typing,
unread counts, edit and delete, pins, history, notification levels, leaving.

- Web: a game's page → Players' chat (names with ranks, emoji picker, reactions, replies,
  @mention suggestions, typing, Share my score, mute, report, Open in Messages for edit/pin/search).
- Phone: a game's page → Players' chat opens the chat screen; Leaderboard opens that game's board.
- Mute: `PUT /v1/games/chat/:gameId/mute` hides that person's messages in your game chats (web).
  Report: `POST /v1/games/chat/:gameId/report` (spam/abuse/cheating/other) lands in Game settings →
  reports, where the owner can dismiss it or remove the message for everyone.
- Blocks, workspace message rules and rate limits apply as in any chat.

## Chat inside a game

Every multiplayer room has its own players' chat, used while playing (Kunal, 2026-12-18).

- **One chat per room, one per team.** `POST /v1/games/rooms/:id/chat` (players who joined only)
  makes or opens the room's private chat (`conversations.gameRoomId`, `gameTeam: null`) and, in
  team games, your team's chat (`gameTeam` = team number; the other team can't read it). It
  answers `RoomChatInfo`: both conversation ids, your team, the players with host and away
  state, and whom you muted. Unique index `game_room_chat` (migration `119-game-room-chat`).
- **Members follow the room.** Joining, leaving, being removed or switching team brings the
  chats in line right away (only chats someone already opened: rooms nobody chats in cost
  nothing). People who leave lose access; nobody can be added by hand.
- **Ordinary chat underneath.** Messages go through the same outbox, sync and sockets as
  Messages: offline-queued, live on every device, reactions, @mentions, typing, read state.
  New members get mention-only notifications (the game shows its own unread count), so an
  @mention still reaches someone who is away. Room chats stay out of the chat list and the
  Messages badge.
- **Mute and report:** `PUT /v1/games/rooms/:id/chat/mute` (same muted list as game chats),
  `POST /v1/games/rooms/:id/chat/report` lands in Game settings → reports with the room id.
  Block and message privately from the player's profile (tap their photo in the chat).
- **Web** (`components/games/room-chat.tsx`): floating chat button with unread count and typing
  dots; the panel docks on the right of wide screens (the room moves left so the board is never
  covered) and is a bottom sheet above the tab bar on narrow screens (the room gains bottom
  space so the board scrolls above it). Player avatars with online/away and host crown, Everyone
  / My team tabs, one-tap [ready-made messages](ready-messages.md), emoji picker, reactions, flying emoji
  for emoji-only messages and new reactions, big emoji messages, @mention suggestions of players,
  mention highlight, animated typing dots, mute/unmute, report. Keys typed in the chat never
  reach the game. Minimising keeps the game exactly where it was; open/closed is remembered per
  room for the tab. Animations are CSS only and off with reduced motion.
- **Phone** (`components/games/RoomChat.tsx`): the same as a floating button + bottom sheet on
  the room screen; tap a message for mention/mute/report, long-press to react.

## No points without a result

Points can be used for vouchers (docs/rewards-benefits.md), so since 2026-12-30 the server pays only
for a real result, whatever rules were saved earlier:

- **Losing, skipping, quitting, ending at once: 0** (`computeGameReward`).
- **A match that never began** (`leftTooEarly`: somebody left in the first 30 seconds, or before 4
  moves in a turn-based game): nobody is paid. The one who stayed still wins, and the rating moves.
- **The same players**: their first 3 matches in 24 hours pay (`groupMatches`). More are
  for fun and the rating.
- **Counts for nothing else**: a game that was left, or a solo loss under 20 seconds or without a
  score (`reallyPlayed`, `game_scores.real: false`) is in the history, but not in streaks, missions,
  the mystery box, Daily Practice or "games played" badges. Rows from before have no `real` and count.
- **An owner can pay less than SampConnect set, never more**: `lockCompetitive`, `lockMissions`,
  `lockFame`, `lockTournaments`, `lockCompanyEngagement`, applied when rules are read and saved.
- **A loss lowers the rating, never the wallet.** Loss deductions are closed for every workspace
  (`CompetitionService.deductionsAllowed`), until a lawyer has said yes.

Points already earned are not changed. Console → Streaks & rewards → Where points came from counts
them by source (`GET /v1/platform/engagement/sources?days=`), only when somebody presses the button.

## Older points table (before game rewards)

Points per result (`pointsFor`): solo win 10 (+5 Medium, +10 Hard), daily 20, vs computer win
10+, multiplayer win 15 (team win 12), draws and plays earn a little. Leaderboards: this week,
this month, all time, per game (best score), people or teams. Achievements and ranks:
[player-ranks.md](player-ranks.md).

## Owner controls

Games → Game settings (workspace owner only, `tenant.manage`): Games on/off, daily challenges,
leaderboards, open games, hide categories, switch off single games, lower player limits per game,
30-day activity totals (no individual results), and reports from players (dismiss or end the game).
Plan features: `games.hub`, `games.rooms` (docs/entitlements.md).

## Game guide, sharing

Every game has a guide page (docs/game-guide.md). Scores and badges can be shared outside
(docs/game-sharing.md). Both guest links and sharing have a switch in Game settings.

## Code

- Contracts: `games-puzzles.ts` (Jigdi, Nonogram, Block fit, Maze runner, Word connect),
  `games-art.ts` (category looks and card art), `games-words.ts` (common words),
  `games-scene.ts` (scene model), `games-solo.ts` + `games-solo-quick.ts` (single-player
  rules), `games-party.ts` (room games), `games-ai.ts` (computer players), `games-hub.ts`
  (catalogue, rooms, sessions, scores, settings), `games-hub-content.ts` (questions and words).
- API: `apps/api/src/games-hub/`, migration `096-games-hub`.
- Web: `apps/web/components/games/` (`games-hub-screen.tsx`, `discover.tsx`, `game-art.tsx`,
  `jigdi-board.tsx`, `celebrate.tsx`, `games.css`, `play.tsx`, `scene-view.tsx`),
  `apps/web/lib/games-hub.ts`.
- Phone: `apps/mobile/src/app/games/` (`index.tsx`, `game/[id].tsx`, `play.tsx`, `room/[id].tsx`),
  `components/games/` (`SceneView.tsx`, `GameArt.tsx`, `JigdiBoard.tsx`), `lib/gamesHub.ts`.

## Challenges and win/loss points

See `docs/game-competition.md`.

## Missions, Game of the Day, dashboard

See `docs/game-missions.md`.

## Teams and team battles

See `docs/game-teams.md`.

## Tournaments and seasons

See `docs/game-tournaments.md`.

## Trophy room, mystery box, moments feed, Hall of Fame

See `docs/game-fame.md`.

## Keyboard keys

Game controls (pause, restart, exit, moves, rotate, drop, hint, undo, how to play, full screen, mute) follow the person's own keys and per-category profiles: `useGameKeys` / `useShortcut` in [shortcuts.md](shortcuts.md).

## Full view and normal

Every game runs in full view too: Your Games, Brain Arena, and matches with others. A game opens the way the person chose
last. They choose in three places, and the choice is kept on the device for every game (`sc.games.screen`):

- "Normal view | Full view" beside Play, and under Find an opponent (`PlayViewChoice` in
  `apps/web/components/games/play-view.tsx`).
- The white **Full view** button in the game's own bar; there it says **Exit full view**.
- Escape goes back to normal. The game goes on.

In full view the game covers the app's menus, its bar gets slim, and what is not the game (how to play, the SampCoin note, the
report link) is hidden. Boards fit the height of the window (`useFitScreen`); brain games with a small board are drawn larger
(`useGrowScreen`). On a phone in the browser a long board scrolls.

Where the browser allows it, the window fills the display too. An iPhone allows that only for videos, and a panel's dashboard
may not pass it on, so there the game fills the page. The page itself goes full screen, not the game's element, so dialogs,
toasts and challenges stay visible.

A new screen with a game gets it from `useGameKeys`, from `RunFrame` (brain), or from `useFullView` (guest page, watching, live
practice, typing your own text). In the phone app: `FullViewBars`, `FullViewButton` and `PlayViewChoice` in
`src/components/games/FullView.tsx`; there the title bar and the phone's status bar are hidden, and Android's back button
leaves full view first.

The "Turn on notifications" card does not show in Games and Brain Arena: it lay over the boards.
