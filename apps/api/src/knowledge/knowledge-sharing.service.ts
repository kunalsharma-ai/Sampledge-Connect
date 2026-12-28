import { Inject, Injectable } from '@nestjs/common';
import {
  AddKhCommentSchema,
  EditKhCommentSchema,
  KH_MAX_MY_TEMPLATES,
  KH_PRESENCE_TTL_MS,
  KH_ROLE_LABEL,
  SaveKhTemplateSchema,
  SetKhSharesSchema,
  khTemplate,
  type KhComment,
  type KhMyTemplate,
  type KhNode,
  type KhPresenceEvent,
  type KhPresent,
  type KhShare,
  type KhShares,
  type KhShareTarget,
  type KhShareType,
  type KhTemplateLibrary,
} from '@sampledge/contracts';
import type { Redis } from 'ioredis';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { KhCommentDoc, KhShareEntry, KhTemplateDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { WorkCardsService } from '../work/work-cards.service.js';
import { KnowledgeAccess } from './knowledge-access.js';
import { KnowledgeService } from './knowledge.service.js';
import { SafetyService } from '../safety/safety.service.js';

const ID = /^[0-9a-f]{24}$/;
const MAX_SHARES = 200;
/** People told by a notification when a big group is added (everyone still gets access). */
const MAX_NOTIFIED = 500;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KIND_NAME = { notebook: 'notebook', section: 'section', page: 'page', note: 'note' } as const;
const youCan = (role: keyof typeof KH_ROLE_LABEL) =>
  KH_ROLE_LABEL[role].can.toLowerCase().replace(/^can/, 'you can');
interface Person {
  name: string;
  avatarUrl: string | null;
}

/** Sharing, comments, saved templates and who has a note open (docs/knowledge-hub.md). */
@Injectable()
export class KnowledgeSharingService {
  constructor(
    private readonly db: TenantDb,
    private readonly kh: KnowledgeService,
    private readonly access: KnowledgeAccess,
    private readonly entitlements: EntitlementsService,
    private readonly notifications: NotificationsService,
    private readonly workCards: WorkCardsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly safety: SafetyService,
  ) {}

  private async people(tenantId: string, ids: string[]): Promise<Map<string, Person>> {
    const rows = await this.db
      .for(tenantId)
      .users.find(
        { _id: { $in: [...new Set(ids)] } },
        { projection: { displayName: 1, avatarKey: 1, linkedAvatarUrl: 1 } },
      )
      .toArray();
    return new Map(
      rows.map((u) => [
        u._id,
        {
          name: u.displayName,
          avatarUrl: u.avatarKey
            ? `/v1/avatars/${tenantId}/${u.avatarKey}`
            : (u.linkedAvatarUrl ?? null),
        },
      ]),
    );
  }

  // ── Sharing ──

  private async shareViews(tenantId: string, rows: KhShareEntry[]): Promise<KhShare[]> {
    const t = this.db.for(tenantId);
    const of = (type: KhShareType) => rows.filter((r) => r.type === type).map((r) => r.id);
    const [people, groups, chats, counts] = await Promise.all([
      this.people(tenantId, of('user')),
      of('group').length
        ? t.member_groups.find({ _id: { $in: of('group') } }).toArray()
        : Promise.resolve([]),
      of('chat').length
        ? t.conversations.find({ _id: { $in: of('chat') } }, { projection: { name: 1 } }).toArray()
        : Promise.resolve([]),
      of('chat').length
        ? t.conversation_members
            .aggregate<{ _id: string; n: number }>([
              { $match: { conversationId: { $in: of('chat') } } },
              { $group: { _id: '$conversationId', n: { $sum: 1 } } },
            ])
            .toArray()
        : Promise.resolve([]),
    ]);
    return rows.map((r) => {
      const group = groups.find((g) => g._id === r.id);
      const person = people.get(r.id);
      return {
        type: r.type,
        id: r.id,
        role: r.role,
        name:
          r.type === 'everyone'
            ? 'Everyone in the workspace'
            : r.type === 'user'
              ? (person?.name ?? 'Former member')
              : r.type === 'group'
                ? (group?.name ?? 'Deleted group')
                : (chats.find((c) => c._id === r.id)?.name ?? 'Group chat'),
        ...(r.type === 'user' ? { avatarUrl: person?.avatarUrl ?? null } : {}),
        ...(r.type === 'group' ? { members: group?.memberIds.length ?? 0 } : {}),
        ...(r.type === 'chat' ? { members: counts.find((c) => c._id === r.id)?.n ?? 0 } : {}),
        addedAt: r.at.toISOString(),
      };
    });
  }

  async shares(ctx: TenantContext, id: string): Promise<KhShares> {
    const d = await this.kh.openLive(ctx, id);
    const { own, above } = await this.access.sharesOf(ctx.tenantId, d);
    const titles = above.length
      ? await this.db
          .for(ctx.tenantId)
          .kh_items.find({ _id: { $in: above.map((a) => a._id) } }, { projection: { title: 1 } })
          .toArray()
      : [];
    const owner = (await this.people(ctx.tenantId, [d.ownerId])).get(d.ownerId);
    const inherited = await Promise.all(
      above.map(async (a) =>
        (await this.shareViews(ctx.tenantId, a.shares ?? [])).map((s) => ({
          ...s,
          from: titles.find((t) => t._id === a._id)?.title ?? 'Notebook',
        })),
      ),
    );
    return {
      owner: {
        userId: d.ownerId,
        name: owner?.name ?? 'Former member',
        avatarUrl: owner?.avatarUrl ?? null,
      },
      shares: await this.shareViews(ctx.tenantId, own),
      inherited: inherited.flat(),
      canManage: d.access.role === 'owner',
    };
  }

  /** Chats that can be shared with: group chats and channels the person is in. */
  private async myChats(ctx: TenantContext, ids?: string[]) {
    const t = this.db.for(ctx.tenantId);
    const mine = await t.conversation_members
      .find(
        { userId: ctx.userId, ...(ids ? { conversationId: { $in: ids } } : {}) },
        { projection: { conversationId: 1 } },
      )
      .toArray();
    return t.conversations
      .find(
        {
          _id: { $in: mine.map((m) => m.conversationId) },
          kind: { $nin: ['dm', 'personal'] },
          name: { $type: 'string' },
          gameId: null,
          gameRoomId: null,
          archivedAt: null,
        } as never,
        { projection: { name: 1, kind: 1 } },
      )
      .toArray();
  }

  /** Who this person may share with, by name. Personal accounts: their connections and groups. */
  async targets(ctx: TenantContext, q: string): Promise<KhShareTarget[]> {
    const term = q.trim().slice(0, 100);
    const rx = term ? new RegExp(escapeRegex(term), 'i') : null;
    const t = this.db.for(ctx.tenantId);
    const [policy, network] = await Promise.all([
      this.access.policy(ctx.tenantId),
      this.access.isNetwork(ctx.tenantId),
    ]);
    if (!policy.sharing) return [];
    const out: KhShareTarget[] = [];
    if (!network && policy.shareEveryone && ctx.role !== 'guest')
      if (!rx || rx.test('Everyone in the workspace'))
        out.push({
          type: 'everyone',
          id: '',
          name: 'Everyone in the workspace',
          detail: 'All members, guests left out',
        });
    // A guest or a personal account doesn't see a directory: only people they already know.
    let known: string[] | null = null;
    if (network)
      known = (
        await t.network_connections
          .find({ userId: ctx.userId }, { projection: { otherUserId: 1 } })
          .toArray()
      ).map((c) => c.otherUserId);
    else if (ctx.role === 'guest') {
      const chats = (await this.myChats(ctx)).map((c) => ({ type: 'chat' as const, id: c._id }));
      known = await this.access.people(ctx.tenantId, chats);
    }
    const [users, groups, chats] = await Promise.all([
      t.users
        .find(
          {
            status: 'active',
            _id: known ? { $in: known.filter((k) => k !== ctx.userId) } : { $ne: ctx.userId },
            ...(rx ? { displayName: rx } : {}),
          } as never,
          { projection: { displayName: 1, title: 1, avatarKey: 1, linkedAvatarUrl: 1 } },
        )
        .sort({ displayName: 1 })
        .limit(20)
        .toArray(),
      network || ctx.role === 'guest'
        ? Promise.resolve([])
        : t.member_groups
            .find(rx ? { name: rx } : {})
            .sort({ name: 1 })
            .limit(8)
            .toArray(),
      this.myChats(ctx),
    ]);
    for (const u of users)
      out.push({
        type: 'user',
        id: u._id,
        name: u.displayName,
        detail: u.title ?? (network ? 'Connection' : 'Member'),
        avatarUrl: u.avatarKey
          ? `/v1/avatars/${ctx.tenantId}/${u.avatarKey}`
          : (u.linkedAvatarUrl ?? null),
      });
    for (const g of groups)
      out.push({
        type: 'group',
        id: g._id,
        name: g.name,
        detail: `Group · ${g.memberIds.length} ${g.memberIds.length === 1 ? 'person' : 'people'}`,
      });
    for (const c of chats.filter((x) => !rx || rx.test(x.name ?? '')).slice(0, 8))
      out.push({
        type: 'chat',
        id: c._id,
        name: c.name ?? 'Group chat',
        detail: c.kind === 'group' ? 'Group chat' : 'Channel',
      });
    return out;
  }

  /** Refuses anyone the person couldn't pick in the app, whatever the request says. */
  private async assertTargets(ctx: TenantContext, set: { type: KhShareType; id: string }[]) {
    const t = this.db.for(ctx.tenantId);
    const [policy, network] = await Promise.all([
      this.access.policy(ctx.tenantId),
      this.access.isNetwork(ctx.tenantId),
    ]);
    if (!policy.sharing)
      throw new AppError('FORBIDDEN', 'Sharing notes is turned off in this workspace.', {
        reason: 'disabled',
      });
    const ids = (type: KhShareType) => [
      ...new Set(set.filter((s) => s.type === type).map((s) => s.id)),
    ];
    if (set.some((s) => s.type === 'everyone') && (network || !policy.shareEveryone))
      throw forbidden(
        network
          ? 'Personal notes can be shared with your connections and groups.'
          : 'Sharing with everyone at once is turned off in this workspace.',
      );
    if (!network && ctx.role === 'guest' && set.some((s) => ['everyone', 'group'].includes(s.type)))
      throw forbidden('Guests can share with people and chats they are in.');
    const users = ids('user');
    if (users.includes(ctx.userId))
      throw new AppError('VALIDATION_FAILED', 'You already own this.');
    if (users.length) {
      const n = await t.users.countDocuments({ _id: { $in: users }, status: 'active' } as never);
      if (n !== users.length) throw notFound('Person');
      if (network)
        for (const u of users)
          if (
            !(await this.access.connected(ctx.userId, u)) ||
            (await this.access.blockedBetween(ctx.userId, u))
          )
            throw forbidden('You can share personal notes with your connections.');
      if (!network && ctx.role === 'guest') {
        const known = new Set(
          await this.access.people(
            ctx.tenantId,
            (await this.myChats(ctx)).map((c) => ({ type: 'chat' as const, id: c._id })),
          ),
        );
        if (users.some((u) => !known.has(u))) throw notFound('Person');
      }
    }
    const groups = ids('group');
    if (groups.length) {
      if (network) throw notFound('Group');
      const n = await t.member_groups.countDocuments({ _id: { $in: groups } });
      if (n !== groups.length) throw notFound('Group');
    }
    const chats = ids('chat');
    if (chats.length && (await this.myChats(ctx, chats)).length !== chats.length)
      throw notFound('Chat');
  }

  async setShares(ctx: TenantContext, id: string, body: unknown): Promise<KhShares> {
    const req = parse(SetKhSharesSchema, body);
    const d = await this.kh.openLive(ctx, id, 'owner');
    if (d.kind === 'section')
      throw new AppError('VALIDATION_FAILED', 'Share the whole notebook, or one of its pages.');
    const set = req.set.map((s) => ({ ...s, id: s.type === 'everyone' ? '' : s.id }));
    if (set.length) {
      // Taking access away always works, also with the feature or the plan switched off.
      await this.kh.canWrite(ctx);
      await this.entitlements.check(ctx, 'knowledge.sharing');
      await this.assertTargets(ctx, set);
    }
    const key = (s: { type: string; id: string }) => `${s.type}:${s.id}`;
    const before = d.shares ?? [];
    const next = new Map(before.map((s) => [key(s), s]));
    for (const r of req.remove)
      next.delete(key({ type: r.type, id: r.type === 'everyone' ? '' : r.id }));
    const now = new Date();
    for (const s of set) {
      const had = next.get(key(s));
      next.set(key(s), had ? { ...had, role: s.role } : { ...s, by: ctx.userId, at: now });
    }
    if (next.size > MAX_SHARES)
      throw new AppError(
        'VALIDATION_FAILED',
        `Share with up to ${MAX_SHARES} people and groups; put more people in a group.`,
      );
    const shares = [...next.values()];
    const col = this.db.for(ctx.tenantId).kh_items;
    await col.updateOne({ _id: id }, { $set: { shares, private: shares.length === 0 } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'knowledge.sharing_changed',
      target: { type: 'knowledge_item', id },
      metadata: {
        kind: d.kind,
        added: set.map((s) => `${key(s)}=${s.role}`).join(','),
        removed: req.remove.map(key).join(','),
      },
    });
    // Open copies have to ask again, so whoever lost access stops hearing about it now.
    this.realtime.closeKnowledge(ctx.tenantId, await this.kh.withContents(ctx, d));
    await this.kh.changed(ctx, [id], [d]);
    await this.kh.changed(ctx, [id], [{ ...d, shares }]);

    const added = set.filter((s) => !before.some((b) => key(b) === key(s)));
    if (added.length) void this.entitlements.record(ctx, 'knowledge.sharing');
    if (req.notify && added.length) await this.tell(ctx, d, added, req.message);
    if (req.notify)
      for (const s of set) {
        const had = before.find((b) => key(b) === key(s));
        if (s.type === 'user' && had && had.role !== s.role)
          await this.notifications.notifyWork(ctx.tenantId, {
            userIds: [s.id],
            actorId: ctx.userId,
            kind: 'work_update',
            headline: `changed your access to a ${KIND_NAME[d.kind]}: ${youCan(s.role)}`,
            preview: d.title,
            knowledgeId: id,
          });
      }
    return this.shares(ctx, id);
  }

  private async tell(
    ctx: TenantContext,
    d: { _id: string; kind: keyof typeof KIND_NAME; title: string },
    added: { type: KhShareType; id: string; role: keyof typeof KH_ROLE_LABEL }[],
    message?: string,
  ) {
    const told = new Set<string>([ctx.userId]);
    for (const s of added) {
      const ids =
        s.type === 'everyone'
          ? (
              await this.db
                .for(ctx.tenantId)
                .memberships.find({ role: { $ne: 'guest' } }, { projection: { userId: 1 } })
                .limit(MAX_NOTIFIED)
                .toArray()
            ).map((m) => m.userId)
          : await this.access.people(ctx.tenantId, [s]);
      const fresh = ids.filter((u) => !told.has(u)).slice(0, MAX_NOTIFIED);
      fresh.forEach((u) => told.add(u));
      const word = KIND_NAME[d.kind];
      const can = youCan(s.role);
      const what = {
        kind: 'knowledge_shared' as const,
        headline: `shared a ${word} with you`,
        preview: message ? `${d.title}: ${message}` : `${d.title} (${can})`,
      };
      if (s.type === 'everyone')
        await this.notifications.notifyWork(ctx.tenantId, {
          ...what,
          userIds: fresh,
          actorId: ctx.userId,
          knowledgeId: d._id,
        });
      else
        await this.workCards.give(ctx, {
          ...what,
          userIds: fresh,
          card: {
            kind: 'knowledge',
            id: d._id,
            title: d.title,
            status: d.kind,
            summary: `${word[0]!.toUpperCase()}${word.slice(1)} · ${can}`,
            action: `shared a ${word}`,
            ...(message ? { note: message } : {}),
          },
          text: `${word[0]!.toUpperCase()}${word.slice(1)}: ${d.title}`,
          refs: { knowledgeId: d._id },
          ...(s.type === 'chat' ? { chats: [{ conversationId: s.id, memberIds: ids }] } : {}),
        });
    }
  }

  /** Someone takes themselves off an item shared with them by name. */
  async leave(ctx: TenantContext, id: string): Promise<void> {
    const d = await this.kh.openLive(ctx, id);
    const mine = (d.shares ?? []).some((s) => s.type === 'user' && s.id === ctx.userId);
    if (!mine)
      throw new AppError(
        'CONFLICT',
        'This is shared with a group you are in, so only its owner can take you off it.',
      );
    const shares = d.shares!.filter((s) => !(s.type === 'user' && s.id === ctx.userId));
    await this.db.for(ctx.tenantId).kh_items.updateOne({ _id: id }, { $set: { shares } });
    this.realtime.closeKnowledge(ctx.tenantId, await this.kh.withContents(ctx, d));
    await this.kh.changed(ctx, [id], [d]);
  }

  // ── Comments ──

  private commentView(ctx: TenantContext, c: KhCommentDoc, people: Map<string, Person>): KhComment {
    const who = people.get(c.userId);
    return {
      commentId: c._id,
      itemId: c.itemId,
      parentId: c.parentId,
      userId: c.userId,
      name: who?.name ?? 'Former member',
      avatarUrl: who?.avatarUrl ?? null,
      text: c.text,
      quote: c.quote,
      resolvedAt: c.resolvedAt?.toISOString() ?? null,
      resolvedByName: c.resolvedBy ? (people.get(c.resolvedBy)?.name ?? 'Former member') : null,
      createdAt: c.createdAt.toISOString(),
      editedAt: c.editedAt?.toISOString() ?? null,
      mine: c.userId === ctx.userId,
    };
  }

  private async commentViews(ctx: TenantContext, rows: KhCommentDoc[]) {
    const people = await this.people(
      ctx.tenantId,
      rows.flatMap((c) => [c.userId, ...(c.resolvedBy ? [c.resolvedBy] : [])]),
    );
    return rows.map((c) => this.commentView(ctx, c, people));
  }

  async comments(ctx: TenantContext, id: string): Promise<KhComment[]> {
    await this.kh.openLive(ctx, id);
    const rows = await this.db
      .for(ctx.tenantId)
      .kh_comments.find({ itemId: id })
      .sort({ createdAt: 1 })
      .limit(2000)
      .toArray();
    return this.commentViews(ctx, rows);
  }

  private async commented(ctx: TenantContext, d: { _id: string; ownerId: string }) {
    const t = this.db.for(ctx.tenantId);
    const commentCount = await t.kh_comments.countDocuments({
      itemId: d._id,
      parentId: null,
      resolvedAt: null,
    });
    await t.kh_items.updateOne({ _id: d._id }, { $set: { commentCount } });
    this.realtime.toKnowledge(
      ctx.tenantId,
      [d._id],
      [...new Set([ctx.userId, d.ownerId])],
      'knowledge:changed',
      { scope: 'comments', itemIds: [d._id], by: ctx.userId },
    );
  }

  async addComment(ctx: TenantContext, id: string, body: unknown): Promise<KhComment> {
    const req = parse(AddKhCommentSchema, body);
    await this.kh.canWrite(ctx);
    const d = await this.kh.openLive(ctx, id, 'commenter');
    const t = this.db.for(ctx.tenantId);
    if (req.parentId) {
      const parent = await t.kh_comments.findOne({ _id: req.parentId, itemId: id });
      if (!parent || parent.parentId) throw notFound('Comment');
    }
    await this.safety.check(ctx, { surface: 'comment', texts: [req.text] });
    const c = await t.kh_comments.insertOne({
      itemId: id,
      parentId: req.parentId ?? null,
      userId: ctx.userId,
      text: req.text,
      quote: req.quote || null,
      resolvedAt: null,
      resolvedBy: null,
      createdAt: new Date(),
      editedAt: null,
    });
    await this.commented(ctx, d);
    // The owner, and everyone already in this thread who can still open the note.
    const thread = req.parentId
      ? await t.kh_comments
          .find(
            { itemId: id, $or: [{ _id: req.parentId }, { parentId: req.parentId }] },
            { projection: { userId: 1 } },
          )
          .toArray()
      : [];
    const audience = await this.access.audience(ctx.tenantId, [d]);
    const may = (u: string) => audience.everyone || audience.userIds.includes(u);
    await this.notifications.notifyWork(ctx.tenantId, {
      userIds: [d.ownerId, ...thread.map((x) => x.userId)].filter(may),
      actorId: ctx.userId,
      kind: 'knowledge_comment',
      knowledgeId: id,
      headline: `${req.parentId ? 'replied' : 'commented'} on ${d.title}`,
      preview: req.text,
    });
    return (await this.commentViews(ctx, [c]))[0]!;
  }

  async editComment(
    ctx: TenantContext,
    id: string,
    commentId: string,
    body: unknown,
  ): Promise<KhComment> {
    const req = parse(EditKhCommentSchema, body);
    const d = await this.kh.openLive(ctx, id, 'commenter');
    const col = this.db.for(ctx.tenantId).kh_comments;
    const c = await col.findOne({ _id: commentId, itemId: id });
    if (!c) throw notFound('Comment');
    if (req.text !== undefined && c.userId !== ctx.userId)
      throw forbidden('You can edit only your own comments');
    if (req.text !== undefined && req.text !== c.text)
      await this.safety.check(ctx, { surface: 'comment', texts: [req.text] });
    const set = {
      ...(req.text !== undefined ? { text: req.text, editedAt: new Date() } : {}),
      ...(req.resolved !== undefined
        ? {
            resolvedAt: req.resolved ? new Date() : null,
            resolvedBy: req.resolved ? ctx.userId : null,
          }
        : {}),
    };
    if (Object.keys(set).length) await col.updateOne({ _id: commentId }, { $set: set });
    await this.commented(ctx, d);
    return (await this.commentViews(ctx, [{ ...c, ...set }]))[0]!;
  }

  /** Its writer or the note's owner; replies go with it. */
  async removeComment(ctx: TenantContext, id: string, commentId: string): Promise<void> {
    const d = await this.kh.openLive(ctx, id);
    const col = this.db.for(ctx.tenantId).kh_comments;
    const c = await col.findOne({ _id: commentId, itemId: id });
    if (!c) throw notFound('Comment');
    if (c.userId !== ctx.userId && d.access.role !== 'owner')
      throw forbidden('You can delete only your own comments');
    await col.deleteMany({ itemId: id, $or: [{ _id: commentId }, { parentId: commentId }] });
    await this.commented(ctx, d);
  }

  // ── Templates ──

  private templateView(ctx: TenantContext, t: KhTemplateDoc, names: Map<string, Person>) {
    return {
      templateId: t._id,
      name: t.name,
      description: t.description,
      icon: t.icon,
      color: t.color,
      category: t.category,
      content: t.content,
      audience: t.audience,
      ownerId: t.ownerId,
      ownerName: t.ownerId === ctx.userId ? 'You' : (names.get(t.ownerId)?.name ?? 'Former member'),
      mine: t.ownerId === ctx.userId,
      updatedAt: t.updatedAt.toISOString(),
    } satisfies KhMyTemplate;
  }

  private async canShareTemplates(ctx: TenantContext) {
    const [policy, network] = await Promise.all([
      this.access.policy(ctx.tenantId),
      this.access.isNetwork(ctx.tenantId),
    ]);
    return !network && ctx.role !== 'guest' && policy.sharing && policy.shareEveryone;
  }

  async templates(ctx: TenantContext): Promise<KhTemplateLibrary> {
    const t = this.db.for(ctx.tenantId);
    const shared = await this.canShareTemplates(ctx);
    const [rows, prefs] = await Promise.all([
      t.kh_templates
        .find(
          shared
            ? { $or: [{ ownerId: ctx.userId }, { audience: 'workspace' }] }
            : { ownerId: ctx.userId },
        )
        .sort({ updatedAt: -1 })
        .limit(500)
        .toArray(),
      t.kh_template_prefs.findOne({ userId: ctx.userId }),
    ]);
    const names = await this.people(
      ctx.tenantId,
      rows.map((r) => r.ownerId),
    );
    return {
      mine: rows.map((r) => this.templateView(ctx, r, names)),
      favorites: prefs?.favorites ?? [],
      recent: prefs?.recent ?? [],
    };
  }

  async saveTemplate(ctx: TenantContext, id: string, body: unknown): Promise<KhMyTemplate> {
    if (!ID.test(id)) throw new AppError('VALIDATION_FAILED', 'Invalid template id');
    const { content, ...req } = parse(SaveKhTemplateSchema, body);
    await this.kh.canWrite(ctx);
    await this.entitlements.check(ctx, 'knowledge.templates');
    if (req.audience === 'workspace' && !(await this.canShareTemplates(ctx)))
      throw forbidden('Templates can’t be shared with everyone here.');
    const col = this.db.for(ctx.tenantId).kh_templates;
    const had = await col.findOne({ _id: id });
    if (had && had.ownerId !== ctx.userId) throw notFound('Template');
    if (!had && !content) throw new AppError('VALIDATION_FAILED', 'The template is empty');
    if (!had && (await col.countDocuments({ ownerId: ctx.userId })) >= KH_MAX_MY_TEMPLATES)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can keep up to ${KH_MAX_MY_TEMPLATES} templates. Delete one first.`,
      );
    const now = new Date();
    const set = {
      ...req,
      ...(content ? { content: this.kh.prepareContent(this.withoutFiles(content)).content } : {}),
      updatedAt: now,
    };
    if (had) await col.updateOne({ _id: id }, { $set: set });
    else
      await col.insertOne({
        _id: id,
        ownerId: ctx.userId,
        ...req,
        content: set.content!,
        createdAt: now,
        updatedAt: now,
      });
    const doc = (await col.findOne({ _id: id }))!;
    this.templatesChanged(ctx, [had?.audience, doc.audience].includes('workspace'));
    return this.templateView(ctx, doc, new Map());
  }

  /** A note's own files belong to that note, so a template made from it leaves them out. */
  private withoutFiles<T extends KhNode>(n: T): T {
    if (!n.content) return n;
    return {
      ...n,
      content: n.content
        .filter((c) => c.type !== 'fileAttachment' && !(c.type === 'image' && c.attrs?.['fileId']))
        .map((c) => this.withoutFiles(c)),
    };
  }

  private templatesChanged(ctx: TenantContext, everyone: boolean) {
    const event = { scope: 'templates' as const, by: ctx.userId };
    if (everyone) this.realtime.toTenant(ctx.tenantId, 'knowledge:changed', event);
    else this.realtime.toUser(ctx.tenantId, ctx.userId, 'knowledge:changed', event);
  }

  async removeTemplate(ctx: TenantContext, id: string): Promise<void> {
    const col = this.db.for(ctx.tenantId).kh_templates;
    const had = await col.findOne({ _id: id, ownerId: ctx.userId });
    if (!had) throw notFound('Template');
    await col.deleteMany({ _id: id, ownerId: ctx.userId });
    this.templatesChanged(ctx, had.audience === 'workspace');
  }

  async markTemplate(ctx: TenantContext, id: string, favorite: boolean): Promise<void> {
    await this.findTemplate(ctx, id);
    const col = this.db.for(ctx.tenantId).kh_template_prefs;
    await col.updateOne(
      { userId: ctx.userId },
      favorite
        ? { $addToSet: { favorites: id }, $setOnInsert: { recent: [] } }
        : { $pull: { favorites: id }, $setOnInsert: { recent: [] } },
      { upsert: true },
    );
    this.templatesChanged(ctx, false);
  }

  private async findTemplate(ctx: TenantContext, id: string) {
    const builtIn = khTemplate(id);
    if (builtIn) return { title: builtIn.name, content: builtIn.content(), blank: id === 'blank' };
    const t = ID.test(id)
      ? await this.db.for(ctx.tenantId).kh_templates.findOne({ _id: id })
      : null;
    if (
      !t ||
      (t.ownerId !== ctx.userId &&
        !(t.audience === 'workspace' && (await this.canShareTemplates(ctx))))
    )
      throw notFound('Template');
    return { title: t.name, content: t.content, blank: false };
  }

  /** A new note from a template, remembered under Recently used. */
  async useTemplate(ctx: TenantContext, id: string, body: unknown) {
    const { itemId, notebookId, sectionId } = (body ?? {}) as Record<string, unknown>;
    const from = await this.findTemplate(ctx, id);
    if (!from.blank) await this.entitlements.check(ctx, 'knowledge.templates');
    const newItem = typeof itemId === 'string' && ID.test(itemId) ? itemId : newId();
    const r = await this.kh.save(ctx, newItem, {
      kind: sectionId ? 'page' : 'note',
      ...(from.blank ? {} : { title: from.title }),
      content: from.content,
      ...(sectionId ? { notebookId, sectionId } : {}),
    });
    const prefs = this.db.for(ctx.tenantId).kh_template_prefs;
    const was = await prefs.findOne({ userId: ctx.userId });
    if (!from.blank)
      await prefs.updateOne(
        { userId: ctx.userId },
        {
          $set: { recent: [id, ...(was?.recent ?? []).filter((x) => x !== id)].slice(0, 12) },
          $setOnInsert: { favorites: [] },
        },
        { upsert: true },
      );
    return r.item;
  }

  // ── Who has it open ──

  private presenceKey(tenantId: string, itemId: string) {
    return `kh:open:${tenantId}:${itemId}`;
  }

  async presence(tenantId: string, itemId: string): Promise<KhPresenceEvent> {
    const rows = await this.redis.hgetall(this.presenceKey(tenantId, itemId));
    const now = Date.now();
    const people: (KhPresent & { at: number })[] = [];
    for (const [key, v] of Object.entries(rows)) {
      const p = JSON.parse(v) as Omit<KhPresent, 'key'> & { at: number };
      if (now - p.at > KH_PRESENCE_TTL_MS)
        await this.redis.hdel(this.presenceKey(tenantId, itemId), key);
      else people.push({ key, ...p });
    }
    return {
      itemId,
      people: people
        .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key))
        .map(({ at: _at, ...p }) => p),
    };
  }

  /** Checks access, then notes this device as open. Says whether others need to hear. */
  async opened(
    ctx: TenantContext,
    itemId: string,
    key: string,
    editing: boolean,
    me?: Person,
  ): Promise<{ me: Person; changed: boolean; event: KhPresenceEvent }> {
    const d = await this.kh.openLive(ctx, itemId);
    const who = me ??
      (await this.people(ctx.tenantId, [ctx.userId])).get(ctx.userId) ?? {
        name: 'Someone',
        avatarUrl: null,
      };
    const k = this.presenceKey(ctx.tenantId, itemId);
    const was = await this.redis.hget(k, key);
    const mayEdit = editing && ['owner', 'editor'].includes(d.access.role) && !d.locked;
    await this.redis
      .multi()
      .hset(
        k,
        key,
        JSON.stringify({ userId: ctx.userId, ...who, editing: mayEdit, at: Date.now() }),
      )
      .pexpire(k, KH_PRESENCE_TTL_MS * 2)
      .exec();
    return {
      me: who,
      changed: !was || (JSON.parse(was) as { editing: boolean }).editing !== mayEdit,
      event: await this.presence(ctx.tenantId, itemId),
    };
  }

  async closed(tenantId: string, itemId: string, key: string): Promise<KhPresenceEvent> {
    await this.redis.hdel(this.presenceKey(tenantId, itemId), key);
    return this.presence(tenantId, itemId);
  }
}
