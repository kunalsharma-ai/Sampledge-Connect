import { Body, Controller, Get, HttpCode, Post, Put, UseGuards } from '@nestjs/common';
import {
  CallSoundPrefsSchema,
  DEFAULT_CALL_SOUND_PREFS,
  DEFAULT_VOICE_EFFECT_PREFS,
  VoiceEffectPrefsSchema,
  type CallSoundPrefs,
  type VoiceEffectPrefs,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { CallDiagnosticsService } from './call-diagnostics.service.js';

/**
 * Per-person call settings (ringtones, voice changer presets) and the "Test calls" diagnostics. Kept apart from
 * CallsController so `calls/:callId` never swallows these paths.
 */
@Controller('v1')
export class CallSettingsController {
  constructor(
    private readonly diagnostics: CallDiagnosticsService,
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
  ) {}

  /** Server-side checks of the call setup, each with what to fix (fixes for admins only). */
  @Get('me/call-diagnostics')
  @UseGuards(AuthGuard)
  run(@Ctx() ctx: TenantContext) {
    return this.diagnostics.run(ctx);
  }

  /** A private 5-minute test room so this device can check its own connection to calls. */
  @Post('me/call-diagnostics/session')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  session(@Ctx() ctx: TenantContext) {
    return this.diagnostics.session(ctx);
  }

  /** My ringtones, volume, vibration and mute (same on every device). */
  @Get('me/call-sounds')
  @UseGuards(AuthGuard)
  async sounds(@Ctx() ctx: TenantContext): Promise<CallSoundPrefs> {
    const row = await this.db
      .for(ctx.tenantId)
      .call_background_prefs.findOne({ userId: ctx.userId }, { projection: { sounds: 1 } });
    const ok = CallSoundPrefsSchema.safeParse(row?.sounds ?? {});
    return ok.success ? ok.data : DEFAULT_CALL_SOUND_PREFS;
  }

  @Put('me/call-sounds')
  @UseGuards(AuthGuard)
  async setSounds(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<CallSoundPrefs> {
    const sounds = parse(CallSoundPrefsSchema, body ?? {});
    await this.db
      .for(ctx.tenantId)
      .call_background_prefs.updateOne(
        { userId: ctx.userId },
        { $set: { sounds, updatedAt: new Date() }, $setOnInsert: { choice: null } },
        { upsert: true },
      );
    // Every signed-in device of mine picks it up at once.
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'meetings:changed', { area: 'call_sounds' });
    return sounds;
  }

  /**
   * My own voice changer presets, favourite effects and recently used effects (same on every
   * device). Only settings are stored: the voice itself is changed on the device and never sent
   * here.
   */
  @Get('me/voice-effects')
  @UseGuards(AuthGuard)
  async voiceEffects(@Ctx() ctx: TenantContext): Promise<VoiceEffectPrefs> {
    const row = await this.db
      .for(ctx.tenantId)
      .call_background_prefs.findOne({ userId: ctx.userId }, { projection: { voice: 1 } });
    const ok = VoiceEffectPrefsSchema.safeParse(row?.voice ?? {});
    return ok.success ? ok.data : DEFAULT_VOICE_EFFECT_PREFS;
  }

  @Put('me/voice-effects')
  @UseGuards(AuthGuard)
  async setVoiceEffects(
    @Ctx() ctx: TenantContext,
    @Body() body: unknown,
  ): Promise<VoiceEffectPrefs> {
    const voice = parse(VoiceEffectPrefsSchema, body ?? {});
    await this.db
      .for(ctx.tenantId)
      .call_background_prefs.updateOne(
        { userId: ctx.userId },
        { $set: { voice, updatedAt: new Date() }, $setOnInsert: { choice: null } },
        { upsert: true },
      );
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'meetings:changed', { area: 'voice_effects' });
    return voice;
  }
}
