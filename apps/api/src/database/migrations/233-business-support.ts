import type { Migration } from './runner.js';

type Prop = { enum?: string[] };

/**
 * Chatbots, website chat and live support (docs/chatbot.md, docs/website-chat.md): their
 * collections, the "closed" status and the built-in website channel of the Business Inbox.
 */
export const businessSupportMigration: Migration = {
  id: '233-business-support',
  async up(db) {
    await db
      .collection('chatbots')
      .createIndexes([
        { key: { tenantId: 1, updatedAt: -1 }, name: 'list' },
        {
          key: { tenantId: 1, onSampConnect: 1 },
          name: 'one_answers_sampconnect',
          unique: true,
          partialFilterExpression: { onSampConnect: true },
        },
      ]);
    await db
      .collection('chatbot_versions')
      .createIndex({ tenantId: 1, botId: 1, version: -1 }, { name: 'version', unique: true });
    await db.collection('chatbot_sessions').createIndexes([
      { key: { tenantId: 1, connectorId: 1, threadId: 1, startedAt: -1 }, name: 'thread' },
      {
        key: { tenantId: 1, connectorId: 1, threadId: 1 },
        name: 'one_open_per_thread',
        unique: true,
        partialFilterExpression: { open: true },
      },
      { key: { tenantId: 1, botId: 1, startedAt: -1 }, name: 'numbers' },
      // Reminders and quiet chats (all tenants).
      {
        key: { wakeAt: 1 },
        name: 'wake',
        partialFilterExpression: { wakeAt: { $type: 'date' } },
      },
    ]);
    await db.collection('web_widgets').createIndexes([
      { key: { key: 1 }, name: 'by_key', unique: true },
      { key: { tenantId: 1, createdAt: 1 }, name: 'list' },
    ]);
    await db.collection('web_visitors').createIndexes([
      { key: { tokenHash: 1 }, name: 'by_token', unique: true },
      { key: { tenantId: 1, createdAt: -1 }, name: 'per_day' },
      { key: { tenantId: 1, threadId: 1 }, name: 'by_thread' },
      { key: { expiresAt: 1 }, name: 'gone', expireAfterSeconds: 0 },
    ]);
    await db
      .collection('inbox_agents')
      .createIndex({ tenantId: 1, userId: 1 }, { name: 'one_per_person', unique: true });
    await db
      .collection('external_conversations')
      .createIndex(
        { tenantId: 1, bot: 1, updatedAt: -1 },
        { name: 'with_bot', partialFilterExpression: { bot: 'bot' } },
      );

    for (const c of await db.listCollections().toArray()) {
      const v = (c as { options?: { validator?: Record<string, never> } }).options?.validator as
        { $jsonSchema?: { properties?: { provider?: Prop; status?: Prop } } } | undefined;
      const props = v?.$jsonSchema?.properties;
      let changed = false;
      const add = (list: string[] | undefined, value: string) => {
        if (!list || list.includes(value)) return;
        list.push(value);
        changed = true;
      };
      if (props?.provider?.enum?.includes('sampconnect')) add(props.provider.enum, 'website');
      if (c.name === 'external_conversations') add(props?.status?.enum, 'closed');
      if (changed) await db.command({ collMod: c.name, validator: v });
    }
  },
};
