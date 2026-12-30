import { date, ensureCollection, int, nullable, str, tenantScoped } from './001-initial.js';
import type { Migration } from './runner.js';

/** Jobs, who applied, the comments and the files (docs/jobs.md). */
export const jobsMigration: Migration = {
  id: '195-jobs',
  async up(db) {
    await ensureCollection(
      db,
      'jobs',
      tenantScoped(['creatorId', 'title', 'country', 'closesAt', 'createdAt'], {
        creatorId: str,
        title: str,
        country: str,
        closesAt: date,
        createdAt: date,
        closedAt: nullable(date),
        removedAt: nullable(date),
        commentCount: int,
      }),
    );
    await db.collection('jobs').createIndexes([
      { key: { tenantId: 1, removedAt: 1, closedAt: 1, createdAt: -1 }, name: 'newest' },
      { key: { tenantId: 1, words: 1, createdAt: -1 }, name: 'words' },
      { key: { tenantId: 1, creatorId: 1, createdAt: -1 }, name: 'mine' },
    ]);
    await ensureCollection(
      db,
      'job_applications',
      tenantScoped(['jobId', 'applicantId', 'jobCreatorId', 'status', 'createdAt'], {
        jobId: str,
        applicantId: str,
        jobCreatorId: str,
        status: str,
        createdAt: date,
      }),
    );
    await db.collection('job_applications').createIndexes([
      { key: { tenantId: 1, jobId: 1, applicantId: 1 }, name: 'one', unique: true },
      { key: { tenantId: 1, applicantId: 1, updatedAt: -1 }, name: 'sent' },
      { key: { tenantId: 1, jobCreatorId: 1 }, name: 'poster' },
    ]);
    await ensureCollection(
      db,
      'job_comments',
      tenantScoped(['jobId', 'authorId', 'jobCreatorId', 'text', 'createdAt'], {
        jobId: str,
        authorId: str,
        jobCreatorId: str,
        text: str,
        createdAt: date,
      }),
    );
    await db.collection('job_comments').createIndexes([
      { key: { tenantId: 1, jobId: 1, replyTo: 1, _id: -1 }, name: 'under_a_job' },
      { key: { tenantId: 1, authorId: 1, createdAt: -1 }, name: 'by' },
      { key: { tenantId: 1, jobCreatorId: 1 }, name: 'poster' },
    ]);
    await ensureCollection(
      db,
      'job_files',
      tenantScoped(['ownerId', 'kind', 'name', 'mimeType', 'size', 'createdAt'], {
        ownerId: str,
        kind: str,
        name: str,
        mimeType: str,
        size: int,
        createdAt: date,
      }),
    );
    await db.collection('job_files').createIndexes([
      { key: { tenantId: 1, jobId: 1, kind: 1 }, name: 'of_a_job' },
      { key: { tenantId: 1, ownerId: 1, kind: 1 }, name: 'mine' },
    ]);
    await ensureCollection(db, 'job_settings', tenantScoped([], {}));
    // A job and a comment under one can be reported.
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
            'job',
            'job_comment',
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
