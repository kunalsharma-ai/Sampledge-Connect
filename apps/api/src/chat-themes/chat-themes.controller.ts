import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Param,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import {
  CHAT_THEME_FAVOURITES_MAX,
  CHAT_THEME_IMAGE_MAX_BYTES,
  ChatThemePolicySchema,
  CustomChatThemeSchema,
  DEFAULT_CHAT_THEME_POLICY,
  MY_CHAT_THEME_ID,
  MY_CHAT_THEMES_MAX,
  PER_CHAT_THEMES_MAX,
  SaveCustomChatThemeSchema,
  SetChatThemeFavouritesSchema,
  SetChatThemeRequestSchema,
  chatThemeAllowed,
  chatThemeImagePath,
  customImagesAllowed,
  isMyChatTheme,
  resolveChatThemeChoice,
  type ChatThemeChoice,
  type ChatThemeId,
  type ChatThemeImageUpload,
  type ChatThemePolicy,
  type ChatThemeState,
  type CustomChatTheme,
  tenantCan,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

/** PNG, JPEG or WebP from the first bytes; anything else is refused. */
function sniffImage(b: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length > 12 &&
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP'
  )
    return 'image/webp';
  return null;
}

/** Most pictures one person keeps for chat backgrounds (a theme holds one each). */
const IMAGES_MAX = MY_CHAT_THEMES_MAX + 10;
const CONVERSATION_ID = /^[A-Za-z0-9_-]{6,64}$/;

interface Stored {
  perChat: Record<string, string>;
  mine: CustomChatTheme[];
  favourites: string[];
}

/**
 * Chat themes. Everything here is personal: your theme for all chats, your theme for single
 * conversations, your own themes ("My themes", including imported pictures) and favourites are
 * saved to your account and synced to all of your devices (`chat-theme:changed`); nobody else
 * sees them. Owners and admins set the organization's default and allowed list
 * (`tenant:updated` area `chat_themes`). Every PUT/DELETE is idempotent, so the offline queue
 * can retry them.
 */
@Injectable()
export class ChatThemesService {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
  ) {}

  async policy(tenantId: string): Promise<ChatThemePolicy> {
    const t = await this.db.tenants.findOne(
      { _id: tenantId },
      { projection: { chatThemePolicy: 1 } },
    );
    const r = ChatThemePolicySchema.safeParse(t?.chatThemePolicy ?? DEFAULT_CHAT_THEME_POLICY);
    return r.success
      ? { ...r.data, allowCustomImages: customImagesAllowed(r.data) }
      : DEFAULT_CHAT_THEME_POLICY;
  }

  private async load(ctx: TenantContext) {
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { chatTheme: 1, chatThemes: 1 } });
    if (!u) throw notFound('User');
    const raw = u.chatThemes ?? {};
    const mine = (raw.mine ?? []).flatMap((m) => {
      const r = CustomChatThemeSchema.safeParse(m);
      return r.success ? [r.data] : [];
    });
    const stored: Stored = {
      perChat: { ...(raw.perChat ?? {}) },
      mine,
      favourites: [...(raw.favourites ?? [])],
    };
    return { themeId: (u.chatTheme ?? null) as ChatThemeChoice | null, stored };
  }

  async state(ctx: TenantContext): Promise<ChatThemeState> {
    const [{ themeId, stored }, policy] = await Promise.all([
      this.load(ctx),
      this.policy(ctx.tenantId),
    ]);
    const s = { themeId, policy, perChat: stored.perChat, mine: stored.mine };
    return {
      themeId,
      policy,
      effective: resolveChatThemeChoice(s),
      perChat: stored.perChat,
      mine: stored.mine,
      favourites: stored.favourites,
    };
  }

  /** A choice you may save now: an allowed library theme or one of your own themes. */
  private async check(ctx: TenantContext, choice: ChatThemeChoice | null, stored: Stored) {
    if (!choice) return;
    if (isMyChatTheme(choice)) {
      const t = stored.mine.find((m) => `my:${m.id}` === choice);
      if (!t) throw new AppError('VALIDATION_FAILED', 'That theme isn’t in My themes any more');
      return;
    }
    const policy = await this.policy(ctx.tenantId);
    if (!chatThemeAllowed(choice as ChatThemeId, policy))
      throw new AppError('VALIDATION_FAILED', 'Your organization doesn’t offer that chat theme');
  }

  private changed(ctx: TenantContext, themeId: ChatThemeChoice | null, refetch: boolean) {
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'chat-theme:changed', {
      themeId,
      ...(refetch ? { refetch: true } : {}),
    });
  }

  private async save(ctx: TenantContext, stored: Stored) {
    await this.db.for(ctx.tenantId).users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          chatThemes: {
            perChat: stored.perChat,
            mine: stored.mine as unknown as Record<string, unknown>[],
            favourites: stored.favourites,
          },
        },
      },
    );
  }

  /** Your theme for all chats. */
  async set(ctx: TenantContext, body: unknown): Promise<ChatThemeState> {
    const { themeId } = parse(SetChatThemeRequestSchema, body);
    const { stored } = await this.load(ctx);
    await this.check(ctx, themeId, stored);
    await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { chatTheme: themeId } });
    this.changed(ctx, themeId, false);
    return this.state(ctx);
  }

  /** Your theme for one conversation (null goes back to your theme for all chats). */
  async setForChat(
    ctx: TenantContext,
    conversationId: string,
    body: unknown,
  ): Promise<ChatThemeState> {
    if (!CONVERSATION_ID.test(conversationId)) throw notFound('Conversation');
    const { themeId } = parse(SetChatThemeRequestSchema, body);
    const { themeId: all, stored } = await this.load(ctx);
    await this.check(ctx, themeId, stored);
    if (themeId) {
      if (
        !(conversationId in stored.perChat) &&
        Object.keys(stored.perChat).length >= PER_CHAT_THEMES_MAX
      )
        throw new AppError(
          'VALIDATION_FAILED',
          `You can give up to ${PER_CHAT_THEMES_MAX} chats their own theme`,
        );
      stored.perChat[conversationId] = themeId;
    } else delete stored.perChat[conversationId];
    await this.save(ctx, stored);
    this.changed(ctx, all, true);
    return this.state(ctx);
  }

  /** Every conversation back to your theme for all chats. */
  async resetChats(ctx: TenantContext): Promise<ChatThemeState> {
    const { themeId, stored } = await this.load(ctx);
    stored.perChat = {};
    await this.save(ctx, stored);
    this.changed(ctx, themeId, true);
    return this.state(ctx);
  }

  /** Adds or updates one of your own themes (the client picks the id, so retries are safe). */
  async saveMine(ctx: TenantContext, id: string, body: unknown): Promise<ChatThemeState> {
    if (!MY_CHAT_THEME_ID.test(id)) throw new AppError('VALIDATION_FAILED', 'Invalid theme id');
    const input = parse(SaveCustomChatThemeSchema, body);
    const { themeId, stored } = await this.load(ctx);
    const policy = await this.policy(ctx.tenantId);
    if (input.background.kind === 'image') {
      if (!customImagesAllowed(policy))
        throw forbidden('Your organization has turned off your own pictures in chats');
      const img = await this.db
        .for(ctx.tenantId)
        .chat_theme_images.findOne(
          { _id: input.background.imageId, userId: ctx.userId },
          { projection: { _id: 1 } },
        );
      if (!img) throw new AppError('VALIDATION_FAILED', 'Upload the picture first');
    }
    if (input.background.kind === 'preset' && !chatThemeAllowed(input.background.presetId, policy))
      throw new AppError('VALIDATION_FAILED', 'Your organization doesn’t offer that chat theme');
    const now = new Date().toISOString();
    const i = stored.mine.findIndex((m) => m.id === id);
    if (i < 0 && stored.mine.length >= MY_CHAT_THEMES_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can keep up to ${MY_CHAT_THEMES_MAX} themes. Delete one to save another.`,
      );
    const previous = i >= 0 ? stored.mine[i]! : null;
    const theme: CustomChatTheme = {
      ...input,
      id,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    };
    if (i >= 0) stored.mine[i] = theme;
    else stored.mine.push(theme);
    await this.save(ctx, stored);
    // A replaced picture is no longer needed.
    if (
      previous?.background.kind === 'image' &&
      (theme.background.kind !== 'image' ||
        theme.background.imageId !== previous.background.imageId)
    )
      await this.dropImageIfUnused(ctx, previous.background.imageId, stored);
    this.changed(ctx, themeId, true);
    return this.state(ctx);
  }

  /** Deletes one of your own themes; chats that used it go back to your theme for all chats. */
  async deleteMine(ctx: TenantContext, id: string): Promise<ChatThemeState> {
    const { themeId, stored } = await this.load(ctx);
    const t = stored.mine.find((m) => m.id === id);
    if (!t) return this.state(ctx);
    const choice = `my:${id}`;
    stored.mine = stored.mine.filter((m) => m.id !== id);
    for (const [c, v] of Object.entries(stored.perChat)) if (v === choice) delete stored.perChat[c];
    stored.favourites = stored.favourites.filter((f) => f !== choice);
    await this.save(ctx, stored);
    let all = themeId;
    if (themeId === choice) {
      all = null;
      await this.db
        .for(ctx.tenantId)
        .users.updateOne({ _id: ctx.userId }, { $set: { chatTheme: null } });
    }
    if (t.background.kind === 'image')
      await this.dropImageIfUnused(ctx, t.background.imageId, stored);
    this.changed(ctx, all, true);
    return this.state(ctx);
  }

  async setFavourites(ctx: TenantContext, body: unknown): Promise<ChatThemeState> {
    const { favourites } = parse(SetChatThemeFavouritesSchema, body);
    const { themeId, stored } = await this.load(ctx);
    stored.favourites = [...new Set(favourites)].slice(0, CHAT_THEME_FAVOURITES_MAX);
    await this.save(ctx, stored);
    this.changed(ctx, themeId, true);
    return this.state(ctx);
  }

  /** Stores a picture for a chat background (raw PNG/JPEG/WebP body). */
  async uploadImage(ctx: TenantContext, body: unknown): Promise<ChatThemeImageUpload> {
    const policy = await this.policy(ctx.tenantId);
    if (!customImagesAllowed(policy))
      throw forbidden('Your organization has turned off your own pictures in chats');
    if (!Buffer.isBuffer(body) || body.length === 0)
      throw new AppError('VALIDATION_FAILED', 'Send the picture as JPEG, PNG or WebP');
    if (body.length > CHAT_THEME_IMAGE_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'The picture must be 4 MB or smaller');
    const mimeType = sniffImage(body);
    if (!mimeType) throw new AppError('VALIDATION_FAILED', 'Use a JPEG, PNG or WebP picture');
    const t = this.db.for(ctx.tenantId);
    if ((await t.chat_theme_images.countDocuments({ userId: ctx.userId })) >= IMAGES_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        'You have too many chat pictures. Delete a theme to add another.',
      );
    const key = randomBytes(16).toString('hex');
    await t.chat_theme_images.insertOne({
      _id: key,
      userId: ctx.userId,
      mimeType,
      data: body,
      size: body.length,
      createdAt: new Date(),
    } as never);
    return { imageId: key, url: chatThemeImagePath(ctx.tenantId, key) };
  }

  private async dropImageIfUnused(ctx: TenantContext, imageId: string, stored: Stored) {
    const used = stored.mine.some(
      (m) => m.background.kind === 'image' && m.background.imageId === imageId,
    );
    // A picture someone shared with a chat ("Apply for both") stays while that chat shows it.
    const sharedUse = used
      ? null
      : await this.db
          .for(ctx.tenantId)
          .conversations.findOne(
            { 'sharedTheme.background.imageId': imageId },
            { projection: { _id: 1 } },
          );
    if (!used && !sharedUse)
      await this.db
        .for(ctx.tenantId)
        .chat_theme_images.deleteMany({ _id: imageId, userId: ctx.userId });
  }

  /** Serves a picture without a session (128-bit random key, like profile photos). */
  async image(tenantId: string, key: string) {
    if (!/^[a-f0-9]{24}$/.test(tenantId) || !/^[a-f0-9]{32}$/.test(key)) throw notFound('Image');
    const a = await this.db.for(tenantId).chat_theme_images.findOne({ _id: key });
    if (!a) throw notFound('Image');
    const data = Buffer.isBuffer(a.data)
      ? a.data
      : Buffer.from((a.data as unknown as { buffer: ArrayBuffer }).buffer);
    return { mimeType: a.mimeType, data };
  }

  async setPolicy(ctx: TenantContext, body: unknown): Promise<ChatThemeState> {
    if (!tenantCan(ctx, 'themes.manage'))
      throw forbidden('You can’t set chat theme rules in this organization');
    const p = parse(ChatThemePolicySchema, body);
    const allowed = p.allowed ? [...new Set([p.defaultThemeId, ...p.allowed])] : null;
    const policy: ChatThemePolicy = {
      defaultThemeId: p.defaultThemeId,
      allowed,
      allowCustomImages: customImagesAllowed(p),
    };
    await this.db.tenants.updateOne({ _id: ctx.tenantId }, { $set: { chatThemePolicy: policy } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'tenant.chat_themes_updated',
      metadata: {
        defaultThemeId: policy.defaultThemeId,
        allowed: policy.allowed?.length ?? 'all',
        allowCustomImages: policy.allowCustomImages,
      },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'chat_themes' });
    return this.state(ctx);
  }
}

@Controller('v1')
export class ChatThemesController {
  constructor(private readonly themes: ChatThemesService) {}

  @Get('me/chat-theme')
  @UseGuards(AuthGuard)
  get(@Ctx() ctx: TenantContext) {
    return this.themes.state(ctx);
  }

  @Put('me/chat-theme')
  @UseGuards(AuthGuard)
  set(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.themes.set(ctx, body);
  }

  @Put('me/chat-theme/chats/:conversationId')
  @UseGuards(AuthGuard)
  setForChat(
    @Ctx() ctx: TenantContext,
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
  ) {
    return this.themes.setForChat(ctx, conversationId, body);
  }

  @Delete('me/chat-theme/chats/:conversationId')
  @UseGuards(AuthGuard)
  clearForChat(@Ctx() ctx: TenantContext, @Param('conversationId') conversationId: string) {
    return this.themes.setForChat(ctx, conversationId, { themeId: null });
  }

  @Delete('me/chat-theme/chats')
  @UseGuards(AuthGuard)
  resetChats(@Ctx() ctx: TenantContext) {
    return this.themes.resetChats(ctx);
  }

  @Put('me/chat-theme/favourites')
  @UseGuards(AuthGuard)
  favourites(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.themes.setFavourites(ctx, body);
  }

  @Put('me/chat-themes/:id')
  @UseGuards(AuthGuard)
  saveMine(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.themes.saveMine(ctx, id, body);
  }

  @Delete('me/chat-themes/:id')
  @UseGuards(AuthGuard)
  deleteMine(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.themes.deleteMine(ctx, id);
  }

  /** A picture for My themes: raw image/jpeg, image/png or image/webp body, 4 MB. */
  @Post('me/chat-theme-images')
  @UseGuards(AuthGuard)
  async upload(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.themes.uploadImage(ctx, await readRawBody(req, CHAT_THEME_IMAGE_MAX_BYTES));
  }

  /** A chat background picture by its unguessable key (no session, so <img> loads it). */
  @Get('chat-theme-images/:tenantId/:key')
  @HttpCode(200)
  async image(
    @Param('tenantId') tenantId: string,
    @Param('key') key: string,
    @Res() res: Response,
  ) {
    const { mimeType, data } = await this.themes.image(tenantId, key);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Length', String(data.length));
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.end(data);
  }

  @Put('admin/chat-themes')
  @UseGuards(AuthGuard)
  setPolicy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.themes.setPolicy(ctx, body);
  }
}
