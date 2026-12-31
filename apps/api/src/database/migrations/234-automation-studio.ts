import type { Migration } from './runner.js';

const CHANCE: Record<string, number> = {
  'New Lead': 10,
  Contacted: 20,
  Qualified: 40,
  'Proposal Sent': 60,
  Negotiation: 80,
};

/**
 * Automation Studio and CRM additions (docs/automation.md, docs/business.md): workflow versions,
 * workflows that start by themselves, looking up new people and connections, birthdays, and the
 * chance of winning on every pipeline stage.
 */
export const automationStudioMigration: Migration = {
  id: '234-automation-studio',
  async up(db) {
    await db
      .collection('marketing_workflow_versions')
      .createIndex({ tenantId: 1, workflowId: 1, version: -1 }, { name: 'version', unique: true });
    await db.collection('marketing_workflows').createIndex(
      { nextFireAt: 1 },
      {
        name: 'starts_at',
        partialFilterExpression: { nextFireAt: { $type: 'date' } },
      },
    );
    await db
      .collection('network_profiles')
      .createIndex({ tenantId: 1, createdAt: 1 }, { name: 'by_joined' });
    await db
      .collection('network_connections')
      .createIndex({ tenantId: 1, userId: 1, connectedAt: 1 }, { name: 'newest' });
    await db.collection('crm_contacts').createIndexes(
      ['birthday', 'anniversary'].map((f) => ({
        key: { tenantId: 1 as const, [f]: 1 as const },
        name: `by_${f}`,
        partialFilterExpression: { [f]: { $type: 'string' } },
      })),
    );
    const stages = db.collection<{ name: string; kind: string }>('crm_stages');
    await stages.updateMany({ kind: 'won' }, { $set: { probability: 100 } });
    await stages.updateMany({ kind: 'lost' }, { $set: { probability: 0 } });
    for (const [name, probability] of Object.entries(CHANCE))
      await stages.updateMany(
        { name, kind: 'open', probability: { $exists: false } },
        { $set: { probability } },
      );
    await stages.updateMany(
      { kind: 'open', probability: { $exists: false } },
      { $set: { probability: 50 } },
    );
  },
};
