import type { Migration } from './runner.js';

/**
 * Words of a message, its file names and poll question, for Find in very large workspaces
 * (docs/search.md → Large workspaces). Kept up to date by MongoDB, so an edited or deleted
 * message is right at once and nothing is stored twice in the message itself.
 */
export const messageWordsMigration: Migration = {
  id: '142-message-words',
  async up(db) {
    await db.collection('messages').createIndex(
      {
        tenantId: 1,
        'content.text': 'text',
        'attachments.fileName': 'text',
        'poll.question': 'text',
      },
      {
        name: 'message_words',
        // Every language alike: no English stemming, and no field of a message picks another.
        default_language: 'none',
        language_override: 'searchLanguage',
        partialFilterExpression: { messageType: 'text' },
      },
    );
  },
};
