import type { Migration } from './runner.js';
import { date, ensureCollection, int, str, tenantScoped } from './001-initial.js';

/**
 * VibeLive (docs/vibelive.md): broadcasts, who watched them and their comments, all in the
 * SampConnect Network tenant. Reports accept broadcasts and their comments.
 */
export const vibeLiveMigration: Migration = {
  id: '159-vibelive',
  async up(db) {
    await ensureCollection(
      db,
      'live_sessions',
      tenantScoped(['hostId', 'clientLiveId', 'title', 'state', 'audience', 'room', 'createdAt'], {
        hostId: str,
        clientLiveId: str,
        title: str,
        state: { enum: ['starting', 'live', 'ended'] },
        audience: str,
        room: str,
        viewers: int,
        peakViewers: int,
        createdAt: date,
      }),
    );
    await db.collection('live_sessions').createIndexes([
      // One broadcast at a time per person; `open` is removed when it ends.
      {
        key: { hostId: 1 },
        name: 'one_open',
        unique: true,
        partialFilterExpression: { open: true },
      },
      { key: { hostId: 1, clientLiveId: 1 }, name: 'client', unique: true },
      { key: { state: 1, startedAt: -1 }, name: 'on_air' },
      { key: { hostId: 1, startedAt: -1 }, name: 'mine' },
      { key: { room: 1 }, name: 'room' },
      {
        key: { eraseCommentsAt: 1 },
        name: 'erase_comments',
        partialFilterExpression: { eraseCommentsAt: { $gt: new Date(0) } },
      },
    ]);
    await db.collection('live_viewers').createIndexes([
      { key: { liveId: 1, userId: 1 }, name: 'once', unique: true },
      { key: { liveId: 1, online: 1, lastAt: -1 }, name: 'online' },
      { key: { userId: 1 }, name: 'by_person' },
    ]);
    await db.collection('live_comments').createIndexes([
      { key: { liveId: 1, _id: -1 }, name: 'by_live' },
      { key: { liveId: 1, userId: 1, clientCommentId: 1 }, name: 'client', unique: true },
      { key: { userId: 1 }, name: 'by_person' },
    ]);
    await db
      .collection('live_suspensions')
      .createIndexes([{ key: { userId: 1 }, name: 'person', unique: true }]);
    await ensureCollection(
      db,
      'network_reports',
      tenantScoped(['reporterId', 'targetType', 'targetId', 'reason', 'status', 'createdAt'], {
        reporterId: str,
        targetType: {
          enum: [
            'user',
            'status',
            'community',
            'message',
            'post',
            'comment',
            'live',
            'live_comment',
          ],
        },
        targetId: str,
        reason: str,
        status: { enum: ['open', 'actioned', 'dismissed'] },
        createdAt: date,
      }),
    );
  },
};
