# Rankings

One **Rankings** page (menu, web and phone) with the boards of every section, a ranking card on top of each section, other people's growth, weekly leagues and the challenge of the day. The same in the full app and in the SampConnect that opens inside a panel. Asked and approved by Kunal on 30 December 2026: people show by their game name.

## Boards

| Board       | Counts                                                                             | Periods                 |
| ----------- | ---------------------------------------------------------------------------------- | ----------------------- |
| Overall     | All points of a day (`activity_days.xp`)                                           | today, week, month, all |
| Games       | Points of finished games; one game can be picked                                   | today, week, month, all |
| Brain Arena | The same for arena games; per skill, or the best score in one game                 | today, week, month, all |
| Streaks     | Days in a row, as the streak stands today                                          | now                     |
| Learning    | Right answers in the daily and weekly challenges, for people who joined that board | month, all              |

Circles: everyone, my connections (in a company: colleagues), my country. **Most improved** (Overall) shows who earned the most more than in the week before. Equal scores share a place.

A board shows the best, your own place, the people right above and below you, and how far the next place is. It never says "last", and "Top 40%" is only said in the upper half.

## The card

`RankCard` is on top of My Space, Games, Brain Arena (also on each skill and game), Streaks and the Discovery Hub (the Learning board): your place, the next step up and who leads. One tap opens that board. It is not drawn where rankings are off.

## Names

On the Network a stranger sees the **player name and avatar**, on every board, in the Hall of Fame, the moments feed and StreakSphere. The real name and photo go to connections, colleagues, and to everybody once the person switched on "Show my real name and photo to everybody". The id a stranger gets is made for that one viewer (`PlayerMask`) and opens nothing but the growth and achievements of that player, for two days. Search by a real name finds no stranger.

Inside a company everybody has their own name.

## Who is on a board

Not listed: people who took themselves off ("Show me on the rankings"), teens, suspended and private accounts, panel members who are not `listed` or have not accepted the terms, and people whose section is off. Blocked people never see each other. No panel name, city or health fact is part of any answer. The country board has only people who switched it on.

Leaving the boards is one switch for all of them; scores are kept and come back with it.

## Growth

A tap on a person opens their level, streak, badges, places and points per week beside yours. **Follow growth** is private: they are not told, and at most 50 people can be followed. **Cheer** counts once a week per person. **Challenge** (a friendly match without stakes) is for connections and colleagues only.

## Leagues

Bronze, Silver, Gold, Platinum, Diamond. Groups of 25 people of the same league, filled as people open the page, ranked by the week's points. On Monday the best 7 move up if they have points; nobody moves down. A new quarter is a new season: everybody starts one league lower.

## Challenge of the day

One daily game of the Games hub (`DAILY_GAMES`), the same round for everybody, chosen by the date in UTC. It is played and checked like the hub's own daily games.

## Points

The points have no value outside SampConnect: every place that shows them carries the Non-Redeemable label ([streaks.md](streaks.md)). Rankings give no points.

## Switches

- Console → Engagement → Leaderboards: each board, the country boards, the leagues and the daily challenge (`boards.off`), and all of them (`boards.enabled`, `boards.everyone`).
- MADP: the section `rankings`, and the same single switches in `rankingsOff` (settings of [panel-network.md](panel-network.md)). A board also follows its own section: Brain Arena off means no Brain Arena board.
- "Somebody overtook you" is sent at most once a day.

## How a board is made

`RankingScores` reads the verified records, leaves out who may not be listed, and keeps each board in Redis as a sorted set. It is made again after 30 seconds; a board that takes long to make is kept longer, and one process makes it while others wait. A place, the neighbours and the next place are then cheap lookups. A new score can take half a minute to show.

## Code

- Contracts: `packages/contracts/src/rankings.ts`
- API: `apps/api/src/rankings` (`/v1/rankings`, `/board`, `/card`, `/league`, `/daily`, `/following`, `/people/:id`, `/people/:id/follow`, `/people/:id/cheer`, `/prefs`), migration `197-rankings`
- Names: `apps/api/src/games-hub/match-mask.ts`, `strangers.interceptor.ts`, `apps/api/src/streaks/people.service.ts`
- Web: `apps/web/components/rankings`, `lib/rankings.ts`; phone: `apps/mobile/src/app/rankings`, `src/components/rankings`, `src/lib/rankings.ts`
- Tests: `packages/contracts/src/rankings.test.ts`, `apps/api/test/rankings.test.ts`, `apps/web/e2e/rankings.spec.ts`
