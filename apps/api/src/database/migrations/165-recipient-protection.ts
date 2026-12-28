import type { Migration } from './runner.js';

/** What was saved as defaults before; an owner's own words are never touched. */
const OLD: Record<string, string> = {
  warningTitle: 'Security warning: message blocked',
  warningText:
    'What you wrote goes against SampConnect’s rules, so it was blocked and nobody received it.',
};

const OLD_STAGES = [
  'First warning: inappropriate activity detected',
  'Second warning: immediate action required',
  'Final warning: account suspension imminent',
];

/** "Your Safety Matters" and My Safety & Privacy (docs/safety.md). */
export const recipientProtectionMigration: Migration = {
  id: '165-recipient-protection',
  async up(db) {
    const settings = db.collection<{ _id: string }>('platform_settings');
    for (const [k, v] of Object.entries(OLD))
      await settings.updateOne(
        { _id: 'safety', [`safety.wording.${k}`]: v },
        { $unset: { [`safety.wording.${k}`]: '' } },
      );
    await settings.updateOne(
      { _id: 'safety', 'safety.wording.stages.title': { $all: OLD_STAGES } },
      { $unset: { 'safety.wording.stages': '' } },
    );
    await db.collection('safety_incidents').createIndexes([
      { key: { tenantId: 1, 'to.userId': 1, at: -1 }, name: 'by_recipient' },
      { key: { tenantId: 1, senderId: 1, at: -1 }, name: 'by_sender' },
      { key: { violations: 1 }, name: 'by_violation' },
      { key: { at: 1 }, name: 'by_time' },
    ]);
    await db
      .collection('safety_cases')
      .createIndexes([{ key: { 'reporters.userId': 1, createdAt: -1 }, name: 'by_reporter' }]);
  },
};
