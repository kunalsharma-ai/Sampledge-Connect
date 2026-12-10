import type { Migration } from './runner.js';

/**
 * Issue #144: a project's channel is visible only to the people added to the project (and
 * admins, through the Projects screen). Channels of projects made in SampConnect that were
 * created as public channels become private; their current members keep access.
 */
export const privateProjectsMigration: Migration = {
  id: '061-private-projects',
  async up(db) {
    const projects = await db
      .collection<{ tenantId: string; conversationId: string | null; source: string }>('projects')
      .find(
        { source: 'connect', conversationId: { $ne: null } },
        { projection: { tenantId: 1, conversationId: 1 } },
      )
      .toArray();
    for (const p of projects) {
      await db
        .collection('conversations')
        .updateOne(
          { tenantId: p.tenantId, _id: p.conversationId as never, kind: 'channel_public' },
          { $set: { kind: 'channel_private' } },
        );
    }
  },
};
