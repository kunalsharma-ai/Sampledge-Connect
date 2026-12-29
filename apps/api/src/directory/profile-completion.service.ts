import { Injectable } from '@nestjs/common';
import {
  partsComplete,
  profileParts,
  type CompletionFacts,
  type ProfileCompletion,
  type ProfileDraft,
  type ProfileSections,
  type ProfileStep,
  type SavedProfileDraft,
} from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkProfileDoc, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PanelAccess, sectionsFor } from '../panel-network/panel-access.js';

type Person = Pick<UserDoc, '_id' | 'headline' | 'bio' | 'location' | 'avatarKey'> & {
  linkedAvatarUrl?: string | null;
  profileSections?: unknown;
  modePhotoKeys?: Record<string, string | null | undefined>;
  completeCelebratedAt?: Date | null;
  profilePrivacy?: unknown;
};

/**
 * The blue tick (docs/profiles.md → Blue tick). Nothing is stored about it: whether a profile is
 * complete is read from the profile itself each time, so the tick comes and goes with it.
 */
@Injectable()
export class ProfileCompletionService {
  constructor(
    private readonly db: TenantDb,
    private readonly networkTenant: NetworkTenant,
    private readonly panel: PanelAccess,
  ) {}

  private async facts(tenantId: string, ids: string[]) {
    const t = this.db.for(tenantId);
    const network = await this.networkTenant.isNetwork(tenantId);
    const [users, profiles, avatars] = await Promise.all([
      t.users
        .find(
          { _id: { $in: ids }, status: 'active' },
          {
            projection: {
              headline: 1,
              bio: 1,
              location: 1,
              avatarKey: 1,
              linkedAvatarUrl: 1,
              profileSections: 1,
              modePhotoKeys: 1,
              completeCelebratedAt: 1,
              profilePrivacy: 1,
            },
          },
        )
        .toArray() as Promise<Person[]>,
      network
        ? t.network_profiles
            .find({ userId: { $in: ids }, suspendedAt: null, accountOff: { $ne: true } } as never, {
              projection: { userId: 1, headline: 1, bio: 1, avatarUrl: 1, panel: 1 },
            })
            .toArray()
        : ([] as NetworkProfileDoc[]),
      t.avatar_studios
        .find({ userId: { $in: ids }, avatar: { $type: 'object' } } as never, {
          projection: { userId: 1 },
        })
        .toArray(),
    ]);
    const net = new Map(profiles.map((p) => [p.userId, p]));
    const made = new Set(avatars.map((a) => a.userId));
    const settings = profiles.some((p) => p.panel) ? await this.panel.settings() : null;
    const out = new Map<string, { user: Person; facts: CompletionFacts }>();
    for (const user of users) {
      const p = net.get(user._id);
      if (network && !p) continue;
      const member = p?.panel;
      if (member && member.state !== 'listed') continue;
      // MADP can switch the Avatar Studio off for somebody: then it is not asked of them.
      const studio =
        !member ||
        !settings ||
        sectionsFor(settings, { ...member, terms: true }).includes('avatar-studio');
      const s = (user.profileSections ?? {}) as Partial<ProfileSections>;
      out.set(user._id, {
        user,
        facts: {
          headline: !!(p ? p.headline : user.headline)?.trim(),
          bio: !!(p ? p.bio : user.bio)?.trim(),
          place: !!(user.location?.trim() || s.place?.city || s.place?.country),
          photo: !!(
            user.avatarKey ||
            user.linkedAvatarUrl ||
            p?.avatarUrl ||
            Object.values(user.modePhotoKeys ?? {}).some(Boolean)
          ),
          experience: s.experience?.length ?? 0,
          education: s.education?.length ?? 0,
          skills: s.skills?.length ?? 0,
          interests: s.interests?.length ?? 0,
          languages: s.languages?.length ?? 0,
          avatar: studio ? made.has(user._id) : null,
        },
      });
    }
    return out;
  }

  /** The people among these whose profile is complete. */
  async among(ctx: Pick<TenantContext, 'tenantId'>, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const all = await this.facts(ctx.tenantId, ids);
    return [...all].filter(([, x]) => partsComplete(profileParts(x.facts))).map(([id]) => id);
  }

  async mine(ctx: TenantContext): Promise<ProfileCompletion> {
    const me = (await this.facts(ctx.tenantId, [ctx.userId])).get(ctx.userId);
    if (!me) return { complete: false, parts: [], celebrate: false, privacyChosen: false };
    const parts = profileParts(me.facts);
    const complete = partsComplete(parts);
    return {
      complete,
      parts,
      celebrate: complete && !me.user.completeCelebratedAt,
      privacyChosen: !!me.user.profilePrivacy,
    };
  }

  /** The congratulations were shown: once in a lifetime, on one device. */
  async celebrated(ctx: TenantContext): Promise<void> {
    await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { completeCelebratedAt: new Date() } });
  }

  // ─── a draft of the profile ─────────────────────────────────────────────────

  async draft(ctx: TenantContext): Promise<SavedProfileDraft> {
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { profileDraft: 1 } });
    const d = me?.profileDraft;
    if (!d) return null;
    return {
      step: d.step as ProfileStep,
      data: JSON.parse(d.data) as ProfileDraft['data'],
      savedAt: d.savedAt.toISOString(),
    };
  }

  async saveDraft(ctx: TenantContext, d: ProfileDraft | null): Promise<void> {
    await this.db.for(ctx.tenantId).users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          profileDraft: d && { step: d.step, data: JSON.stringify(d.data), savedAt: new Date() },
        },
      },
    );
  }
}
