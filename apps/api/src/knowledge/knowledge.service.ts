import { Injectable } from '@nestjs/common';
import {
  DEFAULT_KH_LAYOUT,
  KH_MAX_CONTENT_BYTES,
  KH_MAX_FILES_PER_ITEM,
  KH_MAX_PAGE_DEPTH,
  KH_SEARCH_TEXT,
  KhPolicySchema,
  MarkKhItemSchema,
  MoveKhItemSchema,
  SaveKhItemSchema,
  emptyKhDoc,
  khCounts,
  khFileAllowed,
  khRoleAtLeast,
  khSanitize,
  khTemplate,
  khText,
  mergeKhDocs,
  sameKhNode,
  tenantCan,
  type KhDoc,
  type KhFile,
  type KhItem,
  type KhItemSummary,
  type KhKind,
  type KhListView,
  type KhOverview,
  type KhPolicy,
  type KhRole,
  type KhSearchHit,
  type KhTree,
  type KhVersion,
  type KhVersionReason,
  type KhVersionSummary,
  type SaveKhItemResult,
  matchRanges,
  snippetAround,
} from '@sampledge/contracts';
import { MAX_TIME_MS, allTerms } from '../search/terms.js';
import type { Filter } from 'mongodb';
import { z } from 'zod';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { KhItemDoc, KhMarkDoc, KhVersionDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { KnowledgeAccess, type KhAccess } from './knowledge-access.js';

const ID = /^[0-9a-f]{24}$/;
const MIN = 60_000;
/** Autosaves keep a version at most this often; Save (Ctrl+S) always keeps one. */
const AUTOSAVE_VERSION_EVERY_MS = 10 * MIN;
const LIST_LIMIT = 500;
/** Everything someone has written is listed; far above any real hub, so nothing seems to vanish. */
const ALL_LIMIT = 10_000;
const DEFAULT_TITLES: Record<KhKind, string> = {
  notebook: 'Untitled notebook',
  section: 'New section',
  page: 'Untitled page',
  note: 'Untitled note',
};
const TEXT_FIELDS = new Set([
  'content',
  'text',
  'words',
  'chars',
  'versionAt',
  'contentRev',
  'contentBy',
]);
const WITH_CONTENT = new Set<KhKind>(['page', 'note']);

const UploadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(200),
  sizeBytes: z.number().int().positive(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
const AddFileSchema = z.object({ fileId: z.string().regex(ID) });
const DuplicateSchema = z.object({ newId: z.string().regex(ID).optional() });

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface NewVersion {
  reason: KhVersionReason;
  content: KhDoc;
  title: string;
  words: number;
  rev: number;
  /** Who wrote that copy. */
  by: string;
}
/** An item this person may open, and what they may do with it. */
type Opened = KhItemDoc & { access: { role: KhRole; shared: boolean } };

/**
 * Knowledge Hub (docs/knowledge-hub.md). Every item belongs to one person and is private until
 * they share it: every read and write asks KnowledgeAccess what the caller may do, and there is
 * no admin path to anyone else's notes. Admins set only the workspace rules (Settings →
 * Knowledge Hub, permission `knowledge.manage`). Every change reaches everyone who can open the
 * item through `knowledge:changed`.
 */
@Injectable()
export class KnowledgeService {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly entitlements: EntitlementsService,
    private readonly audit: AuditService,
    private readonly attachments: AttachmentsService,
    private readonly access: KnowledgeAccess,
  ) {}

  private items(ctx: { tenantId: string }) {
    return this.db.for(ctx.tenantId).kh_items;
  }
  /** Tells everyone who can open these items (lists and open notes refetch). */
  async changed(ctx: TenantContext, itemIds: string[], docs?: KhItemDoc[]) {
    const event = { scope: 'items' as const, itemIds, by: ctx.userId };
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'knowledge:changed', event);
    const rows =
      docs ??
      (await this.items(ctx)
        .find({ _id: { $in: itemIds } }, { projection: { content: 0, text: 0 } })
        .toArray());
    if (!rows.length) return;
    const to = await this.access.audience(ctx.tenantId, rows);
    if (to.everyone) this.realtime.toTenant(ctx.tenantId, 'knowledge:changed', event);
    else
      this.realtime.toUsers(
        ctx.tenantId,
        to.userIds.filter((u) => u !== ctx.userId),
        'knowledge:changed',
        event,
      );
  }
  /** Only the text changed: the writer's and owner's devices, and whoever has it open. */
  private wrote(ctx: TenantContext, d: KhItemDoc) {
    this.realtime.toKnowledge(
      ctx.tenantId,
      [d._id],
      [...new Set([ctx.userId, d.ownerId])],
      'knowledge:changed',
      { scope: 'items', itemIds: [d._id], what: 'content', rev: d.rev, by: ctx.userId },
    );
  }

  // ── Rules ──

  policy(tenantId: string): Promise<KhPolicy> {
    return this.access.policy(tenantId);
  }

  async setPolicy(ctx: TenantContext, body: unknown): Promise<KhPolicy> {
    if (!tenantCan(ctx, 'knowledge.manage'))
      throw forbidden('You can’t change Knowledge Hub settings in this workspace');
    const p = parse(KhPolicySchema, body);
    await this.db.tenants.updateOne({ _id: ctx.tenantId }, { $set: { knowledgePolicy: p } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'knowledge.policy_updated',
      metadata: { ...p, fileTypes: p.fileTypes.join(',') },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'knowledge' });
    return p;
  }

  /** Writing needs Knowledge Hub on (workspace rule and plan). Reading and deleting never do. */
  async canWrite(ctx: TenantContext): Promise<KhPolicy> {
    const policy = await this.policy(ctx.tenantId);
    if (!policy.enabled)
      throw new AppError(
        'FORBIDDEN',
        'Knowledge Hub is turned off in this workspace. You can still read, download and delete your notes.',
        { reason: 'disabled' },
      );
    await this.entitlements.check(ctx, 'knowledge.hub');
    return policy;
  }

  // ── Views ──

  private async marksFor(ctx: TenantContext, itemIds: string[]) {
    if (!itemIds.length) return new Map<string, KhMarkDoc>();
    const rows = await this.db
      .for(ctx.tenantId)
      .kh_marks.find({ userId: ctx.userId, itemId: { $in: itemIds } })
      .toArray();
    return new Map(rows.map((m) => [m.itemId, m]));
  }

  private summary(
    ctx: TenantContext,
    d: KhItemDoc,
    m: KhMarkDoc | undefined,
    access: KhAccess | undefined,
    names: Map<string, string>,
  ): KhItemSummary {
    const name = (id: string) => (id === ctx.userId ? 'You' : (names.get(id) ?? 'Former member'));
    return {
      itemId: d._id,
      kind: d.kind,
      title: d.title,
      icon: d.icon,
      color: d.color,
      notebookId: d.notebookId,
      sectionId: d.sectionId,
      parentId: d.parentId,
      order: d.order,
      tags: d.tags ?? [],
      excerpt: (d.text ?? '').slice(0, 200),
      words: d.words ?? 0,
      chars: d.chars ?? 0,
      locked: !!d.locked,
      private: d.private !== false,
      pinned: !!m?.pinned,
      favorite: !!m?.favorite,
      archivedAt: d.archivedAt?.toISOString() ?? null,
      deletedAt: d.deletedAt?.toISOString() ?? null,
      rev: d.rev,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
      viewedAt: m?.viewedAt?.toISOString() ?? null,
      fileCount: d.files?.length ?? 0,
      ownerId: d.ownerId,
      ownerName: name(d.ownerId),
      role: access?.role ?? 'viewer',
      shared: !!access?.shared,
      createdByName: name(d.createdBy ?? d.ownerId),
      updatedByName: name(d.updatedBy),
      updatedById: d.updatedBy,
    };
  }

  /** Every item here was already found through the caller's access. */
  private async summaries(ctx: TenantContext, docs: KhItemDoc[]): Promise<KhItemSummary[]> {
    const [marks, roles, names] = await Promise.all([
      this.marksFor(
        ctx,
        docs.map((d) => d._id),
      ),
      this.access.rolesFor(ctx, docs),
      this.names(
        ctx.tenantId,
        docs
          .flatMap((d) => [d.ownerId, d.updatedBy, d.createdBy ?? d.ownerId])
          .filter((u) => u !== ctx.userId),
      ),
    ]);
    return docs.map((d) => this.summary(ctx, d, marks.get(d._id), roles.get(d._id), names));
  }

  private async fileViews(ctx: TenantContext, d: KhItemDoc): Promise<KhFile[]> {
    return Promise.all(
      (d.files ?? []).map(async (f) => ({
        fileId: f.fileId,
        fileName: f.fileName,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        addedAt: f.addedAt.toISOString(),
        url: (await this.attachments.signedUrlUnchecked(ctx.tenantId, f.fileId))?.url ?? null,
      })),
    );
  }

  private async full(ctx: TenantContext, d: KhItemDoc, content = true): Promise<KhItem> {
    return {
      ...(await this.summaries(ctx, [d]))[0]!,
      content: content ? d.content : null,
      files: await this.fileViews(ctx, d),
      layout: d.layout ?? DEFAULT_KH_LAYOUT,
      commentCount: d.commentCount ?? 0,
    };
  }

  /** Projection without the heavy fields. */
  private static readonly LIGHT = { content: 0 } as const;

  private live(ctx: TenantContext): Filter<KhItemDoc> {
    return { ownerId: ctx.userId, deletedAt: null };
  }

  /** Notes, pages and notebooks others shared with this person, and what is inside them. */
  private async sharedWithMe(ctx: TenantContext, light: Record<string, 0>, roots = false) {
    const who = await this.access.principals(ctx);
    if (!who) return [];
    const opts = { projection: light };
    const found = await this.items(ctx)
      .find({ ...this.access.sharedFilter(who), deletedAt: null } as Filter<KhItemDoc>, opts)
      .sort({ updatedAt: -1 })
      .limit(LIST_LIMIT)
      .toArray();
    const all = new Map(found.map((d) => [d._id, d]));
    if (!roots) {
      const add = (rows: KhItemDoc[]) => rows.forEach((r) => all.set(r._id, r));
      const books = found.filter((d) => d.kind === 'notebook').map((d) => d._id);
      if (books.length)
        add(
          await this.items(ctx)
            .find({ notebookId: { $in: books }, deletedAt: null }, opts)
            .limit(5000)
            .toArray(),
        );
      let frontier = found.filter((d) => d.kind === 'page').map((d) => d._id);
      for (let i = 0; i < KH_MAX_PAGE_DEPTH && frontier.length; i++) {
        const kids = await this.items(ctx)
          .find({ parentId: { $in: frontier }, deletedAt: null }, opts)
          .toArray();
        add(kids);
        frontier = kids.map((k) => k._id);
      }
    }
    const rows = [...all.values()];
    const roles = await this.access.rolesFor(ctx, rows, who);
    return rows.filter((r) => roles.get(r._id)?.role);
  }

  /** What search may look at: your own items and those shared with you, never deleted ones. */
  private async searchable(ctx: TenantContext): Promise<Filter<KhItemDoc>> {
    const shared = (await this.sharedWithMe(ctx, { content: 0, text: 0 })).map((d) => d._id);
    return { $or: [this.live(ctx), { _id: { $in: shared }, deletedAt: null }] };
  }

  /**
   * Find: your own notes, pages and notebooks and those shared with you, by title, text or
   * tag. The hub's own search box is `search` below; both look at the same items.
   */
  async searchTerms(
    ctx: TenantContext,
    terms: string[],
    updated: { $gte?: Date; $lt?: Date } | null,
    page: { limit: number; offset: number },
  ) {
    const rows = await this.items(ctx)
      .find(
        {
          kind: { $in: ['notebook', 'note', 'page'] },
          ...(updated ? { updatedAt: updated } : {}),
          $and: [await this.searchable(ctx), allTerms<KhItemDoc>(terms, ['title', 'text', 'tags'])],
        } as Filter<KhItemDoc>,
        { projection: KnowledgeService.LIGHT, maxTimeMS: MAX_TIME_MS },
      )
      .sort({ updatedAt: -1 })
      .skip(page.offset)
      .limit(page.limit + 1)
      .toArray();
    return {
      more: rows.length > page.limit,
      items: rows.slice(0, page.limit).map((d) => ({
        itemId: d._id,
        kind: d.kind,
        title: d.title,
        icon: d.icon,
        titleMatches: matchRanges(d.title, terms),
        ...snippetAround(d.text ?? '', terms),
        ownerId: d.ownerId,
        archived: !!d.archivedAt,
        updatedAt: d.updatedAt.toISOString(),
      })),
    };
  }

  async tree(ctx: TenantContext): Promise<KhTree> {
    const mine = await this.items(ctx)
      .find(
        { ...this.live(ctx), kind: { $in: ['notebook', 'section', 'page'] } },
        { projection: { ...KnowledgeService.LIGHT, text: 0 } },
      )
      .sort({ order: 1 })
      .limit(5000)
      .toArray();
    const theirs = (await this.sharedWithMe(ctx, { content: 0, text: 0 })).filter(
      (d) => d.kind !== 'note',
    );
    // A page shared on its own is listed under Shared with me; only whole notebooks go here.
    const books = new Set(theirs.filter((d) => d.kind === 'notebook').map((d) => d._id));
    const rows = [
      ...mine,
      ...theirs.filter((d) => books.has(d._id) || (d.notebookId && books.has(d.notebookId))),
    ].sort((a, b) => a.order - b.order);
    const all = await this.summaries(ctx, rows);
    // An archived notebook hides everything in it; an archived section or page hides its pages.
    const archived = new Set(all.filter((s) => s.archivedAt).map((s) => s.itemId));
    const visible = all.filter(
      (s) =>
        !s.archivedAt &&
        !(s.notebookId && archived.has(s.notebookId)) &&
        !(s.sectionId && archived.has(s.sectionId)),
    );
    // Subpages of an archived page go with it.
    const shown = new Set(visible.map((s) => s.itemId));
    const pages = visible.filter((s) => s.kind === 'page');
    let removed = true;
    while (removed) {
      removed = false;
      for (const pg of pages)
        if (shown.has(pg.itemId) && pg.parentId && !shown.has(pg.parentId)) {
          shown.delete(pg.itemId);
          removed = true;
        }
    }
    return {
      notebooks: visible.filter((s) => s.kind === 'notebook'),
      sections: visible.filter((s) => s.kind === 'section'),
      pages: pages.filter((s) => shown.has(s.itemId)),
    };
  }

  async list(ctx: TenantContext, view: KhListView, kind?: KhKind): Promise<KhItemSummary[]> {
    const t = this.items(ctx);
    const opts = { projection: KnowledgeService.LIGHT };
    const kindFilter = kind ? { kind } : {};
    if (view === 'pinned' || view === 'favorites' || view === 'recent') {
      const markFilter =
        view === 'recent'
          ? { viewedAt: { $ne: null } }
          : view === 'pinned'
            ? { pinned: true }
            : { favorite: true };
      const marks = await this.db
        .for(ctx.tenantId)
        .kh_marks.find({ userId: ctx.userId, ...markFilter })
        .sort(view === 'recent' ? { viewedAt: -1 } : { updatedAt: -1 })
        .limit(view === 'recent' ? 30 : LIST_LIMIT)
        .toArray();
      const ids = marks.map((m) => m.itemId);
      const found = await t
        .find({ _id: { $in: ids }, deletedAt: null, archivedAt: null, ...kindFilter }, opts)
        .toArray();
      const roles = await this.access.rolesFor(ctx, found);
      const docs = found.filter((d) => roles.get(d._id)?.role);
      const byId = new Map(docs.map((d) => [d._id, d]));
      const ordered = ids.map((id) => byId.get(id)).filter((d): d is KhItemDoc => !!d);
      return this.summaries(ctx, ordered);
    }
    if (view === 'shared') {
      const docs = (await this.sharedWithMe(ctx, { content: 0 }, true)).filter(
        (d) => !kind || d.kind === kind,
      );
      return this.summaries(ctx, docs);
    }
    if (view === 'shared_by_me')
      return this.summaries(
        ctx,
        await t
          .find(
            {
              ...this.live(ctx),
              'shares.0': { $exists: true },
              ...kindFilter,
            } as Filter<KhItemDoc>,
            opts,
          )
          .sort({ updatedAt: -1 })
          .limit(LIST_LIMIT)
          .toArray(),
      );
    const filter: Filter<KhItemDoc> =
      view === 'trash'
        ? { ownerId: ctx.userId, deletedAt: { $ne: null }, deleteRoot: true }
        : view === 'archived'
          ? { ...this.live(ctx), archivedAt: { $ne: null } }
          : { ...this.live(ctx), archivedAt: null, kind: kind ?? 'note' };
    const docs = await t
      .find({ ...filter, ...(view !== 'all' ? kindFilter : {}) } as Filter<KhItemDoc>, opts)
      .sort(view === 'trash' ? { deletedAt: -1 } : { updatedAt: -1 })
      .limit(ALL_LIMIT)
      .toArray();
    return this.summaries(ctx, docs);
  }

  async overview(ctx: TenantContext): Promise<KhOverview> {
    const t = this.items(ctx);
    const live = this.live(ctx);
    const [counts, recent, policy] = await Promise.all([
      t
        .aggregate<{ _id: string; n: number; files: number }>([
          { $match: { ownerId: ctx.userId, deletedAt: null, archivedAt: null } },
          {
            $group: {
              _id: '$kind',
              n: { $sum: 1 },
              files: { $sum: { $size: { $ifNull: ['$files', []] } } },
            },
          },
        ])
        .toArray(),
      t
        .find(
          { ...live, archivedAt: null, kind: { $in: ['page', 'note'] } },
          { projection: KnowledgeService.LIGHT },
        )
        .sort({ updatedAt: -1 })
        .limit(8)
        .toArray(),
      this.policy(ctx.tenantId),
    ]);
    const [archived, trash, notebooks, pinned, favorites, viewed, shared, withFiles] =
      await Promise.all([
        t.countDocuments({ ...live, archivedAt: { $ne: null } }),
        t.countDocuments({ ownerId: ctx.userId, deletedAt: { $ne: null }, deleteRoot: true }),
        t
          .find(
            { ...live, archivedAt: null, kind: 'notebook' },
            { projection: { ...KnowledgeService.LIGHT, text: 0 } },
          )
          .sort({ order: 1 })
          .limit(12)
          .toArray(),
        this.list(ctx, 'pinned'),
        this.list(ctx, 'favorites'),
        this.list(ctx, 'recent'),
        this.list(ctx, 'shared'),
        t
          .find(
            { ...live, 'files.0': { $exists: true } },
            { projection: { title: 1, files: 1, updatedAt: 1 } },
          )
          .sort({ updatedAt: -1 })
          .limit(10)
          .toArray(),
      ]);
    const n = (k: string) => counts.find((c) => c._id === k)?.n ?? 0;
    const recentFiles = withFiles
      .flatMap((d) => (d.files ?? []).map((f) => ({ d, f })))
      .sort((a, b) => b.f.addedAt.getTime() - a.f.addedAt.getTime())
      .slice(0, 8);
    return {
      counts: {
        notebooks: n('notebook'),
        sections: n('section'),
        pages: n('page'),
        notes: n('note'),
        pinned: pinned.length,
        favorites: favorites.length,
        archived,
        trash,
        files: counts.reduce((s, c) => s + c.files, 0),
        shared: shared.length,
      },
      recentlyEdited: await this.summaries(ctx, recent),
      recentlyViewed: viewed.slice(0, 8),
      pinned: pinned.slice(0, 12),
      favorites: favorites.slice(0, 12),
      notebooks: await this.summaries(ctx, notebooks),
      shared: shared.slice(0, 12),
      recentFiles: await Promise.all(
        recentFiles.map(async ({ d, f }) => ({
          fileId: f.fileId,
          fileName: f.fileName,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          addedAt: f.addedAt.toISOString(),
          url: (await this.attachments.signedUrlUnchecked(ctx.tenantId, f.fileId))?.url ?? null,
          itemId: d._id,
          itemTitle: d.title,
        })),
      ),
      policy,
    };
  }

  // ── One item ──

  /** The item, if this person may do `need` with it. Others' items look like they don't exist. */
  async open(ctx: TenantContext, id: string, need: KhRole = 'viewer'): Promise<Opened> {
    if (!ID.test(id)) throw notFound('Item');
    const d = await this.items(ctx).findOne({ _id: id });
    const a = d && (await this.access.rolesFor(ctx, [d])).get(id);
    if (!d || !a?.role) throw notFound('Item');
    if (!khRoleAtLeast(a.role, need))
      throw new AppError(
        'FORBIDDEN',
        need === 'owner'
          ? 'Only the owner can do this.'
          : need === 'commenter'
            ? 'You can read this, but not comment on it. Ask the owner for access.'
            : 'You can read this, but not change it. Ask the owner for access.',
        { reason: 'role', role: a.role },
      );
    return { ...d, access: { role: a.role, shared: a.shared } };
  }
  async openLive(ctx: TenantContext, id: string, need: KhRole = 'viewer'): Promise<Opened> {
    const d = await this.open(ctx, id, need);
    if (d.deletedAt)
      throw new AppError('CONFLICT', 'This is in Recently deleted. Restore it first.');
    return d;
  }
  private own(ctx: TenantContext, id: string) {
    return this.open(ctx, id, 'owner');
  }
  private ownLive(ctx: TenantContext, id: string) {
    return this.openLive(ctx, id, 'owner');
  }

  async get(ctx: TenantContext, id: string): Promise<KhItem> {
    const d = await this.open(ctx, id);
    if (!d.deletedAt && WITH_CONTENT.has(d.kind))
      await this.db.for(ctx.tenantId).kh_marks.updateOne(
        { userId: ctx.userId, itemId: id },
        {
          $set: { viewedAt: new Date(), updatedAt: new Date() },
          $setOnInsert: { pinned: false, favorite: false },
        },
        { upsert: true },
      );
    return this.full(ctx, d);
  }

  async fileUrls(ctx: TenantContext, id: string): Promise<KhFile[]> {
    return this.fileViews(ctx, await this.open(ctx, id));
  }

  prepareContent(doc: KhDoc) {
    const { doc: clean } = khSanitize(doc);
    if (Buffer.byteLength(JSON.stringify(clean)) > KH_MAX_CONTENT_BYTES)
      throw new AppError(
        'VALIDATION_FAILED',
        'This page is larger than one page can hold (over 1,000 full pages). Continue on a new page; nothing you wrote is lost.',
        { reason: 'too_large' },
      );
    const text = khText(clean);
    return { content: clean, text: text.slice(0, KH_SEARCH_TEXT), ...khCounts(text) };
  }

  /** Create (client-made id, so it can be queued offline) or change an item. */
  async save(ctx: TenantContext, id: string, body: unknown): Promise<SaveKhItemResult> {
    if (!ID.test(id)) throw new AppError('VALIDATION_FAILED', 'Invalid item id');
    const req = parse(SaveKhItemSchema, body);
    if (!(await this.items(ctx).findOne({ _id: id }, { projection: { _id: 1 } })))
      return { item: await this.create(ctx, id, req), conflict: false };
    const d = await this.openLive(ctx, id, 'editor');
    // A note dragged into a notebook is a page now; a save made before that still counts.
    if (d.kind !== req.kind && !(WITH_CONTENT.has(d.kind) && WITH_CONTENT.has(req.kind)))
      throw new AppError('VALIDATION_FAILED', 'Kind can’t change');
    return this.update(ctx, d, req);
  }

  private async parentsFor(
    ctx: TenantContext,
    kind: KhKind,
    req: { notebookId?: string | null; sectionId?: string | null; parentId?: string | null },
  ): Promise<{
    notebookId: string | null;
    sectionId: string | null;
    parentId: string | null;
    depth: number;
    /** Whose notebook it is: what editors add to it belongs to its owner. */
    ownerId: string;
  }> {
    if (kind === 'notebook' || kind === 'note')
      return { notebookId: null, sectionId: null, parentId: null, depth: 0, ownerId: ctx.userId };
    if (kind === 'section') {
      if (!req.notebookId) throw new AppError('VALIDATION_FAILED', 'Choose a notebook');
      const nb = await this.openLive(ctx, req.notebookId, 'editor');
      if (nb.kind !== 'notebook') throw new AppError('VALIDATION_FAILED', 'Choose a notebook');
      return {
        notebookId: nb._id,
        sectionId: null,
        parentId: null,
        depth: 0,
        ownerId: nb.ownerId,
      };
    }
    // page
    if (!req.sectionId) throw new AppError('VALIDATION_FAILED', 'Choose a section');
    const sec = await this.openLive(ctx, req.sectionId, 'editor');
    if (sec.kind !== 'section') throw new AppError('VALIDATION_FAILED', 'Choose a section');
    if (!req.parentId)
      return {
        notebookId: sec.notebookId,
        sectionId: sec._id,
        parentId: null,
        depth: 1,
        ownerId: sec.ownerId,
      };
    const parent = await this.openLive(ctx, req.parentId, 'editor');
    if (parent.kind !== 'page' || parent.sectionId !== sec._id)
      throw new AppError('VALIDATION_FAILED', 'A subpage must be in the same section as its page');
    if (parent.depth + 1 > KH_MAX_PAGE_DEPTH)
      throw new AppError('VALIDATION_FAILED', `Subpages can go ${KH_MAX_PAGE_DEPTH} levels deep`);
    return {
      notebookId: sec.notebookId,
      sectionId: sec._id,
      parentId: parent._id,
      depth: parent.depth + 1,
      ownerId: sec.ownerId,
    };
  }

  private async create(
    ctx: TenantContext,
    id: string,
    req: z.output<typeof SaveKhItemSchema>,
  ): Promise<KhItem> {
    const policy = await this.canWrite(ctx);
    if (req.kind === 'notebook') {
      if (!policy.notebooks) throw forbidden('Creating notebooks is turned off in this workspace');
      if (policy.maxNotebooksPerPerson > 0) {
        const n = await this.items(ctx).countDocuments({
          ownerId: ctx.userId,
          kind: 'notebook',
          deletedAt: null,
        });
        if (n >= policy.maxNotebooksPerPerson)
          throw new AppError(
            'VALIDATION_FAILED',
            `You can have up to ${policy.maxNotebooksPerPerson} notebooks in this workspace.`,
          );
      }
    }
    const parents = await this.parentsFor(ctx, req.kind, req);
    const now = new Date();
    const startContent = WITH_CONTENT.has(req.kind)
      ? this.prepareContent(req.content ?? khTemplate(req.templateId)?.content() ?? emptyKhDoc())
      : { content: null, text: '', words: 0, chars: 0 };
    const doc: KhItemDoc = {
      _id: id,
      tenantId: ctx.tenantId,
      kind: req.kind,
      title: req.title?.trim() || DEFAULT_TITLES[req.kind],
      icon: req.icon ?? null,
      color: req.color ?? null,
      ...parents,
      order: req.order ?? now.getTime(),
      tags: [...new Set(req.tags ?? [])],
      ...startContent,
      files: [],
      locked: req.locked ?? false,
      private: req.private ?? true,
      archivedAt: null,
      deletedAt: null,
      deleteBatch: null,
      deleteRoot: false,
      rev: 1,
      createdAt: now,
      updatedAt: now,
      updatedBy: ctx.userId,
      updatedDevice: ctx.deviceId,
      versionAt: null,
      contentRev: 1,
      contentBy: ctx.userId,
      ...(parents.ownerId !== ctx.userId ? { createdBy: ctx.userId } : {}),
      ...(req.layout ? { layout: req.layout } : {}),
    };
    try {
      await this.items(ctx).insertOne(doc);
    } catch (e) {
      // The same create sent twice (a retried queue entry): answer with what is saved.
      if ((e as { code?: number }).code === 11000) return this.full(ctx, await this.open(ctx, id));
      throw e;
    }
    await this.changed(ctx, [id], [doc]);
    return this.full(ctx, doc);
  }

  /**
   * Changes an item. Text is saved with optimistic concurrency: a save made on an older copy is
   * merged with what was saved since (`base`), never written over it.
   */
  private async update(
    ctx: TenantContext,
    d: Opened,
    req: z.output<typeof SaveKhItemSchema>,
    attempt = 0,
  ): Promise<SaveKhItemResult> {
    const touchesText = req.content !== undefined || req.title !== undefined;
    if (touchesText) await this.canWrite(ctx);
    if (d.access.role !== 'owner' && (req.locked !== undefined || req.private !== undefined))
      throw new AppError('FORBIDDEN', 'Only the owner can do this.', { reason: 'role' });
    if (d.locked && req.locked !== false && touchesText)
      throw new AppError('FORBIDDEN', 'This is locked. Unlock it to edit.', { reason: 'locked' });
    const set: Partial<KhItemDoc> = {};
    if (req.title !== undefined) set.title = req.title.trim() || DEFAULT_TITLES[d.kind];
    if (req.icon !== undefined) set.icon = req.icon;
    if (req.color !== undefined) set.color = req.color;
    if (req.tags !== undefined) set.tags = [...new Set(req.tags)];
    if (req.locked !== undefined) set.locked = req.locked;
    if (req.private !== undefined) set.private = req.private;
    if (req.order !== undefined) set.order = req.order;
    if (req.layout !== undefined) set.layout = req.layout;
    let conflict = false;
    let merged = false;
    const versions: NewVersion[] = [];
    const now = new Date();
    const contentRev = d.contentRev ?? d.rev;
    const saved = (reason: KhVersionReason): NewVersion => ({
      reason,
      content: d.content!,
      title: d.title,
      words: d.words,
      rev: contentRev,
      by: d.contentBy ?? d.updatedBy,
    });
    if (req.content !== undefined && WITH_CONTENT.has(d.kind)) {
      let next = this.prepareContent(req.content);
      let same = sameKhNode(next.content, d.content);
      if (!same && d.content && req.baseRev !== undefined && req.baseRev < contentRev) {
        // Written on an older copy: someone (or another device or tab) saved since.
        if (req.base) {
          next = this.prepareContent(
            mergeKhDocs(khSanitize(req.base).doc, next.content, d.content),
          );
          merged = true;
          same = sameKhNode(next.content, d.content);
        } else if (req.strict) {
          throw new AppError('CONFLICT', 'This was changed somewhere else since you opened it.', {
            reason: 'stale',
            rev: d.rev,
          });
        } else if (d.updatedDevice !== ctx.deviceId) {
          // An older app that can't merge: keep the other device's copy it is about to replace.
          conflict = true;
          versions.push(saved('conflict'));
        }
      }
      const due =
        !d.versionAt || now.getTime() - d.versionAt.getTime() >= AUTOSAVE_VERSION_EVERY_MS;
      if (!same) {
        Object.assign(set, next);
        if (d.content && !conflict) {
          if (d.chars > 200 && next.chars < d.chars / 2)
            versions.push(saved('before_large_delete'));
          else if (due && (d.contentBy ?? d.updatedBy) !== ctx.userId && d.chars)
            versions.push(saved('before_other_editor'));
        }
      }
      if (req.manual || conflict || (!same && due))
        versions.push({
          reason: req.manual ? 'manual' : 'autosave',
          content: next.content,
          title: set.title ?? d.title,
          words: next.words,
          rev: d.rev + 1,
          by: ctx.userId,
        });
      if (!same) Object.assign(set, { contentRev: d.rev + 1, contentBy: ctx.userId });
    }
    // Current apps already hold the text they sent: it only goes back when merging changed it.
    const answer = async (doc: KhItemDoc): Promise<SaveKhItemResult> => ({
      item: await this.full(ctx, doc, !req.strict || merged),
      conflict,
      ...(merged ? { merged } : {}),
    });
    if (!Object.keys(set).length && !versions.length) return answer(d);
    if (versions.length) set.versionAt = now;
    const updated = await this.items(ctx).findOneAndUpdate(
      { _id: d._id, rev: d.rev, deletedAt: null },
      {
        $set: { ...set, updatedAt: now, updatedBy: ctx.userId, updatedDevice: ctx.deviceId },
        $inc: { rev: 1 },
      },
      { returnDocument: 'after' },
    );
    if (!updated) {
      // Two saves crossed on the server: again, on the newer copy.
      if (attempt >= 8)
        throw new AppError('CONFLICT', 'Many people are saving this right now. Trying again.', {
          reason: 'busy',
        });
      return this.update(ctx, await this.openLive(ctx, d._id, 'editor'), req, attempt + 1);
    }
    await this.keepVersions(ctx, updated, versions);
    const onlyText = Object.keys(set).every((k) => TEXT_FIELDS.has(k));
    if (onlyText) this.wrote(ctx, updated);
    else await this.changed(ctx, [d._id], [updated]);
    return answer(updated);
  }

  private async keepVersions(
    ctx: TenantContext,
    d: Pick<KhItemDoc, '_id' | 'ownerId'>,
    versions: NewVersion[],
  ) {
    if (!versions.length) return;
    const col = this.db.for(ctx.tenantId).kh_versions;
    const base = Date.now();
    await col.insertMany(
      versions.map((v, i) => ({
        itemId: d._id,
        ownerId: d.ownerId,
        rev: v.rev,
        title: v.title,
        content: v.content,
        words: v.words,
        reason: v.reason,
        by: v.by,
        createdAt: new Date(base + i),
      })),
    );
    const keep = (await this.policy(ctx.tenantId)).versionsKept;
    const old = await col
      .find({ itemId: d._id }, { projection: { _id: 1 } })
      .sort({ createdAt: -1 })
      .skip(keep)
      .toArray();
    if (old.length) await col.deleteMany({ _id: { $in: old.map((o) => o._id) } });
  }

  async mark(ctx: TenantContext, id: string, body: unknown): Promise<KhItemSummary> {
    const m = parse(MarkKhItemSchema, body);
    const d = await this.openLive(ctx, id);
    const set: Partial<KhMarkDoc> = { updatedAt: new Date() };
    if (m.pinned !== undefined) set.pinned = m.pinned;
    if (m.favorite !== undefined) set.favorite = m.favorite;
    const ins: Partial<KhMarkDoc> = { viewedAt: null };
    if (m.pinned === undefined) ins.pinned = false;
    if (m.favorite === undefined) ins.favorite = false;
    await this.db
      .for(ctx.tenantId)
      .kh_marks.updateOne(
        { userId: ctx.userId, itemId: id },
        { $set: set, $setOnInsert: ins },
        { upsert: true },
      );
    // A pin or favourite is this person's own: nobody else hears about it.
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'knowledge:changed', {
      scope: 'items',
      itemIds: [id],
    });
    return (await this.summaries(ctx, [d]))[0]!;
  }

  // ── Structure ──

  /** Pages under a page, at any depth. */
  private async subpages(ctx: TenantContext, pageId: string): Promise<KhItemDoc[]> {
    const out: KhItemDoc[] = [];
    let frontier = [pageId];
    for (let i = 0; i < KH_MAX_PAGE_DEPTH + 1 && frontier.length; i++) {
      const kids = await this.items(ctx)
        .find({ parentId: { $in: frontier } }, { projection: { content: 0 } })
        .toArray();
      out.push(...kids);
      frontier = kids.map((k) => k._id);
    }
    return out;
  }

  async move(ctx: TenantContext, id: string, body: unknown): Promise<KhItemSummary> {
    const req = parse(MoveKhItemSchema, body);
    const d = await this.openLive(ctx, id, 'editor');
    // Editors arrange what is inside a notebook shared with them; the rest is the owner's.
    if (!d.notebookId && d.access.role !== 'owner') await this.own(ctx, id);
    const now = new Date();
    const changedIds = [id];
    const sameOwner = (ownerId: string) => {
      if (ownerId !== d.ownerId)
        throw new AppError(
          'VALIDATION_FAILED',
          'This belongs to someone else’s notebook. Make a copy to put it in yours.',
          { reason: 'other_owner' },
        );
    };
    const toBook = d.kind === 'note' && (req.notebookId || req.sectionId);
    const outOfBook = d.kind === 'page' && req.notebookId === null && req.sectionId === null;
    if (d.kind === 'notebook' || (d.kind === 'note' && !toBook)) {
      await this.items(ctx).updateOne({ _id: id }, { $set: { order: req.order } });
    } else if (d.kind === 'section') {
      const target = req.notebookId ?? d.notebookId;
      if (target !== d.notebookId) {
        const nb = await this.openLive(ctx, target!, 'editor');
        if (nb.kind !== 'notebook') throw new AppError('VALIDATION_FAILED', 'Choose a notebook');
        sameOwner(nb.ownerId);
        await this.items(ctx).updateMany({ sectionId: id }, { $set: { notebookId: nb._id } });
      }
      await this.items(ctx).updateOne(
        { _id: id },
        { $set: { notebookId: target, order: req.order } },
      );
    } else if (outOfBook) {
      if (d.access.role !== 'owner') await this.own(ctx, id);
      if ((await this.subpages(ctx, id)).some((s) => !s.deletedAt))
        throw new AppError('VALIDATION_FAILED', 'Move its subpages out first');
      await this.items(ctx).updateOne(
        { _id: id },
        {
          $set: {
            kind: 'note',
            notebookId: null,
            sectionId: null,
            parentId: null,
            depth: 0,
            order: req.order,
          },
          $inc: { rev: 1 },
        },
      );
    } else {
      // A page, or a note going into a notebook (it becomes a page there).
      const sectionId =
        req.sectionId ??
        (toBook ? await this.firstSection(ctx, req.notebookId!) : null) ??
        d.sectionId;
      const parentId = req.parentId === undefined ? d.parentId : req.parentId;
      const sub = d.kind === 'page' ? await this.subpages(ctx, id) : [];
      if (parentId && (parentId === id || sub.some((s) => s._id === parentId)))
        throw new AppError('VALIDATION_FAILED', 'A page can’t go under its own subpage');
      const { ownerId, ...parents } = await this.parentsFor(ctx, 'page', { sectionId, parentId });
      sameOwner(ownerId);
      const below = sub.length ? Math.max(...sub.map((s) => s.depth)) - d.depth : 0;
      if (parents.depth + below > KH_MAX_PAGE_DEPTH)
        throw new AppError('VALIDATION_FAILED', `Subpages can go ${KH_MAX_PAGE_DEPTH} levels deep`);
      await this.items(ctx).updateOne(
        { _id: id },
        {
          $set: {
            ...parents,
            order: req.order,
            ...(toBook ? { kind: 'page' as const, updatedAt: now } : {}),
          },
          ...(toBook ? { $inc: { rev: 1 } } : {}),
        },
      );
      const shift = parents.depth - d.depth;
      for (const s of sub) {
        await this.items(ctx).updateOne(
          { _id: s._id },
          {
            $set: {
              notebookId: parents.notebookId,
              sectionId: parents.sectionId,
              depth: s.depth + shift,
            },
          },
        );
        changedIds.push(s._id);
      }
    }
    // Whoever could see it where it was hears about it too.
    await this.changed(ctx, changedIds, [d]);
    await this.changed(ctx, changedIds);
    const fresh = await this.items(ctx).findOne({ _id: id });
    return (await this.summaries(ctx, [fresh ?? d]))[0]!;
  }

  /** Where a note dropped on a notebook goes: its first section, made if it has none. */
  private async firstSection(ctx: TenantContext, notebookId: string): Promise<string> {
    const nb = await this.openLive(ctx, notebookId, 'editor');
    if (nb.kind !== 'notebook') throw new AppError('VALIDATION_FAILED', 'Choose a notebook');
    const [sec] = await this.items(ctx)
      .find(
        { notebookId, kind: 'section', deletedAt: null, archivedAt: null },
        { projection: { _id: 1 } },
      )
      .sort({ order: 1 })
      .limit(1)
      .toArray();
    if (sec) return sec._id;
    const id = newId();
    await this.create(
      ctx,
      id,
      parse(SaveKhItemSchema, { kind: 'section', title: 'General', notebookId }),
    );
    return id;
  }

  /** A copy of a page (with its subpages) or a note, placed right after it. */
  async duplicate(ctx: TenantContext, id: string, body: unknown): Promise<KhItem> {
    const req = parse(DuplicateSchema, body ?? {});
    await this.canWrite(ctx);
    const d = await this.openLive(ctx, id);
    if (!WITH_CONTENT.has(d.kind))
      throw new AppError('VALIDATION_FAILED', 'Only pages and notes can be duplicated');
    const copyId = req.newId ?? newId();
    if (await this.items(ctx).findOne({ _id: copyId })) return this.get(ctx, copyId);
    const now = new Date();
    const ids = new Map<string, string>([[d._id, copyId]]);
    // A copy of someone else's page or note is a note of your own.
    const mine = d.ownerId === ctx.userId;
    const sub = d.kind === 'page' && mine ? await this.subpages(ctx, id) : [];
    for (const s of sub) ids.set(s._id, newId());
    const srcs = [
      d,
      ...(await this.items(ctx)
        .find({ _id: { $in: sub.map((s) => s._id) } })
        .toArray()),
    ];
    const copies: KhItemDoc[] = srcs.map(
      ({ access: _a, ...s }: KhItemDoc & { access?: unknown }) => ({
        ...s,
        ownerId: ctx.userId,
        createdBy: undefined,
        // A copy starts private, whoever the original is shared with.
        shares: [],
        commentCount: 0,
        contentRev: 1,
        contentBy: ctx.userId,
        ...(mine
          ? {}
          : { kind: 'note' as const, notebookId: null, sectionId: null, depth: 0, private: true }),
        _id: ids.get(s._id)!,
        title: s._id === d._id ? `${s.title} (copy)`.slice(0, 200) : s.title,
        parentId: !mine
          ? null
          : s._id === d._id
            ? s.parentId
            : (ids.get(s.parentId ?? '') ?? s.parentId),
        order: s._id === d._id ? s.order + 0.5 : s.order,
        locked: false,
        archivedAt: null,
        rev: 1,
        createdAt: now,
        updatedAt: now,
        updatedBy: ctx.userId,
        versionAt: null,
      }),
    );
    await this.items(ctx).insertMany(copies);
    await this.changed(
      ctx,
      copies.map((c) => c._id),
      copies,
    );
    return this.full(ctx, copies[0]!);
  }

  async archive(ctx: TenantContext, id: string, archived: boolean): Promise<KhItemSummary> {
    const d = await this.ownLive(ctx, id);
    const updated = await this.items(ctx).findOneAndUpdate(
      { _id: id },
      { $set: { archivedAt: archived ? new Date() : null } },
      { returnDocument: 'after' },
    );
    await this.changed(ctx, [id]);
    return (await this.summaries(ctx, [updated ?? d]))[0]!;
  }

  /** Everything that goes with an item when it is deleted (a notebook's sections and pages...). */
  async withContents(ctx: TenantContext, d: KhItemDoc): Promise<string[]> {
    if (d.kind === 'notebook') {
      const rows = await this.items(ctx)
        .find({ notebookId: d._id }, { projection: { _id: 1 } })
        .toArray();
      return [d._id, ...rows.map((r) => r._id)];
    }
    if (d.kind === 'section') {
      const rows = await this.items(ctx)
        .find({ sectionId: d._id }, { projection: { _id: 1 } })
        .toArray();
      return [d._id, ...rows.map((r) => r._id)];
    }
    if (d.kind === 'page') return [d._id, ...(await this.subpages(ctx, d._id)).map((s) => s._id)];
    return [d._id];
  }

  /** Moves an item (and what is in it) to Recently deleted. */
  async remove(ctx: TenantContext, id: string): Promise<void> {
    const d = await this.open(ctx, id);
    // An editor can take back what they added; everything else is the owner's to delete.
    if (d.access.role !== 'editor' || d.createdBy !== ctx.userId) await this.own(ctx, id);
    if (d.deletedAt) return;
    const ids = await this.withContents(ctx, d);
    const batch = newId();
    const now = new Date();
    await this.items(ctx).updateMany(
      { _id: { $in: ids }, ownerId: d.ownerId, deletedAt: null },
      { $set: { deletedAt: now, deleteBatch: batch, deleteRoot: false } },
    );
    await this.items(ctx).updateOne({ _id: id }, { $set: { deleteRoot: true } });
    await this.changed(ctx, ids);
  }

  /** Brings back an item from Recently deleted, with what was deleted with it and its parents. */
  async restore(ctx: TenantContext, id: string): Promise<KhItemSummary> {
    const d = await this.own(ctx, id);
    if (!d.deletedAt) return (await this.summaries(ctx, [d]))[0]!;
    const restored: string[] = [];
    const restoreBatch = async (batch: string | null, itemId: string) => {
      const filter: Filter<KhItemDoc> = batch
        ? { ownerId: ctx.userId, deleteBatch: batch }
        : { _id: itemId, ownerId: ctx.userId };
      const rows = await this.items(ctx)
        .find(filter, { projection: { _id: 1 } })
        .toArray();
      await this.items(ctx).updateMany(filter, {
        $set: { deletedAt: null, deleteBatch: null, deleteRoot: false, updatedAt: new Date() },
      });
      restored.push(...rows.map((r) => r._id));
    };
    await restoreBatch(d.deleteBatch, d._id);
    // Parents deleted separately come back too, so the item has somewhere to live.
    for (const parentId of [d.parentId, d.sectionId, d.notebookId]) {
      let pid = parentId;
      for (let i = 0; pid && i < KH_MAX_PAGE_DEPTH + 2; i++) {
        const p = await this.items(ctx).findOne({ _id: pid, ownerId: ctx.userId });
        if (!p) break;
        if (p.deletedAt) await restoreBatch(p.deleteBatch, p._id);
        pid = p.parentId;
      }
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'knowledge.item_restored',
      target: { type: 'knowledge_item', id },
      metadata: { kind: d.kind, items: restored.length },
    });
    await this.changed(ctx, restored);
    return (await this.summaries(ctx, [await this.own(ctx, id)]))[0]!;
  }

  /** Erases items for good: their versions, marks and files (unless another item uses a file). */
  private async eraseIds(tenantId: string, ownerId: string, ids: string[]): Promise<number> {
    if (!ids.length) return 0;
    const t = this.db.for(tenantId);
    // Anything still inside what is erased goes too (deleted earlier on its own).
    const all = new Set(ids);
    let frontier = ids;
    for (let i = 0; i < KH_MAX_PAGE_DEPTH + 3 && frontier.length; i++) {
      const kids = await t.kh_items
        .find(
          {
            ownerId,
            $or: [
              { notebookId: { $in: frontier } },
              { sectionId: { $in: frontier } },
              { parentId: { $in: frontier } },
            ],
          },
          { projection: { _id: 1 } },
        )
        .toArray();
      frontier = kids.map((k) => k._id).filter((k) => !all.has(k));
      frontier.forEach((k) => all.add(k));
    }
    const list = [...all];
    const docs = await t.kh_items
      .find({ _id: { $in: list }, ownerId }, { projection: { files: 1 } })
      .toArray();
    const fileIds = [...new Set(docs.flatMap((d) => (d.files ?? []).map((f) => f.fileId)))];
    await t.kh_items.deleteMany({ _id: { $in: list }, ownerId });
    await t.kh_versions.deleteMany({ itemId: { $in: list } });
    await t.kh_marks.deleteMany({ itemId: { $in: list } });
    await t.kh_comments.deleteMany({ itemId: { $in: list } });
    if (fileIds.length) {
      const stillUsed = new Set(
        (await t.kh_items.distinct('files.fileId', {
          'files.fileId': { $in: fileIds },
        })) as string[],
      );
      const gone = fileIds.filter((f) => !stillUsed.has(f));
      if (gone.length)
        await t.attachments.updateMany(
          { _id: { $in: gone }, deletedAt: null },
          { $set: { deletedAt: new Date(), deletedBy: ownerId } },
        );
    }
    return list.length;
  }

  async erase(ctx: TenantContext, id: string): Promise<void> {
    const d = await this.own(ctx, id);
    if (!d.deletedAt)
      throw new AppError('CONFLICT', 'Move it to Recently deleted first, then delete it for good.');
    const batch = d.deleteBatch
      ? (
          await this.items(ctx)
            .find({ ownerId: ctx.userId, deleteBatch: d.deleteBatch }, { projection: { _id: 1 } })
            .toArray()
        ).map((r) => r._id)
      : [id];
    const n = await this.eraseIds(ctx.tenantId, ctx.userId, batch);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'knowledge.item_erased',
      target: { type: 'knowledge_item', id },
      metadata: { kind: d.kind, items: n },
    });
    await this.changed(ctx, batch);
  }

  async emptyTrash(ctx: TenantContext): Promise<{ erased: number }> {
    const rows = await this.items(ctx)
      .find({ ownerId: ctx.userId, deletedAt: { $ne: null } }, { projection: { _id: 1 } })
      .toArray();
    const n = await this.eraseIds(
      ctx.tenantId,
      ctx.userId,
      rows.map((r) => r._id),
    );
    if (n)
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'knowledge.trash_emptied',
        metadata: { items: n },
      });
    await this.changed(
      ctx,
      rows.map((r) => r._id),
    );
    return { erased: n };
  }

  /** Background clean-up: items past their workspace's Recently deleted days. */
  async purgeExpired(now = new Date(), limit = 500): Promise<number> {
    const col = this.db.raw.collection<KhItemDoc>('kh_items');
    const rows = await col
      .find(
        {
          deletedAt: { $type: 'date', $lt: new Date(now.getTime() - 24 * 60 * MIN) },
          deleteRoot: true,
        },
        { projection: { tenantId: 1, ownerId: 1, deletedAt: 1, deleteBatch: 1 }, limit },
      )
      .toArray();
    const policies = new Map<string, KhPolicy>();
    let erased = 0;
    for (const r of rows) {
      if (!policies.has(r.tenantId)) policies.set(r.tenantId, await this.policy(r.tenantId));
      const days = policies.get(r.tenantId)!.trashDays;
      if (r.deletedAt!.getTime() > now.getTime() - days * 24 * 60 * MIN) continue;
      const batch = r.deleteBatch
        ? (
            await this.db
              .for(r.tenantId)
              .kh_items.find(
                { ownerId: r.ownerId, deleteBatch: r.deleteBatch },
                { projection: { _id: 1 } },
              )
              .toArray()
          ).map((x) => x._id)
        : [r._id];
      erased += await this.eraseIds(r.tenantId, r.ownerId, batch);
      this.realtime.toUser(r.tenantId, r.ownerId, 'knowledge:changed', {
        scope: 'items',
        itemIds: batch,
      });
    }
    return erased;
  }

  // ── Versions ──

  private async names(tenantId: string, ids: string[]) {
    const rows = await this.db
      .for(tenantId)
      .users.find({ _id: { $in: [...new Set(ids)] } }, { projection: { displayName: 1 } })
      .toArray();
    return new Map(rows.map((u) => [u._id, u.displayName]));
  }

  private versionSummary(v: KhVersionDoc, names: Map<string, string>): KhVersionSummary {
    return {
      versionId: v._id,
      rev: v.rev,
      title: v.title,
      reason: v.reason,
      words: v.words,
      byName: names.get(v.by) ?? 'Former member',
      createdAt: v.createdAt.toISOString(),
    };
  }

  async versions(ctx: TenantContext, id: string): Promise<KhVersionSummary[]> {
    // Earlier copies may hold what was taken out before sharing: editors and up only.
    await this.open(ctx, id, 'editor');
    const rows = await this.db
      .for(ctx.tenantId)
      .kh_versions.find({ itemId: id }, { projection: { content: 0 } })
      .sort({ createdAt: -1 })
      .limit(500)
      .toArray();
    const names = await this.names(
      ctx.tenantId,
      rows.map((r) => r.by),
    );
    return rows.map((r) => this.versionSummary(r, names));
  }

  async version(ctx: TenantContext, id: string, versionId: string): Promise<KhVersion> {
    await this.open(ctx, id, 'editor');
    const v = await this.db.for(ctx.tenantId).kh_versions.findOne({ _id: versionId, itemId: id });
    if (!v) throw notFound('Version');
    const names = await this.names(ctx.tenantId, [v.by]);
    return { ...this.versionSummary(v, names), content: v.content };
  }

  async restoreVersion(ctx: TenantContext, id: string, versionId: string): Promise<KhItem> {
    await this.canWrite(ctx);
    const d = await this.openLive(ctx, id, 'editor');
    if (d.locked)
      throw new AppError('FORBIDDEN', 'This is locked. Unlock it to edit.', { reason: 'locked' });
    const v = await this.db.for(ctx.tenantId).kh_versions.findOne({ _id: versionId, itemId: id });
    if (!v) throw notFound('Version');
    const next = this.prepareContent(v.content);
    const now = new Date();
    const updated = await this.items(ctx).findOneAndUpdate(
      { _id: id, rev: d.rev, deletedAt: null },
      {
        $set: {
          ...next,
          updatedAt: now,
          updatedBy: ctx.userId,
          updatedDevice: ctx.deviceId,
          versionAt: now,
          contentRev: d.rev + 1,
          contentBy: ctx.userId,
        },
        $inc: { rev: 1 },
      },
      { returnDocument: 'after' },
    );
    // Someone saved in between: again, so their latest text is the copy that is kept.
    if (!updated) return this.restoreVersion(ctx, id, versionId);
    await this.keepVersions(ctx, updated, [
      ...(d.content
        ? [
            {
              reason: 'before_restore' as const,
              content: d.content,
              title: d.title,
              words: d.words,
              rev: d.contentRev ?? d.rev,
              by: d.contentBy ?? d.updatedBy,
            },
          ]
        : []),
      {
        reason: 'restore',
        content: next.content,
        title: d.title,
        words: next.words,
        rev: updated.rev,
        by: ctx.userId,
      },
    ]);
    this.wrote(ctx, updated);
    return this.full(ctx, updated);
  }

  // ── Search ──

  async search(ctx: TenantContext, q: string, kind?: KhKind): Promise<KhSearchHit[]> {
    const term = q.trim().slice(0, 100);
    if (!term) return [];
    const rx = new RegExp(escapeRegex(term), 'i');
    const match = {
      ...(kind ? { kind } : {}),
      $or: [{ title: rx }, { text: rx }, { tags: rx }],
    };
    const docs = await this.items(ctx)
      .find({ $and: [await this.searchable(ctx), match] } as Filter<KhItemDoc>, {
        projection: { content: 0 },
      })
      .sort({ updatedAt: -1 })
      .limit(50)
      .toArray();
    const parentIds = [
      ...new Set(docs.flatMap((d) => [d.notebookId, d.sectionId]).filter((x): x is string => !!x)),
    ];
    const parents = parentIds.length
      ? await this.items(ctx)
          .find({ _id: { $in: parentIds } }, { projection: { title: 1 } })
          .toArray()
      : [];
    const titles = new Map(parents.map((p) => [p._id, p.title]));
    const sums = await this.summaries(ctx, docs);
    return sums.map((s, i) => {
      const text = docs[i]!.text ?? '';
      const at = text.search(rx);
      const snippet =
        at < 0
          ? text.slice(0, 160)
          : `${at > 60 ? '…' : ''}${text.slice(Math.max(0, at - 60), at + 100)}${at + 100 < text.length ? '…' : ''}`;
      return {
        ...s,
        snippet: snippet.replace(/\s+/g, ' '),
        path: [s.notebookId, s.sectionId]
          .map((x) => (x ? titles.get(x) : null))
          .filter(Boolean)
          .join(' › '),
      };
    });
  }

  // ── Files ──

  async uploadTicket(ctx: TenantContext, id: string, body: unknown) {
    const policy = await this.canWrite(ctx);
    const req = parse(UploadSchema, body);
    const d = await this.openLive(ctx, id, 'editor');
    if (!WITH_CONTENT.has(d.kind))
      throw new AppError('VALIDATION_FAILED', 'Add files to a page or note');
    if (d.locked)
      throw new AppError('FORBIDDEN', 'This is locked. Unlock it to edit.', { reason: 'locked' });
    if ((d.files ?? []).length >= KH_MAX_FILES_PER_ITEM)
      throw new AppError(
        'VALIDATION_FAILED',
        `A page can hold up to ${KH_MAX_FILES_PER_ITEM} files`,
      );
    const why = khFileAllowed(policy, req.fileName, req.sizeBytes);
    if (why) throw new AppError('VALIDATION_FAILED', why, { reason: 'file_rules' });
    return this.attachments.createScopedUpload(ctx, `kh:${id}`, req);
  }

  async addFile(ctx: TenantContext, id: string, body: unknown): Promise<KhFile> {
    const { fileId } = parse(AddFileSchema, body);
    const d = await this.openLive(ctx, id, 'editor');
    const view = async () =>
      (await this.fileViews(ctx, await this.open(ctx, id))).find((f) => f.fileId === fileId)!;
    if ((d.files ?? []).some((f) => f.fileId === fileId)) return view();
    const a = await this.db.for(ctx.tenantId).attachments.findOne({ _id: fileId });
    if (!a || a.conversationId !== `kh:${id}` || a.uploaderId !== ctx.userId)
      throw notFound('Upload');
    if (a.status !== 'ready') throw new AppError('CONFLICT', 'Finish the upload first');
    await this.items(ctx).updateOne(
      { _id: id },
      {
        $push: {
          files: {
            fileId,
            fileName: a.fileName,
            mimeType: a.mimeType,
            sizeBytes: a.sizeBytes,
            addedAt: new Date(),
          },
        },
        $set: { updatedAt: new Date() },
      },
    );
    await this.changed(ctx, [id]);
    return view();
  }

  async removeFile(ctx: TenantContext, id: string, fileId: string): Promise<void> {
    const d = await this.openLive(ctx, id, 'editor');
    if (!(d.files ?? []).some((f) => f.fileId === fileId)) throw notFound('File');
    await this.items(ctx).updateOne(
      { _id: id },
      { $pull: { files: { fileId } }, $set: { updatedAt: new Date() } },
    );
    const stillUsed = await this.items(ctx).countDocuments({ 'files.fileId': fileId });
    if (!stillUsed)
      await this.db
        .for(ctx.tenantId)
        .attachments.updateOne(
          { _id: fileId, deletedAt: null },
          { $set: { deletedAt: new Date(), deletedBy: ctx.userId } },
        );
    await this.changed(ctx, [id]);
  }
}
