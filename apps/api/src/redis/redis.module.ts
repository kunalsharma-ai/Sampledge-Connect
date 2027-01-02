import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
  type RateLimiterAbstract,
} from 'rate-limiter-flexible';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError } from '../common/errors.js';

export const REDIS = Symbol('REDIS');

/** Rate-limit policies. Values are deliberately conservative defaults. */
const POLICIES = {
  login_ip: { points: 30, duration: 60 },
  /** Failed sign-ins per identifier (email or Connect ID); a success clears it. */
  login_account: { points: 10, duration: 900 },
  register_ip: { points: 5, duration: 3600 },
  /** Console first-admin setup page: attempts per IP (the code is long; this stops guessing). */
  console_setup_ip: { points: 10, duration: 3600 },
  /** One-time codes sent from the console setup page, per IP (no inbox or log flooding). */
  console_setup_code_ip: { points: 6, duration: 3600 },
  /** Email sign-in codes sent (sign-in and turning it on), per account. */
  email_code_send: { points: 6, duration: 3600 },
  /** Forgot-password emails: per IP and per account, so nobody floods an inbox. */
  password_reset_ip: { points: 10, duration: 3600 },
  password_reset_account: { points: 3, duration: 3600 },
  /** Activation page: opening, accepting and renewing invitations, per IP. */
  invitation_ip: { points: 40, duration: 600 },
  /** Plans and prices on the public website, per IP. */
  public_plans: { points: 120, duration: 60 },
  /** "Get a new invitation" on an expired link, per invitation. */
  invitation_renew: { points: 3, duration: 86_400 },
  message_send: { points: 30, duration: 10 },
  /** Platform safety (docs/safety.md): reports per person, and appeals from signed-out people per IP. */
  safety_report: { points: 30, duration: 3600 },
  safety_appeal_ip: { points: 5, duration: 3600 },
  /** The appeal page, per IP, and files added to an appeal, per account. */
  safety_portal_ip: { points: 120, duration: 600 },
  safety_appeal_file: { points: 20, duration: 3600 },
  reaction: { points: 60, duration: 10 },
  upload: { points: 30, duration: 60 },
  api_user: { points: 300, duration: 60 },
  /** AI assistant calls per user (each may call the model server). */
  ai: { points: 40, duration: 60 },
  /** Message translations per user (cache hits are free; docs/translation.md). */
  translate: { points: 120, duration: 60 },
  /** Public guest join page: it polls every few seconds; allows a few guests behind one NAT. */
  guest_link: { points: 240, duration: 60 },
  /** Guest link one-time codes: emails per address and link, and per IP (no inbox flooding). */
  guest_code_email: { points: 5, duration: 3600 },
  guest_code_ip: { points: 30, duration: 3600 },
  /** Calendar → SampForce "Sync now": a few a minute per person. */
  calendar_sync_now: { points: 6, duration: 60 },
  /** Wrong meeting passcodes on a guest link, per IP and link. */
  guest_passcode: { points: 10, duration: 600 },
  /** Greeting cards opened from a link, per IP. */
  card_open: { points: 240, duration: 60 },
  /** Inbound provider webhooks, per connector. Providers burst; this stops floods, not traffic. */
  connector_webhook: { points: 1200, duration: 60 },
  inbox_reply: { points: 60, duration: 60 },
  /** Website chat (docs/website-chat.md): the button's settings per IP, new chats per IP, a visitor's messages, and looking for answers. */
  webchat_open: { points: 240, duration: 60 },
  webchat_new_ip: { points: 20, duration: 3600 },
  webchat_send: { points: 20, duration: 60 },
  webchat_poll: { points: 90, duration: 60 },
  /** Shop pages (docs/shop.md): looking, orders placed, and what a customer does with an order. */
  shop_open: { points: 240, duration: 60 },
  shop_order: { points: 15, duration: 3600 },
  shop_order_do: { points: 30, duration: 60 },
  /** Booking pages (docs/bookings.md): looking, booking, and what a customer does with a booking. */
  visit_open: { points: 240, duration: 60 },
  visit_book: { points: 15, duration: 3600 },
  visit_do: { points: 60, duration: 60 },
  /** Points cards and feedback pages (docs/loyalty.md). */
  points_open: { points: 120, duration: 60 },
  points_find: { points: 10, duration: 3600 },
  feedback_open: { points: 120, duration: 60 },
  feedback_give: { points: 10, duration: 3600 },
  /** Integrations of a business (docs/business-integrations.md). */
  ticket_open: { points: 120, duration: 60 },
  ticket_send: { points: 10, duration: 600 },
  ticket_file: { points: 30, duration: 600 },
  ticket_find: { points: 5, duration: 600 },
  /** One vote for an article a day. */
  ticket_helped: { points: 1, duration: 86_400 },
  form_open: { points: 120, duration: 60 },
  form_send: { points: 10, duration: 600 },
  business_api: { points: 120, duration: 60 },
  /** Wrong keys, per address. */
  business_api_bad: { points: 30, duration: 600 },
  business_hook_test: { points: 30, duration: 600 },
  /** Public booking: confirmed bookings per IP. */
  booking_create: { points: 10, duration: 3600 },
  /** Public booking form: files attached per IP. */
  booking_file: { points: 20, duration: 3600 },
  /** Live caption clips: one every ~4 s while speaking, with headroom. */
  caption_clip: { points: 40, duration: 60 },
  /** Voice notes: clips for the organization's speech server, and sentences to translate. */
  voice_note: { points: 90, duration: 60 },
  /** Bells of a panel's dashboards asking what waits, per panel (each member at most once a minute). */
  panel_news: { points: 12000, duration: 60 },
  /** A member writing to the support team, and the files they add. */
  support_message: { points: 20, duration: 60 },
  support_file: { points: 20, duration: 3600 },
  /** Complaints to the Grievance Officer. */
  grievance: { points: 10, duration: 86_400 },
  /** A Sampledge module's server calling the integration API (per tenant and module). */
  module_api: { points: 600, duration: 60 },
  /** The chat frame of a client's own app greeting somebody, per IP (offices share one). */
  client_app_open: { points: 300, duration: 60 },
  /** SampForce calling the calendar API (per API key). */
  calendar_api: { points: 600, duration: 60 },
  /** Minutes and chat documents (each builds a PDF or Word file in memory). */
  documents: { points: 20, duration: 60 },
  /** Two-step verification codes, per account (login and settings). */
  mfa: { points: 10, duration: 300 },
  /** SampConnect Network people search, per user. */
  network_search: { points: 60, duration: 60 },
  /** People search bar suggestions as you type, per user (debounced in the apps). */
  network_typeahead: { points: 180, duration: 60 },
  /** Contacts: address-book match calls (up to 500 numbers each), per user per hour. */
  contacts_match: { points: 10, duration: 3600 },
  /** Connection requests and reports, per user per hour (anti-spam). */
  network_request: { points: 40, duration: 3600 },
  /** Invites to people not on the platform, per user per hour. */
  network_invite: { points: 30, duration: 3600 },
  /** Invite texts to one phone number per day, whoever sends them (no SMS bombing). */
  network_sms: { points: 3, duration: 86_400 },
  /** Status updates and community creation, per user per hour. */
  network_post: { points: 60, duration: 3600 },
  /** Changing how long a status lasts (extend/shorten), per user per hour. */
  status_expiry: { points: 120, duration: 3600 },
  /** Post reactions, comments and reposts, per user (anti-spam, generous for real use). */
  post_engage: { points: 300, duration: 600 },
  /** StreakSphere (docs/streaks.md): comments, challenges to people, and reports, per person. */
  achievement_comment: { points: 30, duration: 600 },
  streak_duel: { points: 15, duration: 86_400 },
  achievement_report: { points: 30, duration: 3600 },
  /** Link previews in chat: pages fetched for someone (cached ones are free). */
  link_preview: { points: 60, duration: 60 },
  /** Looks at a company's own website for its logo (docs/jobs.md). */
  job_company_look: { points: 20, duration: 3600 },
  /** GIF searches that reach the provider (cached pages are free; docs/gifs.md). */
  gif_search: { points: 90, duration: 60 },
  /** GIF reports per user per hour. */
  gif_report: { points: 30, duration: 3600 },
  /** Games hub: moves and room actions per user (a fast game sends a few a second). */
  game_action: { points: 120, duration: 10 },
  /** Avatars put on show, per user. */
  avatar_show: { points: 20, duration: 600 },
  /** Games hub: new rooms, solo games and invites per user per minute. */
  game_create: { points: 30, duration: 60 },
  /** A game guest's page asks for the room every second or two; a few guests behind one address. */
  game_guest: { points: 600, duration: 60 },
  /** Joining a game by its guest link, per address. */
  game_guest_join: { points: 20, duration: 600 },
  /** Messages in a room with guests, per person. */
  game_guest_chat: { points: 12, duration: 20 },
  /** Find an Opponent: starting, accepting, rooms (docs/multiplayer.md). */
  game_match: { points: 60, duration: 60 },
  /** "Still looking" and "still here", every few seconds on each device. */
  game_match_beat: { points: 120, duration: 60 },
  /** LIVE NOW: the list and what changed, on each open screen (docs/live-now.md). */
  live_now: { points: 150, duration: 60 },
  /** Asking players from the list for a game. */
  game_challenge: { points: 12, duration: 60 },
  /** Lines to somebody you don't know. */
  game_match_chat: { points: 8, duration: 10 },
  /** Guessing room codes. */
  game_match_code: { points: 10, duration: 60 },
  /** Sketch and guess: stroke batches from the drawer. */
  game_draw: { points: 60, duration: 10 },
  // Changing your gaming name (docs/games-hub.md → Player names).
  game_name: { points: 10, duration: 3600 },
  /** Social publishing: new posts and connection attempts per user per hour. */
  social_publish: { points: 120, duration: 3600 },
  social_connect: { points: 30, duration: 600 },
  /** Global calendar: new events and invitations, and comments, per person. */
  calendar_publish: { points: 40, duration: 3600 },
  /** Telling an organizer about yet another answer or comment on a busy event, per event. */
  calendar_notice: { points: 1, duration: 600 },
  calendar_comment: { points: 30, duration: 300 },
  /** Opening a public event's page without an account, per address. */
  calendar_public: { points: 120, duration: 60 },
  /** Your Voice: submissions and replies, and votes, comments and reports, per person. */
  voice_submit: { points: 30, duration: 3600 },
  voice_engage: { points: 120, duration: 600 },
  /** Community Hub: posts, comments, everything else, and suggesting channels, per person. */
  hub_post: { points: 60, duration: 3600 },
  hub_comment: { points: 60, duration: 600 },
  hub_engage: { points: 300, duration: 600 },
  hub_recommend: { points: 20, duration: 3600 },
  hub_search: { points: 120, duration: 60 },
  hub_insights: { points: 60, duration: 60 },
  hub_board: { points: 60, duration: 60 },
  hub_library: { points: 120, duration: 3600 },
  hub_campaign: { points: 20, duration: 3600 },
  /** VibeLive: new broadcasts, opening one, and comments, per person. */
  live_start: { points: 20, duration: 3600 },
  live_join: { points: 60, duration: 60 },
  live_comment: { points: 20, duration: 20 },
  live_question: { points: 5, duration: 60 },
  live_vote: { points: 40, duration: 60 },
  /** Asking to come on screen, and inviting. */
  live_ask: { points: 15, duration: 60 },
  /** Pictures in comments. */
  live_picture: { points: 10, duration: 60 },
  live_comment_react: { points: 60, duration: 60 },
  /** Plans, rooms and messages in rooms. */
  live_plan: { points: 30, duration: 600 },
  /** My Journey: uploads, and invitations and shares, per person. */
  journey_file: { points: 120, duration: 3600 },
  journey_social: { points: 60, duration: 3600 },
  // Asking MADP to check a title (docs/profiles.md → Attributes).
  verification_ask: { points: 10, duration: 86_400 },
  /** Free E-Book Library: looking for words inside a book, per person. */
  learn_find: { points: 30, duration: 60 },
  /** Knowledge Hub: new highlights and notes, per person. */
  learn_note: { points: 90, duration: 60 },
} as const;
export type RateLimitPolicy = keyof typeof POLICIES;

@Injectable()
export class RateLimitService {
  private readonly limiters = new Map<RateLimitPolicy, RateLimiterAbstract>();
  constructor(
    @Inject(REDIS) redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    for (const [name, p] of Object.entries(POLICIES) as [
      RateLimitPolicy,
      (typeof POLICIES)[RateLimitPolicy],
    ][]) {
      this.limiters.set(
        name,
        new RateLimiterRedis({
          storeClient: redis,
          keyPrefix: `rl:${name}`,
          points: p.points,
          duration: p.duration,
          // If Redis is down, fall back to a per-process limiter instead of failing open entirely.
          insuranceLimiter: new RateLimiterMemory({ points: p.points, duration: p.duration }),
        }),
      );
    }
  }

  /**
   * Throws RATE_LIMITED when the key has used up its points, without using one. With
   * {@link penalize} and {@link clear} this counts only failures (sign-in attempts).
   */
  async assertNotBlocked(policy: RateLimitPolicy, key: string): Promise<void> {
    if (this.cfg.RATE_LIMIT_DISABLED) return;
    const res = await this.limiters
      .get(policy)!
      .get(key)
      .catch(() => null);
    if (res && res.consumedPoints >= POLICIES[policy].points)
      throw new AppError(
        'RATE_LIMITED',
        'Too many attempts. Wait a moment and try again.',
        undefined,
        res.msBeforeNext,
      );
  }

  /** Counts one failure against the key (never throws). */
  async penalize(policy: RateLimitPolicy, key: string): Promise<void> {
    if (this.cfg.RATE_LIMIT_DISABLED) return;
    await this.limiters
      .get(policy)!
      .consume(key)
      .catch(() => undefined);
  }

  /** Forgets the key's failures (after a successful sign-in). */
  async clear(policy: RateLimitPolicy, key: string): Promise<void> {
    await this.limiters
      .get(policy)!
      .delete(key)
      .catch(() => undefined);
  }

  /** Consumes one point or throws RATE_LIMITED with retryAfterMs. */
  async consume(policy: RateLimitPolicy, key: string): Promise<void> {
    if (this.cfg.RATE_LIMIT_DISABLED) return;
    try {
      await this.limiters.get(policy)!.consume(key);
    } catch (e) {
      if (e instanceof RateLimiterRes) {
        throw new AppError(
          'RATE_LIMITED',
          'Too many requests, slow down',
          undefined,
          e.msBeforeNext,
        );
      }
      throw e;
    }
  }
}

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [APP_CONFIG],
      useFactory: (cfg: AppConfig) =>
        new Redis(cfg.REDIS_URL, { maxRetriesPerRequest: 2, enableAutoPipelining: true }),
    },
    RateLimitService,
  ],
  exports: [REDIS, RateLimitService],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}
  async onApplicationShutdown() {
    await this.redis.quit().catch(() => undefined);
  }
}
