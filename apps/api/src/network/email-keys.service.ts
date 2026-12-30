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
}

/** One e-mail, one account in the Network (docs/network.md → One e-mail, one account). */
@Injectable()
export class EmailKeys {
  private readonly keys: Collection<EmailKeyDoc>;
  private salted: Promise<string> | null = null;

  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    private readonly network: NetworkTenant,
  ) {
    this.keys = db.collection('network_email_keys');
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

  /** The account gives up a mailbox (or all of them, except `keep`). */
  async release(userId: string, opts: { key?: string | null; keep?: string | null } = {}) {
    if (opts.key === null) return;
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

  private async alive(userId: string): Promise<boolean> {
    const net = await this.network.scoped();
    const u = await net.users.findOne(
      { _id: userId },
      { projection: { deletedAt: 1, email: 1 } as never },
    );
    return !!u && !(u as { deletedAt?: Date | null }).deletedAt;
  }
}
