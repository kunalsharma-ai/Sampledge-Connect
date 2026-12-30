# SampCoin

SampCoin (SC, "250 SC") is the one currency people earn and use inside SampConnect. Until 30 December 2026 it was
called "points". One old point is one SampCoin: no balance, ledger row or rule changed with the name.

- **Closed loop.** No cash value; never bought, sold, sent or withdrawn. Used for looks, streak freezes and what MADP
  puts into Rewards & Benefits ([rewards-benefits.md](rewards-benefits.md)).
- **Not SampCoins.** The survey rewards of the panels, the score inside a game (a ball in a basket is worth points),
  rating points, learning points (the knowledge board) and community points (the board of one community). They keep
  their names and never reach the wallet.
- **In code** the amounts keep the field name `points`, and the ledger is still `reward_ledger`. Texts say SampCoin or
  SC. Texts the Console saved earlier are renamed as they are read (`sampCoinWords`), what is stored stays as it was.
- The policy everybody sees once is `rewards-policy.ts`; raise its version when the words change.

## The coin

| Where                     | What                                                                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Everywhere, web and phone | `coinSvg()` in `packages/contracts/src/sampcoin-art.ts`: SampConnect's mark on a gold coin                                          |
| Wallet on the web         | `SampCoin3D` (`apps/web/components/coin`), Three.js, loaded only there; the flat coin until it is ready or where WebGL 2 is missing |
| Wallet and wins, phone    | `TurningCoin` (`apps/mobile/src/components/coin`), layers of the same drawing, no 3D engine                                         |

Gold is the coin, silver a movement that is pending or was not added, rose one that went out. Nothing moves for people
who asked for reduced motion.

## The wallet

One component on the web and one on the phone, opened from Games, Brain Arena, Streaks and the wallet tab of Rewards &
Benefits. It also works while Rewards & Benefits is switched off. It shows what can be used, earned in all, used,
pending and expired, where the coins came from, and the history. The history is filtered by kind, by what it was for
and by period (`GET /v1/rewards/transactions?type=&category=&from=&before=`); a row opens with its transaction ID,
status, reason and, where it was written down, the balance after it.

## Earning rules

What a game pays is in [games-hub.md](games-hub.md) → Rewards, activities and streaks in [streaks.md](streaks.md).

- **MADP → SampConnect → Rewards & benefits → SampCoin rules** shows and saves all of it on one page
  (`GET/PUT /v1/panel-network/admin/benefits/rules`, `coin-rules.ts`). It writes the two versioned rule sets the Console
  shows too, with one reason, so there is one set of rules. Two admins at once: the last save wins.
- **Try it out** (`POST …/rules/simulate`, `simulateCoins`) lets four kinds of made-up members play 30 days under
  today's rules and the new ones, with the functions that pay for real. It compares rules; it is no forecast. Missions,
  badges, cups and invites are not in it. It writes nothing.

Ranks, streak titles and achievements have their own page: [player-ranks.md](player-ranks.md) → Settings.

## Limits

| Limit                         | Default | Counts                                          |
| ----------------------------- | ------- | ----------------------------------------------- |
| Activities, a day             | 300     | posts, messages, meetings, streak days …        |
| Games and Brain Arena, a day  | 250     | what finished games pay                         |
| Games and Brain Arena, a week | 1,200   | the same, from Monday                           |
| Everything, a week            | 2,000   | all of it, with missions, badges, cups, streaks |
| Everything, a month           | 6,000   | the same, by calendar month                     |

`StreaksService.creditRow` is the only place that credits, so it checks them all, in the person's own time zone. The
sums are in `reward_profiles.coinUse`. What doesn't fit is a row "Not credited" that names the limit. A credit dated a
little earlier never opens a limit again. Wheel and scratch card prizes are no earnings and don't count.
