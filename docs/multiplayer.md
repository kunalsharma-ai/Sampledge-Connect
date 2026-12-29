# Playing with other people (Find an Opponent)

One engine for **Games** and **Brain Arena**, on the website, in the phone app and inside the
T2O / MFR / MHO dashboards. Nobody has to be connected to play. There are no computer players
posing as people and no invented numbers: what a screen counts is counted at that moment.

## Three ways to play

Every game shows the ways that fit it (`WaysToPlay`): **Find an opponent** first, then a friend
(your connections, or a room code), then the computer with its levels.

| Games                                                             | With strangers        | Computer            |
| ----------------------------------------------------------------- | --------------------- | ------------------- |
| 13 live two-player games (chess, ludo, four in a row, …)          | yes                   | plays its own moves |
| Games for one person and all Brain Arena games                    | a race, same round    | a score to beat     |
| Sketch, Two truths, Guess the colleague, This or that             | no: friends or a code | as before           |
| `brain-orgquiz`, `brain-orgtyping` (made by a company for itself) | no                    | no                  |

`matchableGame` and `roomGame` in `games-match.ts` decide this; a test goes through every game.

## Finding an opponent

`game_seekers` holds one record per person who is looking; `game_offers` one per match on the table.

1. `POST /v1/games/match/find {game | null, difficulty?, section?, wants?}` puts you on the list and
   looks at once. `null` is "any game": a game both played lately, else a short well-known one.
2. The device says "still looking" every 3 seconds (`beat`). After 12 silent seconds you are off it.
3. Closest rating first. The allowed distance starts at 100 points and grows by 50 a second, so
   nobody waits long. Somebody you just played comes back only after 10 seconds of waiting.
   With many equally good opponents one of them is taken at random, so searches don't collide.
4. Both records are taken with conditional writes, always the smaller id first. Nobody is in two
   matches, on any number of servers.
5. Both see the match card and have 15 seconds. If one declines or does not answer, the other one's
   search goes on by itself, and those two are not offered to each other again in this search.
6. Both accepted: the room is made once, 3-2-1, and the game begins (`COUNTDOWN_MS`).

A search survives a page change and a reload; it then sits in the corner. A reload during a match
goes back into the match.

Somebody playing the computer sees a small banner when a real player waits for that game. After 20
seconds without an answer, people who like the game get one notification, at most one a day each.
Both can be switched off.

## Available to play

Being online is not the same as wanting to play. "Available to play" decides whether banners and
"players are waiting" reach you. Looking for an opponent yourself always works.

## Who may meet whom

`MatchPeople` is asked when somebody starts, when a match is made, when both accepted, and in rooms.

- Panel members: only state `listed` (never waiting, left, suspended, off, `teen` or `guardian`),
  only the sections MADP switched on, with MADP's country and panel rules.
- Teens are never matched, whatever is switched on.
- Blocked people never meet, either way round. An organization with Network off plays among its
  own people.
- The Console's and the workspace's game switches count for both players.

## What strangers see

A player card: gaming name (or a made-up one such as "Brave Tiger 1234"), avatar, and results in
this game. No real name, city, panel or company. The photo only when its owner switched it on.
Account ids are replaced as well (`match-mask.ts`): the id you get for an opponent means that person
only to you, opens no profile, and works only inside the match. Leaderboards on the Network hide
people the same way (`strangers.interceptor.ts`). Connections see each other's names as always.

## Player cards

Their rating, level, wins and losses are per game and come from `game_ratings`. At most three
matches a day of the same two people count for the rating.

## Inside a match

- **Checked by the server:** every move, and every race, which is replayed from its log.
- **Time:** 60 seconds a turn (chess 3 minutes, a few others 2 to 5). In a race the first one to
  finish starts a short clock for the other.
- **Lost connection:** shown as reconnecting after 25 seconds, out of the match after 60.
- **Afterwards:** Play again and Connect happen only when both press them. Find new opponent
  starts the next search. No connection is ever made by itself.
- **Chat** belongs to the match and closes with it. Text and emoji only; phone numbers, e-mail
  addresses, links and rude words are refused; 8 messages in 10 seconds. Report and Block are in its
  header. A report goes to the same place as every other one, with the last messages.

Outside a match people who are not connected still can't write to each other.

## Races

A game for one person is played against others on the same seed and level (`games-race.ts`). Everyone
plays on their own screen, the server replays each run and the best checked score wins. Brain Arena
uses its battles (docs/brain-arena.md) with the same clock.

## The computer

In a race game the computer is a target: `computerScore(game, level)`, worked out from the game's
own bot or scoring. Reach it and you win. The screen says it is the computer.

## Gaming Arena

`GET /v1/games/match/arena`: people online in games, looking and playing now, open rooms, who is
waiting and for what. Rooms are open (listed) or private with a six-character code. A code can be
tried 10 times a minute. A room nobody joins closes after 30 minutes. History and the best players
per game are on the same screen.

## Points

Matches use the points Games already gives; there is no stake and nothing moves from one player to
another. Points are for engagement only and can never be redeemed.

## Load test

```
node apps/api/scripts/match-load-test.mjs --url http://localhost:8080/api --players 400 --ramp 25
```

For a test server with `RATE_LIMIT_DISABLED=true` only. Measured 2026-12-29 on one 4-core machine
that also ran the database and the 400 players, one API process:

| Players pressing the button | Matches | Opponent found (half / 95%) | Errors |
| --------------------------- | ------- | --------------------------- | ------ |
| 100 within 3 seconds        | 50      | 1.1 s / 1.7 s               | 0      |
| 400 within 25 seconds       | 200     | 1.0 s / 1.4 s               | 0      |
| 400 within 3 seconds        | 200     | 4.0 s / 9.5 s               | 0      |

Nobody was in two matches in any run.

## Code

Contracts `games-match.ts`, `games-race.ts`. API `games-hub/game-match.*`, `match-people.ts`,
`match-mask.ts`, migration 191. Web `components/games/match/`. Phone `src/lib/matchFinder.ts`,
`src/components/games/match/`, `src/app/games/arena.tsx`. Tests `games-match.test.ts`,
`apps/api/test/game-match.test.ts`, `apps/web/e2e/multiplayer.spec.ts`.
