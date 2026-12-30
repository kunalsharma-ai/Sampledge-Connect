import { REPORT_TARGETS } from '@sampledge/contracts';
import { date, ensureCollection, str, tenantScoped } from './001-initial.js';
import type { Migration } from './runner.js';

/** Avatars people show to others (docs/avatar-cover-studio.md → Showing your avatars). */
export const avatarGalleryMigration: Migration = {
  id: '230-avatar-gallery',
  async up(db) {
    const shown = db.collection('shown_avatars');
    await shown.createIndex({ tenantId: 1, userId: 1, createdAt: -1 }, { name: 'by_owner' });
    await shown.createIndex(
      { tenantId: 1, gallery: 1, createdAt: -1 },
      { name: 'gallery_new', partialFilterExpression: { gallery: true } },
    );
    await shown.createIndex(
      { tenantId: 1, gallery: 1, likes: -1, createdAt: -1 },
      { name: 'gallery_liked', partialFilterExpression: { gallery: true } },
    );
    await shown.createIndex(
      { code: 1 },
      { name: 'by_code', unique: true, partialFilterExpression: { code: { $type: 'string' } } },
    );
    const likes = db.collection('shown_avatar_likes');
    await likes.createIndex(
      { tenantId: 1, avatarId: 1, userId: 1 },
      { name: 'one_like', unique: true },
    );
    await likes.createIndex({ tenantId: 1, userId: 1, createdAt: -1 }, { name: 'by_person' });
    // One in the gallery can be reported.
    await ensureCollection(
      db,
      'network_reports',
      tenantScoped(['reporterId', 'targetType', 'targetId', 'reason', 'status', 'createdAt'], {
        reporterId: str,
        targetType: { enum: [...REPORT_TARGETS] },
        targetId: str,
        reason: str,
        status: { enum: ['open', 'actioned', 'dismissed'] },
        createdAt: date,
      }),
    );
  },
};
