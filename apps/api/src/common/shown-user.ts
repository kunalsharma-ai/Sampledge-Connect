import { audienceSees, shortName, type ProfileAudience } from '@sampledge/contracts';

/** What somebody in the Network keeps from people they aren't connected with. */
export interface ShownDoc {
  photo?: ProfileAudience;
  fullName?: ProfileAudience;
}
type Looks = {
  tenantId?: string;
  avatarKey?: string | null;
  linkedAvatarUrl?: string | null;
  shown?: ShownDoc | null;
};
type Viewer = { self?: boolean; connection?: boolean };

/**
 * The photo of a user as others may see it. Boards, games, hubs and every other place that reads
 * people straight from `users` use this, so a photo hidden in the Network stays hidden there too
 * (`shown` is kept by DiscoveryIndexer; load it with the photo fields).
 */
export function photoOf(u: Looks, tenantId = u.tenantId, viewer: Viewer = {}): string | null {
  if (u.shown?.photo && !audienceSees(u.shown.photo, viewer)) return null;
  return u.avatarKey ? `/v1/avatars/${tenantId}/${u.avatarKey}` : (u.linkedAvatarUrl ?? null);
}

/** Their name, short for people who may not see the full one. */
export const nameOf = (
  u: { displayName: string; shown?: ShownDoc | null },
  viewer: Viewer = {},
): string =>
  u.shown?.fullName && !audienceSees(u.shown.fullName, viewer)
    ? shortName(u.displayName)
    : u.displayName;
