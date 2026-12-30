import { randomBytes } from 'node:crypto';
import type { AnyBulkWriteOperation } from 'mongodb';
import { mailboxKey } from '../../network/mailbox-key.js';
import type { EmailKeyDoc, EmailTwinDoc } from '../../network/email-keys.service.js';
import type { Migration } from './runner.js';

/**
 * One e-mail, one account in the Network (docs/network.md). `network_email_keys` has one row per
 * mailbox, by its id, so the database itself refuses a second owner. Accounts from before are
 * entered oldest first; a later one of the same mailbox stays as it is until it is merged.
 */
export const emailKeysMigration: Migration = {
  id: '207-email-keys',
  async up(db) {
    const keys = db.collection<EmailKeyDoc>('network_email_keys');
    await keys.createIndex({ userId: 1 }, { name: 'user' });
    const twins = db.collection<EmailTwinDoc>('network_email_twins');
    await twins.createIndex({ users: 1 }, { name: 'users' });
    await twins.createIndex({ at: -1 }, { name: 'newest' });
    // Joining two accounts of one person, and undoing it for 30 days.
    const merges = db.collection('account_merges');
    await merges.createIndex(
      { from: 1 },
      { name: 'joined_once', unique: true, partialFilterExpression: { open: true } },
    );
    await merges.createIndex({ keep: 1 }, { name: 'keep' });
    await merges.createIndex({ at: -1 }, { name: 'newest' });
    const log = db.collection('account_merge_log');
    await log.createIndex({ mergeId: 1, n: 1 }, { name: 'steps' });
    await log.createIndex({ expiresAt: 1 }, { name: 'ttl', expireAfterSeconds: 0 });
    const salts = db.collection<{ _id: string; value: string }>('network_email_salt');
    await salts.updateOne(
      { _id: 'salt' },
      { $setOnInsert: { value: randomBytes(32).toString('base64url') } },
      { upsert: true },
    );
    const salt = (await salts.findOne({ _id: 'salt' }))!.value;
    const net = await db.collection('tenants').findOne({ slug: 'sampledge-network' });
    if (!net) return;
    const profiles = db
      .collection('network_profiles')
      .find({ tenantId: net._id, email: { $type: 'string' } } as never, {
        projection: { userId: 1, email: 1, homeTenantId: 1, kind: 1, createdAt: 1 },
      })
      .sort({ createdAt: 1, _id: 1 })
      .allowDiskUse();
    // Somebody's own sign-up goes before the profile their company made for them.
    for (const own of [true, false]) {
      let ops: AnyBulkWriteOperation<EmailKeyDoc>[] = [];
      let rows: { key: string; userId: string }[] = [];
      const flush = async () => {
        if (!ops.length) return;
        await keys.bulkWrite(ops, { ordered: true });
        const owners = new Map(
          (await keys.find({ _id: { $in: rows.map((r) => r.key) } }).toArray()).map((k) => [
            k._id,
            k.userId,
          ]),
        );
        for (const r of rows) {
          const users = [owners.get(r.key)!, r.userId].sort() as [string, string];
          if (users[0] !== users[1])
            await twins.updateOne(
              { _id: users.join(':') },
              { $setOnInsert: { users, at: new Date() } },
              { upsert: true },
            );
        }
        ops = [];
        rows = [];
      };
      for await (const p of profiles.clone()) {
        if ((p.kind !== 'work') !== own) continue;
        const key = mailboxKey(salt, String(p.email));
        if (!key) continue;
        rows.push({ key, userId: String(p.userId) });
        ops.push({
          updateOne: {
            filter: { _id: key },
            update: {
              $setOnInsert: {
                userId: String(p.userId),
                source: own ? 'signup' : 'work',
                at: p.createdAt as Date,
              },
            },
            upsert: true,
          },
        });
        if (ops.length >= 500) await flush();
      }
      await flush();
    }
  },
};
