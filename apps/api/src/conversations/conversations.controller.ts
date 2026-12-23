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
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { MessagesService } from '../messages/messages.service.js';
import { MessageLifecycleService } from '../messages/message-lifecycle.service.js';
import { ChatSettingsService } from '../messages/chat-settings.service.js';
import { ConversationsService } from './conversations.service.js';
import { GroupsService } from './groups.service.js';
import { ConversationDeleteService } from './conversation-delete.service.js';

@Controller('v1/conversations')
@UseGuards(AuthGuard)
export class ConversationsController {
  constructor(
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly lifecycle: MessageLifecycleService,
    private readonly chatSettings: ChatSettingsService,
    private readonly groups: GroupsService,
    private readonly deletes: ConversationDeleteService,
  ) {}

  /** Several chats at once (Chat management → Select → Delete for me). Before :id routes. */
  @Post('delete-for-me')
  @HttpCode(200)
  deleteChats(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.deletes.deleteChats(ctx, body);
  }

  /** Settings → Deleted groups and channels (docs/delete-controls.md). */
  @Get('deleted')
  listDeleted(@Ctx() ctx: TenantContext) {
    return this.deletes.listDeleted(ctx);
  }

  /** Permanently delete now. Legal holds keep what they cover. */
  @Post('deleted/purge')
  @HttpCode(200)
  purgeDeleted(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.deletes.purgeNow(ctx, body);
  }

  @Post('deleted/:id/restore')
  @HttpCode(200)
  restoreDeleted(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.deletes.restore(ctx, id);
  }

  /** Delete a group or channel for everyone ({ dryRun: true } answers what it would delete). */
  @Post(':id/delete-for-everyone')
  @HttpCode(200)
  deleteForEveryone(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.deletes.deleteForEveryone(ctx, id, body);
  }

  /** Delete chat: clears its history and hides it, for the caller only. */
  @Post(':id/delete-for-me')
  @HttpCode(200)
  deleteForMe(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.lifecycle.deleteChat(ctx, id);
  }

  /** Clear chat: removes the messages so far for the caller only; the chat stays in the list. */
  @Post(':id/clear')
  @HttpCode(200)
  clearForMe(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.lifecycle.clearChat(ctx, id, body);
  }

  /** Disappearing messages timer ({ seconds } or { seconds: null } for off). */
  @Put(':id/disappearing')
  setDisappearing(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.lifecycle.setDisappearing(ctx, id, body);
  }

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.conversations.listReadable(ctx);
  }

  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.groups.create(ctx, body);
  }

  /** Group icon: a photo, picture or emoji (docs/groups.md). */
  @Put(':id/icon')
  setIcon(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.groups.setIcon(ctx, id, body ?? {});
  }

  @Delete(':id/icon')
  clearIcon(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.groups.setIcon(ctx, id, null);
  }

  /** Who may edit info, add people and send messages (group admins). */
  @Put(':id/group-settings')
  setGroupSettings(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.groups.setSettings(ctx, id, body);
  }

  /** Make someone a group admin ({ role: 'moderator' }) or dismiss them ({ role: 'member' }). */
  @Put(':id/members/:userId/role')
  setRole(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    return this.groups.setRole(ctx, id, userId, body);
  }

  /** Create the invite link ({ reset: true } makes a new one and stops the old one). */
  @Post(':id/invite')
  @HttpCode(200)
  createInvite(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.groups.createInvite(ctx, id, body);
  }

  @Delete(':id/invite')
  revokeInvite(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.groups.revokeInvite(ctx, id);
  }

  @Get(':id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.conversations.get(ctx, id);
  }

  @Post(':id/join')
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.conversations.join(ctx, id);
  }

  @Post(':id/members')
  @HttpCode(200)
  addMembers(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.groups.addMembers(ctx, id, body);
  }

  @Delete(':id/members/:userId')
  @HttpCode(204)
  removeMember(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    return this.groups.removeMember(ctx, id, userId);
  }

  /** `{ archived }` archives or restores; `{ name, topic }` renames or changes the description. */
  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    if (body && typeof body === 'object' && 'archived' in body) {
      const { archived } = parse(z.object({ archived: z.boolean() }), body);
      return this.conversations.archive(ctx, id, archived);
    }
    return this.groups.rename(ctx, id, body);
  }

  /** Announcement channels: only moderators post. */
  @Put(':id/posting-policy')
  setPostingPolicy(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.conversations.setPostingPolicy(ctx, id, body);
  }

  /** Private channels and groups: allow or stop forwarding messages out. */
  @Put(':id/forwarding')
  setForwarding(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.conversations.setForwarding(ctx, id, body);
  }

  /** The chat picture everyone in it sees. */
  @Put(':id/background')
  setBackground(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.conversations.setBackground(ctx, id, body ?? {});
  }

  @Put(':id/theme')
  setSharedTheme(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.chatSettings.setSharedTheme(ctx, id, body ?? {});
  }

  @Delete(':id/theme')
  clearSharedTheme(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.chatSettings.setSharedTheme(ctx, id, { theme: null });
  }

  @Delete(':id/background')
  clearBackground(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.conversations.setBackground(ctx, id, null);
  }

  /** The caller's notification level for this conversation: all, mentions or none. */
  @Put(':id/notify-level')
  setNotifyLevel(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.conversations.setNotifyLevel(ctx, id, body);
  }

  @Get(':id/messages')
  history(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Query() query: Record<string, string>,
  ) {
    return this.messages.history(ctx, id, query);
  }

  /** REST fallback for sending (same idempotent path as the `message:send` socket event). */
  @Post(':id/messages')
  @HttpCode(200)
  send(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.messages.send(ctx, { ...body, conversationId: id });
  }

  /** Post a poll (idempotent on clientMessageId). */
  @Post(':id/polls')
  @HttpCode(200)
  createPoll(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.messages.createPoll(ctx, id, body);
  }
}

/** Group invite links: see the group, then join it (docs/groups.md). */
@Controller('v1/group-invites')
@UseGuards(AuthGuard)
export class GroupInvitesController {
  constructor(private readonly groups: GroupsService) {}

  @Get(':code')
  preview(@Ctx() ctx: TenantContext, @Param('code') code: string) {
    return this.groups.previewInvite(ctx, code);
  }

  @Post(':code/join')
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext, @Param('code') code: string) {
    return this.groups.joinByInvite(ctx, code);
  }
}

@Controller('v1/messages')
@UseGuards(AuthGuard)
export class MessagesController {
  constructor(
    private readonly messages: MessagesService,
    private readonly lifecycle: MessageLifecycleService,
    private readonly groups: GroupsService,
  ) {}

  /** Everyone who reacted, per emoji (message lists carry only the first few). */
  @Get(':id/reactions')
  reactors(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.messages.reactors(ctx, id);
  }

  /** Message info: who has seen your message, and when. */
  @Get(':id/seen')
  seen(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.groups.seenBy(ctx, id);
  }

  /** Delete several (Select → Delete), for me or for everyone. */
  @Post('delete')
  @HttpCode(200)
  removeMany(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.lifecycle.deleteMany(ctx, body);
  }

  @Patch(':id')
  edit(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.messages.edit(ctx, id, body);
  }

  /** ?scope=me hides it from your own devices; everyone (the default) deletes it for all. */
  @Delete(':id')
  remove(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Query() query: Record<string, string>,
  ) {
    return this.lifecycle.deleteOne(ctx, id, query);
  }

  /** Add a reaction. Idempotent. The emoji is URL-encoded in the path. */
  @Put(':id/reactions/:emoji')
  addReaction(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('emoji') emoji: string) {
    return this.messages.react(ctx, { messageId: id, emoji, op: 'add' });
  }

  /** Remove the caller's reaction. Idempotent. */
  @Delete(':id/reactions/:emoji')
  removeReaction(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('emoji') emoji: string,
  ) {
    return this.messages.react(ctx, { messageId: id, emoji, op: 'remove' });
  }

  /** Pin to the conversation. Idempotent. */
  @Put(':id/pin')
  pin(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.messages.pin(ctx, id, true);
  }

  @Delete(':id/pin')
  unpin(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.messages.pin(ctx, id, false);
  }

  @Put(':id/poll/vote')
  vote(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.messages.votePoll(ctx, id, body);
  }

  @Patch(':id/poll')
  editPoll(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.messages.editPoll(ctx, id, body);
  }

  @Get(':id/poll/vote')
  myVote(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.messages.myPollVote(ctx, id);
  }

  @Post(':id/poll/close')
  @HttpCode(200)
  closePoll(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.messages.closePoll(ctx, id);
  }

  @Post('receipts')
  @HttpCode(200)
  receipt(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.messages.ackReceipt(ctx, body);
  }
}
