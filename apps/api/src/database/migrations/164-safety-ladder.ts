import type { Migration } from './runner.js';

/** What 163 saved as defaults; an owner's own numbers and words are never touched. */
const OLD = {
  warnings: 1,
  restore: 'console',
};
const OLD_WORDS: Record<string, string> = {
  suspendedTitle: 'Your account is suspended',
  suspendedText:
    'SampConnect is blocked for this account on every device because its rules were broken more than once. Your chats and files are kept.',
};

/**
 * Three warnings, 2 days, 7 days, then a Console Admin (docs/safety.md → Enforcement). Timed
 * suspensions open by themselves; the ones running now do too when their time is up. Nobody's
 * count, history or standing changes.
 */
export const safetyLadderMigration: Migration = {
  id: '164-safety-ladder',
  async up(db) {
    const settings = db.collection<{ _id: string; safety?: Record<string, unknown> }>(
      'platform_settings',
    );
    const saved = (await settings.findOne({ _id: 'safety' }))?.safety as
      { enforcement?: Record<string, unknown>; wording?: Record<string, unknown> } | undefined;
    const unset: Record<string, ''> = {};
    for (const [k, v] of Object.entries(OLD))
      if (saved?.enforcement?.[k] === v) unset[`safety.enforcement.${k}`] = '';
    for (const [k, v] of Object.entries(OLD_WORDS))
      if (saved?.wording?.[k] === v) unset[`safety.wording.${k}`] = '';
    if (Object.keys(unset).length) await settings.updateOne({ _id: 'safety' }, { $unset: unset });

    await db
      .collection('safety_accounts')
      .updateMany(
        { 'lock.until': { $type: 'date' }, 'lock.kind': { $in: ['suspension', 'manual'] } },
        { $set: { 'lock.restore': 'auto' } },
      );
    await db
      .collection('safety_media')
      .createIndexes([{ key: { 'prints.0': 1 }, name: 'by_print', sparse: true }]);
    await db.collection('attachments').createIndexes([
      {
        key: { 'screen.status': 1, 'screen.at': 1 },
        name: 'by_screen',
        partialFilterExpression: { 'screen.status': { $exists: true } },
      },
      {
        key: { 'screen.key': 1 },
        name: 'by_screen_evidence',
        partialFilterExpression: { 'screen.key': { $type: 'string' } },
      },
    ]);
  },
};
