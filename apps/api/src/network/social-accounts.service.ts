import { Injectable } from '@nestjs/common';
import type { SocialSideOf } from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { TenantDb, type ScopedDb } from '../database/tenant-db.js';
import { BenefitsService } from '../benefits/benefits.service.js';
import { forgetParties } from '../games-hub/game-party.service.js';
import { ShownAvatarsService } from '../avatar-studio/shown-avatars.service.js';
import { CommunityPostsService } from '../community-posts/community-posts.service.js';
import { JourneyFiles } from '../journey/journey-files.service.js';
import { JourneySocial } from '../journey/journey-social.service.js';
import { PostsService } from '../posts/posts.service.js';
import { CommunitiesService } from './communities.service.js';
import { erasedHandle } from './discovery-index.js';
import { NetworkGate } from './network-gate.js';
import { NetworkService } from './network.service.js';
import { StatusService } from './status.service.js';
import { LiveService } from '../live/live.service.js';
import { VoiceIdeasService } from '../voice/voice-ideas.service.js';

type Table = keyof ScopedDb;

/** What belongs to one person alone, by the field that names them. */
const THEIRS: [field: string, tables: Table[]][] = [
  [
    'userId',
    [
      'app_activity',
      'app_prefs',
      'user_settings',
      'search_history',
      'social_spheres',
      'call_background_prefs',
      'call_background_images',
      'chat_theme_images',
      'notification_tones',
      'bookmarks',
      'scheduled_messages',
      'reminders',
      'scan_cards',
      'scan_saved',
      'call_log_state',
      'notifications',
      'personal_plans',
      'sync_checkpoints',
      'message_hides',
      'achievements',
      'game_solo',
      'game_seekers',
      'game_scores',
      'game_achievements',
      'game_prefs',
      'game_ratings',
      'player_ranks',
      'gaming_identities',
      'game_shares',
      'game_cheers',
      'streaks',
      'streak_marks',
      'streak_events',
      'streak_recoveries',
      'streak_challenges',
      'achievement_posts',
      'achievement_reactions',
      'achievement_comments',
      'achievement_reports',
      'achievement_duels',
      'achievement_tracks',
      'reward_profiles',
      'reward_ledger',
      'activity_days',
      'rank_leagues',
      'rank_follows',
      'rank_cheers',
      'brain_snapshots',
      'brain_history',
      'social_accounts',
      'social_posts',
      'social_deliveries',
      'icon_collections',
      'icon_uploads',
      'studio_designs',
      'studio_prefs',
      'calendy_prefs',
      'journey_profiles',
      'journey_habits',
      'journey_habit_days',
      'journey_goals',
      'journey_goal_log',
      'journey_events',
      'journey_notes',
      'journey_focus',
      'journey_boards',
      'kh_comments',
      'kh_template_prefs',
      'kh_marks',
      'vault_folders',
      'vault_marks',
      'vault_activity',
      'vault_prefs',
      'avatar_studios',
      'user_characters',
      'creative_items',
      'creative_links',
      'gif_prefs',
      'insight_days',
      'insight_goals',
      'insight_reports',
      'post_saves',
      'post_hashtag_sets',
      'network_actions',
      'network_request_weeks',
      'network_alerts',
      'network_blocks',
      'network_connections',
      'network_recent_searches',
      'network_saved_searches',
      'network_suggestion_dismissals',
      'network_status_comments',
    ],
  ],
  [
    'ownerId',
    [
      'calendy_events',
      'kh_items',
      'kh_versions',
      'kh_templates',
      'social_highlights',
      'scan_events',
      'insight_events',
      'insight_subjects',
      'network_prospects',
      'network_status_lists',
      'job_files',
      'job_companies',
      'job_logos',
      'job_drafts',
    ],
  ],
  ['creatorId', ['jobs']],
  ['applicantId', ['job_applications']],
  ['jobCreatorId', ['job_applications', 'job_comments']],
  ['authorId', ['birthday_wishes', 'job_comments']],
  [
    'userId',
    [
      'job_marks',
      'job_wishes',
      'live_viewers',
      'live_comments',
      'live_suspensions',
      'live_questions',
      'live_votes',
      'live_event_people',
      'live_room_people',
      'live_room_posts',
      'live_replay_views',
      'live_creators',
    ],
  ],
  ['requesterId', ['support_queries']],
  ['toUserId', ['game_cheers', 'network_requests']],
  ['fromUserId', ['network_requests']],
  ['inviterId', ['network_invites']],
  ['otherUserId', ['network_connections']],
  ['blockedUserId', ['network_blocks']],
  ['dismissedUserId', ['network_suggestion_dismissals']],
  ['personId', ['network_recent_searches']],
  ['viewerId', ['network_status_views']],
  ['followerId', ['network_follows', 'network_follow_requests', 'rank_follows', 'rank_cheers']],
  ['targetId', ['network_follows', 'network_follow_requests']],
  ['members', ['friend_streaks']],
  ['users', ['game_meets', 'game_offers', 'game_challenges']],
];

export async function socialSides(
  db: TenantDb,
  netId: string,
  ids: string[],
): Promise<Map<string, SocialSideOf>> {
  const out = new Map<string, SocialSideOf>();
  if (!ids.length) return out;
  const profiles = await db
    .for(netId)
    .network_profiles.find(
      { userId: { $in: ids }, kind: 'work', homeTenantId: { $type: 'string' } } as never,
      { projection: { userId: 1, homeTenantId: 1, homeUserId: 1, organizationName: 1, email: 1 } },
    )
    .toArray();
  if (!profiles.length) return out;
  const orgs = await db.tenants
    .find(
      { _id: { $in: [...new Set(profiles.map((p) => p.homeTenantId!))] } },
      { projection: { name: 1 } },
    )
    .toArray();
  const name = new Map(orgs.map((o) => [o._id, o.name]));
  for (const p of profiles)
    if (p.homeTenantId && p.homeUserId)
      out.set(p.userId, {
        tenantId: p.homeTenantId,
        userId: p.homeUserId,
        orgName: name.get(p.homeTenantId) ?? p.organizationName ?? 'Organization',
        email: p.email ?? '',
      });
  return out;
}

/**
 * The Social side of an account when the account itself is archived, restored or erased
 * (docs/account-management.md → Personal accounts). It covers a personal account and the Social
 * identity that belongs to a work account.
 */
@Injectable()
export class SocialAccounts {
  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkService,
    private readonly gate: NetworkGate,
    private readonly posts: PostsService,
    private readonly statuses: StatusService,
    private readonly communities: CommunitiesService,
    private readonly attachments: AttachmentsService,
    private readonly voice: VoiceIdeasService,
    private readonly live: LiveService,
    private readonly journey: JourneySocial,
    private readonly journeyFiles: JourneyFiles,
    private readonly communityPosts: CommunityPostsService,
    private readonly shownAvatars: ShownAvatarsService,
    private readonly benefits: BenefitsService,
  ) {}

  isNetwork(tenantId: string) {
    return this.network.isNetworkTenant(tenantId);
  }

  async networkId() {
    return (await this.network.ids()).tenantId;
  }

  /**
   * The Social identity that goes with this account: its own for a personal account, the linked
   * one for a work account. A personal account someone linked to their work stays theirs, so it
   * doesn't count as part of the work account.
   */
  async identityOf(tenantId: string, userId: string): Promise<string | null> {
    if (await this.isNetwork(tenantId)) return userId;
    const p = await (
      await this.network.net()
    ).network_profiles.findOne(
      { homeTenantId: tenantId, homeUserId: userId, kind: 'work' },
      { projection: { userId: 1 } },
    );
    return p?.userId ?? null;
  }

  /** The work accounts these Social sides belong to. Personal accounts stand alone: not listed. */
  async workAccountsOf(ids: string[]): Promise<Map<string, SocialSideOf>> {
    return socialSides(this.db, await this.networkId(), ids);
  }

  /** Hides the profile, posts and statuses everywhere while the account is off, or shows them. */
  async setOff(tenantId: string, userId: string, off: boolean): Promise<void> {
    const id = await this.identityOf(tenantId, userId);
    if (!id) return;
    const net = await this.network.net();
    // Restoring a work account doesn't bring back a Social side that was archived on its own.
    if (!off && !(await net.users.findOne({ _id: id, status: 'active' }))) return;
    // A moderator's suspension is separate: it is neither replaced nor lifted here.
    const r = off
      ? await net.network_profiles.updateOne(
          { userId: id, suspendedAt: { $not: { $type: 'date' } } } as never,
          { $set: { suspendedAt: new Date(), suspendedReason: '', accountOff: true } },
        )
      : await net.network_profiles.updateOne(
          { userId: id, accountOff: true },
          { $set: { suspendedAt: null, suspendedReason: '', accountOff: false } },
        );
    if (!r.modifiedCount) return;
    this.gate.forget(id);
    await this.network.changed(await this.circle(net, id), { scope: 'connections' });
  }

  /**
   * Erases a Social identity for good. Messages stay for the people they were sent to, shown as
   * "Deleted user"; likes and votes stay as numbers. Everything else of theirs goes. Safe to run
   * again if it was interrupted.
   */
  async erase(id: string): Promise<void> {
    const net = await this.network.net();
    const { tenantId } = await this.network.ids();
    const circle = await this.circle(net, id);
    await this.communities.memberErased(id);
    for (const p of await net.posts.find({ authorId: id }, { projection: { _id: 1 } }).toArray())
      await this.posts.removeAsModerator(p._id, id);
    for (const c of await net.post_comments
      .find({ authorId: id }, { projection: { _id: 1 } })
      .toArray())
      await this.posts.removeCommentAsModerator(c._id);
    const reposts = await net.post_reposts.find({ userId: id }).toArray();
    await net.post_reposts.deleteMany({ userId: id });
    if (reposts.length)
      await net.posts.updateMany(
        { _id: { $in: reposts.map((r) => r.postId) }, 'counts.reposts': { $gt: 0 } } as never,
        { $inc: { 'counts.reposts': -1 } } as never,
      );
    for (const s of await net.network_statuses
      .find({ authorId: id }, { projection: { _id: 1 } })
      .toArray())
      await this.statuses.removeAsModerator(s._id, id);
    // Files that were never sent in a chat: covers, notes, vault, drafts.
    for (const a of await net.attachments
      .find({ uploaderId: id, messageId: null, callRecordId: { $in: [null] }, deletedAt: null })
      .toArray())
      await this.attachments.erase(tenantId, a, id);
    await this.voice.forget(tenantId, id);
    await this.live.forget(id);
    await this.journey.forget(`${tenantId}:${id}`);
    await this.journeyFiles.forget(tenantId, id);
    await this.communityPosts.forget(net, id);
    await this.shownAvatars.forget(net, id);
    await this.benefits.forget(net, id);
    await forgetParties(net, id);
    for (const [field, tables] of THEIRS)
      for (const t of tables)
        await (net[t] as { deleteMany(f: object): Promise<unknown> }).deleteMany({ [field]: id });
    // Kept as an empty, hidden shell so old messages and reports still resolve.
    await net.network_profiles.updateOne({ userId: id }, {
      $set: {
        handle: erasedHandle(id),
        displayName: 'Deleted user',
        headline: '',
        bio: '',
        homeTenantId: null,
        homeUserId: null,
        organizationName: null,
        email: null,
        emailDomain: null,
        phone: null,
        avatarUrl: null,
        suspendedAt: new Date(),
        suspendedReason: '',
        accountOff: true,
        updatedAt: new Date(),
      },
      $unset: { discovery: '', directory: '', statusAlerts: '', claimedAt: '' },
    } as never);
    this.gate.forget(id);
    await this.network.changed(circle, { scope: 'connections' });
  }

  /** A personal account linked to a work account that is being erased stands alone again. */
  async unlink(tenantId: string, userId: string): Promise<void> {
    await (
      await this.network.net()
    ).network_profiles.updateMany(
      { homeTenantId: tenantId, homeUserId: userId, kind: 'personal' },
      {
        $set: { homeTenantId: null, homeUserId: null, organizationName: null },
        $unset: { claimedAt: '' },
      } as never,
    );
  }

  /** Everyone who has this person in a list. */
  private async circle(net: ScopedDb, id: string): Promise<string[]> {
    const [a, b] = await Promise.all([
      net.network_connections.find({ userId: id }, { projection: { otherUserId: 1 } }).toArray(),
      net.network_follows
        .find({ targetType: 'user', targetId: id }, { projection: { followerId: 1 } })
        .toArray(),
    ]);
    return [...a.map((x) => x.otherUserId), ...b.map((x) => x.followerId)];
  }
}
