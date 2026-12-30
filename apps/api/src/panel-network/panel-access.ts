import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import {
  CONNECT_SECTION_IDS,
  PANEL_MAX_FILE_BYTES,
  SAM_TERMS_VERSION,
  notificationTopicOf,
  type NotificationKind,
  TEEN_CONNECT_SECTIONS,
  type ConnectSection,
  type PanelNetworkSettings,
  type PanelState,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { memberRoute, routePath } from './panel-routes.js';
import { PanelStore } from './panel-store.js';

const TTL_MS = 5_000;

export interface PanelMember {
  state: PanelState;
  audience: 'adult' | 'teen';
  groups: string[];
  /** Agreed to the current SampConnect Terms. */
  terms: boolean;
}

/** The kinds behind "updates" in the bell of a panel's dashboard. Messages and people have their own counts. */
export const UPDATE_KINDS = (): NotificationKind[] =>
  // The Support Team has its own line there.
  [...NOTICES].filter(
    (k) =>
      k !== 'support_message' &&
      !['messages', 'mentions', 'people'].includes(notificationTopicOf(k)),
  );

/** The sections one person has: switched on by MADP, and within what a teen may have. */
export function sectionsFor(s: PanelNetworkSettings, m: PanelMember): ConnectSection[] {
  if (!s.enabled || (m.state !== 'listed' && m.state !== 'teen')) return [];
  const off = new Set([...s.sectionsOff, ...m.groups.flatMap((g) => s.sectionsOffFor[g] ?? [])]);
  // My Notes leads back into the books: without the Knowledge Hub there are none to open.
  if (off.has('knowledge-hub')) off.add('my-notes');
  return CONNECT_SECTION_IDS.filter(
    (x) => !off.has(x) && (m.state === 'listed' || TEEN_CONNECT_SECTIONS.includes(x)),
  );
}

/**
 * What members of MADP's panels are told about: only things they can open. New statuses, posts,
 * community invitations and the like of other SampConnect people never reach them.
 */
const NOTICES: ReadonlySet<NotificationKind> = new Set<NotificationKind>([
  'support_message',
  'message',
  'reply',
  'request',
  'connected',
  'request_cancelled',
  'connection_removed',
  'follow',
  'follow_request',
  'follow_accepted',
  'job_match',
  'job_application',
  'job_answer',
  'job_sent',
  'job_share',
  'job_interview',
  'job_comment',
  'cpost_new',
  'cpost_share',
  'benefit_order',
  'benefit_news',
  'status_like',
  'status_removed',
  'birthday_today',
  'birthday_tomorrow',
  'birthday_wish',
  'achievement',
  'reminder',
  'game_invite',
  'game_joined',
  'game_declined',
  'game_start',
  'game_turn',
  'game_result',
  'game_daily',
  'game_waiting',
  'game_achievement',
  'game_points',
  'game_rank',
  'game_overtaken',
  'streak_reminder',
  'streak_at_risk',
  'streak_milestone',
  'streak_recovered',
  'reward_unlocked',
  'level_up',
  'reward_redeemed',
  'reward_expiring',
  'streak_broken',
  'streak_frozen',
  'reward_challenge',
  'reward_climb',
  'streak_near',
  'streak_friend',
  'streak_digest',
  'reward_reaction',
  'reward_top10',
  'reward_new_challenge',
  'safety_notice',
  'account_status',
  'security_result',
  'calendar_reminder',
  'calendar_invite',
  'calendar_update',
  'special_day',
  'journey_habit',
  'journey_goal',
  'journey_review',
  'journey_streak',
  'journey_reward',
  'journey_social',
]);

/**
 * What a member of MADP's panels may do, and what others may do with them
 * (docs/panel-network.md). Members share one Network with everybody else in SampConnect, so every
 * rule here asks who the people are, never which installation it is. Everything is decided on the
 * server; the web app only hides what this would refuse. Does nothing while `on` is false.
 */
@Injectable()
export class PanelAccess implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('PanelAccess');
  private linked: boolean;
  private timer: NodeJS.Timeout | null = null;
  private readonly members = new Map<string, { at: number; member: PanelMember | null }>();
  private current: { at: number; settings: PanelNetworkSettings } | null = null;

  constructor(
    @Inject(APP_CONFIG) cfg: AppConfig,
    private readonly store: PanelStore,
    private readonly network: NetworkTenant,
  ) {
    this.linked = cfg.PANEL_NETWORK;
  }

  /**
   * From the first time MADP was connected in the Console, and for good: the members it made stay
   * protected by these rules when it is disconnected.
   */
  get on(): boolean {
    return this.linked;
  }

  async onModuleInit() {
    // Not caught: starting without knowing would leave the members unprotected.
    await this.refresh();
    this.timer = setInterval(
      () => void this.refresh().catch((e) => this.log.warn(`link: ${String(e)}`)),
      TTL_MS,
    );
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Another server of this installation may have been the one that was asked for the first code. */
  async refresh(): Promise<boolean> {
    if (!this.linked && (await this.store.link.findOne({ _id: 'link' }))) this.linked = true;
    return this.linked;
  }

  async settings(): Promise<PanelNetworkSettings> {
    if (this.current && Date.now() - this.current.at < TTL_MS) return this.current.settings;
    const settings = await this.store.settings();
    this.current = { at: Date.now(), settings };
    return settings;
  }

  /** The member's state now, or null for an account MADP did not make. */
  async member(userId: string): Promise<PanelMember | null> {
    const hit = this.members.get(userId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.member;
    const net = await this.network.scoped();
    const p = await net.network_profiles.findOne(
      { userId },
      { projection: { panel: 1, suspendedAt: 1, accountOff: 1 } },
    );
    const member: PanelMember | null = p?.panel
      ? {
          audience: p.panel.audience,
          groups: p.panel.groups,
          terms: p.panel.terms === SAM_TERMS_VERSION,
          // A teen only where MADP switched teens on, also with an account from before that.
          // Suspended: by the safety rules of SampConnect itself, not by MADP.
          state:
            p.panel.audience === 'teen' && !p.panel.teenAccess
              ? 'off'
              : p.suspendedAt && !p.accountOff
                ? 'suspended'
                : p.panel.state,
        }
      : null;
    if (this.members.size > 20_000) this.members.clear();
    this.members.set(userId, { at: Date.now(), member });
    return member;
  }

  /**
   * Who this session belongs to on a panel's side. An account of their own is an ordinary member of
   * the Network everywhere (`member` knows nothing of it), but inside a panel the panel's rules decide.
   */
  async memberIn(ctx: Pick<TenantContext, 'userId' | 'context'>): Promise<PanelMember | null> {
    const member = await this.member(ctx.userId);
    if (member || ctx.context !== 'panel') return member;
    const p = await this.store.people.findOne({ userId: ctx.userId, own: true, mergedInto: null });
    return {
      audience: p?.audience ?? 'adult',
      groups: p?.groups ?? [],
      terms: p?.terms?.version === SAM_TERMS_VERSION,
      // Nobody's any more (taken off the panel, split again): closed, never the whole app.
      state: p?.state ?? 'off',
    };
  }

  forget(userId?: string) {
    if (userId) this.members.delete(userId);
    else {
      this.members.clear();
      this.current = null;
    }
  }

  async isMember(userId: string): Promise<boolean> {
    return this.on && !!(await this.member(userId));
  }

  /** The members of the panels among these people. */
  async among(userIds: string[]): Promise<Set<string>> {
    if (!this.on || !userIds.length) return new Set();
    const net = await this.network.scoped();
    const rows = await net.network_profiles
      .find(
        { userId: { $in: [...new Set(userIds)] }, 'panel.state': { $exists: true } },
        { projection: { userId: 1 } },
      )
      .toArray();
    return new Set(rows.map((r) => r.userId));
  }

  /** Without the members of the panels who have nothing to open for this kind of notification. */
  async notified(tenantId: string, userIds: string[], kind: NotificationKind): Promise<string[]> {
    if (!this.on || NOTICES.has(kind) || !(await this.network.isNetwork(tenantId))) return userIds;
    const closed = await this.among(userIds);
    return userIds.filter((id) => !closed.has(id));
  }

  /**
   * Called by the auth guard for every signed-in request on the Connect side. False for everybody
   * who is not a member of a panel: the normal rules decide.
   */
  async checkRoute(
    ctx: TenantContext,
    method: string,
    url: string,
    headers: Record<string, unknown> = {},
  ): Promise<boolean> {
    if (!this.on || !(await this.network.isNetwork(ctx.tenantId))) return false;
    const [settings, member] = await Promise.all([this.settings(), this.memberIn(ctx)]);
    if (!member) return false;
    const path = routePath(url);
    const route = memberRoute(method, path);
    this.assertSmall(headers, route?.maxBytes);
    if (!route) throw notFound('Page');
    // Without access or a guardian's yes a teen has nothing at all, not even the support chat.
    if (route.open === 'all' && (member.audience !== 'teen' || member.state === 'teen'))
      return true;
    this.assertTerms(member);
    if (!settings.enabled) throw forbidden('SampConnect is closed right now');
    if (member.state !== 'listed' && !(member.state === 'teen' && route.open === 'teen'))
      throw forbidden(
        member.state === 'teen'
          ? 'This is not part of SampConnect for teens'
          : member.state === 'waiting' || member.state === 'left'
            ? 'Join SampConnect first'
            : 'SampConnect is not open for this account',
      );
    const needs = route.section ? [route.section].flat() : [];
    if (needs.length && !needs.some((s) => sectionsFor(settings, member).includes(s)))
      throw forbidden('This section is switched off');
    if (route.connectedTo !== undefined) {
      const other = path.split('/')[route.connectedTo] ?? '';
      if (other !== ctx.userId && !(await this.connected(ctx.userId, other)))
        throw forbidden('Only for people you are connected with');
    }
    return true;
  }

  /** Nothing of the network opens before the person agreed to its terms. */
  private assertTerms(m: PanelMember) {
    if (!m.terms)
      throw new AppError('FORBIDDEN', 'Read and accept the SampConnect Terms first', {
        reason: 'terms',
      });
  }

  /** No upload over the limit of its route is read (1 MB, a status 10 MB). JSON has its own, smaller limit. */
  private assertSmall(headers: Record<string, unknown>, max = PANEL_MAX_FILE_BYTES) {
    if (/^application\/json\b/i.test(String(headers['content-type'] ?? ''))) return;
    if (headers['transfer-encoding'])
      throw new AppError('VALIDATION_FAILED', 'Send the file with its size');
    if (Number(headers['content-length'] ?? 0) > max)
      throw new AppError('PAYLOAD_TOO_LARGE', `Files can be up to ${max / 1024 / 1024} MB`);
  }

  /**
   * The live connection (new messages, typing, presence): only for listed members. False for
   * somebody who is not a member of a panel.
   */
  async assertLive(ctx: TenantContext): Promise<boolean> {
    if (!this.on || !(await this.network.isNetwork(ctx.tenantId))) return false;
    const [settings, member] = await Promise.all([this.settings(), this.memberIn(ctx)]);
    if (!member) return false;
    this.assertTerms(member);
    if (!settings.enabled || member.state !== 'listed')
      throw forbidden('SampConnect is not open for this account');
    return true;
  }

  private async connected(a: string, b: string): Promise<boolean> {
    const net = await this.network.scoped();
    return !!(await net.network_connections.findOne({ userId: a, otherUserId: b }));
  }

  /** Both people, or null when neither is a member of a panel. */
  private async pair(me: string, other: string) {
    if (!this.on) return null;
    const [settings, mine, theirs] = await Promise.all([
      this.settings(),
      this.member(me),
      this.member(other),
    ]);
    return mine || theirs ? { settings, mine, theirs, members: [mine, theirs] } : null;
  }

  /**
   * Before a chat starts and before every message, edit and reaction in it, when one of the two is
   * a member of a panel: an accepted connection, every member a listed adult, and Messages on. A
   * follow or a request that is still waiting is not enough. Blocks and personal privacy were
   * checked before (contact-rules.ts). False when neither is a member: the normal rules decide.
   */
  async assertMayWrite(me: string, other: string): Promise<boolean> {
    const p = await this.pair(me, other);
    if (!p) return false;
    if (
      !p.settings.enabled ||
      !p.settings.messaging ||
      (p.mine && !sectionsFor(p.settings, p.mine).includes('messages'))
    )
      throw forbidden('Messages are switched off');
    if (p.theirs && !sectionsFor(p.settings, p.theirs).includes('messages'))
      throw forbidden('This person is not available');
    if (!(await this.connected(me, other)))
      throw new AppError(
        'FORBIDDEN',
        'You can write to each other once your connection request is accepted',
        { reason: 'not_connected' },
      );
    return true;
  }

  /**
   * Before a connection request is sent or accepted. True when one of the two is a member of a
   * panel.
   */
  async assertMayAsk(me: string, other: string): Promise<boolean> {
    const p = await this.pair(me, other);
    if (!p) return false;
    // The same answer as for someone who does not exist: nothing is given away about them.
    if (!p.settings.enabled || p.members.some((m) => m && m.state !== 'listed'))
      throw notFound('Person');
    if (!p.settings.connectionRequests) throw forbidden('New connections are switched off');
    return true;
  }

  /** Of these people, the ones on the same side as `userId`. */
  async besides(userId: string, ids: string[]): Promise<string[]> {
    if (!this.on || !ids.length) return ids;
    const members = await this.among([userId, ...ids]);
    return ids.filter((id) => members.has(id) === members.has(userId));
  }

  async assertFileFits(ctx: TenantContext, sizeBytes: number): Promise<void> {
    if (await this.isMember(ctx.userId))
      this.assertSize(sizeBytes, (await this.settings()).maxFileBytes);
  }

  private assertSize(sizeBytes: number, max: number) {
    if (sizeBytes > max)
      throw new AppError(
        'VALIDATION_FAILED',
        `Files can be up to ${max >= 1024 * 1024 ? '1 MB' : `${Math.floor(max / 1024)} KB`}`,
        { reason: 'file-rules' },
      );
  }
}
