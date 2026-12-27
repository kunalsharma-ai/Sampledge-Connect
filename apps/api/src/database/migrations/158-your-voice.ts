import { randomInt } from 'node:crypto';
import type { Migration } from './runner.js';
import { date, ensureCollection, str, tenantScoped } from './001-initial.js';

const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/** Six random letters and digits, so a reference says nothing about how many there are. */
export const voiceRef = (prefix: string) =>
  `${prefix}-${Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('')}`;

const FROM_TOPIC: Record<string, { kind: string; categoryId: string; ref: string }> = {
  question: { kind: 'question', categoryId: 'question', ref: 'QA' },
  problem: { kind: 'issue', categoryId: 'technical', ref: 'IS' },
  idea: { kind: 'idea', categoryId: 'feature', ref: 'ID' },
  account: { kind: 'issue', categoryId: 'account', ref: 'IS' },
  other: { kind: 'feedback', categoryId: 'other', ref: 'FB' },
};

/**
 * Your Voice (docs/your-voice.md). Help center questions become full submissions: a reference, a
 * category, a history, team notes, an assignee, files and a rating. Nothing is removed. Public
 * ideas live in collections of their own.
 */
export const yourVoiceMigration: Migration = {
  id: '158-your-voice',
  async up(db) {
    await ensureCollection(
      db,
      'support_queries',
      tenantScoped(['clientId', 'requesterId', 'subject', 'status', 'route', 'createdAt'], {
        clientId: str,
        requesterId: str,
        subject: str,
        status: { enum: ['open', 'in_progress', 'needs_info', 'answered', 'resolved', 'closed'] },
        route: { enum: ['org', 'platform'] },
        createdAt: date,
        updatedAt: date,
      }),
    );
    const queries = db.collection<Record<string, unknown> & { _id: string }>('support_queries');
    const users = db.collection<{ _id: string; displayName?: string; email?: string }>('users');
    for await (const q of queries.find({ ref: { $exists: false } })) {
      const to = FROM_TOPIC[String(q.topic)] ?? FROM_TOPIC.other!;
      const replies = (q.replies ?? []) as { side: string; createdAt: Date }[];
      const first = replies.find((r) => r.side !== 'requester');
      const u = await users.findOne(
        { _id: q.requesterId as string },
        { projection: { displayName: 1, email: 1 } },
      );
      const ref = voiceRef(to.ref);
      const done = q.status === 'resolved';
      await queries.updateOne(
        { _id: q._id },
        {
          $set: {
            ref,
            kind: to.kind,
            categoryId: to.categoryId,
            sectionId: null,
            issueType: null,
            errorText: null,
            device: null,
            priority: 'normal',
            escalated: false,
            assigneeId: null,
            files: [],
            notes: [],
            events: [
              {
                kind: 'submitted',
                side: 'requester',
                byId: q.requesterId,
                byName: u?.displayName ?? '',
                to: null,
                at: q.createdAt,
              },
            ],
            share: 'private',
            ideaId: null,
            mergedInto: null,
            rating: null,
            // Workspace admins saw every question until now, and keep seeing these.
            viaOrg: true,
            firstReplyAt: first?.createdAt ?? null,
            resolvedAt: done ? q.updatedAt : null,
            requesterReadAt: q.status === 'answered' ? q.createdAt : q.updatedAt,
            teamReadAt: q.status === 'open' ? null : q.updatedAt,
            search: [ref, q.subject, u?.displayName, u?.email]
              .filter(Boolean)
              .join(' ')
              .toLowerCase(),
          },
        },
      );
    }
    await db.collection('support_queries').createIndexes([
      {
        key: { ref: 1 },
        name: 'ref',
        unique: true,
        // Not `$type`: MongoDB couldn't use it for an exact lookup (docs/monitoring.md).
        partialFilterExpression: { ref: { $gt: '' } },
      },
      { key: { tenantId: 1, status: 1, updatedAt: -1 }, name: 'org_status' },
      { key: { route: 1, status: 1, updatedAt: -1 }, name: 'platform_status' },
    ]);
    await db.collection('voice_ideas').createIndexes([
      { key: { state: 1, type: 1, scope: 1, hot: -1 }, name: 'trending' },
      { key: { state: 1, type: 1, scope: 1, votes: -1 }, name: 'top' },
      { key: { state: 1, type: 1, scope: 1, createdAt: -1 }, name: 'recent' },
      { key: { submissionId: 1 }, name: 'submission', unique: true },
    ]);
    await db.collection('voice_idea_people').createIndexes([
      { key: { ideaId: 1, person: 1 }, name: 'once', unique: true },
      { key: { person: 1, follow: 1 }, name: 'following' },
    ]);
    await db.collection('voice_comments').createIndexes([
      { key: { ideaId: 1, createdAt: 1 }, name: 'by_idea' },
      { key: { person: 1, clientId: 1 }, name: 'once', unique: true },
    ]);
    await db
      .collection('voice_reports')
      .createIndexes([{ key: { ideaId: 1, person: 1, commentId: 1 }, name: 'once', unique: true }]);
  },
};
