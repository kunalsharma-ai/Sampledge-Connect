import { Injectable } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import type { z } from 'zod';
import {
  AddMembersRequestSchema,
  CreateConversationRequestSchema,
  SetNotifyLevelRequestSchema,
  SetPostingPolicyRequestSchema,
  SetForwardingRequestSchema,
  SetConversationBackgroundRequestSchema,
  type ChatBackgroundAdjust,
  SetMyArchiveRequestSchema,
  SetMyFavouritesRequestSchema,
  SetMyPinsRequestSchema,
  SetMyChatViewRequestSchema,
  MAX_CHAT_SECTIONS,
  MAX_PINNED_CHATS,
  UpdateConversationRequestSchema,
  partnerAppName,
  PERSONAL_SPACE_NAME,
  isValidChannelName,
  conversationCan,
  groupAllows,
  hiddenInApp,
  isGroupAdmin,
  tenantCan,
  type GroupAction,
  type Conversation,
  type ConversationAccess,
  type ConversationPermission,
  type ConversationRole,
  type PartnerProduct,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { ConversationDoc, ConversationMemberDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher, appsHiding } from '../realtime/realtime.publisher.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SafetyService } from '../safety/safety.service.js';
import { NetworkRules } from '../network/network-rules.js';
import { AppLinksService } from './app-links.service.js';

export interface LoadedConversation {
  conversation: ConversationDoc;
  membership: ConversationMemberDoc | null;
  access: ConversationAccess;
}

@Injectable()
export class ConversationsService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly networkRules: NetworkRules,
    private readonly notifications: NotificationsService,
    private readonly safety: SafetyService,
    private readonly appLinks: AppLinksService,
  ) {}

  /** Tell people they were added to a group or channel (never blocks the change itself). */
  private tellAdded(ctx: TenantContext, c: ConversationDoc, userIds: string[]) {
    if (!userIds.length || c.kind === 'dm' || c.kind === 'personal') return;
    void (async () => {
      const me = await this.db
        .for(ctx.tenantId)
        .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
      await this.notifications.notifyGroupAdded(ctx.tenantId, c, userIds, {
        userId: ctx.userId,
        displayName: me?.displayName ?? 'Someone',
      });
    })().catch(() => undefined);
  }

  /**
   * Loads a conversation and checks `permission`. Returns NOT_FOUND (not FORBIDDEN)
   * when the caller cannot even read it, so private conversation ids do not leak.
   */
  async authorize(
    ctx: TenantContext,
    conversationId: string,
    permission: ConversationPermission,
  ): Promise<LoadedConversation> {
    const t = this.db.for(ctx.tenantId);
    const [conversation, membership] = await Promise.all([
      t.conversations.findOne({ _id: conversationId }),
      t.conversation_members.findOne({ conversationId, userId: ctx.userId }),
    ]);
    // Deleted for everyone (docs/delete-controls.md): gone until restored.
    if (!conversation || conversation.deletedAt) throw notFound('Conversation');
    // Opened inside a Samp app: another app's chats, and SampConnect-only ones, don't exist there.
    if (await this.hiddenHere(ctx, conversation)) throw notFound('Conversation');
    const access: ConversationAccess = {
      conversationRole: membership?.role ?? null,
      tenantRole: ctx.role,
      archived: !!conversation.archivedAt,
      isPublicChannel: conversation.kind === 'channel_public',
    };
    if (!conversationCan(access, 'conversation.read')) throw notFound('Conversation');
    if (!conversationCan(access, permission)) throw forbidden();
    if (
      permission === 'message.send' &&
      conversation.postingPolicy === 'moderators' &&
      access.conversationRole !== 'owner' &&
      access.conversationRole !== 'moderator' &&
      ctx.role !== 'owner' &&
      ctx.role !== 'admin'
    ) {
      throw forbidden(
        conversation.kind === 'group'
          ? 'Only group admins can send messages in this group'
          : 'Only moderators can post in this announcement channel',
      );
    }
    if (permission === 'message.send' && membership?.readOnly)
      throw forbidden('Guests can read this project but not post in it');
    if (
      permission === 'message.send' &&
      (conversation.kind === 'channel_public' || conversation.kind === 'channel_private') &&
      !isGroupAdmin(membership?.role) &&
      ctx.role !== 'owner' &&
      ctx.role !== 'admin'
    ) {
      // Suspended from the channel (docs/community-hub.md → Moderation): its chat too.
      const suspended = await t.hub_limits.findOne({
        userId: ctx.userId,
        channelId: { $in: ['', conversationId] },
        limit: 'all',
        $or: [{ until: null }, { until: { $gt: new Date() } }],
      });
      if (suspended) throw forbidden('A moderator suspended you from this channel');
    }
    if (permission === 'message.send' && conversation.app)
      await this.assertStillInApp(ctx, conversation, conversation.app);
    if (permission === 'message.send')
      await this.networkRules.assertCanSend(ctx, conversation, () =>
        this.memberIds(ctx.tenantId, conversationId),
      );
    return { conversation, membership, access };
  }

  /** Whether a session opened inside a Samp app leaves this chat out (docs/app-chats.md). */
  async hiddenHere(
    ctx: Pick<TenantContext, 'tenantId' | 'viaApp'>,
    c: Pick<ConversationDoc, '_id' | 'kind' | 'app' | 'dmKey'>,
  ): Promise<boolean> {
    if (!ctx.viaApp || c.kind !== 'dm') return false;
    const sharedApps = c.app
      ? []
      : await this.appLinks.shared(ctx.tenantId, (c.dmKey ?? '').split(':').slice(0, 2));
    return hiddenInApp(ctx.viaApp, { kind: c.kind, app: c.app, sharedApps });
  }

  /**
   * The apps of a direct chat for the person reading it. In SampConnect itself: every app the other person can be
   * written to in, and this chat's own app while they can be answered there. Inside an app: the apps both use, and the same.
   */
  private async appsFor(ctx: TenantContext, c: ConversationDoc, ids: string[]) {
    const other = ids.find((id) => id !== ctx.userId);
    if (ids.length !== 2 || !other) return [];
    const apps = ctx.viaApp
      ? await this.appLinks.shared(ctx.tenantId, ids)
      : await this.appLinks.reachable(ctx.tenantId, ctx.userId, other);
    if (c.app && !apps.includes(c.app)) {
      // They wrote to you in an app that only you use: you can answer there.
      if (await this.appLinks.answerable(ctx.tenantId, ctx.userId, other, c.app)) apps.push(c.app);
    }
    return apps;
  }

  /** A message for an app goes to someone who is in it now, or answers someone who wrote there from SampConnect. */
  private async assertStillInApp(ctx: TenantContext, c: ConversationDoc, app: PartnerProduct) {
    const [a, b] = (c.dmKey ?? '').split(':');
    if (a && b) {
      const other = a === ctx.userId ? b : a;
      const used = await this.appLinks.usedNow(ctx.tenantId, ctx.userId, other);
      if (used.open.includes(app) || used.answer.includes(app)) return;
    }
    const name = partnerAppName(app);
    throw forbidden(
      `This person no longer uses ${name}, so this ${name} chat is read-only. Use another app or SampConnect to write.`,
    );
  }

  /**
   * Whether the caller may reach this person directly (a call they are added to, a DM): an
   * active user of the tenant and, in the personal network, nobody blocked either way.
   */
  async assertCanReach(ctx: TenantContext, otherId: string): Promise<void> {
    const found = await this.db
      .for(ctx.tenantId)
      .users.countDocuments({ _id: otherId, status: 'active' });
    if (!found) throw new AppError('VALIDATION_FAILED', 'That person is not available');
    await this.networkRules.assertCanDm(ctx, otherId);
  }

  /** Before files go into a direct chat (My Safety & Privacy of the other person). */
  async assertCanSendFiles(ctx: TenantContext, c: ConversationDoc, sizes: number[]): Promise<void> {
    if (c.kind !== 'dm') return;
    const other = (await this.memberIds(ctx.tenantId, c._id)).find((id) => id !== ctx.userId);
    if (!other) return;
    await this.networkRules.contacts.assertCanSendFiles(ctx.tenantId, ctx.userId, other);
    await this.networkRules.assertFilesFit(ctx, other, sizes);
  }

  /** The same size rule before a byte is uploaded. */
  async assertFileFits(ctx: TenantContext, c: ConversationDoc, size: number): Promise<void> {
    if (c.kind !== 'dm') return;
    const other = (await this.memberIds(ctx.tenantId, c._id)).find((id) => id !== ctx.userId);
    if (other) await this.networkRules.assertFilesFit(ctx, other, [size]);
  }

  /** An edit reaches the other person like a new message, so a block stops it too. */
  async assertCanEditTo(ctx: TenantContext, c: ConversationDoc): Promise<void> {
    await this.networkRules.assertCanSend(ctx, c, () => this.memberIds(ctx.tenantId, c._id));
  }

  /** A Network DM with a colleague belongs in the work chat (docs/unified-app.md). */
  assertNotColleagueDm(ctx: TenantContext, otherId: string): Promise<void> {
    return this.networkRules.assertNotColleagueDm(ctx, otherId);
  }

  async memberIds(tenantId: string, conversationId: string): Promise<string[]> {
    const rows = await this.db
      .for(tenantId)
      .conversation_members.find({ conversationId }, { projection: { userId: 1 } })
      .toArray();
    return rows.map((r) => r.userId);
  }

  /** The owner and moderators: the group's admins. */
  async adminIds(tenantId: string, conversationId: string): Promise<string[]> {
    const rows = await this.db
      .for(tenantId)
      .conversation_members.find(
        { conversationId, role: { $in: ['owner', 'moderator'] } },
        { projection: { userId: 1, role: 1 } },
      )
      .toArray();
    // The owner first, so adminIds[0] is the owner when there is one.
    return [
      ...rows.filter((r) => r.role === 'owner'),
      ...rows.filter((r) => r.role !== 'owner'),
    ].map((r) => r.userId);
  }

  settingsOf(c: ConversationDoc) {
    return {
      editInfo: c.groupSettings?.editInfo ?? 'admins',
      addMembers: c.groupSettings?.addMembers ?? 'admins',
      sendMessages: c.postingPolicy === 'moderators' ? 'admins' : 'everyone',
    } as const;
  }

  /**
   * Groups follow their own permissions ("Edit group info", "Add members"): admins always, and
   * everyone when the admins allow it. Channels keep the role rule (`fallback`).
   */
  async authorizeGroupAction(
    ctx: TenantContext,
    conversationId: string,
    action: GroupAction,
    fallback: ConversationPermission,
  ): Promise<LoadedConversation> {
    const loaded = await this.authorize(ctx, conversationId, 'conversation.read');
    if (loaded.conversation.kind !== 'group') return this.authorize(ctx, conversationId, fallback);
    if (loaded.access.archived) throw forbidden('This group is archived');
    if (!groupAllows(this.settingsOf(loaded.conversation), loaded.membership?.role, action))
      throw forbidden(
        action === 'addMembers'
          ? 'Only group admins can add people to this group'
          : 'Only group admins can change this group’s info',
      );
    return loaded;
  }

  async toDto(
    ctx: TenantContext,
    c: ConversationDoc,
    memberIds?: string[],
    me?:
      | (Pick<
          ConversationMemberDoc,
          | 'role'
          | 'notifyLevel'
          | 'readOnly'
          | 'archivedAt'
          | 'favouriteAt'
          | 'pinnedAt'
          | 'clearedThrough'
          | 'deletedAt'
        > &
          Partial<
            Pick<
              ConversationMemberDoc,
              'markedUnreadAt' | 'unreadFrom' | 'hiddenAt' | 'nickname' | 'section'
            >
          >)
      | null,
    adminIdsIn?: string[],
  ): Promise<Conversation> {
    const ids = memberIds ?? (await this.memberIds(ctx.tenantId, c._id));
    const grouped = c.kind !== 'dm' && c.kind !== 'personal';
    const sharedApps = c.kind === 'dm' ? await this.appsFor(ctx, c, ids) : [];
    const adminIds = grouped ? (adminIdsIn ?? (await this.adminIds(ctx.tenantId, c._id))) : [];
    const mine =
      me === undefined
        ? await this.db
            .for(ctx.tenantId)
            .conversation_members.findOne({ conversationId: c._id, userId: ctx.userId })
        : me;
    return {
      conversationId: c._id,
      tenantId: c.tenantId,
      workspaceId: c.workspaceId,
      kind: c.kind,
      name: c.name,
      topic: c.topic,
      memberIds: ids,
      createdBy: c.createdBy,
      createdAt: c.createdAt.toISOString(),
      archivedAt: c.archivedAt?.toISOString() ?? null,
      lastChangeSequence: c.lastChangeSequence,
      lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
      myRole: mine?.role ?? null,
      myNotifyLevel: mine?.notifyLevel ?? 'all',
      myArchivedAt: mine?.archivedAt?.toISOString() ?? null,
      myFavouriteAt: mine?.favouriteAt?.toISOString() ?? null,
      myPinnedAt: mine?.pinnedAt?.toISOString() ?? null,
      ...(mine?.markedUnreadAt ? { myMarkedUnreadAt: mine.markedUnreadAt.toISOString() } : {}),
      ...(mine?.unreadFrom ? { myUnreadFrom: mine.unreadFrom } : {}),
      ...(mine?.hiddenAt ? { myHiddenAt: mine.hiddenAt.toISOString() } : {}),
      ...(mine?.nickname ? { myNickname: mine.nickname } : {}),
      ...(mine?.section ? { mySection: mine.section } : {}),
      ...(mine?.clearedThrough ? { myClearedThrough: mine.clearedThrough } : {}),
      ...(mine?.deletedAt ? { myDeletedAt: mine.deletedAt.toISOString() } : {}),
      ...(c.disappearingSeconds ? { disappearingSeconds: c.disappearingSeconds } : {}),
      ...(c.gameId ? { gameId: c.gameId } : {}),
      ...(c.gameRoomId ? { gameRoomId: c.gameRoomId, gameTeam: c.gameTeam ?? null } : {}),
      ...(c.app ? { app: c.app } : {}),
      ...(sharedApps.length || c.app ? { sharedApps } : {}),
      ...(c.socialOf ? { socialOf: { conversationId: c.socialOf.conversationId } } : {}),
      ...(c.postingPolicy ? { postingPolicy: c.postingPolicy } : {}),
      ...(c.allowForwarding === false ? { allowForwarding: false } : {}),
      ...(mine?.readOnly ? { myReadOnly: true } : {}),
      ...(c.sharedTheme
        ? {
            sharedTheme: {
              name: c.sharedTheme.name,
              background: c.sharedTheme.background as never,
              bubbles: c.sharedTheme.bubbles as never,
              setBy: c.sharedTheme.setBy,
              updatedAt: c.sharedTheme.updatedAt.toISOString(),
            },
          }
        : {}),
      // Who runs a group is for those who run it (docs/role-privacy.md).
      ...(grouped && isGroupAdmin(mine?.role) ? { adminIds, ownerId: adminIds[0] ?? null } : {}),
      ...(grouped && c.icon
        ? {
            icon:
              c.icon.kind === 'image'
                ? { kind: 'image' as const, url: `/v1/avatars/${c.tenantId}/${c.icon.key}` }
                : { kind: 'emoji' as const, emoji: c.icon.emoji, color: c.icon.color as never },
          }
        : {}),
      ...(c.kind === 'group'
        ? {
            groupSettings: {
              editInfo: c.groupSettings?.editInfo ?? 'admins',
              addMembers: c.groupSettings?.addMembers ?? 'admins',
              sendMessages: c.postingPolicy === 'moderators' ? 'admins' : 'everyone',
            },
          }
        : {}),
      ...(c.kind === 'group' &&
      c.invite &&
      groupAllows(this.settingsOf(c), mine?.role ?? null, 'addMembers')
        ? {
            invite: {
              code: c.invite.code,
              createdBy: c.invite.createdBy,
              createdAt: c.invite.createdAt.toISOString(),
            },
          }
        : {}),
      ...(c.background
        ? {
            background: {
              attachmentId: c.background.attachmentId,
              adjust: c.background.adjust as ChatBackgroundAdjust,
              setBy: c.background.setBy,
              updatedAt: c.background.updatedAt.toISOString(),
            },
          }
        : {}),
    };
  }

  /** Conversations the caller is a member of, plus every public channel (readable without joining). */
  async listReadable(ctx: TenantContext): Promise<Conversation[]> {
    const t = this.db.for(ctx.tenantId);
    // Everyone has a Personal Space; it is made the first time their list is read.
    await this.ensurePersonalSpace(ctx);
    const mine = await t.conversation_members.find({ userId: ctx.userId }).toArray();
    const myRole = new Map(mine.map((m) => [m.conversationId, m]));
    const filter =
      ctx.role === 'guest'
        ? { _id: { $in: [...myRole.keys()] } }
        : {
            $or: [
              { _id: { $in: [...myRole.keys()] } },
              { kind: 'channel_public' as const, workspaceId: ctx.workspaceId, deletedAt: null },
            ],
          };
    const convs = await t.conversations
      .find(filter, { sort: { lastMessageAt: -1 }, limit: 1000 })
      .toArray();
    const allMembers = await t.conversation_members
      .find(
        { conversationId: { $in: convs.map((c) => c._id) } },
        { projection: { conversationId: 1, userId: 1, role: 1 } },
      )
      .toArray();
    const byConv = new Map<string, string[]>();
    const admins = new Map<string, string[]>();
    for (const m of allMembers) {
      // Pushed, not copied: a copy per member is slow in groups of hundreds.
      const people = byConv.get(m.conversationId);
      if (people) people.push(m.userId);
      else byConv.set(m.conversationId, [m.userId]);
      if (isGroupAdmin(m.role)) {
        const list = admins.get(m.conversationId) ?? [];
        admins.set(
          m.conversationId,
          m.role === 'owner' ? [m.userId, ...list] : [...list, m.userId],
        );
      }
    }
    const list = await Promise.all(
      convs.map((c) =>
        this.toDto(
          ctx,
          c,
          byConv.get(c._id) ?? [],
          myRole.get(c._id) ?? null,
          admins.get(c._id) ?? [],
        ),
      ),
    );
    const via = ctx.viaApp;
    return via ? list.filter((c) => !hiddenInApp(via, c)) : list;
  }

  async create(ctx: TenantContext, input: unknown): Promise<Conversation> {
    return this.createParsed(ctx, parse(CreateConversationRequestSchema, input));
  }

  /** The private channel of a new project. The project tells its people itself. */
  async createProjectChannel(ctx: TenantContext, input: unknown): Promise<Conversation> {
    return this.createParsed(ctx, parse(CreateConversationRequestSchema, input), { quiet: true });
  }

  /**
   * The chat a new meeting lives in: a DM for one other person, otherwise a group named after
   * the meeting. A meeting with only external guests gets a group with just the organizer.
   */
  async createMeetingChat(
    ctx: TenantContext,
    name: string,
    memberIds: string[],
  ): Promise<Conversation> {
    if (memberIds.length === 1) return this.create(ctx, { kind: 'dm', memberIds });
    // The invitation to the meeting tells people; "added you to a group" would say it twice.
    return this.createParsed(
      ctx,
      { kind: 'group', name: name.slice(0, 80), memberIds },
      { quiet: true },
    );
  }

  private async createParsed(
    ctx: TenantContext,
    req: z.infer<typeof CreateConversationRequestSchema>,
    opts: { quiet?: boolean } = {},
  ): Promise<Conversation> {
    if (req.kind !== 'dm')
      await this.safety.check(ctx, { surface: 'group_info', texts: [req.name, req.topic] });
    const t = this.db.for(ctx.tenantId);
    const now = new Date();

    const permission =
      req.kind === 'dm'
        ? 'conversation.dm.create'
        : req.kind === 'group'
          ? 'conversation.group.create'
          : req.kind === 'channel_public'
            ? 'channel.public.create'
            : 'channel.private.create';
    if (!tenantCan(ctx, permission)) throw forbidden();

    const others = [...new Set(req.memberIds)].filter((id) => id !== ctx.userId);
    if (others.length) {
      // Every member must be an active user of the caller's tenant.
      const found = await t.users.countDocuments({ _id: { $in: others }, status: 'active' });
      if (found !== others.length)
        throw new AppError('VALIDATION_FAILED', 'One or more members do not exist');
    }

    if (req.kind === 'dm') {
      if (others.length !== 1)
        throw new AppError('VALIDATION_FAILED', 'A direct message needs exactly one other person');
      await this.networkRules.assertCanDm(ctx, others[0]!);
      const pair = [ctx.userId, others[0]!].sort().join(':');
      const app = await this.appFor(ctx, others[0]!, pair, req.app);
      const dmKey = app ? `${pair}:${app}` : pair;
      const existing = await t.conversations.findOne({ dmKey });
      if (existing) return this.toDto(ctx, existing);
      try {
        const c = await t.conversations.insertOne({
          workspaceId: ctx.workspaceId,
          kind: 'dm',
          name: null,
          topic: null,
          dmKey,
          ...(app ? { app } : {}),
          createdBy: ctx.userId,
          createdAt: now,
          archivedAt: null,
          lastChangeSequence: 0,
          lastMessageAt: null,
        });
        await t.conversation_members.insertMany(
          [ctx.userId, others[0]!].map((userId) => ({
            conversationId: c._id,
            userId,
            role: 'owner' as const,
            joinedAt: now,
          })),
        );
        return this.announce(ctx, c, [ctx.userId, others[0]!]);
      } catch (e) {
        if (e instanceof MongoServerError && e.code === 11000) {
          const raced = await t.conversations.findOne({ dmKey });
          if (raced) return this.toDto(ctx, raced);
        }
        throw e;
      }
    }

    if (req.kind === 'group' && !opts.quiet)
      await this.networkRules.contacts.assertCanAdd(ctx.tenantId, ctx.userId, others);
    const name = 'name' in req && req.name ? req.name : null;
    if (req.kind === 'channel_public' || req.kind === 'channel_private') {
      const clash = await t.conversations.findOne({
        workspaceId: ctx.workspaceId,
        kind: { $in: ['channel_public', 'channel_private'] },
        name,
        deletedAt: null,
      });
      if (clash) throw new AppError('CONFLICT', 'A channel with that name already exists');
    }
    const c = await t.conversations.insertOne({
      workspaceId: ctx.workspaceId,
      kind: req.kind,
      name,
      topic: 'topic' in req ? req.topic || null : null,
      createdBy: ctx.userId,
      createdAt: now,
      archivedAt: null,
      lastChangeSequence: 0,
      lastMessageAt: null,
    });
    const members = [ctx.userId, ...others];
    await t.conversation_members.insertMany(
      members.map((userId) => ({
        conversationId: c._id,
        userId,
        role: userId === ctx.userId ? ('owner' as const) : ('member' as const),
        joinedAt: now,
      })),
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.created',
      target: { type: 'conversation', id: c._id },
      metadata: { kind: c.kind },
    });
    if (!opts.quiet) this.tellAdded(ctx, c, others);
    return this.announce(ctx, c, members);
  }

  /**
   * Which of the chats between two people to open (docs/app-chats.md). An app was picked: the other person must
   * be in it. Inside an app: its own chat. Nothing picked: the chat they used last, else the SampConnect-only one.
   */
  private async appFor(
    ctx: TenantContext,
    otherId: string,
    pair: string,
    picked: PartnerProduct | null | undefined,
  ): Promise<PartnerProduct | null> {
    const via = ctx.viaApp;
    if (picked === null && !via) return null;
    const { mine, theirs, open } = await this.appLinks.usedNow(ctx.tenantId, ctx.userId, otherId);
    const shared = mine.filter((a) => theirs.includes(a));
    const refuse = (app: PartnerProduct) =>
      forbidden(
        `This person isn't in ${partnerAppName(app)}, so a message can't reach them there. Message them in SampConnect.`,
      );
    if (via) {
      if (picked && picked !== via) throw refuse(picked);
      if (shared.includes(via)) return via;
      // Colleagues who share no app at all keep their one chat, which shows in every app.
      if (shared.length || picked) throw refuse(via);
      return null;
    }
    const t = this.db.for(ctx.tenantId);
    if (picked) {
      if (open.includes(picked)) return picked;
      // Someone left the app: the chat they had there still opens to read.
      if (await t.conversations.findOne({ dmKey: `${pair}:${picked}` })) return picked;
      throw refuse(picked);
    }
    const apps = [...new Set([...mine, ...theirs])];
    if (!apps.length) return null;
    const [last] = await t.conversations
      .find(
        { dmKey: { $in: [pair, ...apps.map((a) => `${pair}:${a}`)] } },
        { sort: { lastMessageAt: -1, createdAt: -1 }, limit: 1, projection: { app: 1 } },
      )
      .toArray();
    return last?.app ?? null;
  }

  /**
   * The Social side of a work group (SocialSideService checked who may be in it). Lives in the
   * network tenant; one per work group, so two people starting it at once end up in the same one.
   */
  async createSocialGroup(
    ctx: TenantContext,
    opts: {
      name: string | null;
      icon: ConversationDoc['icon'];
      socialOf: { tenantId: string; conversationId: string };
      memberIds: string[];
    },
  ): Promise<Conversation> {
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    let c: ConversationDoc;
    try {
      c = await t.conversations.insertOne({
        workspaceId: ctx.workspaceId,
        kind: 'group',
        name: opts.name,
        topic: null,
        createdBy: ctx.userId,
        createdAt: now,
        archivedAt: null,
        lastChangeSequence: 0,
        lastMessageAt: null,
        socialOf: opts.socialOf,
        ...(opts.icon ? { icon: opts.icon } : {}),
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      const raced = await t.conversations.findOne({
        'socialOf.conversationId': opts.socialOf.conversationId,
        deletedAt: null,
      });
      if (!raced) throw e;
      return this.joinSocialGroup(ctx, raced);
    }
    const others = opts.memberIds.filter((id) => id !== ctx.userId);
    const members = [ctx.userId, ...others];
    // Upserts: someone starting it at the same moment may have joined already.
    for (const userId of members)
      await t.conversation_members.updateOne(
        { conversationId: c._id, userId },
        {
          $set: { role: userId === ctx.userId ? 'owner' : 'member' },
          $setOnInsert: { conversationId: c._id, userId, joinedAt: now } as never,
        },
        { upsert: true },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.created',
      target: { type: 'conversation', id: c._id },
      metadata: { kind: 'group', social: true },
    });
    this.tellAdded(ctx, c, others);
    return this.announce(ctx, c, members);
  }

  /** Joins the caller to a Social group they are allowed in (SocialSideService checked). */
  async joinSocialGroup(ctx: TenantContext, c: ConversationDoc): Promise<Conversation> {
    const t = this.db.for(ctx.tenantId);
    await t.conversation_members.updateOne(
      { conversationId: c._id, userId: ctx.userId },
      {
        $setOnInsert: {
          conversationId: c._id,
          userId: ctx.userId,
          role: 'member',
          joinedAt: new Date(),
        } as never,
      },
      { upsert: true },
    );
    return this.announce(ctx, c, await this.memberIds(ctx.tenantId, c._id));
  }

  /** Joins members' sockets to the conversation and sends each of them the conversation. */
  async announce(ctx: TenantContext, c: ConversationDoc, members: string[]) {
    const hiddenVias = appsHiding({
      kind: c.kind,
      app: c.app,
      sharedApps: c.kind === 'dm' ? await this.appLinks.shared(ctx.tenantId, members) : [],
    });
    const adminIds =
      c.kind === 'dm' || c.kind === 'personal' ? [] : await this.adminIds(ctx.tenantId, c._id);
    for (const userId of members) {
      this.realtime.joinConversation(ctx.tenantId, userId, c._id, hiddenVias);
      const membership = await this.db
        .for(ctx.tenantId)
        .conversation_members.findOne({ conversationId: c._id, userId });
      this.realtime.toUser(
        ctx.tenantId,
        userId,
        'conversation:upsert',
        await this.toDto({ ...ctx, userId }, c, members, membership, adminIds),
      );
    }
    return this.toDto(ctx, c, members, undefined, adminIds);
  }

  /** The caller's notification level. Members only; synced to the caller's other devices. */
  async setNotifyLevel(
    ctx: TenantContext,
    conversationId: string,
    body: unknown,
  ): Promise<Conversation> {
    const { level } = parse(SetNotifyLevelRequestSchema, body);
    const { conversation, membership } = await this.authorize(
      ctx,
      conversationId,
      'conversation.read',
    );
    if (!membership) throw forbidden('Join this conversation to change notifications');
    await this.db
      .for(ctx.tenantId)
      .conversation_members.updateOne(
        { conversationId, userId: ctx.userId },
        { $set: { notifyLevel: level } },
      );
    const dto = await this.toDto(ctx, conversation, undefined, {
      ...membership,
      notifyLevel: level,
    });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'conversation:upsert', dto);
    return dto;
  }

  async get(ctx: TenantContext, conversationId: string): Promise<Conversation> {
    const { conversation, membership } = await this.authorize(
      ctx,
      conversationId,
      'conversation.read',
    );
    return this.toDto(ctx, conversation, undefined, membership ?? null);
  }

  /** Join a public channel. */
  /**
   * A game's own chat room (docs/games-hub.md → Game chat): one public channel per game in the
   * workspace, made the first time someone opens it, and you join it by opening it. Only the
   * person joining is told (no fan-out to every member), so big rooms stay cheap.
   */
  async gameChat(
    ctx: TenantContext,
    game: { id: string; title: string; emoji: string },
  ): Promise<Conversation> {
    const t = this.db.for(ctx.tenantId);
    let c = await t.conversations.findOne({ gameId: game.id });
    if (!c) {
      const now = new Date();
      try {
        c = await t.conversations.insertOne({
          workspaceId: ctx.workspaceId,
          kind: 'channel_public',
          name: `${game.emoji} ${game.title} players`.slice(0, 80),
          topic: `Chat about ${game.title}: tips, scores and rematches. Be kind and fair.`,
          gameId: game.id,
          createdBy: ctx.userId,
          createdAt: now,
          archivedAt: null,
          lastChangeSequence: 0,
          lastMessageAt: null,
        });
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        c = await t.conversations.findOne({ gameId: game.id });
      }
      if (!c) throw notFound();
    }
    const had = await t.conversation_members.findOne({ conversationId: c._id, userId: ctx.userId });
    if (had) return this.toDto(ctx, c, undefined, had);
    await t.conversation_members.updateOne(
      { conversationId: c._id, userId: ctx.userId },
      {
        $setOnInsert: {
          conversationId: c._id,
          userId: ctx.userId,
          role: 'member',
          joinedAt: new Date(),
        } as never,
      },
      { upsert: true },
    );
    const membership = await t.conversation_members.findOne({
      conversationId: c._id,
      userId: ctx.userId,
    });
    this.realtime.joinConversation(ctx.tenantId, ctx.userId, c._id);
    const dto = await this.toDto(ctx, c, undefined, membership);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'conversation:upsert', dto);
    return dto;
  }

  /**
   * The chat inside a multiplayer room (docs/games-hub.md → Chat inside a game): a private chat
   * per room, and per team in team games, whose members always match the room's players. Made
   * on first open; `create: false` only brings an existing one in line (after joins and leaves)
   * so rooms nobody chats in cost nothing. New members get mention-only notifications: the game
   * screen shows its own unread count, and @mentions still reach them.
   */
  async gameRoomChat(
    ctx: TenantContext,
    room: { roomId: string; team: number | null; name: string; memberIds: string[] },
    create = true,
  ): Promise<string | null> {
    const t = this.db.for(ctx.tenantId);
    const key = { gameRoomId: room.roomId, gameTeam: room.team };
    let c = await t.conversations.findOne(key);
    if (!c && !create) return null;
    if (!c) {
      const now = new Date();
      try {
        c = await t.conversations.insertOne({
          workspaceId: ctx.workspaceId,
          kind: 'channel_private',
          name: room.name.slice(0, 80),
          topic: null,
          ...key,
          allowForwarding: false,
          createdBy: ctx.userId,
          createdAt: now,
          archivedAt: null,
          lastChangeSequence: 0,
          lastMessageAt: null,
        });
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        c = await t.conversations.findOne(key);
      }
      if (!c) throw notFound();
    }
    const want = new Set(room.memberIds);
    const have = new Set(await this.memberIds(ctx.tenantId, c._id));
    const add = [...want].filter((u) => !have.has(u));
    const drop = [...have].filter((u) => !want.has(u));
    const now = new Date();
    for (const userId of add)
      await t.conversation_members.updateOne(
        { conversationId: c._id, userId },
        {
          $setOnInsert: {
            conversationId: c._id,
            userId,
            role: 'member',
            notifyLevel: 'mentions',
            joinedAt: now,
          } as never,
        },
        { upsert: true },
      );
    if (drop.length) {
      await t.conversation_members.deleteMany({ conversationId: c._id, userId: { $in: drop } });
      for (const userId of drop) {
        this.realtime.leaveConversation(ctx.tenantId, userId, c._id);
        this.realtime.toUser(ctx.tenantId, userId, 'conversation:revoked', {
          conversationId: c._id,
        });
      }
    }
    // Only the people who are new are told about the chat (the others already have it).
    if (add.length) {
      const members = [...want];
      for (const userId of add) {
        this.realtime.joinConversation(ctx.tenantId, userId, c._id);
        const mine = await t.conversation_members.findOne({ conversationId: c._id, userId });
        this.realtime.toUser(
          ctx.tenantId,
          userId,
          'conversation:upsert',
          await this.toDto({ ...ctx, userId }, c, members, mine, []),
        );
      }
    }
    return c._id;
  }

  async join(ctx: TenantContext, conversationId: string): Promise<Conversation> {
    const { conversation, membership } = await this.authorize(
      ctx,
      conversationId,
      'conversation.read',
    );
    if (membership) return this.toDto(ctx, conversation, undefined, membership);
    if (conversation.kind !== 'channel_public' || !tenantCan(ctx, 'channel.public.join'))
      throw forbidden();
    await this.db.for(ctx.tenantId).conversation_members.updateOne(
      { conversationId, userId: ctx.userId },
      {
        $setOnInsert: {
          conversationId,
          userId: ctx.userId,
          role: 'member',
          joinedAt: new Date(),
        } as never,
      },
      { upsert: true },
    );
    const members = await this.memberIds(ctx.tenantId, conversationId);
    return this.announce(ctx, conversation, members);
  }

  async addMembers(
    ctx: TenantContext,
    conversationId: string,
    input: unknown,
  ): Promise<Conversation> {
    return (await this.addMembersDetailed(ctx, conversationId, input)).conversation;
  }

  /** Adds people; also says who was new (people already in it are left as they are). */
  async addMembersDetailed(
    ctx: TenantContext,
    conversationId: string,
    input: unknown,
  ): Promise<{ conversation: Conversation; added: string[] }> {
    const { userIds } = parse(AddMembersRequestSchema, input);
    const { conversation } = await this.authorizeGroupAction(
      ctx,
      conversationId,
      'addMembers',
      'members.add',
    );
    if (conversation.kind === 'personal')
      throw new AppError('VALIDATION_FAILED', 'Your Personal Space is only for you');
    if (conversation.kind === 'dm')
      throw new AppError(
        'VALIDATION_FAILED',
        'Direct messages cannot gain members; start a group instead',
      );
    if (conversation.gameRoomId)
      throw new AppError('VALIDATION_FAILED', 'Invite people to the game; they join its chat');
    const t = this.db.for(ctx.tenantId);
    const unique = [...new Set(userIds)];
    await this.networkRules.assertCanAdd(ctx, conversation, unique);
    const found = await t.users.countDocuments({ _id: { $in: unique }, status: 'active' });
    if (found !== unique.length)
      throw new AppError('VALIDATION_FAILED', 'One or more members do not exist');
    const now = new Date();
    const added: string[] = [];
    for (const userId of unique) {
      const r = await t.conversation_members.updateOne(
        { conversationId, userId },
        { $setOnInsert: { conversationId, userId, role: 'member', joinedAt: now } as never },
        { upsert: true },
      );
      if (r.upsertedCount) added.push(userId);
    }
    this.tellAdded(ctx, conversation, added);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.members_added',
      target: { type: 'conversation', id: conversationId },
      metadata: { userIds: unique },
    });
    return {
      conversation: await this.announce(
        ctx,
        conversation,
        await this.memberIds(ctx.tenantId, conversationId),
      ),
      added,
    };
  }

  /**
   * Remove someone, or leave (userId = you). The group's owner can't be removed by others; when
   * the owner leaves, the longest-serving admin (else the longest-serving member) takes over.
   */
  async removeMember(
    ctx: TenantContext,
    conversationId: string,
    userId: string,
  ): Promise<{ conversation: ConversationDoc; newOwner: string | null }> {
    const self = userId === ctx.userId;
    const { conversation } = await this.authorize(
      ctx,
      conversationId,
      self ? 'conversation.read' : 'members.remove',
    );
    if (conversation.kind === 'dm')
      throw new AppError('VALIDATION_FAILED', 'You cannot leave a direct message');
    if (conversation.kind === 'personal')
      throw new AppError('VALIDATION_FAILED', 'You cannot leave your Personal Space');
    const t = this.db.for(ctx.tenantId);
    const target = await t.conversation_members.findOne({ conversationId, userId });
    if (!self && target?.role === 'owner')
      throw forbidden('The group’s owner can’t be removed. They can leave it themselves.');
    await t.conversation_members.deleteMany({ conversationId, userId });
    let newOwner: string | null = null;
    if (target?.role === 'owner') {
      const owners = await t.conversation_members.countDocuments({ conversationId, role: 'owner' });
      if (!owners) {
        const next =
          (await t.conversation_members.findOne(
            { conversationId, role: 'moderator' },
            { sort: { joinedAt: 1 } },
          )) ??
          (await t.conversation_members.findOne({ conversationId }, { sort: { joinedAt: 1 } }));
        if (next) {
          await t.conversation_members.updateOne(
            { conversationId, userId: next.userId },
            { $set: { role: 'owner' } },
          );
          newOwner = next.userId;
        }
      }
    }
    this.realtime.leaveConversation(ctx.tenantId, userId, conversationId);
    this.realtime.toUser(ctx.tenantId, userId, 'conversation:revoked', { conversationId });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.member_removed',
      target: { type: 'conversation', id: conversationId },
      metadata: { userId, ...(newOwner ? { newOwner } : {}) },
    });
    // Everyone left sees the new member list (and any new owner) at once.
    const members = await this.memberIds(ctx.tenantId, conversationId);
    if (members.length) await this.announce(ctx, conversation, members);
    return { conversation, newOwner };
  }

  async archive(
    ctx: TenantContext,
    conversationId: string,
    archived: boolean,
  ): Promise<Conversation> {
    const { conversation } = await this.authorize(
      ctx,
      conversationId,
      archived ? 'conversation.archive' : 'conversation.read',
    );
    if (conversation.kind === 'personal')
      throw new AppError('VALIDATION_FAILED', 'Your Personal Space can’t be archived');
    if (
      !archived &&
      !conversationCan(
        {
          ...(await this.authorize(ctx, conversationId, 'conversation.read')).access,
          archived: false,
        },
        'conversation.archive',
      )
    ) {
      throw forbidden();
    }
    const updated = await this.db
      .for(ctx.tenantId)
      .conversations.findOneAndUpdate(
        { _id: conversation._id },
        { $set: { archivedAt: archived ? new Date() : null } },
        { returnDocument: 'after' },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: archived ? 'conversation.archived' : 'conversation.unarchived',
      target: { type: 'conversation', id: conversationId },
    });
    const members = await this.memberIds(ctx.tenantId, conversationId);
    return this.announce(ctx, updated!, members);
  }

  /** Rename a group or channel, or change its description. Everyone sees it live. */
  async rename(ctx: TenantContext, conversationId: string, input: unknown): Promise<Conversation> {
    const req = parse(UpdateConversationRequestSchema, input);
    const { conversation } = await this.authorizeGroupAction(
      ctx,
      conversationId,
      'editInfo',
      'conversation.rename',
    );
    await this.safety.check(ctx, { surface: 'group_info', texts: [req.name, req.topic] });
    const channel =
      conversation.kind === 'channel_public' || conversation.kind === 'channel_private';
    if (!channel && conversation.kind !== 'group')
      throw new AppError('VALIDATION_FAILED', 'This conversation can’t be renamed');
    const set: { name?: string | null; topic?: string | null } = {};
    if (req.name !== undefined) {
      if (channel && !isValidChannelName(req.name))
        throw new AppError(
          'VALIDATION_FAILED',
          'Channel names use letters, numbers, spaces, - _ and .',
        );
      set.name = req.name || null;
    }
    if (req.topic !== undefined) set.topic = req.topic || null;
    const updated = await this.db
      .for(ctx.tenantId)
      .conversations.findOneAndUpdate(
        { _id: conversation._id },
        { $set: set },
        { returnDocument: 'after' },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.renamed',
      target: { type: 'conversation', id: conversationId },
      metadata: {
        ...(set.name !== undefined ? { from: conversation.name, to: set.name } : {}),
        ...(set.topic !== undefined ? { topicChanged: true } : {}),
      },
    });
    const members = await this.memberIds(ctx.tenantId, conversationId);
    return this.announce(ctx, updated!, members);
  }

  /** Turn a channel into an announcement channel (moderators post) or back. */
  async setPostingPolicy(
    ctx: TenantContext,
    conversationId: string,
    input: unknown,
  ): Promise<Conversation> {
    const { policy } = parse(SetPostingPolicyRequestSchema, input);
    const { conversation } = await this.authorize(ctx, conversationId, 'conversation.rename');
    if (
      conversation.kind !== 'channel_public' &&
      conversation.kind !== 'channel_private' &&
      conversation.kind !== 'group'
    )
      throw new AppError('VALIDATION_FAILED', 'Only groups and channels can be announcement-only');
    const updated = await this.db
      .for(ctx.tenantId)
      .conversations.findOneAndUpdate(
        { _id: conversation._id },
        { $set: { postingPolicy: policy } },
        { returnDocument: 'after' },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.posting_policy',
      target: { type: 'conversation', id: conversationId },
      metadata: { policy },
    });
    const members = await this.memberIds(ctx.tenantId, conversationId);
    return this.announce(ctx, updated!, members);
  }

  /** Private channels and groups: let members forward messages out, or not. */
  async setForwarding(
    ctx: TenantContext,
    conversationId: string,
    input: unknown,
  ): Promise<Conversation> {
    const { allowed } = parse(SetForwardingRequestSchema, input);
    const { conversation } = await this.authorize(ctx, conversationId, 'conversation.rename');
    if (conversation.kind !== 'channel_private' && conversation.kind !== 'group')
      throw new AppError(
        'VALIDATION_FAILED',
        'Forwarding can be turned off only in private channels and groups',
      );
    const updated = await this.db
      .for(ctx.tenantId)
      .conversations.findOneAndUpdate(
        { _id: conversation._id },
        { $set: { allowForwarding: allowed } },
        { returnDocument: 'after' },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.forwarding',
      target: { type: 'conversation', id: conversationId },
      metadata: { allowed },
    });
    const members = await this.memberIds(ctx.tenantId, conversationId);
    return this.announce(ctx, updated!, members);
  }

  /**
   * The chat picture everyone in the conversation sees. In one-to-one chats either person can
   * set it; in groups and channels, whoever may rename the conversation. `input` null removes it.
   */
  async setBackground(
    ctx: TenantContext,
    conversationId: string,
    input: unknown,
  ): Promise<Conversation> {
    const { conversation } = await this.authorize(ctx, conversationId, 'conversation.read');
    const mine = await this.db
      .for(ctx.tenantId)
      .conversation_members.findOne({ conversationId: conversation._id, userId: ctx.userId });
    if (!mine) throw forbidden('Only people in this chat can change its picture');
    if (conversation.kind !== 'dm')
      await this.authorizeGroupAction(ctx, conversationId, 'editInfo', 'conversation.rename');
    let background: ConversationDoc['background'] = null;
    if (input !== null) {
      const req = parse(SetConversationBackgroundRequestSchema, input);
      const a = await this.db
        .for(ctx.tenantId)
        .attachments.findOne({ _id: req.attachmentId, conversationId: conversation._id });
      if (!a || a.deletedAt || a.status !== 'ready' || !a.mimeType.startsWith('image/'))
        throw new AppError('VALIDATION_FAILED', 'Upload a picture to this chat first');
      background = {
        attachmentId: a._id,
        adjust: req.adjust,
        setBy: ctx.userId,
        updatedAt: new Date(),
      };
    }
    const updated = await this.db
      .for(ctx.tenantId)
      .conversations.findOneAndUpdate(
        { _id: conversation._id },
        { $set: { background } },
        { returnDocument: 'after' },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'conversation.background',
      target: { type: 'conversation', id: conversationId },
      metadata: { attachmentId: background?.attachmentId ?? null },
    });
    const members = await this.memberIds(ctx.tenantId, conversationId);
    return this.announce(ctx, updated!, members);
  }

  // ---------- My Personal Space (docs/chat-spaces.md) ----------

  private personalKey(userId: string) {
    return `self:${userId}`;
  }

  /**
   * The caller's Personal Space, made on first use. One per person per organization (the
   * unique dmKey "self:<userId>"), and its only member is its owner, so every membership check
   * (reading, sending, search, sync, files) keeps it private without special cases.
   */
  async ensurePersonalSpace(ctx: TenantContext): Promise<ConversationDoc> {
    const t = this.db.for(ctx.tenantId);
    const dmKey = this.personalKey(ctx.userId);
    const existing = await t.conversations.findOne({ dmKey });
    if (existing) return existing;
    const now = new Date();
    let c: ConversationDoc;
    try {
      c = await t.conversations.insertOne({
        workspaceId: ctx.workspaceId,
        kind: 'personal',
        name: PERSONAL_SPACE_NAME,
        topic: null,
        dmKey,
        createdBy: ctx.userId,
        createdAt: now,
        archivedAt: null,
        lastChangeSequence: 0,
        lastMessageAt: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const raced = await t.conversations.findOne({ dmKey });
        if (raced) return raced;
      }
      throw e;
    }
    await t.conversation_members.updateOne(
      { conversationId: c._id, userId: ctx.userId },
      {
        $setOnInsert: {
          conversationId: c._id,
          userId: ctx.userId,
          role: 'owner',
          joinedAt: now,
        } as never,
      },
      { upsert: true },
    );
    await this.announce(ctx, c, [ctx.userId]);
    return c;
  }

  async personalSpace(ctx: TenantContext): Promise<Conversation> {
    const c = await this.ensurePersonalSpace(ctx);
    return this.toDto(ctx, c, [ctx.userId]);
  }

  /** The caller's Personal Space id if it exists and `conversationId` is it. */
  async isOwnPersonalSpace(ctx: TenantContext, conversationId: string): Promise<boolean> {
    const c = await this.db
      .for(ctx.tenantId)
      .conversations.findOne({ _id: conversationId }, { projection: { dmKey: 1, kind: 1 } });
    return !!c && c.kind === 'personal' && c.dmKey === this.personalKey(ctx.userId);
  }

  // ---------- Archived Chats (docs/chat-spaces.md) ----------

  /**
   * Archive or restore conversations in the caller's own list. Private: only the caller's
   * membership row changes and only the caller's devices hear about it. Idempotent, so the
   * offline queue can send it again. Conversations you can't read are skipped silently (their
   * ids do not leak); your Personal Space always stays in the main list.
   */
  async setMyArchive(
    ctx: TenantContext,
    body: unknown,
  ): Promise<{ conversations: Conversation[] }> {
    const req = parse(SetMyArchiveRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const ids = [...new Set(req.conversationIds)];
    const [convs, mine] = await Promise.all([
      t.conversations.find({ _id: { $in: ids } }).toArray(),
      t.conversation_members.find({ conversationId: { $in: ids }, userId: ctx.userId }).toArray(),
    ]);
    const memberOf = new Map(mine.map((m) => [m.conversationId, m]));
    const out: Conversation[] = [];
    const now = new Date();
    for (const c of convs) {
      const m = memberOf.get(c._id);
      if (!m || c.kind === 'personal') continue;
      const changed = req.archived ? !m.archivedAt : !!m.archivedAt;
      const archivedAt = req.archived ? (m.archivedAt ?? now) : null;
      if (changed)
        await t.conversation_members.updateOne(
          { conversationId: c._id, userId: ctx.userId },
          { $set: { archivedAt } },
        );
      const dto = await this.toDto(ctx, c, undefined, { ...m, archivedAt });
      if (changed) this.realtime.toUser(ctx.tenantId, ctx.userId, 'conversation:upsert', dto);
      out.push(dto);
    }
    return { conversations: out };
  }

  /** Mark or unmark chats as favourites in the caller's own list. Private, idempotent. */
  async setMyFavourites(
    ctx: TenantContext,
    body: unknown,
  ): Promise<{ conversations: Conversation[] }> {
    const req = parse(SetMyFavouritesRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const ids = [...new Set(req.conversationIds)];
    const [convs, mine] = await Promise.all([
      t.conversations.find({ _id: { $in: ids } }).toArray(),
      t.conversation_members.find({ conversationId: { $in: ids }, userId: ctx.userId }).toArray(),
    ]);
    const memberOf = new Map(mine.map((m) => [m.conversationId, m]));
    const out: Conversation[] = [];
    const now = new Date();
    for (const c of convs) {
      const m = memberOf.get(c._id);
      if (!m) continue;
      const changed = req.favourite ? !m.favouriteAt : !!m.favouriteAt;
      const favouriteAt = req.favourite ? (m.favouriteAt ?? now) : null;
      if (changed)
        await t.conversation_members.updateOne(
          { conversationId: c._id, userId: ctx.userId },
          { $set: { favouriteAt } },
        );
      const dto = await this.toDto(ctx, c, undefined, { ...m, favouriteAt });
      if (changed) this.realtime.toUser(ctx.tenantId, ctx.userId, 'conversation:upsert', dto);
      out.push(dto);
    }
    return { conversations: out };
  }

  /**
   * Your private view of one chat (Teams): mark unread, hide until the next message, your own
   * name for it, your own section. Only you see it; every device of yours hears the upsert.
   */
  async setMyChatView(
    ctx: TenantContext,
    conversationId: string,
    body: unknown,
  ): Promise<Conversation> {
    const req = parse(SetMyChatViewRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const [c, m] = await Promise.all([
      t.conversations.findOne({ _id: conversationId }),
      t.conversation_members.findOne({ conversationId, userId: ctx.userId }),
    ]);
    if (!c || !m) throw notFound('Conversation');
    if (c.kind === 'personal' && (req.hidden || req.section))
      throw new AppError('VALIDATION_FAILED', 'Your Personal Space always stays in your list');
    const now = new Date();
    const set: Partial<ConversationMemberDoc> = {};
    // Read / unread is personal (docs/read-unread.md): it never touches message_receipts, so
    // nobody else sees a message "become unread". Mark as read clears both marks.
    if (req.markedUnread !== undefined) {
      set.markedUnreadAt = req.markedUnread ? now : null;
      if (!req.markedUnread && req.unreadFrom === undefined) set.unreadFrom = null;
    }
    if (req.unreadFrom !== undefined)
      set.unreadFrom = req.unreadFrom
        ? Math.min(req.unreadFrom, Math.max(1, c.lastChangeSequence))
        : null;
    if (req.hidden !== undefined) set.hiddenAt = req.hidden ? now : null;
    if (req.nickname !== undefined) set.nickname = req.nickname || null;
    if (req.section !== undefined) {
      const section = req.section || null;
      if (section) {
        const names = (await t.conversation_members.distinct('section', {
          userId: ctx.userId,
          section: { $type: 'string' },
        })) as string[];
        const has = names.some((n) => n.toLowerCase() === section.toLowerCase());
        if (!has && names.length >= MAX_CHAT_SECTIONS)
          throw new AppError(
            'VALIDATION_FAILED',
            `You can have up to ${MAX_CHAT_SECTIONS} sections. Remove one to add another.`,
          );
        // One spelling per section: reuse the existing one ("clients" joins "Clients").
        set.section = names.find((n) => n.toLowerCase() === section.toLowerCase()) ?? section;
      } else set.section = null;
    }
    await t.conversation_members.updateOne({ conversationId, userId: ctx.userId }, { $set: set });
    const dto = await this.toDto(ctx, c, undefined, { ...m, ...set });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'conversation:upsert', dto);
    return dto;
  }

  /**
   * Pin or unpin chats at the top of the caller's own list. Private and idempotent; at most
   * MAX_PINNED_CHATS stay pinned (pinning one more asks to unpin another first).
   */
  async setMyPins(ctx: TenantContext, body: unknown): Promise<{ conversations: Conversation[] }> {
    const req = parse(SetMyPinsRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const ids = [...new Set(req.conversationIds)];
    if (req.pinned) {
      const already = await t.conversation_members.countDocuments({
        userId: ctx.userId,
        pinnedAt: { $ne: null, $exists: true },
        conversationId: { $nin: ids },
      });
      if (already + ids.length > MAX_PINNED_CHATS)
        throw new AppError(
          'VALIDATION_FAILED',
          `You can pin up to ${MAX_PINNED_CHATS} chats. Unpin one to pin another.`,
        );
    }
    const [convs, mine] = await Promise.all([
      t.conversations.find({ _id: { $in: ids } }).toArray(),
      t.conversation_members.find({ conversationId: { $in: ids }, userId: ctx.userId }).toArray(),
    ]);
    const memberOf = new Map(mine.map((m) => [m.conversationId, m]));
    const out: Conversation[] = [];
    const now = new Date();
    for (const c of convs) {
      const m = memberOf.get(c._id);
      if (!m) continue;
      const changed = req.pinned ? !m.pinnedAt : !!m.pinnedAt;
      const pinnedAt = req.pinned ? (m.pinnedAt ?? now) : null;
      if (changed)
        await t.conversation_members.updateOne(
          { conversationId: c._id, userId: ctx.userId },
          { $set: { pinnedAt } },
        );
      const dto = await this.toDto(ctx, c, undefined, { ...m, pinnedAt });
      if (changed) this.realtime.toUser(ctx.tenantId, ctx.userId, 'conversation:upsert', dto);
      out.push(dto);
    }
    return { conversations: out };
  }

  /**
   * After a new message: members who archived the conversation and chose "Restore chats on new
   * messages" get it back in their main list. The sender's own archive never changes (sending
   * from an archived chat keeps it archived, as in WhatsApp).
   */
  async restoreOnNewMessage(
    tenantId: string,
    conversationId: string,
    senderId: string,
  ): Promise<void> {
    const t = this.db.for(tenantId);
    const archived = await t.conversation_members
      .find({ conversationId, archivedAt: { $type: 'date' }, userId: { $ne: senderId } })
      .toArray();
    if (!archived.length) return;
    const restore = await t.users
      .find(
        { _id: { $in: archived.map((m) => m.userId) }, 'chatPrefs.keepArchived': false },
        { projection: { _id: 1 } },
      )
      .toArray();
    if (!restore.length) return;
    const c = await t.conversations.findOne({ _id: conversationId });
    if (!c) return;
    const memberIds = await this.memberIds(tenantId, conversationId);
    for (const u of restore) {
      const m = archived.find((x) => x.userId === u._id)!;
      const r = await t.conversation_members.updateOne(
        { conversationId, userId: u._id, archivedAt: { $type: 'date' } },
        { $set: { archivedAt: null } },
      );
      if (!r.modifiedCount) continue;
      const membership = await t.conversation_members.findOne({ conversationId, userId: u._id });
      const ctx = { tenantId, userId: u._id } as TenantContext;
      this.realtime.toUser(
        tenantId,
        u._id,
        'conversation:upsert',
        await this.toDto(ctx, c, memberIds, membership ?? { ...m, archivedAt: null }),
      );
    }
  }

  /** A new message brings back a chat people deleted for themselves (history stays cleared). */
  async reviveDeletedChats(tenantId: string, conversationId: string): Promise<void> {
    const t = this.db.for(tenantId);
    const gone = await t.conversation_members
      .find({ conversationId, deletedAt: { $type: 'date' } })
      .toArray();
    if (!gone.length) return;
    const c = await t.conversations.findOne({ _id: conversationId });
    if (!c) return;
    const memberIds = await this.memberIds(tenantId, conversationId);
    for (const m of gone) {
      const r = await t.conversation_members.updateOne(
        { conversationId, userId: m.userId, deletedAt: { $type: 'date' } },
        { $set: { deletedAt: null } },
      );
      if (!r.modifiedCount) continue;
      const ctx = { tenantId, userId: m.userId } as TenantContext;
      this.realtime.toUser(
        tenantId,
        m.userId,
        'conversation:upsert',
        await this.toDto(ctx, c, memberIds, { ...m, deletedAt: null }),
      );
    }
  }
}
