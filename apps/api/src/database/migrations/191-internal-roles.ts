import { nameWithoutInternalRole, withoutInternalRole } from '@sampledge/contracts';
import type { Migration } from './runner.js';

const LIKELY = { $regex: 'admin|super|owner|manager|executive', $options: 'i' };

/**
 * Internal roles leave everything other people see (docs/role-privacy.md): a job title, headline,
 * name or position that was "Super Admin", "Admin" and the like. What was there stays in
 * `internalRoleText`, which no API answers. Roles and permissions themselves live in memberships
 * and are not touched. New ones can't be saved: the schemas remove them.
 */
export const internalRolesMigration: Migration = {
  id: '191-internal-roles',
  async up(db) {
    for await (const u of db.collection('users').find(
      {
        $or: [
          { title: LIKELY },
          { headline: LIKELY },
          { displayName: LIKELY },
          { 'profileSections.experience.title': LIKELY },
        ],
      },
      { projection: { title: 1, headline: 1, displayName: 1, 'profileSections.experience': 1 } },
    )) {
      const set: Record<string, unknown> = {};
      const was: Record<string, unknown> = {};
      for (const k of ['title', 'headline'] as const)
        if (typeof u[k] === 'string' && withoutInternalRole(u[k]) !== u[k]) {
          set[k] = withoutInternalRole(u[k]) || null;
          was[k] = u[k];
        }
      if (nameWithoutInternalRole(u.displayName) !== u.displayName) {
        set.displayName = nameWithoutInternalRole(u.displayName);
        was.displayName = u.displayName;
      }
      const jobs = (u.profileSections?.experience ?? []) as { title?: string }[];
      const clean = jobs.map((j) => ({ ...j, title: withoutInternalRole(j.title ?? '') }));
      if (clean.some((j, i) => j.title !== (jobs[i]!.title ?? ''))) {
        set['profileSections.experience'] = clean;
        was.experience = jobs.map((j) => j.title ?? '');
      }
      if (Object.keys(set).length)
        await db
          .collection('users')
          .updateOne({ _id: u._id }, { $set: { ...set, internalRoleText: was } });
    }
    for await (const p of db.collection('network_profiles').find(
      {
        $or: [{ headline: LIKELY }, { displayName: LIKELY }, { 'discovery.title': LIKELY }],
      },
      { projection: { headline: 1, displayName: 1, 'discovery.title': 1 } },
    )) {
      const set: Record<string, unknown> = {};
      const was: Record<string, unknown> = {};
      const headline = withoutInternalRole(p.headline ?? '');
      if (headline !== (p.headline ?? '')) {
        set.headline = headline;
        was.headline = p.headline;
      }
      const name = nameWithoutInternalRole(p.displayName ?? '');
      if (name !== (p.displayName ?? '')) {
        set.displayName = name;
        was.displayName = p.displayName;
      }
      // The search index is built again from the cleaned profile; until then it says nothing.
      const title = p.discovery?.title as string | null | undefined;
      const stale = !!title && withoutInternalRole(title) !== title;
      if (stale) set['discovery.title'] = null;
      if (Object.keys(set).length)
        await db.collection('network_profiles').updateOne(
          { _id: p._id },
          {
            $set: {
              ...set,
              ...(p.discovery ? { 'discovery.v': 0 } : {}),
              ...(Object.keys(was).length ? { internalRoleText: was } : {}),
            },
          },
        );
    }
  },
};
