import type { Migration } from './runner.js';

/** Teams and team battles (docs/game-teams.md). */
export const gameTeamsMigration: Migration = {
  id: '126-game-teams',
  async up(db) {
    await db.collection('game_teams').createIndexes([
      { key: { tenantId: 1, nameKey: 1 }, name: 'name', unique: true },
      { key: { tenantId: 1, clientId: 1 }, name: 'client', unique: true },
      { key: { tenantId: 1, 'members.userId': 1 }, name: 'members' },
      { key: { tenantId: 1, visibility: 1, archivedAt: 1 }, name: 'list' },
    ]);
    await db.collection('game_battles').createIndexes([
      { key: { tenantId: 1, clientId: 1 }, name: 'client', unique: true },
      { key: { tenantId: 1, fromTeamId: 1, createdAt: -1 }, name: 'from' },
      { key: { tenantId: 1, toTeamId: 1, createdAt: -1 }, name: 'to' },
      { key: { status: 1, endsAt: 1 }, name: 'due_end' },
      { key: { status: 1, deadlineAt: 1 }, name: 'due_answer' },
    ]);
  },
};
