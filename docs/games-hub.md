# Games hub

The **Games** section (Social side of the menu, `ModuleId 'games'`, phone `/games`) is a
LinkedIn-style games corner: daily challenges, solo puzzles, games against the computer and
real multiplayer rooms with colleagues (work) or connections (personal account), with
leaderboards, badges and stats. In-chat games (docs/games.md) keep working as before and share
the same board engines.

All games are original. Names and looks are our own (for example _Four in a row_, _Fleet strike_,
_Sketch and guess_, _Number merge_, _Block drop_).

## Catalogue

43 games in six categories (`HUB_GAMES` in `packages/contracts/src/games-hub.ts`):

| Category             | Games                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Brain & puzzles      | Sudoku, Mine finder, Number merge, Memory match, Word search, Light switch, Mini crossword, Slide puzzle, Sequence memory, Pattern match |
| Trivia & knowledge   | General knowledge, Science, Business, Technology, Sports and History quizzes, Rapid fire, Word power                                     |
| Multiplayer & social | Tic-tac-toe, Four in a row, Ludo, Dominoes, Word chain, Guess the word, Sketch and guess, Scramble battle                                |
| Strategy             | Chess, Checkers, Fleet strike, Dots and boxes                                                                                            |
| Quick & casual       | Quick maths, Rock paper scissors, Reaction time, Number guess, Word scramble, Block drop, Solitaire                                      |
| Team building        | Workplace quiz, Team quiz battle, Two truths and a lie, Guess the colleague, This or that, Team Sudoku                                   |

Modes shown per game are only the ones it supports: Solo, Vs computer (Easy/Medium/Hard), Two
players, Group, Team vs team. Daily challenges: Sudoku, Light switch, Mini crossword, Word
scramble (same puzzle for everyone in the workspace that day, one try, streaks).

## How it keeps the server light

Kunal's requirement: games must not load the server's RAM or CPU.

- **Solo and vs-computer games run on the device.** The phone or browser keeps a short move log.
  The server stores only a small session row and, once, at the end replays the log with the same
  pure rules (`replaySolo`) to check the score. The computer opponent also runs on the device;
  its moves are in the log and only checked for legality. The log is deleted after scoring.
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

## Rooms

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

Every finished game is scored by the game's reward rule (`packages/contracts/src/games-rewards.ts`,
`computeGameReward`). Default for every game: Easy 10, Medium 25, Hard 50 base points for a win
(completing a puzzle counts as a win), plus a bonus up to 5 / 15 / 30 made of accuracy (60% of the
bonus), beating the level's clock (40%, only when at least 60% accurate) and +5 per player beaten
in multiplayer. Finishing without a win pays 20% of the base; quitting pays nothing. Multiplayer
rooms count as Medium. Bonus events multiply points (100-300%) between two dates for all or some
games; the best running event applies. Up to 600 game points a day per person (`dailyCap`).

- One wallet: the game's points are its score row's `points` (leaderboards) and the same amount
  is credited once on the rewards ledger (`reward_ledger`, docs/streaks.md). Game points have their
  own daily cap instead of the XP cap. The result shows how the points were worked out
  (`result.reward.lines`), and each game's page shows its table (`GET /v1/games/rewards/:gameId`).
- Console → Features & modules → Game rewards (permission `games.manage`, owner/admin console
  roles): edit each game's base, bonus limit and clock per level, accuracy for the clock bonus,
  partial share, per-player-beaten points, on/off, the daily cap and bonus events. Saving makes a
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
  / My team tabs, quick messages (`GAME_QUICK_MESSAGES`), emoji picker, reactions, flying emoji
  for emoji-only messages and new reactions, big emoji messages, @mention suggestions of players,
  mention highlight, animated typing dots, mute/unmute, report. Keys typed in the chat never
  reach the game. Minimising keeps the game exactly where it was; open/closed is remembered per
  room for the tab. Animations are CSS only and off with reduced motion.
- **Phone** (`components/games/RoomChat.tsx`): the same as a floating button + bottom sheet on
  the room screen; tap a message for mention/mute/report, long-press to react.

## Older points table (before game rewards)

Points per result (`pointsFor`): solo win 10 (+5 Medium, +10 Hard), daily 20, vs computer win
10+, multiplayer win 15 (team win 12), draws and plays earn a little. Leaderboards: this week,
this month, all time, per game (best score), people or teams. 15 badges (`ACHIEVEMENTS`).

## Owner controls

Games → Game settings (workspace owner only, `tenant.manage`): Games on/off, daily challenges,
leaderboards, open games, hide categories, switch off single games, lower player limits per game,
30-day activity totals (no individual results), and reports from players (dismiss or end the game).
Plan features: `games.hub`, `games.rooms` (docs/entitlements.md).

## Code

- Contracts: `games-scene.ts` (scene model), `games-solo.ts` + `games-solo-quick.ts` (single-player
  rules), `games-party.ts` (room games), `games-ai.ts` (computer players), `games-hub.ts`
  (catalogue, rooms, sessions, scores, settings), `games-hub-content.ts` (questions and words).
- API: `apps/api/src/games-hub/`, migration `096-games-hub`.
- Web: `apps/web/components/games/` (`games-hub-screen.tsx`, `play.tsx`, `scene-view.tsx`),
  `apps/web/lib/games-hub.ts`.
- Phone: `apps/mobile/src/app/games/` (`index.tsx`, `game/[id].tsx`, `play.tsx`, `room/[id].tsx`),
  `components/games/SceneView.tsx`, `lib/gamesHub.ts`.

## Challenges and win/loss points

See `docs/game-competition.md`.
