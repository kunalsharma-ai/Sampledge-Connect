import type { InsightEventInput } from './insights.service.js';

/**
 * Builders for the events the Network records today, so the hooks in network.service.ts and
 * status.service.ts stay one line each. Keys are stable: replays are stored once.
 */

export const followerGained = (f: {
  followerId: string;
  targetId: string;
  createdAt: Date;
}): InsightEventInput => ({
  kind: 'follower.gained',
  ownerId: f.targetId,
  actorId: f.followerId,
  subjectType: 'profile',
  subjectId: f.targetId,
  key: `fol+:${f.followerId}:${f.targetId}:${f.createdAt.getTime()}`,
  at: f.createdAt,
});

/** The follow that ended (its own createdAt keys it, so one follow → at most one loss). */
export const followerLost = (f: {
  followerId: string;
  targetId: string;
  createdAt: Date;
}): InsightEventInput => ({
  kind: 'follower.lost',
  ownerId: f.targetId,
  actorId: f.followerId,
  subjectType: 'profile',
  subjectId: f.targetId,
  key: `fol-:${f.followerId}:${f.targetId}:${f.createdAt.getTime()}`,
});

export const connectionGained = (
  userId: string,
  otherUserId: string,
  at: Date,
): InsightEventInput => ({
  kind: 'connection.gained',
  ownerId: userId,
  actorId: otherUserId,
  subjectType: 'profile',
  subjectId: userId,
  key: `con+:${userId}:${otherUserId}:${at.getTime()}`,
  at,
});

export const connectionLost = (c: {
  userId: string;
  otherUserId: string;
  connectedAt: Date;
}): InsightEventInput => ({
  kind: 'connection.lost',
  ownerId: c.userId,
  actorId: c.otherUserId,
  subjectType: 'profile',
  subjectId: c.userId,
  key: `con-:${c.userId}:${c.otherUserId}:${c.connectedAt.getTime()}`,
});

export const requestReceived = (r: {
  _id: string;
  fromUserId: string;
  toUserId: string;
  createdAt: Date;
}): InsightEventInput => ({
  kind: 'connection.request_received',
  ownerId: r.toUserId,
  actorId: r.fromUserId,
  subjectType: 'profile',
  subjectId: r.toUserId,
  key: `req:${r._id}`,
  at: r.createdAt,
});

/** Someone opened a profile (deduped per visitor per 30 minutes by the service). */
export const profileVisit = (ownerId: string, visitorId: string | null, anonKey?: string) =>
  ({
    kind: 'profile.visit',
    ownerId,
    actorId: visitorId,
    subjectType: 'profile',
    subjectId: ownerId,
    key: anonKey ?? `visit:${ownerId}:${visitorId}`,
  }) satisfies InsightEventInput;

/** You appeared in someone's search results: once per searcher per day. */
export const searchAppearance = (ownerId: string, searcherId: string): InsightEventInput => ({
  kind: 'profile.impression',
  ownerId,
  actorId: searcherId,
  subjectType: 'profile',
  subjectId: ownerId,
  key: `simp:${ownerId}:${searcherId}:${new Date().toISOString().slice(0, 10)}`,
});

export const statusPublished = (s: {
  _id: string;
  authorId: string;
  createdAt: Date;
}): InsightEventInput => ({
  kind: 'status.published',
  ownerId: s.authorId,
  actorId: s.authorId,
  subjectType: 'status',
  subjectId: s._id,
  key: `spub:${s._id}`,
  at: s.createdAt,
});

export const statusView = (s: { _id: string; authorId: string }, viewerId: string) =>
  ({
    kind: 'status.view',
    ownerId: s.authorId,
    actorId: viewerId,
    subjectType: 'status',
    subjectId: s._id,
    key: `sview:${s._id}:${viewerId}`,
  }) satisfies InsightEventInput;

export const statusReply = (
  s: { _id: string; authorId: string },
  fromId: string,
  replyKey: string,
): InsightEventInput => ({
  kind: 'status.reply',
  ownerId: s.authorId,
  actorId: fromId,
  subjectType: 'status',
  subjectId: s._id,
  key: `srep:${s._id}:${fromId}:${replyKey}`,
});

/**
 * A like or emoji reaction on a status changed from `before` to `after` (a label such as
 * 'like' or the emoji, null for none): -1 for what was taken back, +1 for what was added.
 */
export const statusReactionChange = (
  s: { _id: string; authorId: string },
  actorId: string,
  before: string | null,
  after: string | null,
): InsightEventInput[] => {
  if (before === after || actorId === s.authorId) return [];
  const t = Date.now();
  const base = {
    kind: 'status.reaction' as const,
    ownerId: s.authorId,
    actorId,
    subjectType: 'status' as const,
    subjectId: s._id,
  };
  const out: InsightEventInput[] = [];
  if (before)
    out.push({
      ...base,
      value: -1,
      meta: { reaction: before },
      key: `sreact-:${s._id}:${actorId}:${before}:${t}`,
    });
  if (after)
    out.push({
      ...base,
      value: 1,
      meta: { reaction: after },
      key: `sreact+:${s._id}:${actorId}:${after}:${t}`,
    });
  return out;
};

export const statusComment = (
  s: { _id: string; authorId: string },
  actorId: string,
  commentId: string,
): InsightEventInput => ({
  kind: 'status.comment',
  ownerId: s.authorId,
  actorId,
  subjectType: 'status',
  subjectId: s._id,
  key: `scomment:${commentId}`,
});

export const statusShare = (
  s: { _id: string; authorId: string },
  actorId: string,
  clientActionId: string,
  sent: number,
): InsightEventInput => ({
  kind: 'status.share',
  ownerId: s.authorId,
  actorId,
  subjectType: 'status',
  subjectId: s._id,
  value: sent,
  meta: { network: 'dm' },
  key: `sshare:${s._id}:${actorId}:${clientActionId}`,
});
