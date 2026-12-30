import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';
import type { Migration } from './runner.js';

const YEARS: Record<string, [number, number | null, boolean]> = {
  any: [0, null, true],
  fresher: [0, 0, true],
  '1_2': [1, 2, false],
  '3_5': [3, 5, false],
  '6_10': [6, 10, false],
  '10_plus': [10, null, false],
};
const STATUS: Record<string, string> = {
  sent: 'new',
  seen: 'viewed',
  not_selected: 'rejected',
};

/**
 * Jobs become a full section (docs/jobs.md): companies with a logo, drafts, saved jobs, and more on
 * a job and an application. Jobs, applications and comments that exist stay as they are and get the
 * new fields. Files from before are left alone: nothing reads them any more.
 */
export const recruitmentMigration: Migration = {
  id: '207-recruitment',
  async up(db) {
    const own = { ownerId: str, createdAt: date };
    await ensureCollection(
      db,
      'job_companies',
      tenantScoped(['ownerId', 'name', 'createdAt'], {
        ...own,
        name: str,
        logoId: nullable(str),
        verifiedAt: nullable(date),
      }),
    );
    await db.collection('job_companies').createIndexes([
      { key: { tenantId: 1, ownerId: 1, createdAt: -1 }, name: 'mine' },
      { key: { tenantId: 1, createdAt: -1 }, name: 'newest' },
    ]);
    await ensureCollection(
      db,
      'job_logos',
      tenantScoped(['ownerId', 'key', 'mimeType', 'createdAt'], {
        ...own,
        key: str,
        mimeType: str,
      }),
    );
    await db.collection('job_logos').createIndexes([
      { key: { tenantId: 1, key: 1 }, name: 'key', unique: true },
      { key: { tenantId: 1, ownerId: 1 }, name: 'mine' },
    ]);
    await ensureCollection(
      db,
      'job_drafts',
      tenantScoped(['ownerId', 'data', 'updatedAt'], { ownerId: str, data: str, updatedAt: date }),
    );
    await db
      .collection('job_drafts')
      .createIndex({ tenantId: 1, ownerId: 1, updatedAt: -1 }, { name: 'mine' });
    await ensureCollection(
      db,
      'job_marks',
      tenantScoped(['userId', 'jobId'], {
        userId: str,
        jobId: str,
        savedAt: nullable(date),
        seenAt: nullable(date),
      }),
    );
    await db.collection('job_marks').createIndexes([
      { key: { tenantId: 1, userId: 1, jobId: 1 }, name: 'one', unique: true },
      { key: { tenantId: 1, jobId: 1 }, name: 'of_a_job' },
    ]);
    await ensureCollection(db, 'job_wishes', tenantScoped(['userId'], { userId: str }));
    await db
      .collection('job_wishes')
      .createIndex({ tenantId: 1, userId: 1 }, { name: 'one', unique: true });

    const jobs = db.collection('jobs');
    for await (const j of jobs.find({ views: { $exists: false } })) {
      const [expMin, expMax, fresher] = YEARS[String(j.experience)] ?? YEARS.any!;
      const lines = String(j.description ?? '').split('\n');
      const a = j.salary
        ? { hour: 2080, day: 260, month: 12, year: 1 }[String(j.salary.period)]
        : null;
      await jobs.updateOne(
        { _id: j._id },
        {
          $set: {
            companyId: null,
            companyName: String(j.company ?? ''),
            companyIndustry: '',
            category: 'other',
            jobFunction: '',
            functionKey: '',
            level: null,
            department: '',
            reportsTo: '',
            urgent: false,
            immediate: false,
            area: '',
            address: '',
            places: [],
            remoteFrom: '',
            expMin,
            expMax,
            fresher,
            relevantExp: '',
            background: '',
            education: 'any',
            educationWanted: '',
            specialization: '',
            certifications: '',
            degree: '',
            sections: {
              overview: lines.some((l) => l.trim())
                ? [{ k: 'p', lines: lines.map((t) => (t ? [{ t }] : [])) }]
                : [],
            },
            skillsWanted: [],
            skillKeys: ((j.skills as string[]) ?? []).map((x) => x.toLowerCase()),
            unpaid: false,
            payMin: a ? j.salary.min * a : null,
            payMax: a ? (j.salary.max ?? j.salary.min) * a : null,
            payParts: {},
            benefits: [],
            otherBenefits: '',
            ask: { why: 'needed' },
            questions: [],
            autoClose: true,
            comments: j.commentsOn !== false,
            discussion: false,
            direct: true,
            notify: true,
            confirm: true,
            showCompany: true,
            showSalary: true,
            showWebsite: true,
            showEmail: false,
            pausedAt: null,
            archivedAt: null,
            heldAt: null,
            marks: [],
            featuredAt: null,
            views: 0,
          },
          // The papers of a job are not shown any more; the files themselves stay where they are.
          $unset: { company: '', experience: '', description: '', commentsOn: '' },
        },
      );
    }
    await jobs.createIndexes([
      { key: { tenantId: 1, category: 1, createdAt: -1 }, name: 'category' },
      { key: { tenantId: 1, companyId: 1, createdAt: -1 }, name: 'company' },
    ]);
    const sent = db.collection('job_applications');
    for await (const a of sent.find({ steps: { $exists: false } })) {
      const status = STATUS[String(a.status)] ?? a.status;
      await sent.updateOne(
        { _id: a._id },
        {
          $set: {
            status,
            ref: `SC-${String(a._id).slice(-6).toUpperCase()}`,
            sealed: null,
            steps: [
              { status: 'new', at: a.createdAt },
              ...(status === 'new' ? [] : [{ status, at: a.updatedAt ?? a.createdAt }]),
            ],
            interviews: [],
            notes: [],
            tags: [],
          },
        },
      );
    }
    await sent.createIndexes([
      { key: { tenantId: 1, jobCreatorId: 1, createdAt: -1 }, name: 'came_in' },
    ]);
    await db
      .collection('job_comments')
      .updateMany(
        { likes: { $exists: false } },
        { $set: { likes: [], pinnedAt: null, hiddenAt: null } },
      );
  },
};
