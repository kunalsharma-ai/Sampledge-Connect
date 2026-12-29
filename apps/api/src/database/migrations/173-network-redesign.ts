import type { Migration } from './runner.js';

type Schema = { properties: { _id: { enum: string[] } } & Record<string, object> };

/**
 * Network redesign (docs/network.md): weekly request counts, the Console's suspicious activity
 * list, and profiles that show only what the person wrote.
 *
 * - The organization's name was shown unless somebody switched it off. Now people switch it on, so
 *   everybody starts with it off once.
 * - The job title at work was copied into the headline when the profile was made. Where it was
 *   never changed it goes, and stays in `copiedHeadline`.
 * - The photo's audience goes on the index at once, so a hidden photo is hidden before the index
 *   is rebuilt in the background.
 */
export const networkRedesignMigration: Migration = {
  id: '173-network-redesign',
  async up(db) {
    // platform_settings gains `network`, next to whatever it holds now.
    const [info] = await db.listCollections({ name: 'platform_settings' }).toArray();
    const schema = (info as { options?: { validator?: { $jsonSchema: Schema } } } | undefined)
      ?.options?.validator?.$jsonSchema;
    if (schema) {
      schema.properties._id.enum = [...new Set([...schema.properties._id.enum, 'network'])];
      schema.properties.settings = { bsonType: ['object', 'null'] };
      await db.command({ collMod: 'platform_settings', validator: { $jsonSchema: schema } });
    }
    await db.collection('network_request_weeks').createIndexes([
      { key: { tenantId: 1, userId: 1, week: 1 }, name: 'one_per_week', unique: true },
      { key: { tenantId: 1, week: 1 }, name: 'by_week' },
      { key: { at: 1 }, name: 'expire', expireAfterSeconds: 180 * 86_400 },
    ]);
    await db.collection('network_alerts').createIndexes([
      { key: { tenantId: 1, userId: 1, kind: 1, day: 1 }, name: 'one_per_day', unique: true },
      { key: { lastAt: 1 }, name: 'expire', expireAfterSeconds: 180 * 86_400 },
    ]);
    const profiles = db.collection('network_profiles');
    await profiles.createIndexes([
      { key: { tenantId: 1, 'discovery.interests': 1 }, name: 'by_interest' },
      { key: { tenantId: 1, 'discovery.v': 1 }, name: 'by_index_version' },
    ]);
    await profiles.updateMany(
      { 'privacy.showOrganization': true },
      { $set: { 'privacy.showOrganization': false } },
    );
    for await (const p of profiles.find(
      { homeTenantId: { $type: 'string' }, headline: { $nin: ['', null] } },
      { projection: { homeTenantId: 1, homeUserId: 1, headline: 1 } },
    )) {
      const home = await db
        .collection('users')
        .findOne({ _id: p.homeUserId, tenantId: p.homeTenantId }, { projection: { title: 1 } });
      if (home?.title && home.title === p.headline)
        await profiles.updateOne(
          { _id: p._id },
          { $set: { headline: '', copiedHeadline: p.headline } },
        );
    }
    // People who hide their photo or headline, in the Network or (for a photo from work) at work.
    for await (const p of profiles.find(
      { discovery: { $exists: true } },
      { projection: { tenantId: 1, userId: 1, homeTenantId: 1, homeUserId: 1 } },
    )) {
      const own = await db
        .collection('users')
        .findOne({ _id: p.userId, tenantId: p.tenantId }, { projection: { profilePrivacy: 1 } });
      const home =
        p.homeUserId && !own?.profilePrivacy?.photo
          ? await db
              .collection('users')
              .findOne(
                { _id: p.homeUserId, tenantId: p.homeTenantId },
                { projection: { profilePrivacy: 1 } },
              )
          : null;
      const photo = own?.profilePrivacy?.photo ?? home?.profilePrivacy?.photo ?? 'everyone';
      const about = own?.profilePrivacy?.about ?? 'everyone';
      if (photo === 'connections' || photo === 'nobody')
        await db
          .collection('users')
          .updateOne({ _id: p.userId, tenantId: p.tenantId }, { $set: { shown: { photo } } });
      if (photo !== 'everyone' || about !== 'everyone')
        await profiles.updateOne(
          { _id: p._id },
          { $set: { 'discovery.aud.photo': photo, 'discovery.aud.about': about } },
        );
    }
  },
};
