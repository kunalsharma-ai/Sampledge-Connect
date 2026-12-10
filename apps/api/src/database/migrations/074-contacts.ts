import { toE164 } from '@sampledge/contracts';
import type { Migration } from './runner.js';

/**
 * Contacts (docs/contacts.md): phone numbers are compared in E.164, so numbers saved before
 * (free text in workspaces, "+digits" in the Network) are rewritten where they are real numbers.
 * Numbers that can't be read stay as they are; their owner is asked again when editing.
 */
export const contactsMigration: Migration = {
  id: '074-contacts',
  async up(db) {
    const users = db.collection<{ _id: string; phone?: string | null; country?: string | null }>(
      'users',
    );
    for await (const u of users.find(
      { phone: { $type: 'string', $ne: '' } },
      { projection: { phone: 1, country: 1 } },
    )) {
      const e = toE164(u.phone, u.country ?? null);
      if (e && e !== u.phone) await users.updateOne({ _id: u._id }, { $set: { phone: e } });
    }
    const profiles = db.collection<{ _id: string; phone?: string | null }>('network_profiles');
    for await (const p of profiles.find(
      { phone: { $type: 'string', $ne: '' } },
      { projection: { phone: 1 } },
    )) {
      const e = toE164(p.phone);
      if (e && e !== p.phone) await profiles.updateOne({ _id: p._id }, { $set: { phone: e } });
    }
  },
};
