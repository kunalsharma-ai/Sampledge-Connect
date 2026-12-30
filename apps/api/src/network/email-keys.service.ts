import { Inject, Injectable } from '@nestjs/common';
import { MongoServerError, type Collection, type Db } from 'mongodb';
import { MONGO_DB } from '../database/database.module.js';
import { NetworkTenant } from './network-tenant.js';
import { mailboxKey } from './mailbox-key.js';

/** `signup`: their own account. `work`: made for a company login. `panel`: made by MADP. */
export type EmailKeySource = 'signup' | 'work' | 'panel';

export interface EmailKeyDoc {
  /** The keyed hash of the mailbox: one row, one owner. */
  _id: string;
  userId: string;
  source: EmailKeySource;
  at: Date;
  /** When the mailbox was last told that it already has an account. */
  toldAt?: Date;
}

/** Two live accounts with one mailbox: from before this rule, or a panel member with an own sign-up. */
export interface EmailTwinDoc {
  /** The two account ids in order, so a pair is there once. */
  _id: string;
  users: [string, string];
  at: Date;
}
export const twinId = (a: string, b: string) => [a, b].sort().join(':');

/** One e-mail, one account in the Network (docs/network.md → One e-mail, one account). */
@Injectable()
export class EmailKeys {
  private readonly keys: Collection<EmailKeyDoc>;
  private readonly twins: Collection<EmailTwinDoc>;
  private salted: Promise<string> | null = null;

  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    private readonly network: NetworkTenant,
  ) {
    this.keys = db.collection('network_email_keys');
    this.twins = db.collection('network_email_twins');
  }

  /** Made once by migration 207 and never changed: every key depends on it. */
  salt(): Promise<string> {
    this.salted ??= this.db
      .collection<{ _id: string; value: string }>('network_email_salt')
      .findOne({ _id: 'salt' })
      .then((d) => {
        if (!d) throw new Error('network_email_salt is missing: run the migrations');
        return d.value;
      })
      .catch((e: unknown) => {
        this.salted = null;
        throw e;
      });
    return this.salted;
  }

  async keyOf(email: string): Promise<string | null> {
    return mailboxKey(await this.salt(), email);
  }

  /** The live account a mailbox belongs to, or null. */
  async owner(key: string | null): Promise<EmailKeyDoc | null> {
    const row = key ? await this.keys.findOne({ _id: key }) : null;
    return row && (await this.alive(row.userId)) ? row : null;
  }

  /**
   * Takes the mailbox for this account. Answers the other owner when somebody else has it, and null
   * when it is theirs now. Two at the same moment: the database lets one through.
   */
  async claim(
    key: string | null,
    userId: string,
    source: EmailKeySource,
  ): Promise<EmailKeyDoc | null> {
    if (!key) return null;
    for (let i = 0; i < 5; i++) {
      try {
        await this.keys.insertOne({ _id: key, userId, source, at: new Date() });
        return null;
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      }
      const row = await this.keys.findOne({ _id: key });
      if (!row) continue;
      if (row.userId === userId) return null;
      if (await this.alive(row.userId)) return row;
      // The owner deleted their account: whoever sees it first takes over.
      const r = await this.keys.updateOne(
        { _id: key, userId: row.userId },
        { $set: { userId, source, at: new Date() } },
      );
      if (r.modifiedCount) return null;
    }
    throw new Error('The mailbox could not be claimed');
  }

  /** Once a day: a sign-up form must not fill somebody's mailbox. */
  async mayTell(key: string): Promise<boolean> {
    const r = await this.keys.updateOne(
      {
        _id: key,
        $or: [
          { toldAt: { $exists: false } },
          { toldAt: { $lt: new Date(Date.now() - 86_400_000) } },
        ],
      },
      { $set: { toldAt: new Date() } },
    );
    return r.modifiedCount === 1;
  }

  /** The account gives up a mailbox (or all of them, except `keep`). */
  async release(userId: string, opts: { key?: string | null; keep?: string | null } = {}) {
    if (opts.key === null) return;
    if (!opts.key && !opts.keep) await this.twins.deleteMany({ users: userId });
    await this.keys.deleteMany({
      userId,
      ...(opts.key ? { _id: opts.key } : opts.keep ? { _id: { $ne: opts.keep } } : {}),
    });
  }

  /** Two accounts became one: its mailboxes come along. */
  async move(from: string, to: string): Promise<string[]> {
    const ids = (await this.keys.find({ userId: from }).toArray()).map((k) => k._id);
    if (ids.length)
      await this.keys.updateMany({ _id: { $in: ids }, userId: from }, { $set: { userId: to } });
    return ids;
  }

  /** An undo gives them back, unless somebody else has them by now. */
  async moveBack(keys: string[], from: string, to: string) {
    await this.keys.updateMany({ _id: { $in: keys }, userId: from }, { $set: { userId: to } });
  }

  async noteTwin(a: string, b: string): Promise<void> {
    const users = [a, b].sort() as [string, string];
    await this.twins.updateOne(
      { _id: twinId(a, b) },
      { $setOnInsert: { users, at: new Date() } },
      { upsert: true },
    );
  }

  /** The two are one now: other pairs of the closed account are pairs of the kept one. */
  async forgetTwins(from: string, keep: string): Promise<void> {
    const rows = await this.twins.find({ users: from }).toArray();
    await this.twins.deleteMany({ users: from });
    for (const t of rows) {
      const other = t.users.find((x) => x !== from);
      if (other && other !== keep) await this.noteTwin(keep, other);
    }
  }

  async areTwins(a: string, b: string): Promise<boolean> {
    return !!(await this.twins.findOne({ _id: twinId(a, b) }));
  }

  /** Pairs whose two accounts are both still there; what is over is taken out on the way. */
  async twinPage(page: number, size: number): Promise<{ total: number; rows: EmailTwinDoc[] }> {
    const rows = await this.twins
      .find({})
      .sort({ at: -1, _id: 1 })
      .skip((page - 1) * size)
      .limit(size)
      .toArray();
    const live: EmailTwinDoc[] = [];
    for (const t of rows)
      if ((await this.alive(t.users[0])) && (await this.alive(t.users[1]))) live.push(t);
      else await this.twins.deleteOne({ _id: t._id });
    return { total: await this.twins.countDocuments({}), rows: live };
  }

  private async alive(userId: string): Promise<boolean> {
    const net = await this.network.scoped();
    const u = await net.users.findOne(
      { _id: userId },
      { projection: { deletedAt: 1, mergedInto: 1 } },
    );
    return !!u && !u.deletedAt && !u.mergedInto;
  }
}
