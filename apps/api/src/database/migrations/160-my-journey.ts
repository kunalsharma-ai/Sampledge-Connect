import type { Migration } from './runner.js';

interface Schema {
  properties: { _id: { enum: string[] } } & Record<string, unknown>;
}

/** My Journey (docs/my-journey.md): habits, goals, notes, focus, boards and what is shared. */
export const myJourneyMigration: Migration = {
  id: '160-my-journey',
  async up(db) {
    // platform_settings gains `journey` (the limits), next to whatever it holds now.
    const [settings] = await db.listCollections({ name: 'platform_settings' }).toArray();
    const schema = (settings as { options?: { validator?: { $jsonSchema: Schema } } })?.options
      ?.validator?.$jsonSchema;
    if (schema) {
      schema.properties._id.enum = [...new Set([...schema.properties._id.enum, 'journey'])];
      schema.properties.policy ??= { bsonType: ['object', 'null'] };
      await db.command({ collMod: 'platform_settings', validator: { $jsonSchema: schema } });
    }
    const own = { tenantId: 1, userId: 1 } as const;
    const due = (field: string) => ({
      key: { [field]: 1 },
      name: 'due',
      partialFilterExpression: { [field]: { $type: 'date' } },
    });
    await db
      .collection('journey_profiles')
      .createIndexes([{ key: own, name: 'person', unique: true }, due('nextNudgeAt')]);
    await db
      .collection('journey_habits')
      .createIndexes([{ key: { ...own, status: 1 }, name: 'person' }, due('nextRemindAt')]);
    await db.collection('journey_habit_days').createIndexes([
      // One record a day, however often a device sends it.
      { key: { tenantId: 1, habitId: 1, date: 1 }, name: 'day', unique: true },
      { key: { ...own, date: 1, done: 1 }, name: 'person' },
    ]);
    await db
      .collection('journey_goals')
      .createIndexes([{ key: { ...own, status: 1 }, name: 'person' }, due('nextRemindAt')]);
    await db
      .collection('journey_goal_log')
      .createIndexes([{ key: { ...own, goalId: 1, at: -1 }, name: 'goal' }]);
    await db.collection('journey_events').createIndexes([
      // Nothing is counted twice.
      { key: { ...own, key: 1 }, name: 'once', unique: true },
      { key: { ...own, day: -1, at: -1 }, name: 'person' },
    ]);
    await db
      .collection('journey_notes')
      .createIndexes([{ key: { ...own, kind: 1, key: -1 }, name: 'person', unique: true }]);
    await db
      .collection('journey_focus')
      .createIndexes([{ key: { ...own, startedAt: -1 }, name: 'person' }]);
    await db.collection('journey_boards').createIndexes([{ key: own, name: 'person' }]);
    await db.collection('journey_files').createIndexes([
      { key: { ...own, ref: 1 }, name: 'person' },
      // Uploaded and never used.
      { key: { createdAt: 1 }, name: 'unused', partialFilterExpression: { ref: null } },
    ]);
    await db.collection('journey_challenges').createIndexes([
      { key: { 'people.key': 1, endDate: -1 }, name: 'people' },
      { key: { tenantId: 1 }, name: 'tenant' },
    ]);
    await db.collection('journey_circles').createIndexes([
      { key: { 'people.key': 1 }, name: 'people' },
      { key: { tenantId: 1 }, name: 'tenant' },
    ]);
    await db.collection('journey_shares').createIndexes([
      { key: { people: 1, createdAt: -1 }, name: 'people' },
      { key: { circles: 1, createdAt: -1 }, name: 'circles' },
      { key: { fromKey: 1, createdAt: -1 }, name: 'from' },
      { key: { tenantId: 1 }, name: 'tenant' },
    ]);
  },
};
