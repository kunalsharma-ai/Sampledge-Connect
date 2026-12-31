# My Gaming Profile

> The card on top of Your Games and Brain Arena: [Gaming Center → The card](gaming-center.md#the-card).

One page per person for everything about their games: who they are as a player, both ranks, SampCoins, streak,
achievements, leaderboards, history and statistics. Opened from Games and from Brain Arena, the same in the full app, in
SampConnect inside a panel and in the phone app.

## Who somebody is as a player

`gaming_identities` (migration 217) holds one document per person.

- **Player ID** (`SC-XXXX-XXXX`): made once, never changes, never used again for somebody else. No letters or numbers that
  look alike.
- **Gaming name**: exists once in all of SampConnect, whatever workspace. Capital letters, spaces, dots and look-alike
  characters don't make a new name (`gamerNameKey`). Refused: rude words, names of staff (Admin, Support, SampConnect),
  letters of two alphabets mixed, and words blocked in MADP. The form checks while typing and offers free ideas when a
  name is taken.
- The first name is free. Then 2 changes in 30 days. A name somebody gave up stays locked for 30 days, for its last owner
  only, so nobody can pose as them. MADP sets all three and the blocked words.
- Two people who had the same name in two workspaces before this: the first keeps it, the other is asked to pick a new one.

When two accounts of one person are joined ([network.md](network.md)), the kept account keeps its own name and Player ID; the
higher rank stays. An undo brings both back.

## The card

Avatar, name, Player ID, status, both ranks with their emblems, SampCoins and achievements, in one of six looks
(`CARD_LOOKS`). The avatar is the one from Avatar Studio. `prefs.coins` (off) and `prefs.achievements` (on) decide what
others see, in SampConnect and on a shared card. "Save as picture" draws it on the device; "Share card" makes a public link
([game-sharing.md](game-sharing.md)) and is not offered inside a panel.

## Tabs

| Tab             | Shows                                                                     |
| --------------- | ------------------------------------------------------------------------- |
| Overview        | totals, games to go on with, last games, tournaments, game privacy        |
| Brain Arena     | rank, played, won, win rate, runs, best performance, each game            |
| Games           | the same for Games, with matches against people and rating and place each |
| SampCoin Wallet | [sampcoin.md](sampcoin.md)                                                |
| Achievements    | [player-ranks.md](player-ranks.md)                                        |
| Streaks         | [streaks.md](streaks.md)                                                  |
| Leaderboards    | overall, Games, Brain Arena, one game, this week, this month, tournaments |
| Match History   | every finished game                                                       |
| Statistics      | records by game and kind, and the brain performance dashboard             |

A section that MADP switched off for a member has no tab. Leaderboards never use a SampCoin balance. Somebody's own place is
shown below the list when it is further down. "Show me on leaderboards" off takes them out of all of them.

## The header

`GamingHeader` is the gaming card on top of both halves of the [Gaming Center](gaming-center.md), in the full app,
the panels and the phone: face, name and Player ID, the
rank with its way to placement, SampCoins, battles won and lost, matches played and win rate. It reads
`GET me` (`people`: finished matches against people, never the computer) and again after a match or a reward.
A press opens the profile. `section` (`games`, `brain`) picks the rank it shows.

## Routes and code

Below `/v1/games/match`, so they also work inside the panels: `GET me`, `GET me/name?name=`, `GET me/log`, `GET boards`,
`POST me/card`; the name itself is `PUT /v1/games/me/name`. `gaming-identity.service.ts`, `gaming-profile.service.ts` and
`player-boards.service.ts` in `apps/api/src/games-hub`, contracts `gaming-identity.ts`, web `components/gaming-profile`, phone
`src/app/games/profile.tsx`. Test: `apps/api/test/gaming-profile.test.ts`.

MADP → SampConnect → Rewards & benefits → Ranks & achievements → Gaming names. Every save needs a reason and is in the
audit log.
