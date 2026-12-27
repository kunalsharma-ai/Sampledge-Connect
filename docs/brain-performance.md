# Brain Performance Center

The **Employee Intelligence & Brain Performance Center** is a dashboard inside the Brain & Skills
Arena, on the Connect side of the Work | Connect switch (Kunal, 2026-12-18). It turns verified arena games into a personal
performance score, category scores, a level, trends, achievements and an opt-in leaderboard.

> These are **game scores**. They are not a clinical or validated IQ measure and must never be
> used for hiring, promotion, appraisal, pay or discipline. The dashboard, reports and CSV exports
> all carry this notice (`BRAIN_PERFORMANCE_DISCLAIMER`).

## Where things live

| Part                          | Path                                                                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scoring engine (pure, tested) | `packages/contracts/src/brain-performance.ts` (+ `.test.ts`)                                                                                                          |
| API                           | `apps/api/src/brain-performance/` (routes `/v1/brain/performance/*`)                                                                                                  |
| Storage                       | `brain_snapshots`, `brain_history` (migration `125-brain-performance`); rules in `tenant_settings.brainPerformance` + `game_config_versions` area `brain-performance` |
| Web                           | `apps/web/components/brain/performance/*`, `apps/web/lib/brain-performance.ts`                                                                                        |
| Phone                         | `apps/mobile/src/components/brain/performance/PerformanceCenter.tsx`, route `app/brain/performance.tsx`                                                               |

Work accounts get the whole center. Personal (network) accounts get their own private dashboard
only: no departments or teams exist there, so leaderboards are off and rules/reports are refused
(`settings()` returns defaults with `leaderboard: 'off'` for the network tenant). Network sessions
reach `/v1/brain/*` through the arena's entry in `network/network-gate.ts`.

## Five separate records

1. **Game points**: the one rewards wallet (`docs/game-competition.md`). Points per game and
   difficulty are Console → Game rewards; nothing here pays or changes points.
2. **Category scores** (0-100) for Typing, Mathematics, Geography, Memory, Attention, Logic,
   Language.
3. **Brain Performance Index** (0-100).
4. **IQ-style score** (70-130), entertainment scale only.
5. **Ranking**: worked out when a board is read, only among people who opted in.

## Where runs come from

Only verified runs count. When a `brain-…` game finishes, the games hub replays the move log on
the server and writes one `game_scores` row with `right`, `wrong`, `elapsedMs` and the game's
`stats` (typing adds `wpm`). The center reads those rows (`scoreRowToRun`). There is **no route
that accepts a score**; nobody, admins included, can edit a run, a snapshot or a ranking. A
session can only be scored once (games hub unique index), so duplicate submissions are ignored.

Arena categories fold into the 7 dashboard categories (`ARENA_TO_PERF`):
flags → Geography, reaction → Attention, tricky + iq → Logic, knowledge → Language.
Training / daily / battles collections count under the category of the game they wrap.

## Methodology

**One game (`scoreRun`)**

- accuracy = right ÷ (right + wrong)
- pace = correct answers per minute (typing: net WPM) ÷ expected pace for that category and mode
  (`PERF_CATEGORY_INFO[c].pace`), capped at 1. Measuring pace per minute is what makes a 30-second
  round and a 10-minute session comparable.
- raw = accuracyWeight × accuracy + (1 − accuracyWeight) × pace (default 60/40); ×0.9 if the game
  wasn't completed.
- score = raw × difficulty ceiling: Beginner 62, Easy 70, Medium 82, Hard 92, Expert 96,
  Impossible 100. Mastering Easy can't beat a good Hard game.
- weight = answers ÷ 12, between 0.2 and 1 (tiny games count less; long ones don't count more
  than a normal game).

**Category score (`categoryScore`)**: the latest `runsPerCategory` (30) games in the last
`windowDays` (90), averaged with weight × recency (half weight after 21 days). Fewer than 3 games
shows "early estimate". Card extras: accuracy, average time per answer, correct answers,
consistency (100 − 2.5 × standard deviation of game scores), WPM / best WPM / error %, completion %,
hardest mode cleared (≥70% accuracy), improvement (newer half vs older half).

**Index (`brainIndex`)** = average of played categories × coverage (1 category 0.7, 2 0.8,
3 0.9, 4+ 1.0).

**IQ-style (`iqStyleScore`)** = round(70 + 0.6 × index).

**Levels (`perfLevelFor`)**: every threshold must be met (index, games in the window, wallet
points from brain games, categories played). Because the window rolls, no label is permanent.

| Level                         | Index | Games | Points | Categories |
| ----------------------------- | ----- | ----- | ------ | ---------- |
| Beginner                      | 0     | 0     | 0      | 0          |
| Developing                    | 30    | 5     | 100    | 1          |
| Intermediate                  | 50    | 12    | 400    | 2          |
| Advanced                      | 70    | 25    | 1,000  | 3          |
| Expert                        | 85    | 50    | 2,500  | 5          |
| Master                        | 92    | 90    | 5,000  | 6          |
| Genius-Level Game Achievement | 97    | 150   | 10,000 | 7          |

**Difficulty progression**: per mode (Beginner/Easy → Easy, Expert → Hard), distinct arena games
completed with ≥70% accuracy ÷ games in the arena registry.

**Totals**: practice hours (sum of elapsed), average response (elapsed ÷ answers), practice
streak (local days in a row), personal best (best single game score), improvement % (last 30 days
vs the 30 before; none when there is no earlier score).

**Recommendations**: unplayed categories (Easy), the weakest category, and stepping up a mode when
accuracy is ≥85%.

## Privacy and access

- Private by default: `brain_snapshots.leaderboard = 'off'`. People choose Teams, Department or
  Organization, never wider than the workspace allows (`settings.leaderboard`).
- Boards show only opted-in people. Your own place is shown to you even when private.
- Teams = workspace Groups (`member_groups`); departments = profile department.
- Reports (owner or `analytics.org`): aggregates per department; groups under `minGroupSize`
  (default 5) fold into "Other" or are hidden. Individual rows only when `managerView = 'team'`
  and the person opted in. CSV export is audited (`brain.report_exported`).
- Rules (owner, `tenant.manage`): tracking on/off, accuracy weight, window, games per category,
  timers per mode + per game, level thresholds (must climb), leaderboard scope, manager view,
  minimum group. Every save is a version in `game_config_versions` and audited
  (`brain.performance_rules_changed`); clients refresh on `games:changed { scope: 'brain' }`.
- Tracking off records a pause in `tenant_settings.brainPerformancePauses`; games played inside
  a pause never count, even after tracking is turned back on.

## Load

Snapshots are recomputed when their owner opens the dashboard or changes their opt-in, and before
a board is read for opted-in people who played since (max 30 per read). Each recompute reads at
most 3,000 of one person's rows through the `{tenantId, userId, at}` index. No background jobs.

## Timers

Presets per mode: Easy 120 s, Medium 90 s, Hard 60 s, Impossible 30 s (`TIMER_PRESETS`), plus
challenge lengths 15 s, 30 s, 60 s, 2 min, 5 min, 10 min and unlimited (`CHALLENGE_LENGTHS`).
Owners change them in Rules; `timerFor(settings, game, difficulty)` gives the arena the limit.

## Levels and skills

`packages/contracts/src/brain-progress.ts`. Every verified arena run is folded once into a small running
total. **Brain XP** comes from right answers, accuracy and pace at the level played, with bonuses for wins
in a row, a daily challenge and beating your own best; 400 a day at most. XP never goes down.

Ten levels: Beginner, Explorer (150 XP), Thinker (500), Strategist (1,200), Analyst (2,500), Genius (4,500),
Mastermind (7,500), Grandmaster (12,000), Elite Intelligence (18,000), Brain Champion (27,000). Each also asks
for a number of different skills, so one game alone doesn't lead to the top.

Eight **skill scores** describe recent play: memory, logic, mathematics, observation, reasoning, verbal,
spatial, reaction. They can go down. The names of the levels are ours. `BRAIN_PROGRESS_NOTE` (game results,
not intelligence and not an IQ test) stands next to them everywhere.

## Dashboard

**Gaming & Brain Performance Dashboard**: `GET /v1/brain/performance/overview`, shown in Brain Arena and in
Games → My dashboard, on web and phone.
It shows games, wins, hours played, points and achievements, the level path, the eight skills, a week-by-week
chart, personal records and this month's points among the people you can play with. Every figure is counted
from finished games; someone who hasn't played sees an empty state and no made-up numbers.
