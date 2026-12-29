import type { Migration } from './runner.js';

/**
 * Members who opened SampConnect from their dashboard before MADP made their account
 * (docs/panel-network.md). MADP asks for them every few seconds. A row is gone after a day.
 */
export const panelKnocksMigration: Migration = {
  id: '174-panel-knocks',
  async up(db) {
    await db.collection('panel_knocks').createIndexes([
      { key: { answer: 1, at: 1 }, name: 'open' },
      { key: { at: 1 }, name: 'ttl', expireAfterSeconds: 86_400 },
    ]);
  },
};
