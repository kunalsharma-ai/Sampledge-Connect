import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { from, lastValueFrom, mergeMap, type Observable } from 'rxjs';
import { APP_ICONS, brainGame } from '@sampledge/contracts';
import type { AuthedRequest } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from './entitlements.service.js';

type Req = AuthedRequest & { body?: Record<string, unknown> };

/** One feature, several that are all needed, or none (not gated). */
type Features = string | readonly string[] | null;

interface RouteRule {
  method: string;
  /** The route pattern, relative to /api (as declared on the controllers). */
  path: string;
  /** The feature, or a function picking it from the request (null = not gated). */
  feature:
    | string
    | readonly string[]
    | ((req: Req, ctx: TenantContext, db: TenantDb) => Promise<Features> | Features);
  /** The choice this request makes, for features with a choice list. */
  choice?: (req: Req) => string | null | undefined;
  /** Checked but not counted as a use (screens that are the feature, settings). */
  quiet?: boolean;
}

const P = (
  method: string,
  path: string,
  feature: RouteRule['feature'],
  choice?: RouteRule['choice'],
): RouteRule => ({
  method,
  path,
  feature,
  choice,
});

/** Checked, never counted. */
const Q = (method: string, path: string, feature: RouteRule['feature']): RouteRule => ({
  method,
  path,
  feature,
  quiet: true,
});

const hubPostFeature = (kind: unknown) => (kind === 'poll' ? 'community.polls' : 'community.posts');

/**
 * Where the server holds features to their plan (docs/entitlements.md → What the server
 * enforces). Actions that create or use something are gated; reading is refused only where the
 * list itself is the feature (call history, the team board, insights, discovery, search), so
 * nobody loses what they already have. Each successful gated request counts one use, except
 * the quiet ones.
 */
export const ROUTE_RULES: RouteRule[] = [
  // Messaging
  P('POST', '/v1/conversations/:id/messages', (req) =>
    req.body?.loop ? 'messaging.loop' : 'messaging.chat',
  ),
  P('POST', '/v1/apps/:id/launch', 'apps.hub'),
  // Learning Hub (docs/learning-hub.md): a round is one use; saved things stay readable.
  P('POST', '/v1/learning/rounds', 'learning.quiz'),
  P('POST', '/v1/conversations', (req) =>
    String(req.body?.kind ?? 'group') === 'dm'
      ? null
      : String(req.body?.kind).startsWith('channel')
        ? 'messaging.channels'
        : 'messaging.groups',
  ),
  Q('PUT', '/v1/conversations/:id/posting-policy', (req) =>
    req.body?.policy === 'moderators' ? 'messaging.announcements' : null,
  ),
  Q('PUT', '/v1/conversations/:id/disappearing', (req) =>
    req.body?.seconds ? 'messaging.disappearing' : null,
  ),
  Q('GET', '/v1/search', 'messaging.search'),
  P('PUT', '/v1/conversations/:id/reactions/:emoji', 'messaging.reactions'),
  P('POST', '/v1/conversations/:id/polls', 'messaging.polls'),
  P('POST', '/v1/conversations/:id/games', 'messaging.games'),
  // My Calendar (docs/my-calendy.md): making and changing events; deleting is never refused.
  P('POST', '/v1/calendy/events', 'calendar.personal'),
  P('PATCH', '/v1/calendy/events/:id', 'calendar.personal'),
  P('POST', '/v1/calendy/world/events', 'calendar.publish'),
  P('PATCH', '/v1/calendy/world/events/:id', 'calendar.publish'),
  P('POST', '/v1/calendy/world/events/:id/comments', 'calendar.world'),
  P('PUT', '/v1/calendy/world/events/:id/me', 'calendar.world'),
  // My Journey (docs/my-journey.md). Reading, taking out and deleting your own records is never
  // refused, so nobody loses what they wrote when a plan changes.
  P('POST', '/v1/journey/habits', 'journey.habits'),
  P('PATCH', '/v1/journey/habits/:id', 'journey.habits'),
  P('PUT', '/v1/journey/habits/:id/days/:date', 'journey.habits'),
  P('POST', '/v1/journey/goals', 'journey.goals'),
  P('PATCH', '/v1/journey/goals/:id', 'journey.goals'),
  P('POST', '/v1/journey/goals/:id/tick', 'journey.goals'),
  P('PUT', '/v1/journey/plans/:date', 'journey.planner'),
  P('PUT', '/v1/journey/reviews/:key', 'journey.planner'),
  P('PUT', '/v1/journey/journal/:date', 'journey.journal'),
  P('POST', '/v1/journey/focus', 'journey.focus'),
  P('PUT', '/v1/journey/balance/:date', 'journey.growth'),
  P('PUT', '/v1/journey/future/:horizon', 'journey.growth'),
  Q('GET', '/v1/journey/wrapped/:year', 'journey.growth'),
  P('PUT', '/v1/journey/boards/:id', 'journey.vision'),
  P('POST', '/v1/journey/challenges', 'journey.challenges'),
  P('PUT', '/v1/journey/challenges/:id/me', (req) =>
    req.body?.answer === 'join' ? 'journey.challenges' : null,
  ),
  P('POST', '/v1/journey/circles', 'journey.sharing'),
  P('POST', '/v1/journey/shares', 'journey.sharing'),
  Q('GET', '/v1/journey/analytics', 'journey.analytics'),
  P('GET', '/v1/journey/report', 'journey.export'),
  // Your Voice (docs/your-voice.md). Reading your own submissions and answers is never refused.
  P('POST', '/v1/voice/submissions', 'voice.hub'),
  Q('GET', '/v1/voice/ideas', 'voice.ideas'),
  P('PUT', '/v1/voice/ideas/:id/me', 'voice.ideas'),
  P('POST', '/v1/voice/ideas/:id/comments', 'voice.ideas'),
  // Teams & Channels (docs/community-hub.md); reading stays with the hub itself.
  Q('POST', '/v1/hub/uploads', 'community.posts'),
  P('POST', '/v1/hub/posts', (req) => hubPostFeature(req.body?.kind)),
  // Publishing a draft poll needs polls too, whatever the request says it is.
  Q('PATCH', '/v1/hub/posts/:id', async (req, ctx, db) =>
    hubPostFeature(
      req.body?.kind ??
        (
          await db
            .for(ctx.tenantId)
            .hub_posts.findOne({ _id: String(req.params.id) }, { projection: { kind: 1 } })
        )?.kind,
    ),
  ),
  P('POST', '/v1/hub/posts/:id/comments', 'community.comments'),
  Q('PUT', '/v1/hub/posts/:id/me', (req) => (req.body?.reaction ? 'community.comments' : null)),
  Q('PUT', '/v1/hub/comments/:id/me', 'community.comments'),
  P('POST', '/v1/hub/social/posts', (req) =>
    req.body?.draft === true ? null : 'community.social',
  ),
  Q('GET', '/v1/hub/board', 'community.recognition'),
  P('POST', '/v1/hub/badges', 'community.recognition'),
  P('POST', '/v1/hub/campaigns', 'community.campaigns'),
  P('POST', '/v1/hub/library', 'community.library'),
  Q('GET', '/v1/hub/insights', 'community.insights'),
  Q('GET', '/v1/hub/insights/file', 'community.insights'),
  Q('POST', '/v1/hub/social/connect', 'community.social'),
  Q('POST', '/v1/hub/social/connect-direct', 'community.social'),
  // VibeLive (docs/vibelive.md); reactions come over the socket and are checked there.
  P('POST', '/v1/network/live', 'live.broadcast'),
  P('POST', '/v1/network/live/:id/comments', 'live.comments'),
  P('POST', '/v1/games/solo', (req) =>
    brainGame(String(req.body?.game ?? '')) ? 'brain.arena' : 'games.hub',
  ),
  P('POST', '/v1/games/rooms', roomFeature),
  P('POST', '/v1/games/quick', roomFeature),
  P('POST', '/v1/streaks/checkin', 'streaks.rewards'),
  P('POST', '/v1/streaks/:kind/restore', 'streaks.rewards'),
  P('POST', '/v1/streaks/share', 'streaks.rewards'),
  P('PUT', '/v1/streaks/sphere/posts/:id/reaction', 'streaks.rewards'),
  P('POST', '/v1/streaks/sphere/posts/:id/comments', 'streaks.rewards'),
  P('POST', '/v1/streaks/sphere/duels', 'streaks.rewards'),
  P('POST', '/v1/rewards/redeem', 'streaks.rewards'),
  // Gamification (docs/game-teams.md, game-tournaments.md, game-missions.md, game-fame.md)
  P('POST', '/v1/games/teams', 'games.competitive'),
  P('POST', '/v1/games/teams/battles', 'games.competitive'),
  P('POST', '/v1/games/tournaments', 'games.competitive'),
  P('POST', '/v1/games/tournaments/:id/:action', (req) =>
    (req.params as Record<string, string> | undefined)?.action === 'join'
      ? 'games.competitive'
      : null,
  ),
  P('POST', '/v1/games/missions/claim', 'games.competitive'),
  P('POST', '/v1/games/mystery/open', 'games.competitive'),
  P('POST', '/v1/games/feed/:itemId/cheer', 'games.competitive'),
  P('POST', '/v1/social-publishing/posts', (req) =>
    req.body?.draft === true ? null : 'social.publishing',
  ),
  P('POST', '/v1/social-publishing/connect', 'social.accounts'),
  P('POST', '/v1/social-publishing/connect-direct', 'social.accounts'),
  P('POST', '/v1/conversations/:id/scheduled-messages', 'messaging.scheduled'),
  P('PUT', '/v1/conversations/:id/pin', 'messaging.pins_stars'),
  P('PUT', '/v1/messages/:id/bookmark', 'messaging.pins_stars'),
  P('POST', '/v1/conversations/my-archive', 'messaging.archive'),
  P('POST', '/v1/conversations/my-favourites', 'messaging.archive'),
  P('POST', '/v1/conversations/my-pins', 'messaging.archive'),
  P('POST', '/v1/conversations/:id/export', 'messaging.export'),
  // Calls and meetings
  P('POST', '/v1/conversations/:id/calls', callFeature),
  P('POST', '/v1/calls/:callId/media', switchMediaFeature),
  P('POST', '/v1/calls/:callId/invite', inviteFeature),
  P('POST', '/v1/calls/:callId/voicemail', 'calls.voicemail'),
  P('POST', '/v1/calls/:callId/recording/start', 'calls.recording'),
  P('POST', '/v1/calls/:callId/record', recordFeature),
  P('POST', '/v1/call-records/:id/transcript', 'calls.transcription'),
  P('POST', '/v1/call-notes', 'calls.notes'),
  Q('GET', '/v1/calls/history', 'calls.history'),
  Q('PUT', '/v1/me/voice-effects', 'calls.voice_effects'),
  P('POST', '/v1/calls/:callId/captions', 'calls.captions'),
  P('POST', '/v1/me/call-backgrounds', 'calls.backgrounds'),
  P('PUT', '/v1/me/call-background', 'calls.backgrounds'),
  P('PUT', '/v1/me/call-background/image', 'calls.backgrounds'),
  P('PUT', '/v1/me/call-sounds', 'calls.ringtones'),
  P('POST', '/v1/meetings', 'meetings.schedule'),
  P('POST', '/v1/booking-pages', 'meetings.booking_links'),
  P('POST', '/v1/calendar/keys', 'meetings.calendar_sync'),
  // Social
  P('POST', '/v1/network/posts', 'social.posts'),
  P('POST', '/v1/network/posts/bulk', 'social.posts'),
  P('POST', '/v1/network/posts/:id/duplicate', 'social.posts'),
  P('POST', '/v1/network/posts/:id/comments', 'social.comments'),
  P('POST', '/v1/network/statuses/:id/comments', 'social.comments'),
  P('POST', '/v1/network/statuses/:id/reply', 'social.comments'),
  P('PUT', '/v1/network/posts/:id/reaction', 'social.reactions'),
  P('PUT', '/v1/network/statuses/:id/reaction', 'social.reactions'),
  P('PUT', '/v1/network/statuses/:id/like', 'social.reactions'),
  P('PUT', '/v1/network/posts/:id/repost', 'social.reposts'),
  P('POST', '/v1/network/posts/:id/share', 'social.reposts'),
  P('POST', '/v1/network/statuses/:id/share', 'social.reposts'),
  P('PUT', '/v1/network/posts/:id/save', 'social.saved'),
  P('POST', '/v1/network/statuses', 'social.status'),
  P('POST', '/v1/network/requests', 'social.connections'),
  P('PUT', '/v1/network/follows/:type/:id', 'social.follow'),
  P('POST', '/v1/network/communities', 'social.communities'),
  P('POST', '/v1/network/invites', 'social.invites'),
  P('POST', '/v1/network/posts/hashtag-sets', 'social.hashtags'),
  Q('GET', '/v1/team-status', 'social.team_status'),
  // Professional
  Q('GET', '/v1/network/discover', 'professional.discovery'),
  Q('GET', '/v1/network/discover/typeahead', 'professional.discovery'),
  Q('GET', '/v1/network/suggestions', ['professional.discovery', 'notifications.suggestions']),
  Q('GET', '/v1/contacts/search', 'professional.contacts'),
  P('POST', '/v1/contacts/match', 'professional.contacts'),
  Q('GET', '/v1/network/insights', 'professional.insights'),
  Q('GET', '/v1/network/insights/report', 'professional.insights'),
  Q('GET', '/v1/network/insights/content/:type/:id', 'professional.insights'),
  Q('GET', '/v1/network/insights/hub/sections/:id', 'professional.insights'),
  Q('GET', '/v1/network/insights/hub/content', 'professional.insights'),
  Q('GET', '/v1/network/insights/hub/content/:type/:id', 'professional.insights'),
  Q('GET', '/v1/network/insights/hub/groups/:conversationId', 'professional.insights'),
  Q('GET', '/v1/network/insights/hub/goals', 'professional.insights'),
  P('POST', '/v1/network/insights/hub/goals', 'professional.insights'),
  P('POST', '/v1/network/insights/hub/reports', 'professional.insights'),
  Q('POST', '/v1/network/insights/hub/preview', 'professional.insights'),
  Q('POST', '/v1/network/insights/hub/runs', 'professional.insights'),
  P('PATCH', '/v1/me/profile/full', 'professional.profile'),
  P('PUT', '/v1/me/scan-card/:code', 'professional.scan_profile'),
  P('POST', '/v1/me/scan-card/shares', 'professional.scan_profile'),
  // Workspace
  P('POST', '/v1/projects', 'workspace.projects'),
  P('POST', '/v1/tasks', 'workspace.tasks'),
  P('POST', '/v1/tasks/:id/duplicate', 'workspace.tasks'),
  P('POST', '/v1/knowledge/items/:id/files', 'knowledge.attachments'),
  P('POST', '/v1/knowledge/items/:id/files/upload', 'knowledge.attachments'),
  Q('PUT', '/v1/branding', 'workspace.branding'),
  Q('GET', '/v1/analytics', 'workspace.analytics'),
  P('POST', '/v1/approvals', 'workspace.approvals'),
  P('POST', '/v1/reminders', 'workspace.reminders'),
  P('POST', '/v1/inbox/conversations', 'workspace.client_inbox'),
  P('POST', '/v1/inbox/conversations/:id/replies', 'workspace.client_inbox'),
  P('POST', '/v1/celebrations/birthdays/:userId/wishes', 'workspace.celebrations'),
  P('POST', '/v1/celebrations/achievements', 'workspace.celebrations'),
  // AI
  P('POST', '/v1/ai/ask', 'ai.assistant'),
  P('POST', '/v1/ai/search', 'ai.assistant'),
  P('POST', '/v1/ai/digest', 'ai.assistant'),
  P('POST', '/v1/ai/duplicates', 'ai.assistant'),
  P('POST', '/v1/ai/proposals', 'ai.assistant'),
  P('POST', '/v1/ai/conversations/:id/summary', 'ai.summaries'),
  P('POST', '/v1/ai/meetings/:id/summary', 'ai.summaries'),
  P('POST', '/v1/ai/conversations/:id/replies', 'ai.replies'),
  P('POST', '/v1/ai/translate', 'ai.translate'),
  P('POST', '/v1/ai/transcripts/:attachmentId/translations', 'ai.translate'),
  P('POST', '/v1/ai/transcripts/:attachmentId', 'ai.transcription'),
  P('POST', '/v1/calls/:callId/minutes', 'ai.meeting_notes'),
  // Personalisation
  P('PUT', '/v1/me/appearance', appearanceFeature, appearanceChoice),
  P('PUT', '/v1/me/zone-themes/:id', 'personalisation.theme_studio'),
  P('PUT', '/v1/me/chat-theme', 'personalisation.chat_themes'),
  P('PUT', '/v1/me/chat-theme/chats/:conversationId', 'personalisation.chat_themes'),
  P('PUT', '/v1/me/chat-themes/:id', 'personalisation.custom_chat_themes'),
  P('POST', '/v1/me/chat-theme-images', 'personalisation.chat_backgrounds'),
  P('PUT', '/v1/me/banner', 'personalisation.profile_banner'),
  // Notifications and storage
  P('POST', '/v1/push/token', 'notifications.push'),
  P('POST', '/v1/notification-tones', 'notifications.custom_sounds'),
  P('POST', '/v1/uploads', 'storage.uploads'),
  P('POST', '/v1/network/posts/uploads', 'storage.uploads'),
  P('POST', '/v1/network/status-media', 'storage.uploads'),
];

const callKey = (video: boolean, group: boolean) =>
  group
    ? video
      ? 'calls.group_video'
      : 'calls.group_voice'
    : video
      ? 'calls.video'
      : 'calls.voice';

/** Switching a call to video needs the video feature for a call of this size. */
async function switchMediaFeature(req: Req, ctx: TenantContext, db: TenantDb): Promise<Features> {
  if (req.body?.media !== 'video') return null;
  const call = await loadCall(req, ctx, db);
  if (!call || call.media === 'video') return null;
  return callKey(
    true,
    call.participants.length > 2 || (await isGroupChat(call.conversationId, ctx, db)),
  );
}

/** Adding people turns a one-to-one call into a group call, so it needs both. */
async function inviteFeature(req: Req, ctx: TenantContext, db: TenantDb): Promise<Features> {
  const call = await loadCall(req, ctx, db);
  if (!call) return 'calls.add_people';
  return ['calls.add_people', callKey(call.media === 'video', true)];
}

const loadCall = (req: Req, ctx: TenantContext, db: TenantDb) =>
  db
    .for(ctx.tenantId)
    .calls.findOne(
      { _id: String(req.params?.callId ?? '') },
      { projection: { media: 1, conversationId: 1, 'participants.userId': 1 } },
    );

/**
 * Asking to record: sound or picture is recording, words only is transcription. A recording that also
 * asks for a transcript is taken without one when transcripts are switched off
 * (CallRecordsService.start), so nobody loses the recording over it.
 */
function recordFeature(req: Req): Features {
  const b = (req.body ?? {}) as { audio?: unknown; video?: unknown; mode?: unknown };
  const picture = b.video === true || (typeof b.mode === 'string' && b.mode !== 'audio');
  return b.audio === false && !picture ? 'calls.transcription' : 'calls.recording';
}

function roomFeature(req: Req): Features {
  return brainGame(String(req.body?.game ?? '')) ? ['brain.arena', 'games.rooms'] : 'games.rooms';
}

/** Voice or video, one-to-one or group, from the request and the conversation size. */
async function callFeature(req: Req, ctx: TenantContext, db: TenantDb): Promise<string> {
  const video = String(req.body?.media ?? 'video') !== 'audio';
  const conversationId = String(req.params?.id ?? '');
  return callKey(video, !!conversationId && (await isGroupChat(conversationId, ctx, db)));
}

const isGroupChat = async (conversationId: string, ctx: TenantContext, db: TenantDb) =>
  (await db
    .for(ctx.tenantId)
    .conversation_members.countDocuments({ conversationId }, { limit: 3 })) > 2;

/** Choosing an app icon or an app colour theme; other appearance changes are never gated. */
function appearanceFeature(req: Req): string | null {
  if (typeof req.body?.appIcon === 'string') return 'personalisation.app_icons';
  if (typeof req.body?.palette === 'string') return 'personalisation.app_themes';
  return null;
}

function appearanceChoice(req: Req): string | null {
  if (typeof req.body?.appIcon === 'string') return appIconGroup(req.body.appIcon);
  if (typeof req.body?.palette === 'string') return req.body.palette;
  return null;
}

let iconGroups: Map<string, string> | null = null;
function appIconGroup(id: string): string {
  if (!iconGroups) {
    iconGroups = new Map();
    for (const i of APP_ICONS) iconGroups.set(i.id, i.group);
  }
  return iconGroups.get(id) ?? 'classic';
}
const BY_ROUTE = new Map(ROUTE_RULES.map((r) => [`${r.method} ${r.path}`, r]));

/**
 * Holds gated routes to the person's plan before the handler runs, and counts a use after it
 * succeeds. Runs after the auth guard, so `req.ctx` is the signed-in person; routes without
 * a signed-in person (public pages, webhooks) are only gated by the emergency switch.
 */
@Injectable()
export class EntitlementsInterceptor implements NestInterceptor {
  constructor(
    private readonly entitlements: EntitlementsService,
    private readonly db: TenantDb,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<Req & { route?: { path?: string } }>();
    const pattern = String(req.route?.path ?? '').replace(/^\/api(?=\/)/, '');
    const rule = BY_ROUTE.get(`${req.method.toUpperCase()} ${pattern}`);
    const path = String(req.originalUrl ?? req.url ?? '')
      .split('?')[0]!
      .replace(/^\/api(?=\/)/, '');
    const ctx = req.ctx;
    if (!rule || !ctx)
      return from(this.entitlements.assertNotStopped(path)).pipe(mergeMap(() => next.handle()));
    return from(
      (async () => {
        await this.entitlements.assertNotStopped(path);
        const picked =
          typeof rule.feature === 'function' ? await rule.feature(req, ctx, this.db) : rule.feature;
        const features = picked === null ? [] : typeof picked === 'string' ? [picked] : picked;
        for (const f of features)
          await this.entitlements.check(ctx, f, { choice: rule.choice?.(req) ?? null });
        const out = await lastValueFrom(next.handle(), { defaultValue: undefined });
        if (!rule.quiet) for (const f of features) void this.entitlements.record(ctx, f);
        return out;
      })(),
    );
  }
}
