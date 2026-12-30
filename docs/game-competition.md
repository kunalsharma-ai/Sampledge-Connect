# Game competition: challenges, win/loss points, disputes

Stage 1 of the gamification brief (2026-12-17). It builds on the Games hub (`docs/games-hub.md`) and the rewards wallet (`docs/streaks.md`, PR #260). There is ONE wallet: competitive points are lines on `reward_ledger` and totals on `reward_profiles.comp`.

## Rules (owner setting, versioned)

- `CompetitiveConfig` in `packages/contracts/src/game-competition.ts`. Stored in `tenant_settings.gameCompetition`; every change gets a new version in `game_config_versions` and an audit entry `games.competition_rules_changed`.
- Defaults: competition on, **deductions OFF** and closed for every workspace since 2026-12-30 (`lockCompetitive`): a loss lowers the rating only. What is said about deductions below is built and tested, and waits for a lawyer's yes. An owner can lower what a win pays, not raise it. Table Easy +10/−2, Medium +25/−5, Hard +50/−10, per-game overrides.
- Kinds of match: friendly (40% of the win, never deducts), ranked/team/timed (100/100), tournament (150/100), championship (200/100). Draw = 20% of the win.
- Limits: min/max deduction per match (0/50), zero balance policy `floor` (stop at 0, default), `skip`, `allow_negative` (down to `negativeLimit`), leaving a match = loss or no points, same pair at most 3 rated matches a day (anti-farming), disputes open 48 hours.
- Competitive points never change XP or level and are not under the 300 XP daily cap. Redeemed rewards are never taken back: the floor works on the spendable balance.

## Settlement (once per room)

- `CompetitionService.settleRoom` runs when a room with `competition` finishes. `game_matches` is unique per room; state `settling` → `settled`. A stuck `settling` match is finished by the Games hub sweep.
- Each wallet line has a unique ledger key (`match:<roomId>:<userId>:<type>`) and a `recentKeys` guard on the profile, so a point is never credited or deducted twice.
- Cancelled, technical failure, a player who left before the match really began (`early`) or `leave = no_points` → nothing moves. Elo rating per game (`game_ratings`) for non-friendly 2-player matches.

## Disputes and review

- A player can dispute within `disputeHours`: the deduction is held (refunded with a `match_hold` line) and the match is `under_review`.
- Owner (permission `tenant.manage`) reviews in Games → Admin → Review: Uphold (deduction applied again), Cancel result (all points undone), Reverse (any settled match, note required). Each decision is written to the tamper-evident audit log.

## API (`/v1/games/...`)

`GET competition/rules`, `GET competition/standings`, `GET|POST challenges`, `GET opponents?game=`, `GET records?userId=`, `GET head-to-head/:userId`, `GET matches/:id`, `GET rooms/:id/match`, `POST matches/:id/dispute`; owner: `PUT admin/competition`, `GET admin/competition/history`, `GET admin/matches`, `POST admin/matches/:id/decision`, `POST admin/matches/:id/reverse`.

## Screens

- Web: Games → Challenges (`components/games/challenges.tsx`), match result panel in rooms, owner rules + review queue in Games → Admin.
- Phone: `/games/challenges`, `components/games/MatchResult.tsx` in rooms. Owner rules editor is web only for now.
- Live: socket `games:changed` with scope `competition`.

## Tests

`packages/contracts/src/game-competition.test.ts`, `apps/api/test/game-competition.test.ts`.

## Next stages

2 missions + Game of the Day + personal dashboard; 3 teams; 4 tournaments + seasons; 5 trophy room, mystery rewards, activity feed, Hall of Fame; 6 console control centre + analytics.
