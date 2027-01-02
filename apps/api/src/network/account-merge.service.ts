import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { SAMPLEDGE_PROVIDER } from '@sampledge/contracts';
import { MongoServerError, type Collection, type Db, type Document } from 'mongodb';
import type { Redis } from 'ioredis';
import type {
  AccountMergeBlock,
  AccountMergeCounts,
  AccountMergePreview,
  AccountMergeRecord,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import { AppError, notFound } from '../common/errors.js';
import { complianceStore } from '../compliance/store.js';
import { MONGO_DB } from '../database/database.module.js';
import type { NetworkProfileDoc, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { withLock } from '../redis/lock.js';
import { REDIS } from '../redis/redis.module.js';
import {
  MERGE_GROUPS,
  MERGE_PAIRS,
  MERGE_PATHS,
  MERGE_SKIPS,
  MERGE_TOGETHER,
  isGameOfBoth,
  renamed,
} from './account-merge-data.js';
import { DiscoveryIndexer } from './discovery-index.js';
import { EmailKeys } from './email-keys.service.js';
import { NetworkGate } from './network-gate.js';
import { NetworkTenant } from './network-tenant.js';

const DAY_MS = 86_400_000;
export const MERGE_UNDO_DAYS = 30;

/** `admin`: MADP or the console decided. `member`: the person proved that both accounts are theirs. */
export interface MergeBy {
  kind: 'admin' | 'member';
  id: string;
}

interface MergeDoc {
  _id: string;
  from: string;
  keep: string;
  by: MergeBy;
  reason: string;
  /** The chats the other account was in, so a run that stopped half way finds them again. */
  chats: string[];
  /** Present while the two are one: an account is joined into another only once. */
  open?: true;
  state: 'running' | 'done' | 'undone';
  counts: AccountMergeCounts;
  at: Date;
  undoUntil: Date;
  undoneAt: Date | null;
  /** What could not be put back, because it changed since. */
  leftAsIs?: number;
}

/** One change, written down before it is made. */
type Step = { _id: string; mergeId: string; n: number; col: string; expiresAt: Date } & (
  | { op: 'set'; id: unknown; old: Document; now: Document }
  | { op: 'drop'; doc: Document }
  | { op: 'move'; id: unknown; doc: Document }
);

interface Side {
  user: UserDoc;
  profile: NetworkProfileDoc;
  kind: 'signup' | 'work' | 'panel';
}

/**
 * Two accounts of one person in the Network become one (docs/network.md → One e-mail, one account).
 * Everything the other account has gets the kept account's id; nothing is copied or sent again.
 * Every change is written down first, so it can be undone for 30 days, and a run that stopped is
 * finished by starting it again.
 */
@Injectable()
export class AccountMerge {
  private readonly log = new Logger('AccountMerge');
  private readonly merges: Collection<MergeDoc>;
  private readonly steps: Collection<Step>;

  constructor(
    @Inject(MONGO_DB) private readonly raw: Db,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly emails: EmailKeys,
    private readonly sessions: SessionService,
    private readonly gate: NetworkGate,
    private readonly indexer: DiscoveryIndexer,
    private readonly audit: AuditService,
  ) {
    this.merges = raw.collection('account_merges');
    this.steps = raw.collection('account_merge_log');
  }

  // ─── looking first ──────────────────────────────────────────────────────────

  private async side(userId: string): Promise<Side> {
    const net = await this.network.scoped();
    const [user, profile] = await Promise.all([
      net.users.findOne({ _id: userId }),
      net.network_profiles.findOne({ userId }),
    ]);
    if (!user || !profile || user.deletedAt || user.mergedInto) throw notFound('Account');
    return {
      user,
      profile,
      kind: profile.kind === 'work' ? 'work' : profile.panel ? 'panel' : 'signup',
    };
  }

  private async countsOf(userId: string): Promise<AccountMergeCounts> {
    const tenantId = await this.network.id();
    const out: AccountMergeCounts = {
      chats: 0,
      messages: 0,
      connections: 0,
      posts: 0,
      follows: 0,
      games: 0,
      points: 0,
    };
    const field: Record<string, string[]> = {
      messages: ['senderId'],
      network_follows: ['followerId'],
      jobs: ['creatorId'],
      cp_posts: ['createdBy'],
      posts: ['authorId'],
      network_statuses: ['authorId'],
      game_matches: ['playerIds'],
    };
    await Promise.all(
      Object.entries(MERGE_GROUPS).flatMap(([group, names]) =>
        names.map(async (name) => {
          const n = await this.raw.collection(name).countDocuments({
            tenantId,
            $or: (field[name] ?? ['userId']).map((f) => ({ [f]: userId })),
          });
          out[group as keyof AccountMergeCounts] += n;
        }),
      ),
    );
    const net = await this.network.scoped();
    const points = await net.reward_profiles.findOne({ userId }, { projection: { xp: 1 } });
    out.points = Math.round(points?.xp ?? 0);
    return out;
  }

  /**
   * Which of the two stays: the one a person signs in to with their own e-mail before one that only a
   * panel opens (or nothing could be signed in to any more), then the more active, then the older.
   */
  private static order(a: Side, b: Side, ca: AccountMergeCounts, cb: AccountMergeCounts): number {
    const own = (s: Side) => (s.kind === 'panel' ? 1 : 0);
    const use = (c: AccountMergeCounts) =>
      c.connections * 5 + c.messages + c.posts * 3 + c.points / 10;
    return (
      own(a) - own(b) ||
      use(cb) - use(ca) ||
      a.user.createdAt.getTime() - b.user.createdAt.getTime() ||
      (a.user._id < b.user._id ? -1 : 1)
    );
  }

  private async blocks(sides: Side[], by: MergeBy['kind']): Promise<AccountMergeBlock[]> {
    const out = new Set<AccountMergeBlock>();
    for (const { user, profile, kind } of sides) {
      if (profile.panel?.audience === 'teen') out.add('teen');
      if ((profile.suspendedAt && !profile.accountOff) || (await this.locked(user._id)))
        out.add('suspended');
      if (by === 'admin') {
        // An organization, or a second step at sign-in: only the person can show that it is theirs.
        if (kind === 'work' || profile.homeTenantId) out.add('work');
        if (user.mfa) out.add('mfa');
      }
    }
    const tenantId = await this.network.id();
    const holds = await complianceStore(this.db, tenantId)
      .holds.find({ status: 'active' })
      .toArray();
    if (holds.some((h) => h.scope.all || sides.some((s) => h.scope.userIds.includes(s.user._id))))
      out.add('legal_hold');
    return [...out];
  }
  private async locked(userId: string): Promise<boolean> {
    const d = await this.raw
      .collection<{ _id: string; banned?: unknown; lock?: unknown }>('safety_accounts')
      .findOne({ _id: `${await this.network.id()}:${userId}` });
    return !!(d?.banned || d?.lock);
  }

  async preview(a: string, b: string, by: MergeBy['kind']): Promise<AccountMergePreview> {
    if (a === b) throw new AppError('VALIDATION_FAILED', 'These are the same account');
    const [x, y, cx, cy] = await Promise.all([
      this.side(a),
      this.side(b),
      this.countsOf(a),
      this.countsOf(b),
    ]);
    const first = AccountMerge.order(x, y, cx, cy) <= 0;
    const view = (s: Side, counts: AccountMergeCounts) => ({
      userId: s.user._id,
      displayName: s.profile.displayName,
      kind: s.kind,
      createdAt: s.user.createdAt.toISOString(),
      counts,
    });
    return {
      keep: first ? view(x, cx) : view(y, cy),
      from: first ? view(y, cy) : view(x, cx),
      blocks: await this.blocks([x, y], by),
      undoDays: MERGE_UNDO_DAYS,
    };
  }

  // ─── joining ────────────────────────────────────────────────────────────────

  /** `keep`: only when the person chose it by signing in to it; otherwise order() decides. */
  async merge(
    a: string,
    b: string,
    by: MergeBy,
    reason: string,
    keep?: string,
  ): Promise<AccountMergeRecord> {
    return withLock(
      this.redis,
      'account-merge',
      async () => {
        const half = await this.merges.findOne({
          open: true,
          state: 'running',
          $or: [
            { from: a, keep: b },
            { from: b, keep: a },
          ],
        });
        if (half) return this.finish(half);
        const p = await this.preview(a, b, by.kind);
        if (p.blocks.length)
          throw new AppError('CONFLICT', 'These two accounts can’t be joined here', {
            reason: p.blocks[0],
          });
        const kept = keep ?? p.keep.userId;
        const from = kept === a ? b : a;
        const net = await this.network.scoped();
        const at = new Date();
        const doc: MergeDoc = {
          _id: randomUUID(),
          from,
          keep: kept,
          by,
          reason: reason.slice(0, 300),
          chats: (
            await net.conversation_members
              .find({ userId: from }, { projection: { conversationId: 1 } })
              .toArray()
          ).map((m) => m.conversationId),
          open: true,
          state: 'running',
          counts: (p.from.userId === from ? p.from : p.keep).counts,
          at,
          undoUntil: new Date(at.getTime() + MERGE_UNDO_DAYS * DAY_MS),
          undoneAt: null,
        };
        await this.merges.insertOne(doc);
        return this.finish(doc);
      },
      { ttlMs: 10 * 60_000, waitMs: 20_000 },
    );
  }

  private async finish(m: MergeDoc): Promise<AccountMergeRecord> {
    const tenantId = await this.network.id();
    const { from, keep } = m;
    let n = await this.steps.countDocuments({ mergeId: m._id });
    // `undoUntil` plus a week, so an undo on the last day still finds everything.
    const expiresAt = new Date(m.undoUntil.getTime() + 7 * DAY_MS);
    const note = async (s: Record<string, unknown>) => {
      await this.steps.insertOne({
        ...s,
        _id: randomUUID(),
        mergeId: m._id,
        n: n++,
        expiresAt,
      } as unknown as Step);
    };
    const set = async (col: Collection<Document>, d: Document, change: Document) => {
      const now = Object.fromEntries(
        Object.entries(change).filter(([k, v]) => !isDeepStrictEqual(d[k], v)),
      );
      if (!Object.keys(now).length) return;
      const old = Object.fromEntries(Object.keys(now).map((k) => [k, d[k] ?? null]));
      const gone = Object.keys(now).filter((k) => !(k in d));
      await note({ op: 'set', col: col.collectionName, id: d._id, old, now, gone });
      await col.updateOne({ _id: d._id }, { $set: now });
    };
    const drop = async (col: Collection<Document>, d: Document) => {
      await note({ op: 'drop', col: col.collectionName, doc: d });
      await col.deleteOne({ _id: d._id });
    };

    // 1. The other account closes first, so nothing new is written to it.
    const users = this.raw.collection<Document>('users');
    const u = (await users.findOne({ _id: from as never }))!;
    await set(users, u, {
      status: 'deactivated',
      mergedInto: keep,
      email: `merged+${from}@deleted.invalid`,
      passwordUnset: true,
    });
    await this.sessions.revokeAllForUser(tenantId, from, 'account_merged');
    if (m.by.kind === 'admin') await this.lockSignIn(m, set, drop);

    // 2. Everything that names it.
    for (const { name } of await this.raw.listCollections({}, { nameOnly: true }).toArray()) {
      if (MERGE_SKIPS.has(name) || name.startsWith('system.')) continue;
      const col = this.raw.collection<Document>(name);
      const pair = MERGE_PAIRS[name];
      const where = this.whereOf(name, from, tenantId, m.chats);
      for await (const d of col.find(where)) {
        if (pair && pair.every((f) => d[f] === from || d[f] === keep)) {
          await drop(col, d);
          continue;
        }
        if (isGameOfBoth(name, d, from, keep)) continue;
        // The chat the two accounts had with each other closes.
        if (name === 'conversations' && d.kind === 'dm') {
          const ids = String(d.dmKey ?? '').split(':');
          if (ids.includes(from) && ids.includes(keep)) {
            await set(col, d, {
              deletedAt: new Date(),
              deletedDmKey: d.dmKey,
              dmKey: `joined:${d._id}`,
            });
            continue;
          }
        }
        const next = renamed(d, from, keep) as Document;
        if (next === d) continue;
        if (next._id !== d._id) {
          const have = await col.findOne({ _id: next._id });
          if (have) {
            const more = MERGE_TOGETHER[name]?.(have, d);
            if (more) await set(col, have, more);
            await drop(col, d);
          } else {
            await note({ op: 'move', col: name, id: next._id, doc: d });
            await col.insertOne(next);
            await col.deleteOne({ _id: d._id });
          }
          continue;
        }
        try {
          await this.trySet(col, d, next, note);
        } catch (e) {
          if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
          if (name === 'conversations') {
            // Both had a chat with the same person: both stay, the second beside the first.
            await set(col, d, { ...next, dmKey: `${next.dmKey}:joined-${d._id}` });
            continue;
          }
          const have = e.keyValue ? await col.findOne(e.keyValue as Document) : null;
          const more = have && MERGE_TOGETHER[name]?.(have, d);
          if (have && more) await set(col, have, more);
          await drop(col, d);
        }
      }
    }

    // 3. Its profile goes, so nobody finds the person twice; its e-mails belong to the kept account.
    const profiles = this.raw.collection<Document>('network_profiles');
    for (const p of await profiles.find({ tenantId, userId: from }).toArray())
      await drop(profiles, p);
    const keys = await this.emails.move(from, keep);
    if (keys.length) await note({ op: 'keys', col: 'network_email_keys', keys });
    await this.emails.forgetTwins(from, keep);

    await this.merges.updateOne({ _id: m._id }, { $set: { state: 'done' } });
    await this.refresh([from, keep]);
    await this.audit.record({
      tenantId,
      actorId: m.by.kind === 'member' ? keep : null,
      action: 'network.accounts_joined',
      target: { type: 'user', id: keep },
      metadata: { from, by: m.by.id, reason: m.reason, mergeId: m._id },
    });
    return this.view((await this.merges.findOne({ _id: m._id }))!);
  }

  private async trySet(
    col: Collection<Document>,
    d: Document,
    next: Document,
    note: (s: Record<string, unknown>) => Promise<void>,
  ) {
    const now = Object.fromEntries(Object.entries(next).filter(([k, v]) => d[k] !== v));
    const old = Object.fromEntries(Object.keys(now).map((k) => [k, d[k]]));
    await note({ op: 'set', col: col.collectionName, id: d._id, old, now, gone: [] });
    await col.updateOne({ _id: d._id }, { $set: now });
  }

  /**
   * An admin can't know who made a sign-up whose e-mail was never checked. So nobody stays signed in,
   * the password has to be set again by e-mail, and a Google account or the like stays only when it has
   * the same mailbox.
   */
  private async lockSignIn(
    m: MergeDoc,
    set: (c: Collection<Document>, d: Document, change: Document) => Promise<void>,
    drop: (c: Collection<Document>, d: Document) => Promise<void>,
  ) {
    const tenantId = await this.network.id();
    const users = this.raw.collection<Document>('users');
    const kept = (await users.findOne({ _id: m.keep as never }))!;
    await set(users, kept, { passwordHash: await this.nobody(), passwordUnset: true });
    await this.sessions.revokeAllForUser(tenantId, m.keep, 'account_merged');
    const mailbox = await this.emails.keyOf(String(kept.email));
    const col = this.raw.collection<Document>('social_identities');
    for (const s of await col.find({ tenantId, userId: { $in: [m.from, m.keep] } }).toArray()) {
      const same =
        s.emailVerified === true &&
        !!mailbox &&
        (await this.emails.keyOf(String(s.email))) === mailbox;
      // An account has one Sampledge account: the one of the account that stays.
      const second =
        s.provider === SAMPLEDGE_PROVIDER &&
        s.userId === m.from &&
        (await col.findOne({ tenantId, userId: m.keep, provider: SAMPLEDGE_PROVIDER }));
      if (!same || second) await drop(col, s);
      else if (s.userId === m.from) await set(col, s, { userId: m.keep });
    }
  }
  private async nobody(): Promise<string> {
    const { unusablePasswordHash } = await import('../auth/auth.service.js');
    return unusablePasswordHash();
  }

  private whereOf(name: string, from: string, tenantId: string, chats: string[]): Document {
    const ids = [from, `${tenantId}:${from}`];
    const any = { $or: MERGE_PATHS.map((p) => ({ [p]: { $in: ids } })) };
    // Reactions and mentions are only in chats they were in; this one grows without end.
    if (name === 'messages')
      return { tenantId, $or: [{ senderId: from }, { conversationId: { $in: chats }, ...any }] };
    if (name === 'conversations') return { _id: { $in: chats } };
    return any;
  }

  private async refresh(ids: string[]) {
    const tenantId = await this.network.id();
    for (const id of ids) {
      this.gate.forget(id);
      this.sessions.invalidateMember(tenantId, id);
      await this.indexer.reindex(id);
    }
  }

  // ─── undoing ────────────────────────────────────────────────────────────────

  async undo(id: string, by: MergeBy, reason: string): Promise<AccountMergeRecord> {
    return withLock(
      this.redis,
      'account-merge',
      async () => {
        const m = await this.merges.findOne({ _id: id });
        if (!m) throw notFound('Record');
        if (m.state === 'undone') return this.view(m);
        if (m.undoUntil.getTime() < Date.now())
          throw new AppError('CONFLICT', 'The 30 days to undo this are over', {
            reason: 'too_late',
          });
        const kept = await this.raw.collection<Document>('users').findOne({ _id: m.keep as never });
        if (!kept || kept.deletedAt || kept.mergedInto)
          throw new AppError('CONFLICT', 'The account that was kept is gone or was joined again', {
            reason: 'kept_gone',
          });
        let left = 0;
        // Closed to both while the pieces go back.
        await this.sessions.revokeAllForUser(await this.network.id(), m.keep, 'account_split');
        for await (const s of this.steps.find({ mergeId: id }).sort({ n: -1 }))
          left += await this.back(s as unknown as Step & { gone?: string[]; keys?: string[] }, m);
        await this.merges.updateOne(
          { _id: id },
          { $set: { state: 'undone', undoneAt: new Date(), leftAsIs: left }, $unset: { open: '' } },
        );
        await this.steps.deleteMany({ mergeId: id });
        await this.refresh([m.from, m.keep]);
        await this.emails.noteTwin(m.keep, m.from);
        await this.audit.record({
          tenantId: await this.network.id(),
          actorId: null,
          action: 'network.accounts_split',
          target: { type: 'user', id: m.keep },
          metadata: { from: m.from, by: by.id, reason: reason.slice(0, 300), mergeId: id, left },
        });
        return this.view((await this.merges.findOne({ _id: id }))!);
      },
      { ttlMs: 10 * 60_000, waitMs: 20_000 },
    );
  }

  /** Puts one change back. Answers 1 when it changed since and stays as it is now. */
  private async back(
    s: Omit<Step, 'op'> & {
      op: string;
      id?: unknown;
      doc?: Document;
      old?: Document;
      now?: Document;
      gone?: string[];
      keys?: string[];
    },
    m: MergeDoc,
  ): Promise<number> {
    if (s.op === 'keys') {
      await this.emails.moveBack(s.keys ?? [], m.keep, m.from);
      return 0;
    }
    const col = this.raw.collection<Document>(s.col);
    try {
      if (s.op === 'drop') {
        await col.updateOne({ _id: s.doc!._id }, { $setOnInsert: s.doc! }, { upsert: true });
        return 0;
      }
      if (s.op === 'move') {
        await col.deleteOne({ _id: s.id as never });
        await col.updateOne({ _id: s.doc!._id }, { $setOnInsert: s.doc! }, { upsert: true });
        return 0;
      }
      const d = await col.findOne({ _id: s.id as never });
      if (!d) return 1;
      const put: Document = {};
      let left = 0;
      for (const [k, now] of Object.entries(s.now!)) {
        const old = s.old![k];
        if (isDeepStrictEqual(d[k], old)) continue;
        if (isDeepStrictEqual(d[k], now)) put[k] = old;
        // Points or a count that went on: only what came from the other account goes back.
        else if (typeof d[k] === 'number' && typeof now === 'number')
          put[k] = Math.max(0, d[k] - (now - (typeof old === 'number' ? old : 0)));
        else left = 1;
      }
      const unset = (s.gone ?? []).filter((k) => k in put && s.old![k] === null);
      for (const k of unset) delete put[k];
      if (Object.keys(put).length || unset.length)
        await col.updateOne(
          { _id: d._id },
          {
            ...(Object.keys(put).length ? { $set: put } : {}),
            ...(unset.length ? { $unset: Object.fromEntries(unset.map((k) => [k, ''])) } : {}),
          },
        );
      return left;
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      this.log.warn(`undo ${m._id}: ${s.col} stays as it is`);
      return 1;
    }
  }

  // ─── the record ─────────────────────────────────────────────────────────────

  async records(
    page: number,
    size: number,
  ): Promise<{ total: number; merges: AccountMergeRecord[] }> {
    const [total, rows] = await Promise.all([
      this.merges.countDocuments({}),
      this.merges
        .find({})
        .sort({ at: -1, _id: 1 })
        .skip((page - 1) * size)
        .limit(size)
        .toArray(),
    ]);
    return { total, merges: await Promise.all(rows.map((r) => this.view(r))) };
  }

  private async view(m: MergeDoc): Promise<AccountMergeRecord> {
    const net = await this.network.scoped();
    const p = await net.network_profiles.findOne(
      { userId: m.keep },
      { projection: { displayName: 1 } },
    );
    return {
      id: m._id,
      keepUserId: m.keep,
      fromUserId: m.from,
      displayName: p?.displayName ?? 'Deleted user',
      by: m.by.kind,
      byId: m.by.id,
      reason: m.reason,
      state: m.state,
      at: m.at.toISOString(),
      undoUntil: m.undoUntil.toISOString(),
      undoneAt: m.undoneAt?.toISOString() ?? null,
      counts: m.counts,
      leftAsIs: m.leftAsIs ?? 0,
    };
  }

  /** The person deleted the kept account: what is left of the joined ones goes as well. */
  async forget(keep: string): Promise<string[]> {
    const rows = await this.merges.find({ keep, open: true }).toArray();
    await this.steps.deleteMany({ mergeId: { $in: rows.map((r) => r._id) } });
    await this.merges.updateMany({ keep }, { $set: { reason: '', undoUntil: new Date(0) } });
    return rows.map((r) => r.from);
  }
}
