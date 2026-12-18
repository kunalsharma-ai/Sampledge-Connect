# Gamification progress

- Done (stage 1, branch claude/project-thread-b065o1, stacked on #260): competitive points engine, challenges, settlement once per room, disputes/review/reverse, ratings, records, head-to-head, standings, web + phone screens, docs/game-competition.md.
- Done (stage 2, branch claude/project-thread-b065o1 on main): missions (23 templates, claim once, monthly budget), Game of the Day (pins, daily board), personal dashboard, owner settings, web + phone, docs/game-missions.md.
- Done (stage 3, same branch on main): teams (public/private, captain, invites, limits), team points since joining + team board (week/month/all, tie-breaks), team badges and streak, team chat (gameRoomChat), team battles (challenge/accept/settle once via settleMatch type team into the one wallet), owner rules (versioned, audited), web + phone, docs/game-teams.md.
- Done (stage 4): tournaments (knockout/score formats, seeding by season points, byes, rounds settled once per player into the wallet, prizes capped by owner) + quarterly/monthly seasons with prizes, web + phone, migration 127, docs/game-tournaments.md.
- Done (stage 5): trophy room + showcase, weekly mystery box (published odds, deterministic pick, one claim per week), 14-day games feed with cheers, Hall of Fame, web + phone, migration 128, docs/game-fame.md.
- Done (stage 6): owner control centre (module status, change history, 30-day insights from verified data), competition/cheer alert prefs, plan feature games.competitive, phone captain team invites, docs/game-control.md.
- Pending (later): phone owner rules editors (owners use the web Game settings), phone control centre.
- Decisions: one wallet (reward_ledger + comp), deductions off by default, floor at zero by default, game reward config + company boards belong to the rewards thread (GameRewardsService, GameRanksService).
