import type { IndexDescription } from 'mongodb';
import type { Migration } from './runner.js';
import { date, ensureCollection, int, str, tenantScoped } from './001-initial.js';

/**
 * VibeLive (docs/vibelive.md): broadcasts, who watched them, comments, questions, polls, plans,
 * rooms and replays, all in the SampConnect Network tenant. Reports accept broadcasts and their comments.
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
    const index = (name: string, ...list: IndexDescription[]) =>
      db.collection(name).createIndexes(list);
    await index(
      'live_questions',
      { key: { liveId: 1, votes: -1 }, name: 'by_live' },
      { key: { liveId: 1, userId: 1, clientQuestionId: 1 }, name: 'client', unique: true },
      { key: { userId: 1 }, name: 'by_person' },
    );
    await index('live_polls', {
      key: { liveId: 1, clientPollId: 1 },
      name: 'client',
      unique: true,
    });
    await index(
      'live_votes',
      { key: { topic: 1, userId: 1 }, name: 'once', unique: true },
      { key: { liveId: 1, userId: 1 }, name: 'by_live' },
      { key: { userId: 1 }, name: 'by_person' },
    );
    await index(
      'live_events',
      { key: { state: 1, startsAt: 1 }, name: 'upcoming' },
      { key: { hostId: 1, clientEventId: 1 }, name: 'client', unique: true },
      { key: { hostId: 1, startsAt: -1 }, name: 'mine' },
      { key: { roomId: 1, startsAt: -1 }, name: 'by_room' },
    );
    await index(
      'live_event_people',
      { key: { eventId: 1, userId: 1 }, name: 'once', unique: true },
      { key: { userId: 1 }, name: 'by_person' },
      {
        key: { remindAt: 1 },
        name: 'due',
        partialFilterExpression: { remindAt: { $gt: new Date(0) } },
      },
    );
    await index(
      'live_rooms',
      { key: { ownerId: 1, clientRoomId: 1 }, name: 'client', unique: true },
      { key: { followers: -1 }, name: 'popular' },
      {
        key: { planAt: 1 },
        name: 'due',
        partialFilterExpression: { planAt: { $gt: new Date(0) } },
      },
    );
    await index(
      'live_room_people',
      { key: { roomId: 1, userId: 1 }, name: 'once', unique: true },
      { key: { userId: 1 }, name: 'by_person' },
    );
    await index(
      'live_room_posts',
      { key: { roomId: 1, _id: -1 }, name: 'by_room' },
      { key: { userId: 1, clientPostId: 1 }, name: 'client', unique: true },
    );
    await index(
      'live_replays',
      { key: { hostId: 1, recordedAt: -1 }, name: 'mine' },
      { key: { liveId: 1 }, name: 'by_live' },
      { key: { state: 1, recordedAt: -1 }, name: 'newest' },
      {
        key: { expiresAt: 1 },
        name: 'expiry',
        partialFilterExpression: { expiresAt: { $gt: new Date(0) } },
      },
    );
    await index(
      'live_replay_views',
      { key: { replayId: 1, userId: 1 }, name: 'once', unique: true },
      { key: { userId: 1 }, name: 'by_person' },
    );
    await index('live_creators', { key: { userId: 1 }, name: 'person', unique: true });
    await db
      .collection('live_sessions')
      .createIndexes([
        { key: { eventId: 1 }, name: 'by_event' },
        {
          key: { 'recording.at': 1 },
          name: 'recording',
          partialFilterExpression: { 'recording.at': { $gt: new Date(0) } },
        },
        { key: { roomId: 1, startedAt: -1 }, name: 'by_room' },
      ]);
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
