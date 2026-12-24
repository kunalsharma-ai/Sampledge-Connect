import { Injectable } from '@nestjs/common';
import {
  addDays,
  callLogOutcome,
  dayDiff,
  isGroupAdmin,
  todayIn,
  type HubGroupRow,
  type HubMeetingRow,
  type HubMetricId,
  type HubMetricValue,
  type InsightCount,
} from '@sampledge/contracts';
import type { CallDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { WorkStore } from '../integrations/collections.js';
import { receiptsOffAmong } from '../messages/receipt-privacy.js';
import { ChatDaysService, type ChatInfo } from './chat-days.service.js';
import { emptyGrid, localTime, only, ratio, share, Tally, weekdayOf } from './day-math.js';
import type { ChatDay, Fact, HubAccount, Span } from './hub-types.js';

const MAX_MS = 15_000;
/** Chats looked at for unread, delivered and read figures (the most recent ones). */
const RECENT_CHATS = 200;
const MAX_CALLS = 20_000;
const MEETING_EARLY_MS = 30 * 60_000;
/** Days the activity calendars go back. */
export const CALENDAR_DAYS = 182;

const items = (rows: [string, string, number][]): InsightCount[] =>
  rows.map(([key, label, count]) => ({ key, label, count })).filter((r) => r.count > 0);

/**
 * Messaging, calls, meetings, groups and tasks of a person, over the accounts that are theirs
 * (docs/insights.md → What is counted). Everything is counted from the records the app already
 * keeps. Message text, recordings and transcripts are never read, and other people are only ever
 * a number.
 */
@Injectable()
export class ActivityFactsService {
  constructor(
    private readonly db: TenantDb,
    private readonly work: WorkStore,
    private readonly chatDays: ChatDaysService,
    private readonly entitlements: EntitlementsService,
  ) {}

  // ─── messages and groups ──────────────────────────────────────────────────

  async messaging(accounts: HubAccount[], s: Span): Promise<Fact> {
    const r = s.range;
    const T = (() => {
      const m = new Map<string, Tally>();
      return (k: string) => {
        if (!m.has(k)) m.set(k, new Tally(r));
        return m.get(k)!;
      };
    })();
    const heat = emptyGrid();
    const calendar = new Map<string, number>();
    const calFrom = addDays(todayIn(s.tz), -(CALENDAR_DAYS - 1));
    type Sum = { info: ChatInfo; s: number; r: number; x: number };
    const now = new Map<string, Sum>();
    const before = new Map<string, Sum>();
    const all: ChatInfo[] = [];
    const wait = { now: [0, 0], before: [0, 0] };
    const hours: Record<string, number[]> = {};
    const inNow = (d: string) => d >= r.from && d <= r.to;
    const inBefore = (d: string) => d >= r.compareFrom && d <= r.compareTo;

    for (const a of accounts) {
      const chats = await this.chatDays.chats(a);
      all.push(...chats);
      const info = new Map(chats.map((c) => [c.id, c]));
      const days = await this.chatDays.days(
        a,
        chats,
        s.tz,
        r.compareFrom < calFrom ? r.compareFrom : calFrom,
        r.to > todayIn(s.tz) ? r.to : todayIn(s.tz),
      );
      for (const [day, n] of days) {
        if (day >= calFrom && n.s) calendar.set(day, (calendar.get(day) ?? 0) + n.s);
        if (!inNow(day) && !inBefore(day)) continue;
        this.addDay(T, day, n, info);
        const w = inNow(day) ? wait.now : wait.before;
        w[0]! += n.ws ?? 0;
        w[1]! += n.wn ?? 0;
        for (const [h, v] of Object.entries(n.h ?? {})) {
          (hours[day] ??= []).push(Number(h));
          if (inNow(day)) heat[weekdayOf(day)]![Number(h)]! += v;
        }
        const into = inNow(day) ? now : before;
        for (const [id, [sent, got, rx]] of Object.entries(n.c ?? {})) {
          const c = info.get(id);
          if (!c) continue;
          const x = into.get(id) ?? { info: c, s: 0, r: 0, x: 0 };
          x.s += sent;
          x.r += got;
          x.x += rx;
          into.set(id, x);
        }
      }
    }
    for (const c of all) T('conversationsNew').add(localTime(c.joinedAt, s.tz).day);

    const count = (f: (x: Sum) => boolean) =>
      only([...now.values()].filter(f).length, [...before.values()].filter(f).length);
    const [meanNow, meanBefore, receipts, unread] = await Promise.all([
      this.meaningful([...now.values()], s.current, s.end),
      this.meaningful([...before.values()], s.start, s.current),
      this.receipts(accounts, all, s),
      this.unread(accounts, all),
    ]);
    const isGroup = (c: ChatInfo) => c.kind !== 'dm';
    const metrics: Fact['metrics'] = {
      conversationsActive: count(() => true),
      conversationsDirect: count((x) => !isGroup(x.info)),
      conversationsGroup: count((x) => isGroup(x.info)),
      groupsActive: count((x) => isGroup(x.info)),
      conversationsUnread: only(unread),
      meaningfulConversations: only(meanNow, meanBefore),
      responseTime: only(
        wait.now[1] ? Math.round(wait.now[0]! / wait.now[1]) : null,
        wait.before[1] ? Math.round(wait.before[0]! / wait.before[1]) : null,
      ),
      ...receipts,
    };
    for (const id of [
      'messagesSent',
      'messagesReceived',
      'conversationsNew',
      'voiceMessages',
      'mediaMessages',
      'documentsShared',
      'linksShared',
      'messageReactions',
      'messageReplies',
      'groupParticipation',
      'groupMessages',
      'groupReactions',
    ] as HubMetricId[])
      metrics[id] = T(id).value();

    const files = T('voiceMessages').total + T('mediaMessages').total + T('documentsShared').total;
    return {
      metrics,
      breakdowns: {
        messageTypes: {
          title: 'What you send',
          items: items([
            ['text', 'Text only', Math.max(0, T('messagesSent').total - files)],
            ['voice', 'Voice messages', T('voiceMessages').total],
            ['media', 'Photos & videos', T('mediaMessages').total],
            ['files', 'Documents', T('documentsShared').total],
          ]),
          note: 'A message with several kinds of file counts under each of them.',
        },
        chatKinds: {
          title: 'Where you talk',
          items: items(
            (['dm', 'group', 'channel'] as const).map((k) => [
              k,
              { dm: 'One-to-one chats', group: 'Groups', channel: 'Channels' }[k],
              [...now.values()].filter((x) => x.info.kind === k).reduce((n, x) => n + x.s, 0),
            ]),
          ),
        },
      },
      heatmaps: { sending: { title: 'When you send messages', noun: 'messages', grid: heat } },
      calendar: {
        title: 'Messages sent',
        noun: 'messages',
        days: [...calendar].sort().map(([day, value]) => ({ day, value })),
      },
      groupChats: all
        .filter(isGroup)
        .map((c) => {
          const x = now.get(c.id);
          return { info: c, messages: (x?.s ?? 0) + (x?.r ?? 0), mine: x?.s ?? 0, rx: x?.x ?? 0 };
        })
        .sort((a, b) => b.messages - a.messages),
      hours,
    };
  }

  private addDay(T: (k: string) => Tally, day: string, n: ChatDay, info: Map<string, ChatInfo>) {
    T('messagesSent').add(day, n.s ?? 0);
    T('messagesReceived').add(day, n.r ?? 0);
    T('voiceMessages').add(day, n.vo ?? 0);
    T('mediaMessages').add(day, n.md ?? 0);
    T('documentsShared').add(day, n.fl ?? 0);
    T('linksShared').add(day, n.ln ?? 0);
    T('messageReplies').add(day, n.rp ?? 0);
    T('messageReactions').add(day, n.rx ?? 0);
    for (const [id, [sent, got, rx]] of Object.entries(n.c ?? {})) {
      if (info.get(id)?.kind === 'dm' || !info.has(id)) continue;
      T('groupParticipation').add(day, sent);
      T('groupMessages').add(day, sent + got);
      T('groupReactions').add(day, rx);
    }
  }

  /** Both sides took part: 5 or more messages, 2 or more by you and 2 or more by one other person. */
  private async meaningful(
    chats: { info: ChatInfo; s: number; r: number }[],
    from: Date,
    to: Date,
  ): Promise<number> {
    const likely = chats.filter((c) => c.s >= 2 && c.r >= 2 && c.s + c.r >= 5);
    // One-to-one: the numbers already say it. Groups: someone must have written twice.
    let n = likely.filter((c) => c.info.kind === 'dm').length;
    const groups = Map.groupBy(
      likely.filter((c) => c.info.kind !== 'dm'),
      (c) => c.info.tenantId,
    );
    for (const [tenantId, list] of groups) {
      const by = new Map(list.map((c) => [c.info.id, c.r]));
      const rows = await this.db
        .for(tenantId)
        .messages.aggregate<{ _id: string; top: number }>(
          [
            {
              $match: {
                conversationId: { $in: [...by.keys()].slice(0, RECENT_CHATS) },
                createdAt: { $gte: from, $lt: to },
                messageType: 'text',
              },
            },
            { $group: { _id: { c: '$conversationId', u: '$senderId' }, n: { $sum: 1 } } },
            { $match: { n: { $gte: 2 } } },
            { $group: { _id: '$_id.c', top: { $sum: 1 } } },
          ],
          { maxTimeMS: MAX_MS },
        )
        .toArray();
      // You are one of the people with two or more.
      n += rows.filter((x) => x.top >= 2).length;
    }
    return n;
  }

  /** Delivered and read, for one-to-one messages (read only where both sides share receipts). */
  private async receipts(
    accounts: HubAccount[],
    chats: ChatInfo[],
    s: Span,
  ): Promise<Fact['metrics']> {
    let sent = 0;
    let delivered = 0;
    let readable = 0;
    let read = 0;
    for (const a of accounts) {
      const t = this.db.for(a.tenantId);
      const ids = chats
        .filter((c) => c.tenantId === a.tenantId && c.kind === 'dm')
        .filter((c) => c.lastMessageAt && c.lastMessageAt >= s.current)
        .slice(0, RECENT_CHATS)
        .map((c) => c.id);
      if (!ids.length) continue;
      const marks = await t.message_receipts
        .find({ conversationId: { $in: ids }, userId: { $ne: a.userId } })
        .toArray();
      const members = await t.conversation_members
        .find(
          { conversationId: { $in: ids }, userId: { $ne: a.userId } },
          { projection: { conversationId: 1, userId: 1 } },
        )
        .toArray();
      const off = await receiptsOffAmong(
        this.db,
        a.tenantId,
        [a.userId, ...members.map((m) => m.userId)],
        this.entitlements,
      );
      // A chat nobody has a mark in answers -1, which is the 0 at the end.
      const upTo = (k: 'deliveredUpTo' | 'readUpTo') => ({
        $arrayElemAt: [
          [...marks.map((m) => m[k]), 0],
          { $indexOfArray: [marks.map((m) => m.conversationId), '$conversationId'] },
        ],
      });
      const reached = (k: 'deliveredUpTo' | 'readUpTo') => ({
        $sum: { $cond: [{ $lte: ['$serverSequence', upTo(k)] }, 1, 0] },
      });
      const other = new Map(members.map((m) => [m.conversationId, m.userId]));
      const rows = await t.messages
        .aggregate<{ _id: string; n: number; d: number; r: number }>(
          [
            {
              $match: {
                conversationId: { $in: ids },
                createdAt: { $gte: s.current, $lt: s.end },
                senderId: a.userId,
                messageType: 'text',
              },
            },
            {
              $group: {
                _id: '$conversationId',
                n: { $sum: 1 },
                d: reached('deliveredUpTo'),
                r: reached('readUpTo'),
              },
            },
          ],
          { maxTimeMS: MAX_MS },
        )
        .toArray();
      for (const row of rows) {
        const who = other.get(row._id);
        if (!who) continue;
        sent += row.n;
        // Read implies delivered.
        delivered += Math.max(row.d, row.r);
        if (off.has(a.userId) || off.has(who)) continue;
        readable += row.n;
        read += row.r;
      }
    }
    return { deliveredRate: only(share(delivered, sent)), readRate: only(share(read, readable)) };
  }

  private async unread(accounts: HubAccount[], chats: ChatInfo[]): Promise<number> {
    let n = 0;
    for (const a of accounts) {
      const t = this.db.for(a.tenantId);
      const ids = chats
        .filter((c) => c.tenantId === a.tenantId && c.lastMessageAt)
        .slice(0, RECENT_CHATS)
        .map((c) => c.id);
      if (!ids.length) continue;
      const [marks, mine, latest] = await Promise.all([
        t.message_receipts.find({ conversationId: { $in: ids }, userId: a.userId }).toArray(),
        t.conversation_members.find({ conversationId: { $in: ids }, userId: a.userId }).toArray(),
        Promise.all(
          ids.map((conversationId) =>
            t.messages.findOne(
              { conversationId, messageType: 'text', senderId: { $ne: a.userId } } as never,
              {
                sort: { serverSequence: -1 },
                projection: { serverSequence: 1, conversationId: 1, createdAt: 1 },
                maxTimeMS: MAX_MS,
              },
            ),
          ),
        ),
      ]);
      const readTo = new Map(marks.map((m) => [m.conversationId, m.readUpTo]));
      const last = new Map(latest.flatMap((m) => (m ? [[m.conversationId, m] as const] : [])));
      for (const m of mine) {
        if (m.deletedAt || m.archivedAt) continue;
        const l = last.get(m.conversationId);
        const seen = Math.max(readTo.get(m.conversationId) ?? 0, m.clearedThrough ?? 0);
        if (
          m.markedUnreadAt ||
          m.unreadFrom ||
          (l && l.serverSequence > seen && l.createdAt >= m.joinedAt)
        )
          n++;
      }
    }
    return n;
  }

  /** Groups, channels and communities: totals, joins and a row each. */
  async groups(
    accounts: HubAccount[],
    s: Span,
    chats: NonNullable<Fact['groupChats']>,
  ): Promise<Fact> {
    const joined = new Tally(s.range);
    const created = new Tally(s.range);
    const newMembers = new Tally(s.range);
    const calls = new Tally(s.range);
    const rows: HubGroupRow[] = [];
    let total = 0;
    for (const a of accounts) {
      const t = this.db.for(a.tenantId);
      const mine = chats.filter((c) => c.info.tenantId === a.tenantId);
      const ids = mine.map((c) => c.info.id);
      // A community's own chats are part of it, so joining one doesn't count several times.
      const own = mine.filter((c) => !c.info.communityId);
      for (const c of own) {
        joined.add(localTime(new Date(c.info.joinedAt), s.tz).day);
        if (c.info.createdBy === a.userId)
          created.add(localTime(new Date(c.info.createdAt), s.tz).day);
      }
      const groupIds = ids.slice(0, 1000);
      const [members, joins, started, comm] = await Promise.all([
        t.conversation_members
          .aggregate<{ _id: string; n: number }>([
            { $match: { conversationId: { $in: groupIds } } },
            { $group: { _id: '$conversationId', n: { $sum: 1 } } },
          ])
          .toArray(),
        t.conversation_members
          .find(
            {
              conversationId: { $in: groupIds },
              userId: { $ne: a.userId },
              joinedAt: { $gte: s.start, $lt: s.end },
            },
            { projection: { conversationId: 1, joinedAt: 1 }, limit: 20_000 },
          )
          .toArray(),
        t.calls
          .find(
            { conversationId: { $in: groupIds }, startedAt: { $gte: s.start, $lt: s.end } },
            { projection: { startedAt: 1 }, limit: MAX_CALLS },
          )
          .toArray(),
        a.network
          ? t.community_members.find({ userId: a.userId, status: 'active' }).toArray()
          : Promise.resolve([]),
      ]);
      const size = new Map(members.map((m) => [m._id, m.n]));
      const fresh = new Map<string, number>();
      for (const j of joins) {
        newMembers.add(localTime(j.joinedAt, s.tz).day);
        if (j.joinedAt >= s.current)
          fresh.set(j.conversationId, (fresh.get(j.conversationId) ?? 0) + 1);
      }
      for (const c of started) calls.add(localTime(c.startedAt, s.tz).day);
      const communities = comm.length
        ? await t.communities.find({ _id: { $in: comm.map((c) => c.communityId) } }).toArray()
        : [];
      for (const c of comm) {
        joined.add(localTime(c.joinedAt, s.tz).day);
        const doc = communities.find((x) => x._id === c.communityId);
        if (doc?.ownerId === a.userId) created.add(localTime(doc.createdAt, s.tz).day);
      }
      total += own.length + comm.length;
      for (const c of mine)
        rows.push({
          conversationId: c.info.id,
          account: a.network ? 'network' : 'work',
          name: c.info.name,
          kind: c.info.communityId ? 'community' : c.info.kind === 'group' ? 'group' : 'channel',
          members: size.get(c.info.id) ?? 0,
          newMembers: fresh.get(c.info.id) ?? 0,
          messages: c.messages,
          mine: c.mine,
          reactions: c.rx,
          admin: isGroupAdmin(c.info.role as never),
        });
    }
    rows.sort((a, b) => b.messages - a.messages || b.members - a.members);
    return {
      metrics: {
        groupsTotal: only(total),
        groupsJoined: joined.value(),
        groupsCreated: created.value(),
        groupMembersNew: newMembers.value(),
        groupCalls: calls.value(),
      },
      breakdowns: {
        groupActivity: {
          title: 'Most active groups',
          items: rows
            .filter((x) => x.messages > 0)
            .slice(0, 8)
            .map((x) => ({ key: x.conversationId, label: x.name, count: x.messages })),
          note: 'Messages by everyone in the period.',
        },
      },
      heatmaps: {},
      groups: rows.slice(0, 100),
    };
  }

  // ─── calls and meetings ───────────────────────────────────────────────────

  async calls(accounts: HubAccount[], s: Span): Promise<Fact> {
    const r = s.range;
    const T: Partial<Record<HubMetricId, Tally>> = {};
    const add = (id: HubMetricId, day: string, n = 1) => (T[id] ??= new Tally(r)).add(day, n);
    const ids: HubMetricId[] = [
      'callsVoice',
      'callsVideo',
      'callsIncoming',
      'callsOutgoing',
      'callsAnswered',
      'callsMissed',
      'callsDeclined',
      'callsFailed',
      'callSeconds',
      'callsGroup',
      'callsScreen',
      'callDrops',
      'meetingsCreated',
      'meetingsCompleted',
      'meetingsCancelled',
      'meetingsAttended',
      'meetingsMissed',
      'meetingSeconds',
      'meetingFiles',
    ];
    for (const id of ids) T[id] = new Tally(r);
    const heat = emptyGrid();
    const connected = new Tally(r);
    const hours: Record<string, number[]> = {};
    const reachedMine = new Tally(r);
    const reasons = new Map<string, number>();
    const meetings: HubMeetingRow[] = [];
    const attendance = { now: [0, 0], before: [0, 0] };
    const now = new Date();

    for (const a of accounts) {
      const t = this.db.for(a.tenantId);
      const from = a.keepFrom && a.keepFrom > r.compareFrom ? new Date(a.keepFrom) : s.start;
      const calls = await t.calls
        .find(
          { 'participants.userId': a.userId, startedAt: { $gte: from, $lt: s.end } },
          {
            projection: {
              conversationId: 1,
              media: 1,
              status: 1,
              startedBy: 1,
              startedAt: 1,
              endedAt: 1,
              participants: 1,
              unanswered: 1,
              'guests.joinedAt': 1,
            },
            sort: { startedAt: -1 },
            limit: MAX_CALLS,
            maxTimeMS: MAX_MS,
          },
        )
        .toArray();
      for (const c of calls) {
        const at = localTime(c.startedAt, s.tz);
        const mine = c.participants.find((p) => p.userId === a.userId)!;
        const guests = (c.guests ?? []).filter((g) => g.joinedAt).length;
        const outgoing = c.startedBy === a.userId;
        add(c.media === 'video' ? 'callsVideo' : 'callsVoice', at.day);
        add(outgoing ? 'callsOutgoing' : 'callsIncoming', at.day);
        if (at.day >= r.from) heat[weekdayOf(at.day)]![at.hour]! += 1;
        if (c.participants.length + guests >= 3) add('callsGroup', at.day);
        const outcome = callLogOutcome({ ...c, guestsJoined: guests }, a.userId);
        if (!outgoing) {
          if (mine.joinedAt) add('callsAnswered', at.day);
          else if (outcome === 'missed') add('callsMissed', at.day);
          else if (outcome === 'declined') add('callsDeclined', at.day);
        } else if (outcome === 'answered' || othersJoined(c, a.userId)) reachedMine.add(at.day);
        else if (c.unanswered === 'offline' || c.unanswered === 'unreachable')
          add('callsFailed', at.day);
        if (outcome === 'unanswered' && at.day >= r.from) {
          const k = c.unanswered ?? 'cancelled';
          reasons.set(k, (reasons.get(k) ?? 0) + 1);
        }
        const secs = secondsIn(c, a.userId, now);
        if (secs > 0) {
          connected.add(at.day);
          (hours[at.day] ??= []).push(at.hour);
          add('callSeconds', at.day, secs);
        }
      }

      // Screen shares and lost connections, from the calls' own event log.
      const callIds = calls.map((c) => c._id);
      if (callIds.length) {
        const events = await t.call_events
          .find(
            {
              callId: { $in: callIds },
              userId: a.userId,
              type: { $in: ['screen.started', 'person.dropped'] },
            } as never,
            { projection: { type: 1, at: 1 }, limit: MAX_CALLS },
          )
          .toArray();
        for (const e of events)
          add(e.type === 'screen.started' ? 'callsScreen' : 'callDrops', localTime(e.at, s.tz).day);
      }

      // Meetings: attended means joining its call around its time.
      const list = await t.meetings
        .find(
          {
            startsAt: { $gte: from, $lt: s.end },
            $or: [{ organizerId: a.userId }, { 'attendees.userId': a.userId }],
          },
          { sort: { startsAt: -1 }, limit: 5000, maxTimeMS: MAX_MS },
        )
        .toArray();
      const rooms = [...new Set(list.map((m) => m.conversationId))];
      const meetingCalls = rooms.length
        ? await t.calls
            .find(
              {
                conversationId: { $in: rooms },
                startedAt: {
                  $gte: new Date(from.getTime() - MEETING_EARLY_MS),
                  $lt: new Date(s.end.getTime() + 86_400_000),
                },
              },
              {
                projection: { conversationId: 1, startedAt: 1, endedAt: 1, participants: 1 },
                limit: MAX_CALLS,
                maxTimeMS: MAX_MS,
              },
            )
            .toArray()
        : [];
      const held: { conversationId: string; from: Date; to: Date; day: string }[] = [];
      const callsOf = Map.groupBy(meetingCalls, (c) => c.conversationId);
      for (const m of list) {
        const day = localTime(m.startsAt, s.tz).day;
        const organizer = m.organizerId === a.userId;
        if (m.status === 'cancelled') {
          if (organizer) add('meetingsCancelled', day);
          continue;
        }
        if (organizer) add('meetingsCreated', day);
        const window = [m.startsAt.getTime() - MEETING_EARLY_MS, m.endsAt.getTime()];
        const during = (callsOf.get(m.conversationId) ?? []).filter(
          (c) => c.startedAt.getTime() >= window[0]! && c.startedAt.getTime() <= window[1]!,
        );
        const joined = new Set(
          during.flatMap((c) => c.participants.filter((p) => p.joinedAt).map((p) => p.userId)),
        );
        if (!joined.size) continue;
        const secs = during.reduce((n, c) => n + secondsIn(c, a.userId, now), 0);
        const attended = joined.has(a.userId);
        if (organizer) add('meetingsCompleted', day);
        if (attended) {
          add('meetingsAttended', day);
          add('meetingSeconds', day, secs);
        } else if (
          m.endsAt < now &&
          m.attendees.find((x) => x.userId === a.userId)?.response !== 'declined'
        )
          add('meetingsMissed', day);
        const invited = new Set([m.organizerId, ...m.attendees.map((x) => x.userId)]);
        const came = [...invited].filter((id) => joined.has(id)).length;
        if (organizer) {
          const x = day >= r.from ? attendance.now : attendance.before;
          x[0]! += came;
          x[1]! += invited.size;
        }
        held.push({ conversationId: m.conversationId, from: m.startsAt, to: m.endsAt, day });
        if (day >= r.from)
          meetings.push({
            meetingId: m._id,
            title: m.title,
            startsAt: m.startsAt.toISOString(),
            invited: invited.size,
            joined: came,
            seconds: secs,
            attended,
            organizer,
          });
      }
      if (held.length) {
        const files = await t.messages
          .find(
            {
              $or: held.slice(0, 200).map((h) => ({
                conversationId: h.conversationId,
                createdAt: { $gte: h.from, $lte: h.to },
              })),
              'attachments.0': { $exists: true },
            } as never,
            { projection: { attachments: 1, createdAt: 1 }, limit: 2000, maxTimeMS: MAX_MS },
          )
          .toArray();
        for (const f of files)
          add('meetingFiles', localTime(f.createdAt, s.tz).day, f.attachments?.length ?? 0);
      }
    }

    const metrics: Fact['metrics'] = {};
    for (const id of ids) metrics[id] = T[id]!.value();
    const out = T.callsOutgoing!;
    metrics.callAverage = only(
      connected.total ? Math.round(T.callSeconds!.total / connected.total) : null,
      connected.totalBefore ? Math.round(T.callSeconds!.totalBefore / connected.totalBefore) : null,
    );
    metrics.callSuccessRate = only(
      share(reachedMine.total, out.total),
      share(reachedMine.totalBefore, out.totalBefore),
    );
    const att = T.meetingsAttended!;
    metrics.meetingAverage = only(
      att.total ? Math.round(T.meetingSeconds!.total / att.total) : null,
      att.totalBefore ? Math.round(T.meetingSeconds!.totalBefore / att.totalBefore) : null,
    );
    metrics.meetingAttendance = only(
      share(attendance.now[0]!, attendance.now[1]!),
      share(attendance.before[0]!, attendance.before[1]!),
    );
    meetings.sort((x, y) => y.startsAt.localeCompare(x.startsAt));
    const REASON: Record<string, string> = {
      no_answer: 'No answer',
      busy: 'Busy',
      declined: 'Declined',
      offline: 'Offline',
      unreachable: 'Unreachable',
      cancelled: 'You hung up first',
    };
    return {
      metrics,
      breakdowns: {
        callOutcomes: {
          title: 'How your calls went',
          items: items([
            ['reached', 'Outgoing, connected', reachedMine.total],
            ['unanswered', 'Outgoing, not connected', out.total - reachedMine.total],
            ['answered', 'Incoming, answered', T.callsAnswered!.total],
            ['missed', 'Incoming, missed', T.callsMissed!.total],
            ['declined', 'Incoming, declined', T.callsDeclined!.total],
          ]),
        },
        callReasons: {
          title: 'Why outgoing calls did not connect',
          items: [...reasons]
            .map(([key, count]) => ({ key, label: REASON[key] ?? key, count }))
            .sort((x, y) => y.count - x.count),
        },
      },
      heatmaps: { calls: { title: 'When you are on calls', noun: 'calls', grid: heat } },
      meetings: meetings.slice(0, 50),
      hours,
      callsConnected: connected.value(),
    };
  }

  // ─── tasks and approvals ──────────────────────────────────────────────────

  async tasks(accounts: HubAccount[], s: Span): Promise<Fact> {
    const done = new Tally(s.range);
    const created = new Tally(s.range);
    const decided = new Tally(s.range);
    const due = { now: [0, 0], before: [0, 0] };
    let any = false;
    for (const a of accounts) {
      if (a.network) continue;
      any = true;
      const w = this.work.for(a.tenantId);
      const within = { $gte: s.start, $lt: s.end };
      const [finished, made, approvals] = await Promise.all([
        w.tasks
          .find({ assigneeIds: a.userId, completedAt: within, status: 'done' } as never, {
            projection: { completedAt: 1, dueAt: 1 },
            limit: MAX_CALLS,
          })
          .toArray(),
        w.tasks
          .find({ createdBy: a.userId, createdAt: within } as never, {
            projection: { createdAt: 1 },
            limit: MAX_CALLS,
          })
          .toArray(),
        w.approvals
          .find({ decisions: { $elemMatch: { userId: a.userId, at: within } } } as never, {
            projection: { decisions: 1 },
            limit: MAX_CALLS,
          })
          .toArray(),
      ]);
      for (const x of finished) {
        const day = localTime(x.completedAt!, s.tz).day;
        done.add(day);
        if (x.dueAt) {
          const d = day >= s.range.from ? due.now : due.before;
          d[1]!++;
          if (x.completedAt! <= x.dueAt) d[0]!++;
        }
      }
      for (const x of made) created.add(localTime(x.createdAt, s.tz).day);
      for (const x of approvals)
        for (const d of x.decisions)
          if (d.userId === a.userId && d.at >= s.start && d.at < s.end)
            decided.add(localTime(d.at, s.tz).day);
    }
    if (!any) return { metrics: {}, breakdowns: {}, heatmaps: {} };
    return {
      metrics: {
        tasksCompleted: done.value(),
        tasksCreated: created.value(),
        approvalsDecided: decided.value(),
        tasksOnTime: only(share(due.now[0]!, due.now[1]!), share(due.before[0]!, due.before[1]!)),
      },
      breakdowns: {},
      heatmaps: {},
    };
  }

  /** What counts as an active day, from facts already computed. */
  productivity(facts: Fact[], s: Span): Fact {
    const m = Object.assign({}, ...facts.map((f) => f.metrics)) as Fact['metrics'];
    const kinds: [string, string, HubMetricValue | undefined][] = [
      ['messages', 'Messages sent', m.messagesSent],
      ['calls', 'Calls joined', facts.find((f) => f.callsConnected)?.callsConnected],
      ['tasks', 'Tasks finished', m.tasksCompleted],
      ['approvals', 'Approvals decided', m.approvalsDecided],
      ['posts', 'Posts published', m.postsPublished],
      ['stories', 'Stories published', m.storiesPublished],
    ];
    const hours = (from: string, to: string) => {
      const seen = new Map<string, Set<number>>();
      for (const f of facts)
        for (const [day, hs] of Object.entries(f.hours ?? {}))
          if (day >= from && day <= to) {
            if (!seen.has(day)) seen.set(day, new Set());
            for (const h of hs) seen.get(day)!.add(h);
          }
      return ratio(
        [...seen.values()].reduce((n, x) => n + x.size, 0),
        seen.size,
      );
    };
    const add = (side: 'series' | 'previousSeries', len: number) =>
      Array.from({ length: len }, (_, i) =>
        kinds.reduce((n, [, , v]) => n + (v?.[side]?.[i] ?? 0), 0),
      );
    const now = add('series', s.range.days);
    const before = add('previousSeries', dayDiff(s.range.compareFrom, s.range.compareTo) + 1);
    const active = (xs: number[]) => xs.map((x): number => (x > 0 ? 1 : 0));
    const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    const a = active(now);
    const b = active(before);
    const weekday = now.reduce((acc, n, i) => {
      acc[weekdayOf(addDays(s.range.from, i))]! += n;
      return acc;
    }, Array<number>(7).fill(0));
    const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return {
      metrics: {
        activeDays: { value: total(a), previous: total(b), series: a, previousSeries: b },
        consistency: only(share(total(a), a.length), share(total(b), b.length)),
        actionsCompleted: {
          value: total(now),
          previous: total(before),
          series: now,
          previousSeries: before,
        },
        activeHours: only(
          hours(s.range.from, s.range.to),
          hours(s.range.compareFrom, s.range.compareTo),
        ),
      },
      breakdowns: {
        actions: {
          title: 'What you completed',
          items: items(kinds.map(([id, label, v]) => [id, label, v?.value ?? 0])),
        },
        weekdays: {
          title: 'Actions by weekday',
          items: [1, 2, 3, 4, 5, 6, 0].map((d) => ({
            key: String(d),
            label: DAYS[d]!,
            count: weekday[d]!,
          })),
        },
      },
      heatmaps: {},
    };
  }
}

const othersJoined = (c: Pick<CallDoc, 'participants'>, me: string) =>
  c.participants.some((p) => p.userId !== me && p.joinedAt);

/** Seconds between joining and leaving (or the call's end); a call still running counts so far. */
function secondsIn(c: Pick<CallDoc, 'participants' | 'endedAt'>, userId: string, now: Date) {
  const p = c.participants.find((x) => x.userId === userId);
  if (!p?.joinedAt) return 0;
  const end = p.leftAt && p.leftAt > p.joinedAt ? p.leftAt : (c.endedAt ?? now);
  return Math.max(0, Math.round((end.getTime() - p.joinedAt.getTime()) / 1000));
}
