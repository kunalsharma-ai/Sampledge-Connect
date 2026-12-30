import { Injectable } from '@nestjs/common';
import { AppError, forbidden } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkProfileDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkPolicyService } from './network-policy.service.js';
import { NetworkTenant } from './network-tenant.js';
import { PanelAccess } from '../panel-network/panel-access.js';

/**
 * Routes a network session may call. Everything else (admin, billing, AI, modules, meetings,
 * integrations, the recording rules…) is organization-only and refused for network tokens, so the
 * network tenant can never become a back door into organization features.
 */
const ALLOWED: { prefix: string; methods?: string[] }[] = [
  { prefix: '/v1/network' },
  // Everyone in the Network, A to Z (docs/discovery.md → Everyone).
  { prefix: '/v1/connect/people', methods: ['GET'] },
  // Jobs (docs/jobs.md): every route checks whose job or application it is.
  { prefix: '/v1/jobs' },
  // Community Posts (docs/community-posts.md): read and answer, never post.
  { prefix: '/v1/community-posts' },
  // Rewards & Benefits (docs/rewards-benefits.md): your own wallet, rewards and turns.
  { prefix: '/v1/benefits' },
  { prefix: '/v1/auth' },
  { prefix: '/v1/me' },
  // Maintenance and announcements are for everyone (docs/maintenance.md).
  { prefix: '/v1/system' },
  // Account standing, reports and appeals work in both accounts (docs/safety.md).
  { prefix: '/v1/safety' },
  // Warnings about your files and links, "send anyway" and reports (docs/security.md). The
  // incidents of others need a permission no personal account has.
  { prefix: '/v1/security' },
  { prefix: '/v1/users', methods: ['GET'] },
  { prefix: '/v1/profiles', methods: ['GET'] },
  { prefix: '/v1/presence', methods: ['GET'] },
  { prefix: '/v1/team-status', methods: ['GET'] },
  { prefix: '/v1/devices' },
  { prefix: '/v1/conversations' },
  { prefix: '/v1/messages' },
  // Group invite links work in both accounts (docs/groups.md).
  { prefix: '/v1/group-invites' },
  // The edit/delete time limits that apply to messages (read-only; admins set them at work).
  { prefix: '/v1/message-editing', methods: ['GET'] },
  { prefix: '/v1/sync' },
  { prefix: '/v1/uploads' },
  // The sending rules (sizes, kinds), read-only here (docs/file-sharing.md).
  { prefix: '/v1/file-sharing', methods: ['GET'] },
  // Translate works in both accounts; each message is checked in the service (docs/translation.md).
  { prefix: '/v1/translation' },
  { prefix: '/v1/attachments' },
  { prefix: '/v1/calls' },
  // Recording a call: the request goes out under /v1/calls, and the answers (Allow, Don't allow),
  // stop, the files and the notes are here. Every route checks that you were in the call;
  // the recording rules (/v1/admin) stay organization-only (docs/call-records.md).
  { prefix: '/v1/call-records' },
  { prefix: '/v1/call-notes' },
  { prefix: '/v1/notifications' },
  { prefix: '/v1/push' },
  { prefix: '/v1/bookmarks' },
  { prefix: '/v1/link-preview', methods: ['GET'] },
  // GIFs in chats work in both accounts (docs/gifs.md); the library admin is refused in the service.
  { prefix: '/v1/gifs' },
  // Recently Deleted and the delete/undo rules (docs/messaging.md).
  { prefix: '/v1/recently-deleted' },
  { prefix: '/v1/message-editing', methods: ['GET'] },
  // Scan Profile: open a scanned card (your own card lives under /v1/me).
  { prefix: '/v1/scan' },
  // Birthdays and achievements work in both accounts (docs/celebrations.md). Organization
  // rules and moderation are refused inside the service (no network member has the permission).
  { prefix: '/v1/celebrations' },
  // Archived Chats and My Personal Space work in both accounts (docs/chat-spaces.md).
  { prefix: '/v1/personal-space' },
  { prefix: '/v1/reminders' },
  // Contacts work in both accounts (docs/contacts.md).
  { prefix: '/v1/contacts' },
  // Greeting cards in chats (the network's own on/off rules, read-only here).
  { prefix: '/v1/greetings/policy', methods: ['GET'] },
  // Help center: your own questions (they go to SampConnect support, docs/help-center.md).
  { prefix: '/v1/support/queries' },
  // Your Voice (docs/your-voice.md): your submissions and public ideas. The workspace desk is
  // refused in the service (personal accounts have none).
  { prefix: '/v1/voice' },
  // Games hub with connections (docs/games-hub.md). Admin settings are refused in the
  // service (no network member can manage the tenant).
  { prefix: '/v1/games' },
  // Brain & Skills Arena (docs/brain-arena.md): your own runs; boards limited to connections.
  { prefix: '/v1/brain' },
  // Rankings of every section (docs/rankings.md).
  { prefix: '/v1/rankings' },
  // Streaks, XP and rewards (docs/streaks.md).
  { prefix: '/v1/streaks' },
  // The rewards wallet behind Streaks (same owner as the streaks above).
  { prefix: '/v1/rewards' },
  // Avatar Studio: your own avatar, looks and privacy (docs/avatar-studio.md).
  { prefix: '/v1/avatar-studio' },
  // Avatars on show, the gallery and what is on profiles.
  { prefix: '/v1/shown-avatars' },
  // Creative Studio: what you made, shared links, scheduled cards (docs/creative-studio.md).
  { prefix: '/v1/creative' },
  { prefix: '/v1/scheduled-messages' },
  // Text & Status Studio: your own drafts, templates and studio preferences (docs/text-studio.md).
  { prefix: '/v1/studio' },
  // Knowledge Hub: your own notebooks and notes (docs/knowledge-hub.md). Rules are refused in
  // the service (personal accounts have no admin).
  { prefix: '/v1/knowledge' },
  // Learning Hub: your own progress; the facts are public files (docs/learning-hub.md).
  { prefix: '/v1/learning' },
  // My Calendar: your own events, invitations from connections (docs/my-calendy.md).
  { prefix: '/v1/calendy' },
  // My Journey: your own habits, goals, journal and what was shared with you (docs/my-journey.md).
  { prefix: '/v1/journey' },
  // Social publishing to your own accounts (docs/social-publishing.md). App keys come from the
  // platform settings (the console) for personal accounts.
  { prefix: '/v1/social-publishing' },
  // Manage storage: your own files, quota, downloads and clean-up (docs/storage-quotas.md).
  { prefix: '/v1/storage/me' },
  // Vault: each account has its own documents and received files (docs/vault.md).
  { prefix: '/v1/vault' },
  // Screen errors reported by the apps (docs/monitoring.md → Errors in the apps).
  { prefix: '/v1/client-errors', methods: ['POST'] },
];

const TTL_MS = 15_000;

/**
 * Personal and social routes a workplace session (opened from SampCrew's workplace view, DeviceDoc.context) may not
 * call: the Network (friends, connection requests, communities, posts), games, Brain Arena, streaks and rewards, social
 * publishing and the social profile. The person reaches them with "Open full SampConnect" (docs/sampcrew-partner.md →
 * Workplace mode). Refused here, on the server, so hiding a button is never the only guard.
 */
const WORKPLACE_REFUSED: RegExp[] = [
  /^\/v1\/network(\/|$)/,
  /^\/v1\/games(\/|$)/,
  /^\/v1\/game-share(\/|$)/,
  /^\/v1\/game-guest(\/|$)/,
  /^\/v1\/conversations\/[^/]+\/games(\/|$)/,
  /^\/v1\/messages\/[^/]+\/game(\/|$)/,
  /^\/v1\/brain(\/|$)/,
  /^\/v1\/streaks(\/|$)/,
  /^\/v1\/rewards(\/|$)/,
  /^\/v1\/social-publishing(\/|$)/,
  /^\/v1\/me\/social(\/|$)/,
  /^\/v1\/profiles\/[^/]+\/social(\/|$)/,
];

export const WORKPLACE_ONLY_MESSAGE =
  'This is part of your personal SampConnect. Open full SampConnect to use it.';

/** True when a workplace session may not call this route. */
export function refusedInWorkplace(path: string): boolean {
  const p = path.split('?')[0]!.replace(/^\/api(?=\/)/, '');
  return WORKPLACE_REFUSED.some((r) => r.test(p));
}

/**
 * Why a Social side is closed, or null while it is open. An account switched off in the console is
 * not a moderator's suspension, so it says so. The moderator's own note stays with moderators.
 */
export function closedReason(p: Pick<NetworkProfileDoc, 'suspendedAt' | 'accountOff'>) {
  if (!p.suspendedAt) return null;
  if (p.accountOff)
    return 'The Connect side of your account was deleted or switched off in the SampConnect console. Your work account still works. Ask SampConnect support to restore it.';
  const on = p.suspendedAt.toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
  return `A SampConnect moderator suspended the Connect side of your account on ${on} for breaking the rules. Contact SampConnect support to have it reviewed.`;
}

@Injectable()
export class NetworkGate {
  private access = new Map<string, { at: number; reason: string | null }>();

  constructor(
    private readonly network: NetworkTenant,
    private readonly db: TenantDb,
    private readonly policy: NetworkPolicyService,
    private readonly panel: PanelAccess,
  ) {}

  /** Called by the auth guard for every request; a no-op for organization sessions. */
  async check(
    ctx: TenantContext,
    method: string,
    path: string,
    headers?: Record<string, unknown>,
  ): Promise<void> {
    // Members of MADP's panels have their own, shorter list (docs/panel-network.md).
    if (await this.panel.checkRoute(ctx, method, path, headers)) return;
    if (ctx.context === 'workplace' && refusedInWorkplace(path))
      throw forbidden(WORKPLACE_ONLY_MESSAGE);
    if (!(await this.network.isNetwork(ctx.tenantId))) return;
    // Routes are mounted under /api (issue #128); the list above is relative to it.
    const p = path.split('?')[0]!.replace(/^\/api(?=\/)/, '');
    const ok = ALLOWED.some(
      (a) =>
        (p === a.prefix || p.startsWith(`${a.prefix}/`)) &&
        (!a.methods || a.methods.includes(method.toUpperCase())),
    );
    if (!ok) throw forbidden('This is not available in SampConnect Network');
    // Conversations: only the endpoints the network supports. Creating groups or channels
    // directly is refused by the permission model (network members are 'guest').
    await this.assertAccess(ctx);
  }

  /** Socket handshake and periodic recheck. */
  async assertAccess(ctx: TenantContext): Promise<void> {
    if (await this.panel.assertLive(ctx)) return;
    if (!(await this.network.isNetwork(ctx.tenantId))) return;
    const reason = await this.reason(ctx.userId);
    if (reason) throw new AppError('FORBIDDEN', reason);
  }

  /** A linked work identity stops working when the person leaves or their admin turns it off. */
  private async reason(userId: string): Promise<string | null> {
    const hit = this.access.get(userId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.reason;
    const net = await this.network.scoped();
    const profile = await net.network_profiles.findOne({ userId });
    let reason = profile ? closedReason(profile) : null;
    // A personal account the person linked to their work account stays theirs if they leave.
    if (!reason && profile?.homeTenantId && profile.homeUserId && profile.kind !== 'personal') {
      const home = this.db.for(profile.homeTenantId);
      const [user, membership, tenant] = await Promise.all([
        home.users.findOne({ _id: profile.homeUserId }, { projection: { status: 1 } }),
        home.memberships.findOne({ userId: profile.homeUserId }, { projection: { _id: 1 } }),
        this.db.tenants.findOne({ _id: profile.homeTenantId }, { projection: { status: 1 } }),
      ]);
      if (!user || user.status !== 'active' || !membership || tenant?.status !== 'active')
        reason = 'Your organization account is no longer active';
      else if (!(await this.policy.get(profile.homeTenantId)).enabled)
        reason = 'Your organization turned off external connections';
    }
    this.access.set(userId, { at: Date.now(), reason });
    return reason;
  }

  /** Drop cached decisions (after a policy change or suspension in this process). */
  forget(userId?: string) {
    this.panel.forget(userId);
    if (userId) this.access.delete(userId);
    else this.access.clear();
  }
}
