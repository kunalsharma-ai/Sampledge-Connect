import type { Migration } from './runner.js';

/**
 * Business → Automation (docs/automation.md): workflows, the contacts going through them
 * (enrollments, one running per contact per workflow) and their step log (kept 180 days).
 * Workflow messages share `marketing_sends` with broadcasts: their rows have no broadcast and
 * run 0, so the "one per contact per run" rule now covers broadcast rows only, and a new rule
 * allows one message per enrollment step (a step that ran twice after a crash sends once).
 */
export const automationMigration: Migration = {
  id: '108-automation',
  async up(db) {
    await db.collection('marketing_workflows').createIndexes([
      { key: { tenantId: 1, updatedAt: -1 }, name: 'by_date' },
      { key: { status: 1, 'trigger.type': 1 }, name: 'by_trigger' },
    ]);
    await db.collection('marketing_enrollments').createIndexes([
      { key: { tenantId: 1, workflowId: 1, contactId: 1, startedAt: -1 }, name: 'by_contact' },
      {
        key: { tenantId: 1, workflowId: 1, contactId: 1 },
        name: 'one_running',
        unique: true,
        partialFilterExpression: { status: { $in: ['running', 'waiting', 'paused'] } },
      },
      { key: { tenantId: 1, workflowId: 1, status: 1, startedAt: -1 }, name: 'by_status' },
      { key: { tenantId: 1, contactId: 1, status: 1 }, name: 'by_contact_status' },
      {
        key: { status: 1, nextAt: 1 },
        name: 'due',
        partialFilterExpression: { status: { $in: ['running', 'waiting'] } },
      },
    ]);
    await db.collection('marketing_workflow_logs').createIndexes([
      { key: { tenantId: 1, workflowId: 1, at: -1 }, name: 'by_workflow' },
      { key: { tenantId: 1, enrollmentId: 1, at: 1 }, name: 'by_run' },
      { key: { at: 1 }, name: 'expire', expireAfterSeconds: 180 * 86_400 },
    ]);
    const sends = db.collection('marketing_sends');
    const existing = await sends.indexes().catch(() => []);
    if (existing.some((i) => i.name === 'one_per_contact_per_run' && !i.partialFilterExpression))
      await sends.dropIndex('one_per_contact_per_run');
    await sends.createIndexes([
      {
        key: { tenantId: 1, broadcastId: 1, run: 1, contactId: 1 },
        name: 'one_per_contact_per_run',
        unique: true,
        partialFilterExpression: { run: { $gte: 1 } },
      },
      {
        key: { tenantId: 1, enrollmentId: 1, stepId: 1 },
        name: 'one_per_enrollment_step',
        unique: true,
        partialFilterExpression: { enrollmentId: { $type: 'string' } },
      },
      {
        key: { tenantId: 1, workflowId: 1, stepId: 1 },
        name: 'by_workflow_step',
        partialFilterExpression: { workflowId: { $type: 'string' } },
      },
    ]);
  },
};
