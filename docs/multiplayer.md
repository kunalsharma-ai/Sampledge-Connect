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

## Live games

Puck Clash, Robo Ring, Grid Rivals and Last Bot Standing are played by everybody at the same moment:
see [games-live.md](games-live.md).

## Finding an opponent

`game_seekers` holds one record per person who is looking; `game_offers` one per match on the table.

1. `POST /v1/games/match/find {game | null, difficulty?, section?, wants?}` puts you on the list and
   looks at once. `null` is "any game": a game both played lately, else a short well-known one.
   Games and Brain Arena share one list; the section somebody came from is only a preference.
2. The device says "still looking" every 3 seconds (`beat`). After 12 silent seconds you are off it,
   but while the app still has its connection open (a locked phone, a tab in the background) you
   stay for 75 (`SEEK_HIDDEN_MS`).
3. Closest rating first. The allowed distance starts at 100 points and grows by 50 a second, so
   nobody waits long. Somebody you just played comes back only after 10 seconds of waiting.
   With many equally good opponents one of them is taken at random, so searches don't collide.
   Nobody for the same game after 5 seconds (`WIDEN_MS`): somebody who waits for another game will
   do. The offer takes the game of the one who waited longer and says what each asked for; the
   other one can answer "play mine" (`swap`, twice at most), which asks the first one again.
4. Both records are taken with conditional writes, always the smaller id first. Nobody is in two
   matches, on any number of servers.
5. Pressing the button was the yes. Whoever asked for this game, or for any game, is not asked again
   (`accepted`). Only somebody whose game would change sees the match card and has 30 seconds. If they
   decline, both searches go on and those two are not offered to each other for a minute (`PASS_MS`).
   If they do not answer, the other one's search goes on by itself.
6. Everybody said yes: the room is made once and connects the two (below).

### From yes to the first move

A yes on one device says nothing about the other: it may be reloading, asleep or without a connection.
So a match for two starts as a room that connects (`room.connect`, status `lobby`):

- Each screen that opens the room says so (`POST /v1/games/match/rooms/:id/here`, every 1.5 seconds).
  Both there: 3-2-1 for both, once (`COUNTDOWN_MS`).
- Not both within 20 seconds (`CONNECT_MS`): the room expires. Nobody loses, nothing is paid, and the
  screen offers Try again and Back to games. Cancel in this time ends it for both.
- `GET /v1/games/match` is the one truth about a search or match. Its answers carry `serverNow`; the
  app drops an answer older than the last one, so a slow one never brings an old question back.
- Two yes at once, or one sent twice, give the same room (`once`).

A search survives a page change and a reload; it then sits in the corner. A reload during a match
goes back into the match.

People who are online and free see a small banner when a real player waits: first those playing that
game alone, then everybody in Games and Brain Arena (at most one a minute each), then everybody else
in the app (at most one in 30 minutes). After 20 seconds without an answer, people who like the game get one notification, at most one a day each, without a sound.
Both can be switched off.

## Battle Rooms

For three to eight players, everybody for themselves or in two teams (`battleGame`, `teamGame`). The
points of a team are added up. Rules in `applyRoomAction` (`armBattle`), service
`game-battle.service.ts`.

- **Quick battle:** `POST /v1/games/match/battle {clientId, game | null, size: 3|4|6|8, teams}` puts
  you into the fullest room that fits, or opens a new one others are put into (`battle.fill`).
  Online players who are free get a banner that leads into the room. Two who pressed at the same
  moment and are alone in two rooms are brought together with their next "still here".
- **When it begins:** full: after 5 seconds. Everybody pressed Ready: at once. With free places,
  everybody for themselves: 20 seconds after there are three, 45 with two. Teams wait until both
  have the same number: a full room, everybody ready, or the host's Start. Then 3-2-1.
- **In the lobby:** a new player goes to the smaller team and may change while there is a place. The
  host's place goes on to somebody else when the host leaves. Not at the device for 45 seconds: the
  place is free again. Somebody who starts something else is taken out of the lobby.
- **While it runs:** one who leaves or loses the connection is out, the others play on. A team with
  nobody left has lost.
- **Play again:** the first one to press opens the next room, the others go into it; it begins when
  all came, or after 10 seconds with those who did.
- A room of your own (`POST rooms` with `mode: 'group' | 'teams'`) is private with a code, on the
  list (`open`), and with `fill` also for Quick battle.

**Back into a game:** `GET /v1/games/match` says `resume` while you are still in a match or a room,
also on another device or after the app was closed.

**Roulette:** `find {game: null, roulette: true}` meets the next opponent in a game picked by chance.

**Live lobby:** people on a games screen get `game-match:lobby` when rooms or waiting players
change (gathered for 1.5 seconds) and read the arena again.

**On the screen** (website and panels `battle.tsx`, phone `Battle.tsx`): under the big button are Roulette,
Private room and Battle room. The roulette spins through players who are free now and through the
games, and one more press challenges that player; with nobody free it waits for the next one. The
lobby shows faces, teams, who is ready, free places and the clock. All of it is drawn from the
server's room; nothing is made up. "Go back" shows on top while a match or a room is still open.

## Online players

`GET /v1/games/match/players {section?, q?}` (`match-online.ts`) lists the people who have the app
open now: looking for somebody, free, in a game, or busy, with real numbers. It is made from the open
connections (`PresenceService.onlineIds`), never from a "last seen" time. `q` finds players by name;
with a gaming name also when they are away.

Not on it: people the rules below keep out (teens, blocked, MADP's switches), whoever switched on
"Appear offline" in Games (`prefs.hidden`), appears offline in the whole app, or shows nobody that
they are online. The list carries a `key` per person that means them to this viewer only.

`standing` is their rank, wins and win rate in the half that is asked for (finished matches against
people only, at most a minute old), or null for somebody who keeps out of the leaderboards. The list can
be sorted by it and cut down to those who can be challenged now. On a game's own screen the same list
asks for that game with one press.

## Challenges

`POST /v1/games/match/challenges {key, game}` asks one player from the list (`game_challenges`). No
connection is needed. They answer with accept, decline or block; the one who asked can cancel. A yes
opens the same room for both, connects them (From yes to the first move) and ends every other search and
challenge of the two. Nobody accepts a second time.

- Time to answer: `challengeSeconds` in the workspace's game settings, 45 seconds unless changed
  (15 to 300). Somebody who is away gets a notification and 10 minutes.
- Who may ask: "Who can invite you" (everyone, connections, nobody) and "Available to play" of the
  one who is asked. Nobody can challenge a player who is in a game.
- One open question per player; five at most in front of anybody; after three without a yes, that
  player can't be asked again within the hour.
- The card shows above every screen of the app, for the one who asked with the time that is left.
- Both asked each other for the same game: it starts. The one who asked is
  reloading: the yes waits 4 seconds for them. Has left: it doesn't start.
- A yes stays on the list of the one who asked for 10 minutes (`JOIN_MS`), with `live`: can the match
  still be gone into. Back from a lost connection they go in, or read that it did not start.
- An accepted challenge or invitation between connections opens the room for the one who asked as
  well; elsewhere in the app a card with Play now asks first.

## Send the room

A private or open room with a code can be sent to a player in one press: `POST
/v1/games/match/rooms/:id/invite {key}`. In the waiting room stand your connections and who is online,
each with **Send**; the other one gets the challenge card with **Join**, and Join puts them into the
room. With the second player there a game for two begins by itself. Nobody copies or types a code.

- It is a challenge with `invite: true` and the `roomId` set from the start, so the rules of
  Challenges hold: who may ask, blocks, five at most, three tries an hour. Several people can be
  sent the same room; one person is asked once.
- Time to answer: 3 minutes (`ROOM_INVITE_MS`), 10 for somebody who is away, who gets a notification.
- The room has begun, is full or closed: its other invitations go away (`overRooms`, every 5 seconds).
- What was sent shows in the room (`Finder.sent`), not as a card of its own.

**Names.** `GET players?q=` finds online players by player name, everybody by Player ID, people who
are away by a name they chose, and people you are connected with or played with lately also by the
name the app gave them. Only connections are found by, and shown with, their real name (`friend`).
`friends=1` puts your connections first, also those who are away.

**The code.** `findRoomCode` reads the code, the link or the whole pasted invitation. A link opened
while signed out keeps its code on the device for 30 minutes (`lib/room-link.ts`) and the room opens
after signing in. A panel member has no sign-in of their own: the sign-in page tells them to open
SampConnect from the dashboard and enter the code.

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

The chat of a match has ready lines, reactions, an emoji picker and own text. "Mute" hides what the others
write until the match is over, on this device only; they are not told. "Minimise" puts the chat away and
the match goes on; it never lies over the board on a computer, and on a phone the board comes back whole.

## Races

A game for one person is played against others on the same seed and level (`games-race.ts`). Everyone
plays on their own screen, the server replays each run and the best checked score wins. Brain Arena
uses its battles (docs/brain-arena.md) with the same clock.

## The computer

In a race game the computer is a target: `computerScore(game, level)`, worked out from the game's
own bot or scoring. Reach it and you win. The screen says it is the computer.

## Gaming Arena

`GET /v1/games/match/arena`: people online in games, looking and playing now, open rooms, who is
waiting and for what. Rooms are open (listed) or private with a
six-character code; `/app?s=games&room=CODE` is a link straight into one, also after signing in. A code can be
tried 10 times a minute. A room nobody joins closes after 30 minutes. History and the best players
per game are on the same screen.

## Weekly cups

Both sections have cups for everybody: docs/game-tournaments.md → Open cups.

## Gaming Party

A group that stays together from one game to the next, until its people leave: up to 8, one party per
person. `game-party.service.ts`, collection `game_parties`, routes `/v1/games/match/party…`.

- Come in by an invitation (a player from a list, or a connection; open for 24 hours) or with the
  party's seven-character code. "Who may challenge or invite me" and blocks count here too.
- The first member leads: picks the game, takes people out, hands the lead over. When the leader
  leaves, the one who has been in it longest leads.
- Play makes a room for the party (`source: code`) and calls the others: a card above every screen,
  and a notification (`party:<id>`) to those who are away. Games for two need a party of two.
- With more places than people the host can press "Let others in" in the lobby
  (`POST rooms/:id/fill`): free places then go to players who look for a battle. Never by itself.
- Members see each other's player name and avatar, as everywhere in games. A party nobody used for 60
  days is deleted; deleting an account takes the person out.

## Gaming profile

`GET /v1/games/match/profile` (yours) and `profile/:key` (somebody from one of your lists): matches,
won, lost, win rate, favourite games with rating and rank, best tier, cups, badges and the last
matches, without who they were against. Opens from any player in a list or in a party. "Show me on
leaderboards" off hides all but name and avatar. Your own is [My Gaming Profile](gaming-profile.md).

## Watching

`GET watch` (matches of a section), `watch/:id`, `watch/:id/cheer`. A match can be watched only when

- it is a match between players from anywhere (found by the search or an open room), and
- **everybody** in it has "Others may watch my matches" on (`prefs.watchable`, off by default), and
- the game hides nothing: boards in `WATCH_BOARDS` are shown, races and quizzes (`WATCH_SCORES`) show
  the scores only, all others can't be watched.

A viewer asks every 2.5 seconds; who stops is not counted any more. Players see how many watch and
now and then a cheer beside it, never who. Blocked people don't see each other's matches.

## Rated or not

Every match says **Rated** or **Not rated** and why, under the players (`matchRating` in
`games-match.ts`, the same words on web, panels and phone).

| Match                                                            | Rated |
| ---------------------------------------------------------------- | ----- |
| Two people: Find an opponent, a challenge to a player, a rematch | Yes   |
| A Ranked challenge between connections                           | Yes   |
| The fourth match of the same two in 24 hours (`RATED_PER_DAY`)   | No    |
| A room by code or from the list, an invitation, a Friendly       | No    |
| Three or more players, teams, the computer                       | No    |

Somebody leaves before the first two moves: the match counts for nobody. After that it is a loss for
them in the rating; SampCoins need a longer match (Points). The Games rank card counts the rated matches in the nearest
game (`towards`) and its button looks for an opponent in that game.

## Points

Matches use the points Games already gives; there is no stake and nothing moves from one player to
another. A match that somebody leaves in the first 30 seconds, or before 4 moves, pays nobody, and the
same players are paid for 3 matches in 24 hours (docs/games-hub.md → No points without a result).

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
`match-mask.ts`, `match-online.ts`, `game-challenge.service.ts`, `game-battle.service.ts`,
`game-party.service.ts`, `game-watch.service.ts`, `gaming-profile.service.ts`, migrations 192, 202, 203
and 205. Contracts of the party, profile and watching: `gaming-party.ts`. Web `components/games/match/`. Phone `src/lib/matchFinder.ts`,
`src/components/games/match/`, `src/app/games/arena.tsx`. Tests `games-match.test.ts`,
`apps/api/test/game-match.test.ts`, `apps/web/e2e/multiplayer.spec.ts`.
