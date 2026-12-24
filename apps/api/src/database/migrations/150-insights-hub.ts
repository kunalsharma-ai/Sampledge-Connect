import type { Migration } from './runner.js';
import { date, ensureCollection, str, tenantScoped } from './001-initial.js';

/**
 * Analytics & Insights hub (docs/insights.md): daily messaging summaries, goals and saved
 * reports, and an index that counts one chat's messages by date without reading the others.
 */
export const insightsHubMigration: Migration = {
  id: '150-insights-hub',
  async up(db) {
    await ensureCollection(
      db,
      'insight_days',
      tenantScoped(['userId', 'tz', 'day', 'at'], { userId: str, tz: str, day: str, at: date }),
    );
    await db.collection('insight_days').createIndexes([
      { key: { tenantId: 1, userId: 1, tz: 1, day: 1 }, name: 'one_day', unique: true },
      { key: { tenantId: 1, day: 1 }, name: 'by_age' },
    ]);
    await ensureCollection(
      db,
      'insight_goals',
      tenantScoped(['userId', 'metric', 'target', 'startDay', 'endDay', 'createdAt'], {
        userId: str,
        metric: str,
        startDay: str,
        endDay: str,
        createdAt: date,
      }),
    );
    await db
      .collection('insight_goals')
      .createIndex({ tenantId: 1, userId: 1, createdAt: -1 }, { name: 'by_person' });
    await ensureCollection(
      db,
      'insight_reports',
      tenantScoped(['userId', 'name', 'config', 'createdAt'], {
        userId: str,
        name: str,
        createdAt: date,
      }),
    );
    await db
      .collection('insight_reports')
      .createIndex({ tenantId: 1, userId: 1, updatedAt: -1 }, { name: 'by_person' });
    await db
      .collection('messages')
      .createIndex({ tenantId: 1, conversationId: 1, createdAt: 1 }, { name: 'chat_by_date' });
  },
};
