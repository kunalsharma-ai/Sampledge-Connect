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
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { SearchService } from '../search/search.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { ChatSpacesService } from './chat-spaces.service.js';

/** Archived Chats and My Personal Space (docs/chat-spaces.md). */
@Controller('v1')
@UseGuards(AuthGuard)
export class ChatSpacesController {
  constructor(
    private readonly spaces: ChatSpacesService,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly search: SearchService,
    private readonly entitlements: EntitlementsService,
  ) {}

  /** Archive or restore conversations in your own list (private to you). */
  @Post('conversations/my-archive')
  @HttpCode(200)
  setMyArchive(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.conversations.setMyArchive(ctx, body);
  }

  /** Mark or unmark chats as favourites (private to you). */
  @Post('conversations/my-favourites')
  @HttpCode(200)
  setMyFavourites(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.conversations.setMyFavourites(ctx, body);
  }

  /** Your private view of one chat: mark unread, hide, rename for me, section. */
  @Put('conversations/:id/my-view')
  async setMyChatView(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    // Naming and sectioning are a plan feature; clearing them (null) always works.
    const b = (body ?? {}) as { nickname?: unknown; section?: unknown };
    if (b.nickname || b.section) await this.entitlements.check(ctx, 'messaging.chat_sections');
    return this.conversations.setMyChatView(ctx, id, body);
  }

  /** Pin or unpin chats at the top of your list (private to you, up to 5). */
  @Post('conversations/my-pins')
  @HttpCode(200)
  setMyPins(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.conversations.setMyPins(ctx, body);
  }

  /**
   * Search inside your Archived Chats: their names and message text. Lives under
   * /v1/conversations so it works in SampConnect Network accounts too.
   */
  @Get('conversations/my-archive/search')
  searchArchive(@Ctx() ctx: TenantContext, @Query() query: Record<string, string>) {
    return this.search.search(ctx, {
      q: query.q ?? '',
      scope: 'archived',
      types: 'messages,conversations',
      limit: query.limit ?? '20',
    });
  }

  @Get('me/chat-prefs')
  prefs(@Ctx() ctx: TenantContext) {
    return this.spaces.prefs(ctx);
  }

  @Put('me/chat-prefs')
  setPrefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.spaces.setPrefs(ctx, body);
  }

  /** Your Personal Space (made on first use). */
  @Get('personal-space')
  personalSpace(@Ctx() ctx: TenantContext) {
    return this.conversations.personalSpace(ctx);
  }

  @Get('personal-space/items')
  items(@Ctx() ctx: TenantContext, @Query() query: Record<string, string>) {
    return this.spaces.items(ctx, query);
  }

  @Put('messages/:id/labels')
  setLabels(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.messages.setLabels(ctx, id, body);
  }

  @Get('reminders')
  reminders(@Ctx() ctx: TenantContext, @Query() query: Record<string, string>) {
    return this.spaces.listReminders(ctx, query);
  }

  @Post('reminders')
  @HttpCode(200)
  createReminder(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.spaces.createReminder(ctx, body);
  }

  @Patch('reminders/:id')
  updateReminder(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.spaces.updateReminder(ctx, id, body);
  }

  @Delete('reminders/:id')
  cancelReminder(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.spaces.cancelReminder(ctx, id);
  }
}
