import type { Migration } from './runner.js';

/**
 * The app's default look became the green and gold of the logo (docs/appearance.md). People who
 * never picked colours carry the old default in their saved settings, because changing any other
 * setting saved it along. Picking Sapphire by hand saves `presetId` too (null or a name), so
 * those keep their blue. Light or dark stays as it is.
 */
export const connectLookMigration: Migration = {
  id: '244-connect-look',
  async up(db) {
    await db
      .collection('users')
      .updateMany(
        { 'appearance.palette': 'sapphire', 'appearance.presetId': { $exists: false } },
        { $set: { 'appearance.palette': 'connect' } },
      );
  },
};
