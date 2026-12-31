import type { Migration } from './runner.js';

/**
 * SampConnect as a Broadcasts channel (docs/broadcasts.md → SampConnect): reminders get their own
 * row per person and run, what people allow a business, and the built-in inbox channel.
 */
export const businessReachMigration: Migration = {
  id: '232-business-reach',
  async up(db) {
    const sends = db.collection('marketing_sends');
    await sends.updateMany(
      { broadcastId: { $type: 'string' }, reminder: { $exists: false } },
      { $set: { reminder: 0 } },
    );
    // The new rule is there before the old one goes, so there is never a moment without one.
    await sends.createIndexes([
      {
        key: { tenantId: 1, broadcastId: 1, run: 1, contactId: 1, reminder: 1 },
        name: 'one_per_contact_run_reminder',
        unique: true,
        partialFilterExpression: { run: { $gte: 1 } },
      },
    ]);
    const existing = await sends.indexes();
    if (existing.some((i) => i.name === 'one_per_contact_per_run'))
      await sends.dropIndex('one_per_contact_per_run');

    await db.collection('business_subscribers').createIndexes([
      { key: { tenantId: 1, businessId: 1, userId: 1 }, name: 'one_per_person', unique: true },
      { key: { tenantId: 1, userId: 1 }, name: 'by_person' },
    ]);

    // Inbox collections only take the providers they know.
    for (const c of await db.listCollections().toArray()) {
      const v = (c as { options?: { validator?: Record<string, never> } }).options?.validator as
        { $jsonSchema?: { properties?: { provider?: { enum?: string[] } } } } | undefined;
      const known = v?.$jsonSchema?.properties?.provider?.enum;
      if (!known?.includes('imessage') || known.includes('sampconnect')) continue;
      known.push('sampconnect');
      await db.command({ collMod: c.name, validator: v });
    }
  },
};
