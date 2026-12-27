import type { AnyBulkWriteOperation } from 'mongodb';
import type { Migration } from './runner.js';

interface Dm {
  _id: string;
  tenantId: string;
  kind: string;
  dmKey?: string;
  deletedDmKey?: string;
  app?: string;
}

/**
 * A separate chat for each Samp app (docs/app-chats.md). Direct chats made before belong to the app both people use
 * (the company's first one when they share several), because that is where they were already shown. Only the chat is
 * labelled: no message is moved or changed. People who share no app keep their chat as it is.
 */
export const appChatsMigration: Migration = {
  id: '159-app-chats',
  async up(db) {
    const partners = await db
      .collection<{ _id: string; product?: string }>('partners')
      .find({}, { projection: { product: 1 } })
      .toArray();
    const product = new Map(partners.map((p) => [p._id, p.product ?? 'sampforce']));
    const orgs = await db
      .collection<{ tenantId: string; partnerId: string }>('partner_orgs')
      .find({}, { sort: { createdAt: 1 }, projection: { tenantId: 1, partnerId: 1 } })
      .toArray();
    const appsOf = new Map<string, string[]>();
    for (const o of orgs) {
      const app = product.get(o.partnerId) ?? 'sampforce';
      const list = appsOf.get(o.tenantId) ?? [];
      if (!list.includes(app)) appsOf.set(o.tenantId, [...list, app]);
    }
    const convs = db.collection<Dm>('conversations');
    for (const [tenantId, apps] of appsOf) {
      const links = await db
        .collection('identity_links')
        .find({ tenantId, module: { $in: apps } }, { projection: { userId: 1, module: 1 } })
        .toArray();
      const uses = new Set(links.map((l) => `${String(l.module)} ${String(l.userId)}`));
      let ops: AnyBulkWriteOperation<Dm>[] = [];
      const flush = async () => {
        if (ops.length) await convs.bulkWrite(ops, { ordered: false });
        ops = [];
      };
      const dms = convs.find(
        { tenantId, kind: 'dm', app: { $exists: false } },
        { projection: { dmKey: 1, deletedDmKey: 1 } },
      );
      for await (const c of dms) {
        const field = c.dmKey ? 'dmKey' : 'deletedDmKey';
        const key = c[field];
        const pair = key?.split(':') ?? [];
        if (pair.length !== 2) continue;
        const app = apps.find((a) => pair.every((id) => uses.has(`${a} ${id}`)));
        if (!app) continue;
        ops.push({
          updateOne: {
            filter: { _id: c._id, app: { $exists: false } },
            update: { $set: { app, [field]: `${key}:${app}` } },
          },
        });
        if (ops.length >= 500) await flush();
      }
      await flush();
    }
  },
};
