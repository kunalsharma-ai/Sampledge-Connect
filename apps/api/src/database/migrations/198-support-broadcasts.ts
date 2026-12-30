import type { Migration } from './runner.js';

/**
 * Support chat of the panel network (docs/panel-network.md): since when somebody waits, who takes
 * care of a chat, and messages to everybody.
 */
export const supportBroadcastsMigration: Migration = {
  id: '198-support-broadcasts',
  async up(db) {
    const chats = db.collection('panel_support_chats');
    // Until now the last message of who waits is the best that is known.
    await chats.updateMany({ waiting: true, waitingSince: { $exists: false } }, [
      { $set: { waitingSince: '$last.at' } },
    ]);
    await chats.createIndexes([
      { key: { state: 1, waiting: 1, waitingSince: 1 }, name: 'longest_first' },
      { key: { assignedTo: 1, 'last.at': -1 }, name: 'assigned' },
    ]);
    await db
      .collection('panel_support_messages')
      .createIndex(
        { broadcastId: 1 },
        { name: 'broadcast', partialFilterExpression: { broadcastId: { $exists: true } } },
      );
    await db.collection('panel_support_broadcasts').createIndexes([
      { key: { clientId: 1 }, name: 'once', unique: true },
      { key: { at: -1 }, name: 'newest' },
      { key: { status: 1, claimedUntil: 1 }, name: 'to_do' },
    ]);
  },
};
