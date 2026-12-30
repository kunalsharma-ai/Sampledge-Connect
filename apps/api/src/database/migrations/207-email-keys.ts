import { randomBytes } from 'node:crypto';
import type { AnyBulkWriteOperation } from 'mongodb';
import { mailboxKey } from '../../network/mailbox-key.js';
import type { EmailKeyDoc } from '../../network/email-keys.service.js';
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
      const flush = async () => {
        if (ops.length) await keys.bulkWrite(ops, { ordered: true });
        ops = [];
      };
      for await (const p of profiles.clone()) {
        if ((p.kind !== 'work') !== own) continue;
        const key = mailboxKey(salt, String(p.email));
        if (!key) continue;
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
