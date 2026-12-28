import type { Migration } from './runner.js';

/**
 * SampConnect as a module of MADP (docs/panel-network.md). `panel_people` holds one row per person
 * (its id is MADP's person id), `panel_accounts` one row per panel account. Both ids are the
 * document ids, so a person or an account can never be there twice.
 */
export const panelNetworkMigration: Migration = {
  id: '171-panel-network',
  async up(db) {
    await db.collection('panel_people').createIndexes([
      // Not unique: while MADP's merge carries an account over, two rows point to it for a moment.
      { key: { userId: 1 }, name: 'by_user' },
      { key: { state: 1 }, name: 'by_state' },
    ]);
    await db.collection('panel_accounts').createIndexes([
      { key: { personId: 1 }, name: 'by_person' },
      { key: { panel: 1 }, name: 'by_panel' },
    ]);
    await db.collection('panel_panels').createIndexes([
      {
        key: { keyHash: 1 },
        name: 'by_key',
        unique: true,
        partialFilterExpression: { keyHash: { $type: 'string' } },
      },
    ]);
  },
};
