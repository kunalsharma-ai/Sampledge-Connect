import { Injectable } from '@nestjs/common';
import type { Document } from 'mongodb';
import { addDays, dayDiff, startOfDayIn, todayIn } from '@sampledge/contracts';
import { TenantDb, type ScopedDb } from '../database/tenant-db.js';
import type { ChatDay, HubAccount } from './hub-types.js';
import { localTime } from './day-math.js';

const MAX_MS = 15_000;
/** Days counted per query, so one never builds a huge result. */
const CHUNK = 62;
const REPLY_LIMIT_S = 24 * 3600;
const MAX_CHATS = 2000;

export interface ChatInfo {
  id: string;
  tenantId: string;
  kind: 'dm' | 'group' | 'channel';
  name: string;
  createdBy: string;
  createdAt: Date;
  joinedAt: Date;
  role: string;
  communityId: string | null;
  lastMessageAt: Date | null;
}

/**
 * Daily messaging summaries (docs/insights.md → Daily summaries). A finished day is counted once
 * and kept as a few numbers, so a year of history is a small read instead of a scan of every
 * message, and stays right after messages are deleted. Today and yesterday are always counted
 * live. Message text never leaves the database: links are detected there as yes or no.
 */
@Injectable()
export class ChatDaysService {
  private readonly running = new Map<string, Promise<void>>();
  constructor(private readonly db: TenantDb) {}

  /** The person's chats in one account (their notes to self and game rooms are not chats). */
  async chats(a: HubAccount): Promise<ChatInfo[]> {
    const t = this.db.for(a.tenantId);
    const mine = await t.conversation_members
      .find(
        { userId: a.userId },
        { projection: { conversationId: 1, role: 1, joinedAt: 1 }, limit: 5000 },
      )
      .toArray();
    const by = new Map(mine.map((m) => [m.conversationId, m]));
    if (!by.size) return [];
    const convs = await t.conversations
      .find({ _id: { $in: [...by.keys()] }, kind: { $ne: 'personal' }, deletedAt: null } as never, {
        projection: {
          kind: 1,
          name: 1,
          createdBy: 1,
          createdAt: 1,
          communityId: 1,
          gameRoomId: 1,
          lastMessageAt: 1,
        },
        sort: { lastMessageAt: -1 },
        limit: MAX_CHATS,
      })
      .toArray();
    return convs
      .filter((c) => !c.gameRoomId)
      .map((c) => ({
        id: c._id,
        tenantId: a.tenantId,
        kind: c.kind === 'dm' ? 'dm' : c.kind === 'group' ? 'group' : 'channel',
        name: c.name ?? 'Group',
        createdBy: c.createdBy,
        createdAt: c.createdAt,
        joinedAt: by.get(c._id)!.joinedAt,
        role: by.get(c._id)!.role,
        communityId: c.communityId ?? null,
        lastMessageAt: c.lastMessageAt,
      }));
  }

  /** Every day with messages from `from` to `to` (days without any are absent). */
  async days(
    a: HubAccount,
    chats: ChatInfo[],
    tz: string,
    fromDay: string,
    toDay: string,
  ): Promise<Map<string, ChatDay>> {
    const from = a.keepFrom && a.keepFrom > fromDay ? a.keepFrom : fromDay;
    if (from > toDay) return new Map();
    const t = this.db.for(a.tenantId);
    const closed = addDays(todayIn(tz), -2);
    const out = new Map<string, ChatDay>();
    if (from <= closed) {
      const last = toDay < closed ? toDay : closed;
      const key = `${a.tenantId}:${a.userId}:${tz}`;
      // Two screens asking at once share the work.
      const before = this.running.get(key) ?? Promise.resolve();
      const run = before.catch(() => undefined).then(() => this.fill(t, a, chats, tz, from, last));
      this.running.set(key, run);
      try {
        await run;
      } finally {
        if (this.running.get(key) === run) this.running.delete(key);
      }
      const rows = await t.insight_days
        .find({ userId: a.userId, tz, day: { $gte: from, $lte: last } })
        .toArray();
      for (const r of rows) if (r.n) out.set(r.day, r.n);
    }
    const live = from > closed ? from : addDays(closed, 1);
    if (live <= toDay)
      for (const [d, n] of await this.count(t, a, chats, tz, live, toDay)) out.set(d, n);
    return out;
  }

  /** Counts the finished days that aren't kept yet; what is kept is always one unbroken run. */
  private async fill(
    t: ScopedDb,
    a: HubAccount,
    chats: ChatInfo[],
    tz: string,
    from: string,
    to: string,
  ) {
    const span = await t.insight_days.findOne({ userId: a.userId, tz, day: 'span' });
    const gaps: [string, string][] = [];
    let first = from;
    let last = to;
    if (span?.from && span.to) {
      if (from < span.from) gaps.push([from, addDays(span.from, -1)]);
      if (to > span.to) gaps.push([addDays(span.to, 1), to]);
      first = from < span.from ? from : span.from;
      last = to > span.to ? to : span.to;
    } else gaps.push([from, to]);
    if (!gaps.length) return;
    for (const [f, l] of gaps) {
      for (let d = f; d <= l; d = addDays(d, CHUNK)) {
        const e = addDays(d, CHUNK - 1) < l ? addDays(d, CHUNK - 1) : l;
        for (const [day, n] of await this.count(t, a, chats, tz, d, e))
          await t.insight_days.updateOne(
            { userId: a.userId, tz, day },
            { $set: { n, at: new Date() } },
            { upsert: true },
          );
      }
    }
    await t.insight_days.updateOne(
      { userId: a.userId, tz, day: 'span' },
      { $set: { from: first, to: last, at: new Date() } },
      { upsert: true },
    );
  }

  private async count(
    t: ScopedDb,
    a: HubAccount,
    chats: ChatInfo[],
    tz: string,
    from: string,
    to: string,
  ): Promise<Map<string, ChatDay>> {
    const out = new Map<string, ChatDay>();
    if (!chats.length) return out;
    const start = startOfDayIn(from, tz);
    const end = startOfDayIn(addDays(to, 1), tz);
    const active = chats.filter((c) => c.lastMessageAt && c.lastMessageAt >= start);
    if (!active.length) return out;
    const at = (d: string) => {
      if (!out.has(d)) out.set(d, {});
      return out.get(d)!;
    };
    const opts = { maxTimeMS: MAX_MS, allowDiskUse: true };
    const day = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: tz } };
    const mine = { $eq: ['$senderId', a.userId] };
    const files = { $ifNull: ['$attachments', []] };
    const anyFile = (cond: Document) => ({
      $anyElementTrue: [{ $map: { input: files, as: 'f', in: cond } }],
    });
    const isMedia = {
      $regexMatch: { input: { $ifNull: ['$$f.mimeType', ''] }, regex: '^(image|video)/' },
    };
    const isVoice = { $eq: ['$$f.recording', 'voice'] };
    const reactions = { $ifNull: ['$reactions', []] };
    const one = (cond: Document) => ({ $sum: { $cond: [cond, 1, 0] } });
    const [facet] = await t.messages
      .aggregate<{
        chats: { _id: { d: string; c: string }; s: number; r: number; x: number }[];
        mine: {
          _id: { d: string; h: number };
          n: number;
          vo: number;
          md: number;
          fl: number;
          ln: number;
          rp: number;
          rx: number;
        }[];
      }>(
        [
          {
            $match: {
              conversationId: { $in: active.map((c) => c.id) },
              createdAt: { $gte: start, $lt: end },
              messageType: 'text',
            },
          },
          {
            $facet: {
              chats: [
                {
                  $group: {
                    _id: { d: day, c: '$conversationId' },
                    s: one(mine),
                    r: { $sum: { $cond: [mine, 0, 1] } },
                    x: {
                      $sum: {
                        $sum: {
                          $map: { input: reactions, as: 'e', in: { $size: '$$e.userIds' } },
                        },
                      },
                    },
                  },
                },
              ],
              mine: [
                { $match: { senderId: a.userId } },
                {
                  $group: {
                    _id: { d: day, h: { $hour: { date: '$createdAt', timezone: tz } } },
                    n: { $sum: 1 },
                    vo: one(anyFile(isVoice)),
                    md: one(anyFile({ $and: [isMedia, { $not: [isVoice] }] })),
                    fl: one(anyFile({ $not: [{ $or: [isMedia, isVoice] }] })),
                    ln: one({
                      $regexMatch: {
                        input: {
                          $cond: [
                            { $eq: [{ $type: '$content.text' }, 'string'] },
                            '$content.text',
                            '',
                          ],
                        },
                        regex: '(https?://|www\\.)[^\\s]',
                        options: 'i',
                      },
                    }),
                    rp: one({ $ne: [{ $ifNull: ['$replyToMessageId', null] }, null] }),
                    rx: {
                      $sum: {
                        $sum: {
                          $map: {
                            input: reactions,
                            as: 'e',
                            in: { $size: { $setDifference: ['$$e.userIds', [a.userId]] } },
                          },
                        },
                      },
                    },
                  },
                },
              ],
            },
          },
        ],
        opts,
      )
      .toArray();
    const joined = new Map(active.map((c) => [c.id, localTime(c.joinedAt, tz).day]));
    for (const r of facet!.chats) {
      // What was said before you joined was not sent to you.
      const received = r._id.d >= (joined.get(r._id.c) ?? '') ? r.r : 0;
      if (!r.s && !received) continue;
      const d = at(r._id.d);
      d.s = (d.s ?? 0) + r.s;
      d.r = (d.r ?? 0) + received;
      (d.c ??= {})[r._id.c] = [r.s, received, r.x];
    }
    for (const r of facet!.mine) {
      const d = at(r._id.d);
      (d.h ??= {})[r._id.h] = r.n;
      for (const k of ['vo', 'md', 'fl', 'ln', 'rp', 'rx'] as const)
        if (r[k]) d[k] = (d[k] ?? 0) + r[k];
    }

    // Reply times: one-to-one chats in order, starting a day early for replies on day one.
    const direct = active.filter((c) => c.kind === 'dm').map((c) => c.id);
    if (direct.length) {
      const cursor = t.messages
        .find(
          {
            conversationId: { $in: direct },
            createdAt: { $gte: new Date(start.getTime() - 86_400_000), $lt: end },
            messageType: 'text',
          },
          {
            projection: { _id: 0, conversationId: 1, senderId: 1, createdAt: 1 },
            sort: { conversationId: 1, createdAt: 1 },
            maxTimeMS: MAX_MS,
          },
        )
        .batchSize(2000);
      let chat = '';
      let waiting: Date | null = null;
      for await (const m of cursor) {
        if (m.conversationId !== chat) {
          chat = m.conversationId;
          waiting = null;
        }
        if (m.senderId !== a.userId) {
          waiting ??= m.createdAt;
          continue;
        }
        if (waiting && m.createdAt >= start) {
          const s = (m.createdAt.getTime() - waiting.getTime()) / 1000;
          if (s <= REPLY_LIMIT_S) {
            const d = at(localTime(m.createdAt, tz).day);
            d.ws = Math.round((d.ws ?? 0) + s);
            d.wn = (d.wn ?? 0) + 1;
          }
        }
        waiting = null;
      }
    }
    return out;
  }

  /** Workspaces that keep a limited history: forget older days. Runs daily (hub.service). */
  async forget(tenantId: string, before: string): Promise<number> {
    const t = this.db.for(tenantId);
    // 'span' sorts after every date, so it is never matched here.
    const r = await t.insight_days.deleteMany({ day: { $lt: before } });
    await t.insight_days.updateMany({ day: 'span', from: { $lt: before } }, [
      { $set: { from: before } },
    ] as never);
    return r.deletedCount;
  }
}

export const daysBetweenInclusive = (a: string, b: string) => dayDiff(a, b) + 1;
