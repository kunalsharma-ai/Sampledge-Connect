# Trophy room, mystery box, moments feed and Hall of Fame

Stage 5 of the gamification brief (2026-12-17). Everything is read from verified results (`game_scores`, `game_matches`, `game_battles`, `game_tournaments`, `game_seasons`, `game_achievements`). Only cheers (`game_cheers`), showcase pins (`game_prefs.showcase`) and mystery box openings (a ledger line) are stored.

## Trophy room

- `GET /v1/games/trophies/:userId` (`me` for yourself): tournament podiums, season places, team battles won, 1v1 wins, badges, and personal bests per game (best verified points).
- Counts: gold, silver, bronze, battles won, 1v1 wins, badges.
- Showcase: pin up to three trophies to show first (`PUT /v1/games/trophies/showcase {ids}`; unknown ids are dropped).
- Privacy: someone who hides from leaderboards (Games → My preferences) shows as private to others; they still see their own room.

## Weekly mystery box

- Free, no purchase, no re-roll. One box per person per week (Monday to Sunday, UTC). It unlocks once you play on the owner's number of different days (default 3).
- The prize is fixed by a stable seed of workspace + person + week and drawn from the published table (`MYSTERY_TABLE`: 10/20/35/60/100 points at 40/30/18/9/3%). The owner can scale it (0–300%). The odds are shown on the card.
- Opening pays once into the wallet (`giveXp`, key `mystery:<week>`, bonus points outside the daily cap). Opening again returns the same box.
- `GET /v1/games/mystery`, `POST /v1/games/mystery/open`.

## Moments feed and cheers

- `GET /v1/games/feed`: the last 14 days of tournament wins, season champions, team battle wins and new badges (up to 40). People who hide from leaderboards are left out for others.
- `POST /v1/games/feed/:id/cheer` toggles a cheer (one per person and moment; you can't cheer yourself). The first cheer notifies the person (`game_achievement`, quiet) and opens Games → Hall of Fame.

## Hall of Fame

`GET /v1/games/hall-of-fame` (cached in Redis for 60 s): season champions, tournament champions, all-time points, longest win streaks, most badges, most cheered and the greatest teams (battle wins, best run). People who hide from leaderboards are left out.

## Owner rules

Games → Game settings → Trophies, mystery box and Hall of Fame (owner only): trophy room, moments feed, cheers, Hall of Fame, mystery box on/off, days to unlock and prize size. `GET/PUT /v1/games/admin/fame`. Versioned (`game_config_versions` area `fame`) and audited (`games.fame_rules_changed`).

## Code

- Contracts `packages/contracts/src/game-fame.ts` (pure, tested mystery picks and odds). API `apps/api/src/games-hub/fame.service.ts`, migration `128-game-fame`. Tests `apps/api/test/game-fame.test.ts`.
- Web `components/games/fame.tsx` (Trophies and Hall of Fame tabs, owner rules), `lib/game-fame.ts`.
- Phone `app/games/trophies.tsx`, `app/games/fame.tsx`, `lib/gameFame.ts`.
