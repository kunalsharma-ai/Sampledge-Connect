import type { Migration } from './runner.js';

/**
 * Sign-in looks emails up exactly, lowercased and trimmed (contracts: LoginRequest). Accounts
 * stored with capitals or spaces (older imports, direct database edits) could never sign in and
 * got "incorrect password". Normalize them; one that would clash with an existing address in the
 * same organization is left alone (an admin resolves it).
 */
export const normalizeEmailsMigration: Migration = {
  id: '063-normalize-emails',
  async up(db) {
    const users = db.collection<{ _id: string; tenantId: string; email: string }>('users');
    const odd = users.find(
      { email: { $regex: /[A-Z]|^\s|\s$/ } },
      { projection: { _id: 1, tenantId: 1, email: 1 } },
    );
    for await (const u of odd) {
      const email = u.email.trim().toLowerCase();
      if (await users.findOne({ tenantId: u.tenantId, email, _id: { $ne: u._id } })) continue;
      await users.updateOne({ _id: u._id }, { $set: { email } }).catch(() => undefined);
    }
  },
};
