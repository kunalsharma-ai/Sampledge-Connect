import type { Migration } from './runner.js';

/**
 * SampConnect as a module of MADP (docs/panel-network.md). `panel_people` holds one row per person
 * (its id is MADP's person id), `panel_accounts` one row per panel account. Both ids are the
 * document ids, so a person or an account can never be there twice. `connect_*` holds the official
 * content: posts, reactions, votes, communities and today's moods.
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
    // The Network directory: by word, by name and by when somebody joined. Everybody in the Network is in it.
    await db.collection('network_profiles').createIndexes([
      {
        key: { tenantId: 1, 'directory.words': 1 },
        name: 'directory_words',
        partialFilterExpression: { suspendedAt: null },
      },
      {
        key: { tenantId: 1, 'directory.sort': 1, userId: 1 },
        name: 'directory_by_name',
        partialFilterExpression: { suspendedAt: null },
      },
      {
        key: { tenantId: 1, 'directory.since': -1, userId: 1 },
        name: 'directory_newest',
        partialFilterExpression: { suspendedAt: null },
      },
    ]);
    // The chats with the panels' teams: one per account, what waits first, each message once.
    await db.collection('panel_support_chats').createIndexes([
      { key: { state: 1, waiting: 1, 'last.at': 1 }, name: 'queue' },
      { key: { 'last.at': -1 }, name: 'recent' },
    ]);
    await db.collection('panel_support_messages').createIndexes([
      { key: { chatId: 1, _id: -1 }, name: 'thread' },
      { key: { chatId: 1, from: 1, clientId: 1 }, name: 'once', unique: true },
    ]);
    await db
      .collection('panel_support_files')
      .createIndexes([{ key: { chatId: 1, sentAt: 1 }, name: 'by_chat' }]);
    // Official content: the newest first per place, and what is counted per person.
    await db.collection('connect_posts').createIndexes([
      {
        key: { place: 1, communityId: 1, status: 1, pinned: -1, liveAt: -1, _id: -1 },
        name: 'feed',
      },
      { key: { updatedAt: -1 }, name: 'recent' },
    ]);
    await db
      .collection('connect_post_marks')
      .createIndexes([{ key: { userId: 1, saved: 1, savedAt: -1 }, name: 'saved' }]);
    await db
      .collection('connect_media')
      .createIndexes([{ key: { key: 1 }, name: 'key_eq', unique: true }]);
    await db.collection('connect_community_members').createIndexes([
      { key: { communityId: 1 }, name: 'by_community' },
      { key: { userId: 1 }, name: 'by_user' },
    ]);
    await db.collection('connect_moods').createIndexes([
      { key: { day: 1, userId: 1 }, name: 'by_day' },
      // Yesterday's mood is nobody's business.
      { key: { at: 1 }, name: 'ttl', expireAfterSeconds: 3 * 86_400 },
    ]);
    await db.collection('panel_panels').createIndexes([
      {
        key: { keyHash: 1 },
        name: 'key_eq',
        unique: true,
        partialFilterExpression: { keyHash: { $gt: '' } },
      },
    ]);
  },
};
