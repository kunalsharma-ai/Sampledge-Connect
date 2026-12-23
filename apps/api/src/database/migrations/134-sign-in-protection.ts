import type { Migration } from './runner.js';

/**
 * Sign-in protection (docs/sign-in.md): your own sign-in history reads the audit trail by
 * person, and sessions remember how they signed in. Sessions from before that which came from
 * single sign-on or a module widget are marked, so the two-step rule leaves them alone.
 */
export const signInProtectionMigration: Migration = {
  id: '134-sign-in-protection',
  async up(db) {
    await db.collection('audit_logs').createIndexes([
      { key: { tenantId: 1, actorId: 1, at: -1 }, name: 'by_actor' },
      { key: { tenantId: 1, 'target.id': 1, at: -1 }, name: 'by_target' },
    ]);
    const mark = async (ids: string[], method: string) => {
      if (!ids.length) return;
      await db
        .collection<{ _id: string }>('devices')
        .updateMany(
          { _id: { $in: ids }, signInMethod: { $exists: false } },
          { $set: { signInMethod: method } },
        );
    };
    const collect = async (
      filter: Record<string, unknown>,
      method: string,
      idOf: (d: Record<string, any>) => unknown,
    ) => {
      let ids: string[] = [];
      for await (const d of db
        .collection('audit_logs')
        .find(filter, { projection: { target: 1, metadata: 1 } })) {
        const id = idOf(d);
        if (typeof id === 'string') ids.push(id);
        if (ids.length >= 1000) {
          await mark(ids, method);
          ids = [];
        }
      }
      await mark(ids, method);
    };
    await collect({ action: 'auth.login', 'metadata.method': 'sso' }, 'sso', (d) => d.target?.id);
    await collect({ action: 'integration.widget_session' }, 'widget', (d) => d.metadata?.sessionId);
  },
};
