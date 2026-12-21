import { Injectable } from '@nestjs/common';
import {
  DEFAULT_KH_POLICY,
  KH_MAX_CONTENT_BYTES,
  KH_MAX_FILES_PER_ITEM,
  KH_MAX_PAGE_DEPTH,
  KhPolicySchema,
  MarkKhItemSchema,
  MoveKhItemSchema,
  SaveKhItemSchema,
  emptyKhDoc,
  khCounts,
  khFileAllowed,
  khSanitize,
  khTemplate,
  khText,
  tenantCan,
  type KhDoc,
  type KhFile,
  type KhItem,
  type KhItemSummary,
  type KhKind,
  type KhListView,
  type KhOverview,
  type KhPolicy,
  type KhSearchHit,
  type KhTree,
  type KhVersion,
  type KhVersionReason,
  type KhVersionSummary,
  type SaveKhItemResult,
} from '@sampledge/contracts';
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

const ID = /^[0-9a-f]{24}$/;
const MIN = 60_000;
/** Autosaves keep a version at most this often; Save (Ctrl+S) always keeps one. */
const AUTOSAVE_VERSION_EVERY_MS = 10 * MIN;
const LIST_LIMIT = 500;
const DEFAULT_TITLES: Record<KhKind, string> = {
  notebook: 'Untitled notebook',
  section: 'New section',
  page: 'Untitled page',
  note: 'Untitled note',
};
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

/**
 * Knowledge Hub (docs/knowledge-hub.md). Every item belongs to one person: every read and
 * write is filtered by `ownerId`, and there is no admin path to anyone else's notes. Admins
 * set only the workspace rules (Settings → Knowledge Hub, permission `knowledge.manage`).
 * Every change reaches the person's other devices through `knowledge:changed`.
 */
@Injectable()
export class KnowledgeService {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly entitlements: EntitlementsService,
    private readonly audit: AuditService,
    private readonly attachments: AttachmentsService,
  ) {}

  private items(ctx: { tenantId: string }) {
    return this.db.for(ctx.tenantId).kh_items;
  }
  private changed(ctx: TenantContext, itemIds: string[]) {
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'knowledge:changed', {
      scope: 'items',
      itemIds,
    });
  }

  // ── Rules ──

  async policy(tenantId: string): Promise<KhPolicy> {
    const t = await this.db.tenants.findOne(
      { _id: tenantId },
      { projection: { knowledgePolicy: 1 } },
    );
    const r = KhPolicySchema.safeParse(t?.knowledgePolicy ?? {});
    return r.success ? r.data : DEFAULT_KH_POLICY;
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
  private async canWrite(ctx: TenantContext): Promise<KhPolicy> {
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

  private summary(d: KhItemDoc, m: KhMarkDoc | undefined): KhItemSummary {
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
    };
  }

  private async summaries(ctx: TenantContext, docs: KhItemDoc[]): Promise<KhItemSummary[]> {
    const marks = await this.marksFor(
      ctx,
      docs.map((d) => d._id),
    );
    return docs.map((d) => this.summary(d, marks.get(d._id)));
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

  private async full(ctx: TenantContext, d: KhItemDoc): Promise<KhItem> {
    const marks = await this.marksFor(ctx, [d._id]);
    return {
      ...this.summary(d, marks.get(d._id)),
      content: d.content,
      files: await this.fileViews(ctx, d),
    };
  }

  /** Projection without the heavy fields. */
  private static readonly LIGHT = { content: 0 } as const;

  private live(ctx: TenantContext): Filter<KhItemDoc> {
    return { ownerId: ctx.userId, deletedAt: null };
  }

  async tree(ctx: TenantContext): Promise<KhTree> {
    const rows = await this.items(ctx)
      .find(
        { ...this.live(ctx), kind: { $in: ['notebook', 'section', 'page'] } },
        { projection: { ...KnowledgeService.LIGHT, text: 0 } },
      )
      .sort({ order: 1 })
      .limit(5000)
      .toArray();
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
      const docs = await t
        .find({ _id: { $in: ids }, ...this.live(ctx), archivedAt: null, ...kindFilter }, opts)
        .toArray();
      const byId = new Map(docs.map((d) => [d._id, d]));
      const ordered = ids.map((id) => byId.get(id)).filter((d): d is KhItemDoc => !!d);
      return this.summaries(ctx, ordered);
    }
    const filter: Filter<KhItemDoc> =
      view === 'trash'
        ? { ownerId: ctx.userId, deletedAt: { $ne: null }, deleteRoot: true }
        : view === 'archived'
          ? { ...this.live(ctx), archivedAt: { $ne: null } }
          : { ...this.live(ctx), archivedAt: null, kind: kind ?? 'note' };
    const docs = await t
      .find({ ...filter, ...(view !== 'all' ? kindFilter : {}) } as Filter<KhItemDoc>, opts)
      .sort(view === 'trash' ? { deletedAt: -1 } : { updatedAt: -1 })
      .limit(LIST_LIMIT)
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
    const [archived, trash, notebooks, pinned, favorites, viewed, withFiles] = await Promise.all([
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
      },
      recentlyEdited: await this.summaries(ctx, recent),
      recentlyViewed: viewed.slice(0, 8),
      pinned: pinned.slice(0, 12),
      favorites: favorites.slice(0, 12),
      notebooks: await this.summaries(ctx, notebooks),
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

  private async own(ctx: TenantContext, id: string): Promise<KhItemDoc> {
    if (!ID.test(id)) throw notFound('Item');
    const d = await this.items(ctx).findOne({ _id: id, ownerId: ctx.userId });
    if (!d) throw notFound('Item');
    return d;
  }
  private async ownLive(ctx: TenantContext, id: string): Promise<KhItemDoc> {
    const d = await this.own(ctx, id);
    if (d.deletedAt)
      throw new AppError('CONFLICT', 'This is in Recently deleted. Restore it first.');
    return d;
  }

  async get(ctx: TenantContext, id: string): Promise<KhItem> {
    const d = await this.own(ctx, id);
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
    return this.fileViews(ctx, await this.own(ctx, id));
  }

  private prepareContent(doc: KhDoc) {
    const json = JSON.stringify(doc);
    if (json.length > KH_MAX_CONTENT_BYTES)
      throw new AppError(
        'VALIDATION_FAILED',
        'This page is too long to save. Split it into two pages or move pictures into attachments.',
      );
    const { doc: clean } = khSanitize(doc);
    const text = khText(clean);
    return { content: clean, text, ...khCounts(text) };
  }

  /** Create (client-made id, so it can be queued offline) or change an item. */
  async save(ctx: TenantContext, id: string, body: unknown): Promise<SaveKhItemResult> {
    if (!ID.test(id)) throw new AppError('VALIDATION_FAILED', 'Invalid item id');
    const req = parse(SaveKhItemSchema, body);
    const existing = await this.items(ctx).findOne({ _id: id });
    if (existing && existing.ownerId !== ctx.userId) throw notFound('Item');
    if (!existing) return { item: await this.create(ctx, id, req), conflict: false };
    if (existing.kind !== req.kind) throw new AppError('VALIDATION_FAILED', 'Kind can’t change');
    if (existing.deletedAt)
      throw new AppError('CONFLICT', 'This is in Recently deleted. Restore it first.');
    return this.update(ctx, existing, req);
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
  }> {
    if (kind === 'notebook' || kind === 'note')
      return { notebookId: null, sectionId: null, parentId: null, depth: 0 };
    if (kind === 'section') {
      if (!req.notebookId) throw new AppError('VALIDATION_FAILED', 'Choose a notebook');
      const nb = await this.ownLive(ctx, req.notebookId);
      if (nb.kind !== 'notebook') throw new AppError('VALIDATION_FAILED', 'Choose a notebook');
      return { notebookId: nb._id, sectionId: null, parentId: null, depth: 0 };
    }
    // page
    if (!req.sectionId) throw new AppError('VALIDATION_FAILED', 'Choose a section');
    const sec = await this.ownLive(ctx, req.sectionId);
    if (sec.kind !== 'section') throw new AppError('VALIDATION_FAILED', 'Choose a section');
    if (!req.parentId)
      return { notebookId: sec.notebookId, sectionId: sec._id, parentId: null, depth: 1 };
    const parent = await this.ownLive(ctx, req.parentId);
    if (parent.kind !== 'page' || parent.sectionId !== sec._id)
      throw new AppError('VALIDATION_FAILED', 'A subpage must be in the same section as its page');
    if (parent.depth + 1 > KH_MAX_PAGE_DEPTH)
      throw new AppError('VALIDATION_FAILED', `Subpages can go ${KH_MAX_PAGE_DEPTH} levels deep`);
    return {
      notebookId: sec.notebookId,
      sectionId: sec._id,
      parentId: parent._id,
      depth: parent.depth + 1,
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
      ownerId: ctx.userId,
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
    };
    try {
      await this.items(ctx).insertOne(doc);
    } catch (e) {
      // The same create sent twice (a retried queue entry): answer with what is saved.
      if ((e as { code?: number }).code === 11000) return this.full(ctx, await this.own(ctx, id));
      throw e;
    }
    this.changed(ctx, [id]);
    return this.full(ctx, doc);
  }

  private async update(
    ctx: TenantContext,
    d: KhItemDoc,
    req: z.output<typeof SaveKhItemSchema>,
  ): Promise<SaveKhItemResult> {
    const touchesText = req.content !== undefined || req.title !== undefined;
    if (touchesText) await this.canWrite(ctx);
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
    let conflict = false;
    const versions: {
      reason: KhVersionReason;
      content: KhDoc;
      title: string;
      words: number;
      rev: number;
    }[] = [];
    const now = new Date();
    if (req.content !== undefined && WITH_CONTENT.has(d.kind)) {
      const next = this.prepareContent(req.content);
      const same = JSON.stringify(next.content) === JSON.stringify(d.content);
      if (!same) {
        Object.assign(set, next);
        // Edited on an older copy while another device saved: keep that device's copy too.
        // This device's own earlier saves are never a conflict.
        if (
          req.baseRev !== undefined &&
          req.baseRev < d.rev &&
          d.updatedDevice !== ctx.deviceId &&
          d.content
        ) {
          conflict = true;
          versions.push({
            reason: 'conflict',
            content: d.content,
            title: d.title,
            words: d.words,
            rev: d.rev,
          });
        }
      }
      const due =
        req.manual ||
        conflict ||
        (!same &&
          (!d.versionAt || now.getTime() - d.versionAt.getTime() >= AUTOSAVE_VERSION_EVERY_MS));
      if (due)
        versions.push({
          reason: req.manual ? 'manual' : 'autosave',
          content: next.content,
          title: set.title ?? d.title,
          words: next.words,
          rev: d.rev + 1,
        });
    }
    if (!Object.keys(set).length && !versions.length)
      return { item: await this.full(ctx, d), conflict };
    if (versions.length) set.versionAt = now;
    const updated = await this.items(ctx).findOneAndUpdate(
      { _id: d._id, ownerId: ctx.userId, rev: d.rev },
      {
        $set: { ...set, updatedAt: now, updatedBy: ctx.userId, updatedDevice: ctx.deviceId },
        $inc: { rev: 1 },
      },
      { returnDocument: 'after' },
    );
    if (!updated) {
      // Two saves crossed on the server: try once more on the newer copy.
      const fresh = await this.own(ctx, d._id);
      return this.update(ctx, fresh, req);
    }
    await this.keepVersions(ctx, d._id, versions);
    this.changed(ctx, [d._id]);
    return { item: await this.full(ctx, updated), conflict };
  }

  private async keepVersions(
    ctx: TenantContext,
    itemId: string,
    versions: {
      reason: KhVersionReason;
      content: KhDoc;
      title: string;
      words: number;
      rev: number;
    }[],
  ) {
    if (!versions.length) return;
    const col = this.db.for(ctx.tenantId).kh_versions;
    const base = Date.now();
    await col.insertMany(
      versions.map((v, i) => ({
        itemId,
        ownerId: ctx.userId,
        rev: v.rev,
        title: v.title,
        content: v.content,
        words: v.words,
        reason: v.reason,
        by: ctx.userId,
        createdAt: new Date(base + i),
      })),
    );
    const keep = (await this.policy(ctx.tenantId)).versionsKept;
    const old = await col
      .find({ itemId }, { projection: { _id: 1 } })
      .sort({ createdAt: -1 })
      .skip(keep)
      .toArray();
    if (old.length) await col.deleteMany({ _id: { $in: old.map((o) => o._id) } });
  }

  async mark(ctx: TenantContext, id: string, body: unknown): Promise<KhItemSummary> {
    const m = parse(MarkKhItemSchema, body);
    const d = await this.ownLive(ctx, id);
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
    this.changed(ctx, [id]);
    const marks = await this.marksFor(ctx, [id]);
    return this.summary(d, marks.get(id));
  }

  // ── Structure ──

  /** Pages under a page, at any depth. */
  private async subpages(ctx: TenantContext, pageId: string): Promise<KhItemDoc[]> {
    const out: KhItemDoc[] = [];
    let frontier = [pageId];
    for (let i = 0; i < KH_MAX_PAGE_DEPTH + 1 && frontier.length; i++) {
      const kids = await this.items(ctx)
        .find({ ownerId: ctx.userId, parentId: { $in: frontier } }, { projection: { content: 0 } })
        .toArray();
      out.push(...kids);
      frontier = kids.map((k) => k._id);
    }
    return out;
  }

  async move(ctx: TenantContext, id: string, body: unknown): Promise<KhItemSummary> {
    const req = parse(MoveKhItemSchema, body);
    const d = await this.ownLive(ctx, id);
    const now = new Date();
    const changedIds = [id];
    if (d.kind === 'notebook' || d.kind === 'note') {
      await this.items(ctx).updateOne({ _id: id }, { $set: { order: req.order, updatedAt: now } });
    } else if (d.kind === 'section') {
      const target = req.notebookId ?? d.notebookId;
      if (target !== d.notebookId) {
        const nb = await this.ownLive(ctx, target!);
        if (nb.kind !== 'notebook') throw new AppError('VALIDATION_FAILED', 'Choose a notebook');
        const r = await this.items(ctx).updateMany(
          { ownerId: ctx.userId, sectionId: id },
          { $set: { notebookId: nb._id, updatedAt: now } },
        );
        void r;
      }
      await this.items(ctx).updateOne(
        { _id: id },
        { $set: { notebookId: target, order: req.order, updatedAt: now } },
      );
    } else {
      // page
      const sectionId = req.sectionId ?? d.sectionId;
      const parentId = req.parentId === undefined ? d.parentId : req.parentId;
      const sub = await this.subpages(ctx, id);
      if (parentId && (parentId === id || sub.some((s) => s._id === parentId)))
        throw new AppError('VALIDATION_FAILED', 'A page can’t go under its own subpage');
      const parents = await this.parentsFor(ctx, 'page', { sectionId, parentId });
      const below = sub.length ? Math.max(...sub.map((s) => s.depth)) - d.depth : 0;
      if (parents.depth + below > KH_MAX_PAGE_DEPTH)
        throw new AppError('VALIDATION_FAILED', `Subpages can go ${KH_MAX_PAGE_DEPTH} levels deep`);
      await this.items(ctx).updateOne(
        { _id: id },
        { $set: { ...parents, order: req.order, updatedAt: now } },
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
              updatedAt: now,
            },
          },
        );
        changedIds.push(s._id);
      }
    }
    this.changed(ctx, changedIds);
    const fresh = await this.own(ctx, id);
    return (await this.summaries(ctx, [fresh]))[0]!;
  }

  /** A copy of a page (with its subpages) or a note, placed right after it. */
  async duplicate(ctx: TenantContext, id: string, body: unknown): Promise<KhItem> {
    const req = parse(DuplicateSchema, body ?? {});
    await this.canWrite(ctx);
    const d = await this.ownLive(ctx, id);
    if (!WITH_CONTENT.has(d.kind))
      throw new AppError('VALIDATION_FAILED', 'Only pages and notes can be duplicated');
    const copyId = req.newId ?? newId();
    if (await this.items(ctx).findOne({ _id: copyId })) return this.get(ctx, copyId);
    const now = new Date();
    const ids = new Map<string, string>([[d._id, copyId]]);
    const sub = d.kind === 'page' ? await this.subpages(ctx, id) : [];
    for (const s of sub) ids.set(s._id, newId());
    const srcs = [
      d,
      ...(await this.items(ctx)
        .find({ _id: { $in: sub.map((s) => s._id) } })
        .toArray()),
    ];
    const copies: KhItemDoc[] = srcs.map((s) => ({
      ...s,
      _id: ids.get(s._id)!,
      title: s._id === d._id ? `${s.title} (copy)`.slice(0, 200) : s.title,
      parentId: s._id === d._id ? s.parentId : (ids.get(s.parentId ?? '') ?? s.parentId),
      order: s._id === d._id ? s.order + 0.5 : s.order,
      locked: false,
      archivedAt: null,
      rev: 1,
      createdAt: now,
      updatedAt: now,
      updatedBy: ctx.userId,
      versionAt: null,
    }));
    await this.items(ctx).insertMany(copies);
    this.changed(
      ctx,
      copies.map((c) => c._id),
    );
    return this.full(ctx, copies[0]!);
  }

  async archive(ctx: TenantContext, id: string, archived: boolean): Promise<KhItemSummary> {
    const d = await this.ownLive(ctx, id);
    const updated = await this.items(ctx).findOneAndUpdate(
      { _id: id },
      { $set: { archivedAt: archived ? new Date() : null, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    this.changed(ctx, [id]);
    return (await this.summaries(ctx, [updated ?? d]))[0]!;
  }

  /** Everything that goes with an item when it is deleted (a notebook's sections and pages...). */
  private async withContents(ctx: TenantContext, d: KhItemDoc): Promise<string[]> {
    if (d.kind === 'notebook') {
      const rows = await this.items(ctx)
        .find({ ownerId: ctx.userId, notebookId: d._id }, { projection: { _id: 1 } })
        .toArray();
      return [d._id, ...rows.map((r) => r._id)];
    }
    if (d.kind === 'section') {
      const rows = await this.items(ctx)
        .find({ ownerId: ctx.userId, sectionId: d._id }, { projection: { _id: 1 } })
        .toArray();
      return [d._id, ...rows.map((r) => r._id)];
    }
    if (d.kind === 'page') return [d._id, ...(await this.subpages(ctx, d._id)).map((s) => s._id)];
    return [d._id];
  }

  /** Moves an item (and what is in it) to Recently deleted. */
  async remove(ctx: TenantContext, id: string): Promise<void> {
    const d = await this.own(ctx, id);
    if (d.deletedAt) return;
    const ids = await this.withContents(ctx, d);
    const batch = newId();
    const now = new Date();
    await this.items(ctx).updateMany(
      { _id: { $in: ids }, ownerId: ctx.userId, deletedAt: null },
      { $set: { deletedAt: now, deleteBatch: batch, deleteRoot: false } },
    );
    await this.items(ctx).updateOne({ _id: id }, { $set: { deleteRoot: true } });
    this.changed(ctx, ids);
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
    this.changed(ctx, restored);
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
    this.changed(ctx, batch);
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
    this.changed(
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
      byName: names.get(v.by) ?? 'You',
      createdAt: v.createdAt.toISOString(),
    };
  }

  async versions(ctx: TenantContext, id: string): Promise<KhVersionSummary[]> {
    await this.own(ctx, id);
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
    await this.own(ctx, id);
    const v = await this.db.for(ctx.tenantId).kh_versions.findOne({ _id: versionId, itemId: id });
    if (!v) throw notFound('Version');
    const names = await this.names(ctx.tenantId, [v.by]);
    return { ...this.versionSummary(v, names), content: v.content };
  }

  async restoreVersion(ctx: TenantContext, id: string, versionId: string): Promise<KhItem> {
    await this.canWrite(ctx);
    const d = await this.ownLive(ctx, id);
    if (d.locked)
      throw new AppError('FORBIDDEN', 'This is locked. Unlock it to edit.', { reason: 'locked' });
    const v = await this.db.for(ctx.tenantId).kh_versions.findOne({ _id: versionId, itemId: id });
    if (!v) throw notFound('Version');
    const next = this.prepareContent(v.content);
    const now = new Date();
    const updated = await this.items(ctx).findOneAndUpdate(
      { _id: id, ownerId: ctx.userId },
      {
        $set: { ...next, updatedAt: now, updatedBy: ctx.userId, versionAt: now },
        $inc: { rev: 1 },
      },
      { returnDocument: 'after' },
    );
    if (!updated) throw notFound('Item');
    await this.keepVersions(ctx, id, [
      ...(d.content
        ? [
            {
              reason: 'before_restore' as const,
              content: d.content,
              title: d.title,
              words: d.words,
              rev: d.rev,
            },
          ]
        : []),
      {
        reason: 'restore',
        content: next.content,
        title: d.title,
        words: next.words,
        rev: updated.rev,
      },
    ]);
    this.changed(ctx, [id]);
    return this.full(ctx, updated);
  }

  // ── Search ──

  async search(ctx: TenantContext, q: string, kind?: KhKind): Promise<KhSearchHit[]> {
    const term = q.trim().slice(0, 100);
    if (!term) return [];
    const rx = new RegExp(escapeRegex(term), 'i');
    const docs = await this.items(ctx)
      .find(
        {
          ...this.live(ctx),
          ...(kind ? { kind } : {}),
          $or: [{ title: rx }, { text: rx }, { tags: rx }],
        } as Filter<KhItemDoc>,
        { projection: { content: 0 } },
      )
      .sort({ updatedAt: -1 })
      .limit(50)
      .toArray();
    const parentIds = [
      ...new Set(docs.flatMap((d) => [d.notebookId, d.sectionId]).filter((x): x is string => !!x)),
    ];
    const parents = parentIds.length
      ? await this.items(ctx)
          .find({ _id: { $in: parentIds }, ownerId: ctx.userId }, { projection: { title: 1 } })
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
    const d = await this.ownLive(ctx, id);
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
    const d = await this.ownLive(ctx, id);
    const view = async () =>
      (await this.fileViews(ctx, await this.own(ctx, id))).find((f) => f.fileId === fileId)!;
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
    this.changed(ctx, [id]);
    return view();
  }

  async removeFile(ctx: TenantContext, id: string, fileId: string): Promise<void> {
    const d = await this.ownLive(ctx, id);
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
    this.changed(ctx, [id]);
  }
}
