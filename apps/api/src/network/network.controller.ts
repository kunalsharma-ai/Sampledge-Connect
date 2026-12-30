import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { tenantCan } from '@sampledge/contracts';
import { forbidden, notFound } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { meta } from '../auth/auth.controller.js';
import { RateLimitService } from '../redis/redis.module.js';
import { PresenceService } from '../presence/presence.service.js';
import { NetworkService } from './network.service.js';
import { StatusService } from './status.service.js';
import { CommunitiesService } from './communities.service.js';
import { SafetyProtectionService } from '../safety/safety-protection.service.js';
import { SocialSideService } from './social-side.service.js';
import { NetworkPolicyService } from './network-policy.service.js';
import { NetworkGate } from './network-gate.js';
import { ModerationService } from './moderation.service.js';
import { PlatformAdmins } from '../common/platform-admins.js';
import { InsightsService } from '../insights/insights.service.js';
import * as insight from '../insights/insight-events.js';
import { anonVisitorKey } from '../insights/anon.js';
import { SetNetworkListingSchema } from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import { DiscoveryService } from './discovery.service.js';
import { ProspectsService } from './prospects.service.js';
import { NetworkSettingsService } from './network-settings.service.js';
import { LiveNowService } from './live-now.service.js';
import { PeopleDirectoryService } from './people-directory.service.js';
import { RecentSearchesService } from './recent-searches.service.js';
import { SavedSearchesService } from './saved-searches.service.js';

const kind = (k: string) => {
  if (k !== 'user' && k !== 'community') throw notFound('Follow target');
  return k;
};

/** SampConnect Network endpoints for network sessions (and the link endpoint for work sessions). */
@Controller('v1/network')
@UseGuards(AuthGuard)
export class NetworkController {
  constructor(
    private readonly network: NetworkService,
    private readonly statuses: StatusService,
    private readonly communities: CommunitiesService,
    private readonly moderation: ModerationService,
    private readonly protection: SafetyProtectionService,
    private readonly discovery: DiscoveryService,
    private readonly prospects: ProspectsService,
    private readonly recent: RecentSearchesService,
    private readonly saved: SavedSearchesService,
    private readonly socialSide: SocialSideService,
    private readonly console: NetworkSettingsService,
    private readonly directory: PeopleDirectoryService,
    private readonly presence: PresenceService,
    private readonly liveNow: LiveNowService,
  ) {}

  // Work session → network session
  @Get('link')
  linkStatus(@Ctx() ctx: TenantContext) {
    return this.network.linkStatus(ctx);
  }
  /** Work session: show me in SampConnect Network when my organization lists members, or not. */
  @Put('link/listing')
  setListing(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.network.setListing(ctx, parse(SetNetworkListingSchema, body).listed);
  }
  @Post('link')
  @HttpCode(200)
  link(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.network.link(ctx, body, meta(req));
  }
  /** Work session: use my existing personal SampConnect Network account (its own sign-in proves it). */
  @Post('link/existing')
  @HttpCode(200)
  claimPersonal(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.network.claimPersonal(ctx, body, meta(req));
  }

  /** What this section is called, which parts you have and your weekly requests. */
  @Get('config')
  async config(@Ctx() ctx: TenantContext) {
    await this.network.assertNetwork(ctx);
    return this.console.config(ctx.userId);
  }
  /** People who were here lately and show it (docs/presence.md). */
  @Get('active')
  active(@Ctx() ctx: TenantContext) {
    return this.directory.active(ctx);
  }

  /** LIVE NOW: who is online at this moment (docs/live-now.md). */
  @Get('live-now')
  live(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.liveNow.list(ctx, q);
  }
  @Get('live-now/beat')
  liveBeat(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.liveNow.beat(ctx, q);
  }
  @Get('live-now/pulse')
  livePulse(@Ctx() ctx: TenantContext) {
    return this.liveNow.pulse(ctx);
  }

  // Profile and people
  @Get('me')
  me(@Ctx() ctx: TenantContext) {
    return this.network.me(ctx);
  }
  @Patch('me')
  updateMe(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.network.updateMe(ctx, body);
  }
  @Get('search')
  search(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.network.search(ctx, q);
  }
  /** People search with filters (docs/discovery.md). */
  @Get('discover')
  discoverPeople(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.discovery.discover(ctx, q);
  }
  /** The People search bar's suggestions as you type (docs/discovery.md → Search bar). */
  @Get('discover/typeahead')
  typeahead(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.discovery.typeahead(ctx, q);
  }
  /** Your recent People searches (private, synced). */
  @Get('recent-searches')
  recentSearches(@Ctx() ctx: TenantContext) {
    return this.recent.list(ctx);
  }
  @Post('recent-searches')
  @HttpCode(200)
  addRecentSearch(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.recent.add(ctx, body);
  }
  @Delete('recent-searches')
  @HttpCode(204)
  clearRecentSearches(@Ctx() ctx: TenantContext) {
    return this.recent.clear(ctx);
  }
  @Delete('recent-searches/:id')
  @HttpCode(204)
  removeRecentSearch(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.recent.remove(ctx, id);
  }
  /** Searches with their filters, kept to run again (private). */
  @Get('saved-searches')
  savedSearches(@Ctx() ctx: TenantContext) {
    return this.saved.list(ctx);
  }
  @Post('saved-searches')
  @HttpCode(200)
  saveSearch(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.saved.save(ctx, body);
  }
  @Delete('saved-searches/:id')
  @HttpCode(204)
  removeSavedSearch(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.saved.remove(ctx, id);
  }
  @Get('people/:id')
  person(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.network.person(ctx, id);
  }

  /** Connections you share (docs/network.md → Mutual connections). */
  @Get('people/:id/mutual')
  mutual(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('cursor') cursor = '') {
    return this.network.mutual(ctx, id, String(cursor));
  }

  // Connection requests
  @Get('requests/history')
  requestHistory(@Ctx() ctx: TenantContext) {
    return this.network.requestHistory(ctx);
  }
  @Get('requests')
  requests(@Ctx() ctx: TenantContext) {
    return this.network.listRequests(ctx);
  }
  @Post('requests')
  sendRequest(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.network.sendRequest(ctx, body);
  }
  @Post('requests/:id/respond')
  @HttpCode(200)
  respond(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.network.respond(ctx, id, body);
  }
  @Delete('requests/:id')
  @HttpCode(204)
  cancel(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.network.cancelRequest(ctx, id);
  }

  /** Network people from your own organization: their chats count as internal. */
  @Get('colleagues')
  colleagues(@Ctx() ctx: TenantContext) {
    return this.network.colleagues(ctx);
  }

  /** Work and Social mode: the private Social side of a work chat (docs/messaging.md). */
  @Get('social-side/:workConversationId')
  socialStatus(@Ctx() ctx: TenantContext, @Param('workConversationId') id: string) {
    return this.socialSide.status(ctx, id);
  }
  @Post('social-side')
  @HttpCode(200)
  openSocial(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.socialSide.open(ctx, body);
  }

  // Connections
  @Get('connections')
  connections(@Ctx() ctx: TenantContext) {
    return this.network.connections(ctx);
  }
  @Put('connections/:userId/circle')
  setCircle(@Ctx() ctx: TenantContext, @Param('userId') userId: string, @Body() body: unknown) {
    return this.network.setCircle(ctx, userId, body);
  }
  @Delete('connections/:userId')
  @HttpCode(204)
  removeConnection(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.network.removeConnection(ctx, userId);
  }

  // Follows (idempotent PUT/DELETE)
  @Get('suggestions')
  suggestions(@Ctx() ctx: TenantContext, @Query('round') round?: string) {
    return this.discovery.suggestions(ctx, Math.min(Math.abs(Math.trunc(Number(round) || 0)), 999));
  }
  /** The sections of Discover (docs/discovery.md → Discover). */
  @Get('shelves')
  shelves(@Ctx() ctx: TenantContext) {
    return this.directory.shelves(ctx);
  }
  /** "Not interested" on a People you may know card. */
  @Delete('suggestions/:userId')
  @HttpCode(204)
  dismissSuggestion(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.discovery.dismiss(ctx, userId);
  }
  @Get('follow-requests')
  followRequests(@Ctx() ctx: TenantContext) {
    return this.network.followRequests(ctx);
  }
  @Post('follow-requests/:userId/accept')
  @HttpCode(204)
  async acceptFollow(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    await this.network.answerFollowRequest(ctx, userId, true);
  }
  @Delete('follow-requests/:userId')
  @HttpCode(204)
  async declineFollow(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    await this.network.answerFollowRequest(ctx, userId, false);
  }
  @Get('follows')
  follows(@Ctx() ctx: TenantContext) {
    return this.network.follows(ctx);
  }
  @Put('follows/:type/:id')
  @HttpCode(204)
  follow(@Ctx() ctx: TenantContext, @Param('type') type: string, @Param('id') id: string) {
    return this.network.follow(ctx, kind(type), id);
  }
  @Delete('follows/:type/:id')
  @HttpCode(204)
  unfollow(@Ctx() ctx: TenantContext, @Param('type') type: string, @Param('id') id: string) {
    return this.network.unfollow(ctx, kind(type), id);
  }

  // Blocks and reports
  @Get('blocks')
  blocks(@Ctx() ctx: TenantContext) {
    return this.network.blocks(ctx);
  }
  @Put('blocks/:userId')
  @HttpCode(204)
  async block(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    await this.network.assertNetwork(ctx);
    // Colleagues are blocked in the organization too (docs/safety.md → My Safety & Privacy).
    return this.protection.block(ctx, userId);
  }
  @Delete('blocks/:userId')
  @HttpCode(204)
  async unblock(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    await this.network.assertNetwork(ctx);
    return this.protection.unblock(ctx, userId);
  }
  // Mute and restrict (docs/network.md → Mute and restrict)
  @Put('muted/:userId')
  @HttpCode(204)
  mute(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.network.quiet(ctx, userId, 'mute', true);
  }
  @Delete('muted/:userId')
  @HttpCode(204)
  async unmute(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    await this.network.quiet(ctx, userId, 'mute', false);
    await this.presence.privacyChanged(ctx.tenantId, ctx.userId);
  }
  @Put('restricted/:userId')
  @HttpCode(204)
  async restrict(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    await this.network.quiet(ctx, userId, 'restrict', true);
    await this.presence.privacyChanged(ctx.tenantId, ctx.userId);
  }
  @Delete('restricted/:userId')
  @HttpCode(204)
  async unrestrict(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    await this.network.quiet(ctx, userId, 'restrict', false);
    await this.presence.privacyChanged(ctx.tenantId, ctx.userId);
  }
  @Post('reports')
  report(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.moderation.report(ctx, body);
  }

  // Invites
  @Get('invites')
  invites(@Ctx() ctx: TenantContext) {
    return this.network.invites(ctx);
  }
  @Get('invites/personal')
  personalInvite(@Ctx() ctx: TenantContext) {
    return this.network.personalInvite(ctx);
  }
  @Post('invites/personal/reset')
  @HttpCode(200)
  resetPersonalInvite(@Ctx() ctx: TenantContext) {
    return this.network.resetPersonalInvite(ctx);
  }

  // To invite (private prospect list)
  @Get('prospects')
  listProspects(@Ctx() ctx: TenantContext) {
    return this.prospects.list(ctx);
  }
  @Post('prospects')
  createProspect(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.prospects.create(ctx, body);
  }
  @Patch('prospects/:id')
  updateProspect(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.prospects.update(ctx, id, body);
  }
  @Delete('prospects/:id')
  @HttpCode(204)
  removeProspect(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.prospects.remove(ctx, id);
  }
  @Post('prospects/:id/invite')
  @HttpCode(200)
  inviteProspect(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.prospects.invite(ctx, id, body);
  }

  @Post('invites')
  createInvite(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.network.createInvite(ctx, body);
  }
  @Post('invites/:token/accept')
  @HttpCode(200)
  acceptInvite(@Ctx() ctx: TenantContext, @Param('token') token: string) {
    return this.network.acceptInvite(ctx, token);
  }

  // Status updates
  @Get('statuses')
  feed(@Ctx() ctx: TenantContext) {
    return this.statuses.feed(ctx);
  }
  @Get('statuses/discover')
  discoverStatuses(@Ctx() ctx: TenantContext, @Query('before') before?: string) {
    return this.statuses.discover(ctx, before);
  }
  @Post('status-media')
  media(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.statuses.mediaUpload(ctx, body);
  }
  @Post('statuses')
  createStatus(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.statuses.create(ctx, body);
  }
  @Patch('statuses/:id')
  editStatus(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.statuses.edit(ctx, id, body);
  }
  @Put('statuses/:id/expiry')
  statusExpiry(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.statuses.setExpiry(ctx, id, body);
  }
  @Get('status-settings')
  statusSettings(@Ctx() ctx: TenantContext) {
    return this.statuses.alerts(ctx);
  }
  @Put('status-settings')
  setStatusSettings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.statuses.setAlerts(ctx, body);
  }
  @Get('statuses/:id')
  oneStatus(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.statuses.one(ctx, id);
  }
  @Put('statuses/:id/like')
  like(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.statuses.like(ctx, id, true);
  }
  @Delete('statuses/:id/like')
  unlike(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.statuses.like(ctx, id, false);
  }
  @Put('statuses/:id/reaction')
  react(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.statuses.react(ctx, id, body ?? {});
  }
  @Delete('statuses/:id/reaction')
  unreact(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.statuses.react(ctx, id, null);
  }
  @Get('statuses/:id/comments')
  comments(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.statuses.comments(ctx, id);
  }
  @Post('statuses/:id/comments')
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.statuses.comment(ctx, id, body);
  }
  @Delete('statuses/:id/comments/:commentId')
  @HttpCode(204)
  deleteComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ) {
    return this.statuses.deleteComment(ctx, id, commentId);
  }
  @Post('statuses/:id/share')
  @HttpCode(200)
  share(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.statuses.share(ctx, id, body);
  }
  @Get('status-lists')
  statusLists(@Ctx() ctx: TenantContext) {
    return this.statuses.lists(ctx);
  }
  @Post('status-lists')
  createStatusList(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.statuses.createList(ctx, body);
  }
  @Patch('status-lists/:id')
  updateStatusList(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.statuses.updateList(ctx, id, body);
  }
  @Delete('status-lists/:id')
  @HttpCode(204)
  deleteStatusList(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.statuses.deleteList(ctx, id);
  }
  @Put('statuses/:id/view')
  @HttpCode(204)
  view(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.statuses.view(ctx, id);
  }
  @Get('statuses/:id/viewers')
  viewers(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.statuses.viewers(ctx, id);
  }
  @Post('statuses/:id/reply')
  reply(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.statuses.reply(ctx, id, body);
  }
  @Delete('statuses/:id')
  @HttpCode(204)
  removeStatus(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.statuses.remove(ctx, id);
  }

  // Communities
  @Get('communities')
  myCommunities(@Ctx() ctx: TenantContext) {
    return this.communities.mine(ctx);
  }
  @Get('communities/discover')
  discover(@Ctx() ctx: TenantContext, @Query('q') q?: string) {
    return this.communities.discover(ctx, q);
  }
  @Post('communities')
  createCommunity(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.communities.create(ctx, body);
  }
  @Post('community-links/:token/join')
  @HttpCode(200)
  joinByLink(@Ctx() ctx: TenantContext, @Param('token') token: string) {
    return this.communities.joinByLink(ctx, token);
  }
  @Get('communities/:id')
  community(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.communities.get(ctx, id);
  }
  @Patch('communities/:id')
  updateCommunity(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.communities.update(ctx, id, body);
  }
  @Post('communities/:id/join')
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.communities.join(ctx, id);
  }
  @Post('communities/:id/leave')
  @HttpCode(204)
  leave(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.communities.leave(ctx, id);
  }
  @Post('communities/:id/decline')
  @HttpCode(204)
  decline(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.communities.declineInvite(ctx, id);
  }
  @Post('communities/:id/invite')
  @HttpCode(204)
  invite(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.communities.invite(ctx, id, body);
  }
  @Get('communities/:id/reports')
  communityReports(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: unknown) {
    return this.moderation.communityQueue(ctx, id, q);
  }
  @Post('communities/:id/reports/:reportId/action')
  @HttpCode(200)
  communityReportAction(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('reportId') reportId: string,
    @Body() body: unknown,
  ) {
    return this.moderation.communityAct(ctx, id, reportId, body);
  }
  @Get('communities/:id/members')
  members(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.communities.members(ctx, id);
  }
  @Post('communities/:id/members/:userId/approve')
  @HttpCode(204)
  approve(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('userId') userId: string) {
    return this.communities.decide(ctx, id, userId, true);
  }
  @Post('communities/:id/members/:userId/deny')
  @HttpCode(204)
  deny(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('userId') userId: string) {
    return this.communities.decide(ctx, id, userId, false);
  }
  @Put('communities/:id/members/:userId/role')
  @HttpCode(204)
  role(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    return this.communities.setRole(ctx, id, userId, body);
  }
  @Post('communities/:id/members/:userId/owner')
  @HttpCode(204)
  owner(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('userId') userId: string) {
    return this.communities.transferOwnership(ctx, id, userId);
  }
  @Delete('communities/:id/members/:userId')
  @HttpCode(204)
  removeMember(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Query('ban') ban?: string,
  ) {
    return this.communities.remove(ctx, id, userId, ban === 'true');
  }
  @Delete('communities/:id/bans/:userId')
  @HttpCode(204)
  unban(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('userId') userId: string) {
    return this.communities.unban(ctx, id, userId);
  }
  @Get('communities/:id/links')
  links(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.communities.links(ctx, id);
  }
  @Post('communities/:id/links')
  createLink(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.communities.createLink(ctx, id, body);
  }
  @Delete('communities/:id/links/:linkId')
  @HttpCode(204)
  revokeLink(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('linkId') linkId: string) {
    return this.communities.revokeLink(ctx, id, linkId);
  }
  @Post('communities/:id/groups')
  addGroup(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.communities.addGroup(ctx, id, body);
  }
  @Post('communities/:id/groups/:conversationId/join')
  @HttpCode(200)
  joinGroup(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('conversationId') cid: string,
  ) {
    return this.communities.joinGroup(ctx, id, cid);
  }
  @Post('communities/:id/groups/:conversationId/members')
  @HttpCode(200)
  addToGroup(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('conversationId') cid: string,
    @Body() body: unknown,
  ) {
    return this.communities.addToGroup(ctx, id, cid, body);
  }
  @Post('communities/:id/groups/:conversationId/leave')
  @HttpCode(204)
  leaveGroup(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('conversationId') cid: string,
  ) {
    return this.communities.leaveGroup(ctx, id, cid);
  }
  @Delete('communities/:id/groups/:conversationId')
  @HttpCode(204)
  archiveGroup(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('conversationId') cid: string,
  ) {
    return this.communities.archiveGroup(ctx, id, cid);
  }
}

/** No account needed: signup, public profiles and communities, invite previews. */
@Controller('v1/network/public')
export class NetworkPublicController {
  constructor(
    private readonly network: NetworkService,
    private readonly statuses: StatusService,
    private readonly communities: CommunitiesService,
    private readonly rateLimit: RateLimitService,
    private readonly insights: InsightsService,
  ) {}

  private async limit(req: Request) {
    await this.rateLimit.consume('guest_link', `network:${req.ip ?? 'unknown'}`);
  }

  @Post('signup')
  signup(@Body() body: unknown, @Req() req: Request) {
    return this.network.signup(body, meta(req));
  }

  @Get('profiles/:handle')
  async profile(@Param('handle') handle: string, @Req() req: Request) {
    await this.limit(req);
    const net = await this.network.net();
    const p = await net.network_profiles.findOne({
      handle: handle.toLowerCase().replace(/^@/, ''),
    });
    // Members of MADP's panels have no public page (docs/panel-network.md).
    if (!p || p.panel || p.privacy.profileVisibility !== 'public' || p.suspendedAt)
      throw notFound('Profile');
    // A visit from the public page: the visitor is anonymous, never stored (only a salted hash).
    void this.insights.record(
      insight.profileVisit(p.userId, null, anonVisitorKey(req.ip, req.get('user-agent'))),
    );
    return { profile: await this.network.toProfile(p), statuses: await this.statuses.publicOf(p) };
  }

  @Get('communities/:slug')
  async community(@Param('slug') slug: string, @Req() req: Request) {
    await this.limit(req);
    return this.communities.publicPage(slug);
  }

  @Get('invites/:token')
  async invite(@Param('token') token: string, @Req() req: Request) {
    await this.limit(req);
    return this.network.invitePreview(token);
  }

  @Get('community-links/:token')
  async link(@Param('token') token: string, @Req() req: Request) {
    await this.limit(req);
    return this.communities.linkPreview(token);
  }
}

/** Organization admins: allow or restrict SampConnect Network for their members. */
@Controller('v1/admin/network')
@UseGuards(AuthGuard)
export class NetworkAdminController {
  constructor(
    private readonly policy: NetworkPolicyService,
    private readonly gate: NetworkGate,
    private readonly platformAdmins: PlatformAdmins,
    private readonly network: NetworkService,
  ) {}

  @Get()
  async view(@Ctx() ctx: TenantContext) {
    if (!tenantCan(ctx, 'members.manage')) throw forbidden();
    return this.policy.view(ctx.tenantId, await this.platformAdmins.can(ctx, 'moderation'));
  }

  @Put()
  async set(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    if (!tenantCan(ctx, 'members.manage')) throw forbidden();
    const r = await this.policy.set(
      ctx.tenantId,
      ctx.userId,
      body,
      await this.platformAdmins.can(ctx, 'moderation'),
    );
    this.gate.forget();
    // "List members in SampConnect Network" turned on: list them now, not at the next sweep.
    if (r.policy.enabled && r.policy.listMembers)
      void this.network.listMembers(ctx.tenantId).catch(() => undefined);
    return r;
  }
}

/**
 * Console Admins with the moderation permission, from their work session: every report across
 * SampConnect Network, and the people and communities they suspended.
 */
@Controller('v1/platform/network')
@UseGuards(AuthGuard)
export class NetworkModerationController {
  constructor(
    private readonly moderation: ModerationService,
    private readonly console: NetworkSettingsService,
    private readonly prospects: ProspectsService,
  ) {}

  /** Console → Network (docs/network.md → Console settings). */
  @Get('settings')
  settings(@Ctx() ctx: TenantContext) {
    return this.console.view(ctx);
  }
  @Put('settings')
  async setSettings(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    const r = await this.console.set(ctx, body, req.ip ?? null);
    // "List everybody" was switched on: start now, not at the next hourly round.
    if (r.settings.listEveryone) void this.prospects.listAllMembers().catch(() => undefined);
    return r;
  }
  @Get('alerts')
  alerts(@Ctx() ctx: TenantContext) {
    return this.console.alerts(ctx);
  }
  @Put('people/:id/pause')
  pause(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.console.pause(ctx, id, body, req.ip ?? null);
  }

  @Get('reports')
  reports(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.moderation.platformQueue(ctx, q);
  }
  @Post('reports/:id/action')
  @HttpCode(200)
  act(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.moderation.platformAct(ctx, id, body);
  }
  /** Shorten (never extend) someone's status; audited, the author is told. */
  @Put('statuses/:id/expiry')
  statusExpiry(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.moderation.statusExpiry(ctx, id, body);
  }
  @Get('suspensions')
  suspensions(@Ctx() ctx: TenantContext) {
    return this.moderation.suspensions(ctx);
  }
  @Delete('suspensions/users/:id')
  @HttpCode(204)
  restoreUser(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.moderation.restoreUser(ctx, id);
  }
  @Delete('suspensions/communities/:id')
  @HttpCode(204)
  restoreCommunity(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.moderation.restoreCommunity(ctx, id);
  }
}
