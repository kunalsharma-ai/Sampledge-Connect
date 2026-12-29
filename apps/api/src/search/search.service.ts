import { hiddenFor, isDue } from '../messages/visibility.js';
import { shownFileName } from '../messages/message.mapper.js';
import { Injectable } from '@nestjs/common';
import type { Filter, FindOptions } from 'mongodb';
import {
  MAX_RECENT_SEARCHES,
  MAX_SEARCH_QUERY,
  RecentSearchesSchema,
  SEARCH_TYPES,
  SearchQuerySchema,
  matchRanges,
  matchesAll,
  SEARCH_LINK_PATTERN,
  searchTerms,
  messageSnippet,
  type Conversation,
  type RecentSearches,
  type SearchResponse,
  type FileType,
  type SearchHas,
  type SearchType,
} from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import type { AttachmentDoc, MeetingDoc, MessageDoc, UserDoc } from '../database/documents.js';
import { shownRole } from '../workspace-admins/workspace-admins.service.js';
import { toUserSummary } from '../auth/auth.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { WorkStore } from '../integrations/collections.js';
import type { TaskDoc } from '../integrations/docs.js';
import { TasksService } from '../work/tasks.service.js';
import { PresenceService } from '../presence/presence.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { AchievementsService } from '../celebrations/achievements.service.js';
import { CalendyService } from '../calendy/calendy.service.js';
import { VaultService } from '../vault/vault.service.js';
import { GamesHubService } from '../games-hub/games-hub.service.js';
import { MAX_TIME_MS, allTerms, ofFileType, ranOutOfTime, wordQuery } from './terms.js';

/** "Has" filters (contracts SEARCH_HAS); `messageHas` is the same test on the device. */
const HAS_FILTERS: Record<SearchHas, Filter<MessageDoc>> = {
  file: {},
  link: { 'content.text': { $regex: SEARCH_LINK_PATTERN, $options: 'i' } },
  image: {
    attachments: { $elemMatch: { mimeType: { $regex: '^image/' } } },
    'metadata.gif': { $exists: false },
  },
  gif: { 'metadata.gif': { $exists: true } },
  voice: { 'attachments.recording': 'voice' },
};
/**
 * How long the exact search may take before the word index helps out. Ordinary workspaces finish
 * well inside it (docs/search.md → Large workspaces).
 */
const QUICK_MS = 600;

/**
 * Find. Scope is computed from the caller first (readable conversations, visible
 * tasks, own meetings) and every query is filtered to it, so a result can never reveal a
 * conversation or item the caller could not open anyway. Notes, calendar events, Vault files, games
 * and achievements are asked from their own services, which own their access rules.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly store: WorkStore,
    private readonly tasks: TasksService,
    private readonly realtime: RealtimePublisher,
    private readonly presence: PresenceService,
    private readonly knowledge: KnowledgeService,
    private readonly achievements: AchievementsService,
    private readonly games: GamesHubService,
    private readonly calendy: CalendyService,
    private readonly vault: VaultService,
  ) {}

  async search(ctx: TenantContext, input: unknown): Promise<SearchResponse> {
    const started = Date.now();
    const q = parse(SearchQuerySchema, input);
    const terms = searchTerms(q.q);
    const types = new Set<SearchType>(q.types ?? SEARCH_TYPES.filter((t) => t !== 'announcements'));
    const readable = await this.conversations.listReadable(ctx);
    const archivedOnly = q.scope === 'archived';
    const inScope = archivedOnly ? readable.filter((c) => !!c.myArchivedAt) : readable;
    const scope = q.in ? inScope.filter((c) => c.conversationId === q.in) : inScope;
    const ids = scope.map((c) => c.conversationId);
    const created: { $gte?: Date; $lt?: Date } = {};
    if (q.after) created.$gte = new Date(q.after);
    if (q.before) created.$lt = new Date(q.before);
    const dated = Object.keys(created).length ? created : null;
    // People, conversations, tasks and meetings have no sender or attachment, so the
    // message-only filters narrow the search to messages and files.
    const messageFiltersOnly = !!(q.from || q.hasFile || q.has || q.fileType);
    const page = { limit: q.limit, offset: q.offset };
    const empty = { items: [], more: false };
    let partial = false;
    // One slow group never costs the others: it comes back empty and `partial` says so.
    const inTime = async <T>(group: Promise<T>): Promise<T | typeof empty> => {
      try {
        return await group;
      } catch (e) {
        if (!ranOutOfTime(e)) throw e;
        partial = true;
        return empty;
      }
    };
    const messagesIn = async (within: string[]) => {
      const r = await this.messages(ctx, within, terms, q, dated, page);
      if (r.partial) partial = true;
      return { items: r.items, more: r.more };
    };
    const announcing = scope
      .filter((c) => c.postingPolicy === 'moderators')
      .map((c) => c.conversationId);
    /** Yours alone, in no conversation: not for the message filters. */
    const mine = !q.in && !archivedOnly;
    const own = terms.length > 0 && !messageFiltersOnly && mine;
    // Vault files do have a type; they were all put there by the caller.
    const ownFiles = mine && !q.has && (terms.length > 0 || !!q.fileType);
    const ownVault = ownFiles && (!q.from || q.from === ctx.userId);

    const [
      messages,
      files,
      people,
      convs,
      tasks,
      meetings,
      notes,
      events,
      vault,
      games,
      achievements,
      announcements,
    ] = await Promise.all([
      types.has('messages') ? inTime(messagesIn(ids)) : empty,
      types.has('files') ? inTime(this.files(ctx, ids, terms, q, dated, page)) : empty,
      types.has('people') && terms.length && !messageFiltersOnly && !q.in && !archivedOnly
        ? inTime(this.people(ctx, readable, terms, page))
        : empty,
      types.has('conversations') && terms.length && !messageFiltersOnly && !q.in
        ? this.convs(ctx, inScope, terms, page)
        : empty,
      types.has('tasks') && terms.length && !messageFiltersOnly && !archivedOnly
        ? inTime(this.taskHits(ctx, terms, q.in ?? null, page))
        : empty,
      types.has('meetings') && terms.length && !messageFiltersOnly && !archivedOnly
        ? inTime(this.meetingHits(ctx, ids, terms, q.in ?? null, dated, page))
        : empty,
      types.has('notes') && own
        ? inTime(this.knowledge.searchTerms(ctx, terms, dated, page))
        : empty,
      types.has('events') && own ? inTime(this.calendy.search(ctx, terms, dated, page)) : empty,
      types.has('vault') && ownVault
        ? inTime(this.vault.search(ctx, terms, q.fileType ?? null, dated, page))
        : empty,
      types.has('games') && own && !dated ? this.gameHits(ctx, terms, page) : empty,
      types.has('achievements') && own && !dated
        ? inTime(this.achievements.search(ctx, terms, page))
        : empty,
      types.has('announcements') ? inTime(messagesIn(announcing)) : empty,
    ]);
    return {
      query: q.q,
      terms,
      messages,
      files,
      people,
      conversations: convs,
      tasks,
      meetings,
      notes,
      events,
      vault,
      games,
      achievements,
      announcements,
      ...(partial ? { partial } : {}),
      tookMs: Date.now() - started,
    } as SearchResponse;
  }

  private slice<T>(rows: T[], page: { limit: number; offset: number }) {
    return { rows: rows.slice(0, page.limit), more: rows.length > page.limit };
  }

  private async messages(
    ctx: TenantContext,
    ids: string[],
    terms: string[],
    q: { from?: string; hasFile?: boolean; has?: SearchHas; fileType?: FileType },
    dated: { $gte?: Date; $lt?: Date } | null,
    page: { limit: number; offset: number },
  ) {
    if (!ids.length) return { items: [], more: false, partial: false };
    const filter: Filter<MessageDoc> = {
      conversationId: { $in: ids },
      deletedAt: null,
      messageType: 'text',
      // Temporary messages are never searchable (docs/temporary-messages.md).
      'metadata.temporary': { $exists: false },
      ...allTerms<MessageDoc>(
        terms,
        ['content.text', 'attachments.fileName', 'poll.question'],
        // Beside the terms, so it never overwrites the "has an image" test on the same field.
        q.fileType ? [{ attachments: { $elemMatch: ofFileType(q.fileType) } }] : [],
      ),
      ...(q.from ? { senderId: q.from } : {}),
      ...(q.hasFile || q.has === 'file' ? { 'attachments.0': { $exists: true } } : {}),
      ...(q.has ? HAS_FILTERS[q.has] : {}),
      ...(dated ? { createdAt: dated } : {}),
    };
    const { rows, partial } = await this.findMessages(ctx.tenantId, filter, terms, {
      sort: { createdAt: -1 },
      skip: page.offset,
      limit: page.limit + 1,
      projection: {
        conversationId: 1,
        senderId: 1,
        content: 1,
        createdAt: 1,
        serverSequence: 1,
        replyToMessageId: 1,
        attachments: 1,
        poll: 1,
        metadata: 1,
      },
    });
    const { rows: sliced, more } = this.slice(rows, page);
    // Deleted for me, in a chat I deleted, or past its disappearing time: not found.
    const hidden = await hiddenFor(this.db.for(ctx.tenantId), ctx.userId, sliced);
    const kept = sliced.filter((m) => !hidden.has(m._id) && !isDue(m));
    return {
      more,
      partial,
      items: kept.map((m) => {
        const text = m.content?.text || m.poll?.question || '';
        const { snippet, matches } = messageSnippet(text, terms);
        return {
          messageId: m._id,
          conversationId: m.conversationId,
          senderId: m.senderId,
          snippet,
          matches,
          createdAt: m.createdAt.toISOString(),
          serverSequence: m.serverSequence,
          replyToMessageId: m.replyToMessageId ?? null,
          fileNames: (m.attachments ?? []).filter((a) => !a.deletedAt).map(shownFileName),
        };
      }),
    };
  }

  /**
   * The exact search first: parts of words, newest first. In a workspace too large for that to be
   * quick, the word index finds whole words at once; with none of those, the exact search gets
   * its full time after all.
   */
  private async findMessages(
    tenantId: string,
    filter: Filter<MessageDoc>,
    terms: string[],
    opts: FindOptions,
  ): Promise<{ rows: MessageDoc[]; partial: boolean }> {
    const words = wordQuery(terms);
    try {
      const rows = await this.readMessages(tenantId, filter, opts, words ? QUICK_MS : MAX_TIME_MS);
      return { rows, partial: false };
    } catch (e) {
      if (!words || !ranOutOfTime(e)) throw e;
    }
    const byWord = { ...filter, $text: { $search: words } } as Filter<MessageDoc>;
    const rows = await this.readMessages(tenantId, byWord, opts, MAX_TIME_MS);
    if (rows.length) return { rows, partial: true };
    return {
      rows: await this.readMessages(tenantId, filter, opts, MAX_TIME_MS),
      partial: false,
    };
  }

  private readMessages(
    tenantId: string,
    filter: Filter<MessageDoc>,
    opts: FindOptions,
    maxTimeMS: number,
  ): Promise<MessageDoc[]> {
    return this.db
      .for(tenantId)
      .messages.find(filter, { ...opts, maxTimeMS })
      .toArray() as Promise<MessageDoc[]>;
  }

  /** The games this person can play, by name, description or category. */
  private async gameHits(
    ctx: TenantContext,
    terms: string[],
    page: { limit: number; offset: number },
  ) {
    const found = (await this.games.playable(ctx)).filter((g) =>
      matchesAll(`${g.title} ${g.blurb} ${g.category}`, terms),
    );
    // A game called that comes before one that only mentions it.
    const named = (g: { title: string }) => Number(matchesAll(g.title, terms));
    found.sort((a, b) => named(b) - named(a));
    const { rows, more } = this.slice(found.slice(page.offset), page);
    return {
      more,
      items: rows.map((g) => ({
        gameId: g.id,
        title: g.title,
        emoji: g.emoji,
        blurb: g.blurb,
        matches: matchRanges(g.title, terms),
      })),
    };
  }

  private async files(
    ctx: TenantContext,
    ids: string[],
    terms: string[],
    q: { from?: string; fileType?: FileType },
    dated: { $gte?: Date; $lt?: Date } | null,
    page: { limit: number; offset: number },
  ) {
    if (!ids.length) return { items: [], more: false };
    const filter: Filter<AttachmentDoc> = {
      conversationId: { $in: ids },
      status: 'ready',
      messageId: { $ne: null },
      deletedAt: null,
      temporary: { $ne: true },
      screen: null,
      ...allTerms<AttachmentDoc>(terms, ['fileName'], q.fileType ? [ofFileType(q.fileType)] : []),
      ...(q.from ? { uploaderId: q.from } : {}),
      ...(dated ? { createdAt: dated } : {}),
    };
    const rows = await this.db
      .for(ctx.tenantId)
      .attachments.find(filter, {
        sort: { createdAt: -1 },
        skip: page.offset,
        limit: page.limit + 1,
        maxTimeMS: MAX_TIME_MS,
      })
      .toArray();
    const { rows: kept, more } = this.slice(rows, page);
    return {
      more,
      items: kept.map((a) => ({
        attachmentId: a._id,
        conversationId: a.conversationId,
        messageId: a.messageId,
        uploaderId: a.uploaderId,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.storedBytes ?? a.sizeBytes,
        matches: matchRanges(a.fileName, terms),
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  private async people(
    ctx: TenantContext,
    readable: Conversation[],
    terms: string[],
    page: { limit: number; offset: number },
  ) {
    const t = this.db.for(ctx.tenantId);
    // Guests only see the people they share a conversation with, like everywhere else.
    const guestScope =
      ctx.role === 'guest'
        ? { _id: { $in: [...new Set(readable.flatMap((c) => c.memberIds))] } }
        : {};
    const rows = await t.users
      .find(
        {
          status: 'active',
          ...guestScope,
          ...allTerms<UserDoc>(terms, ['displayName', 'email', 'title', 'department']),
        } as Filter<UserDoc>,
        {
          sort: { displayName: 1 },
          skip: page.offset,
          limit: page.limit + 1,
          maxTimeMS: MAX_TIME_MS,
        },
      )
      .toArray();
    const { rows: kept, more } = this.slice(rows, page);
    const roles = new Map(
      (await t.memberships.find({ userId: { $in: kept.map((u) => u._id) } }).toArray()).map((m) => [
        m.userId,
        m.role,
      ]),
    );
    const views = await this.presence.viewsFor(
      ctx,
      kept.map((u) => u._id),
    );
    return {
      more,
      items: kept.map((u) => {
        const presence = views.get(u._id) ?? null;
        return {
          ...toUserSummary(u, shownRole(ctx, u._id, roles.get(u._id) ?? 'member'), {
            self: u._id === ctx.userId,
            showAvailability: !!presence?.status,
          }),
          presence,
          matches: matchRanges(u.displayName, terms),
        };
      }),
    };
  }

  private async convs(
    ctx: TenantContext,
    readable: Conversation[],
    terms: string[],
    page: { limit: number; offset: number },
  ) {
    // DMs are found by the other person's name.
    const others = [
      ...new Set(
        readable
          .filter((c) => c.kind === 'dm')
          .flatMap((c) => c.memberIds.filter((id) => id !== ctx.userId)),
      ),
    ];
    const names = new Map(
      (
        await this.db
          .for(ctx.tenantId)
          .users.find({ _id: { $in: others } }, { projection: { displayName: 1 } })
          .toArray()
      ).map((u) => [u._id, u.displayName]),
    );
    const label = (c: Conversation) =>
      c.kind === 'personal'
        ? 'my personal space notes saved messages yourself'
        : c.kind === 'dm'
          ? c.memberIds
              .filter((id) => id !== ctx.userId)
              .map((id) => names.get(id) ?? '')
              .join(' ')
          : `${c.name ?? ''} ${c.topic ?? ''}`;
    const hits = readable
      .filter((c) => {
        const s = label(c).toLowerCase();
        return terms.every((t) => s.includes(t));
      })
      // Joined conversations first, then by recent activity (listReadable's order).
      .sort((a, b) => Number(!!b.myRole) - Number(!!a.myRole));
    const window = hits.slice(page.offset, page.offset + page.limit + 1);
    const { rows: kept, more } = this.slice(window, page);
    return {
      more,
      items: kept.map((c) => ({
        conversationId: c.conversationId,
        kind: c.kind,
        name: c.name,
        topic: c.topic,
        memberIds: c.memberIds,
        isMember: !!c.myRole,
        archived: !!c.archivedAt,
      })),
    };
  }

  private async taskHits(
    ctx: TenantContext,
    terms: string[],
    inConversation: string | null,
    page: { limit: number; offset: number },
  ) {
    const rows = await this.store
      .for(ctx.tenantId)
      .tasks.find(
        {
          ...allTerms<TaskDoc>(terms, ['title', 'description']),
          ...(inConversation ? { conversationId: inConversation } : {}),
        } as Filter<TaskDoc>,
        { sort: { updatedAt: -1 }, limit: 300, maxTimeMS: MAX_TIME_MS },
      )
      .toArray();
    const visible: TaskDoc[] = [];
    for (const t of rows) {
      if (visible.length > page.offset + page.limit) break;
      if (await this.tasks.canSee(ctx, t)) visible.push(t);
    }
    const { rows: kept, more } = this.slice(visible.slice(page.offset), page);
    return {
      more,
      items: kept.map((t) => ({
        taskId: t._id,
        title: t.title,
        status: t.status,
        kind: t.kind,
        assigneeIds: t.assigneeIds,
        dueAt: t.dueAt?.toISOString() ?? null,
        conversationId: t.conversationId,
        matches: matchRanges(t.title, terms),
      })),
    };
  }

  private async meetingHits(
    ctx: TenantContext,
    ids: string[],
    terms: string[],
    inConversation: string | null,
    dated: { $gte?: Date; $lt?: Date } | null,
    page: { limit: number; offset: number },
  ) {
    const mine = inConversation
      ? { conversationId: inConversation }
      : {
          $or: [
            { organizerId: ctx.userId },
            { 'attendees.userId': ctx.userId },
            { conversationId: { $in: ids } },
          ],
        };
    const rows = await this.db
      .for(ctx.tenantId)
      .meetings.find(
        {
          ...mine,
          ...allTerms<MeetingDoc>(terms, ['title', 'agenda']),
          ...(dated ? { startsAt: dated } : {}),
        } as Filter<MeetingDoc>,
        {
          sort: { startsAt: -1 },
          skip: page.offset,
          limit: page.limit + 1,
          maxTimeMS: MAX_TIME_MS,
        },
      )
      .toArray();
    // A conversation filter must still respect readability.
    const readable = new Set(ids);
    const allowed = rows.filter(
      (m) =>
        !inConversation ||
        readable.has(m.conversationId) ||
        m.organizerId === ctx.userId ||
        m.attendees.some((a) => a.userId === ctx.userId),
    );
    const { rows: kept, more } = this.slice(allowed, page);
    return {
      more,
      items: kept.map((m) => ({
        meetingId: m._id,
        conversationId: m.conversationId,
        title: m.title,
        startsAt: m.startsAt.toISOString(),
        endsAt: m.endsAt.toISOString(),
        status: m.status,
        organizerId: m.organizerId,
        matches: matchRanges(m.title, terms),
      })),
    };
  }

  // ---------- recent searches (synced across your devices) ----------

  async recent(ctx: TenantContext): Promise<RecentSearches> {
    const row = await this.db.for(ctx.tenantId).search_history.findOne({ userId: ctx.userId });
    return { recent: row?.recent ?? [], saving: row?.saving !== false };
  }

  /**
   * Replaces the list (idempotent, so the offline queue can retry it safely). With remembering
   * off, entries can only be removed: a device that has not heard yet can't add a new one.
   */
  async setRecent(ctx: TenantContext, input: unknown): Promise<RecentSearches> {
    const req = parse(RecentSearchesSchema, input);
    const now = await this.recent(ctx);
    const saving = req.saving ?? now.saving !== false;
    const kept = new Set(now.recent);
    const seen = new Set<string>();
    const recent: string[] = [];
    for (const raw of req.recent) {
      const s = raw.trim().slice(0, MAX_SEARCH_QUERY);
      const k = s.toLowerCase();
      if (!s || seen.has(k) || (!saving && !kept.has(s))) continue;
      seen.add(k);
      recent.push(s);
      if (recent.length >= MAX_RECENT_SEARCHES) break;
    }
    await this.db
      .for(ctx.tenantId)
      .search_history.updateOne(
        { userId: ctx.userId },
        { $set: { recent, saving, updatedAt: new Date() } },
        { upsert: true },
      );
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'search:recent', { recent, saving });
    return { recent, saving };
  }
}
