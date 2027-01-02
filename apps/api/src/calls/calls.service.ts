import { noteCallEvent } from './call-events.js';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoServerError, type Db } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  InviteToCallRequestSchema,
  StartCallRequestSchema,
  SwitchCallMediaRequestSchema,
  publishSourcesFor,
  publishSourcesWith,
  type CallRights,
  type CallModerationAction,
  formatCallDuration,
  guestIdentity,
  isGuestIdentity,
  GUEST_IDENTITY_PREFIX,
  JITSI_PRESENCE_TIMEOUT_SECONDS,
  type Call,
  type CallEngine,
  type CallJoin,
  type CallJoinResponse,
  type CallTimeline,
  type CallSystemMetadata,
  type CallsConfig,
  type CallRingingEvent,
  type CallSoundPrefs,
  type CallUnanswered,
  callConnectedAt,
  callShouldEnd,
  JoinCallRequestSchema,
  CALL_RECONNECT_GRACE_MS,
  DEFAULT_NOISE_LEVEL,
  VoiceEffectPrefsSchema,
  type NoiseLevel,
  earlyRingVerdict,
  isOneToOneCall,
  visibleUnanswered,
  RING_ACK_DEADLINE_MS,
  RING_ACK_GRACE_MS,
  LeaveVoicemailRequestSchema,
  MAX_VOICEMAIL_MS,
  VOICEMAIL_MESSAGE_TEXT,
  VOICEMAIL_WINDOW_MS,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  CallDoc,
  CallGuestDoc,
  CallLobbyDoc,
  CallParticipantDoc,
  CallRecordingDoc,
} from '../database/documents.js';
import { MONGO_DB } from '../database/database.module.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { RecordingsService } from '../recordings/recordings.service.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { TranscriptsService } from '../ai/transcripts.service.js';
import { CallLogService, toVoicemail } from './call-log.service.js';
import { CallReachService } from './call-reach.service.js';
import {
  LiveKitClient,
  egressFinished,
  liveKitFromValues,
  normalizeEgress,
  type EgressInfo,
  type LiveKitWebhookEvent,
} from './livekit.js';
import { ContactRules } from '../network/contact-rules.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { jitsiFromValues, jitsiJoin, jitsiTenant, type JitsiSettings } from './jitsi.js';
import { runJob } from '../health/jobs.js';

const SFU_ROOM = { emptyTimeoutSeconds: 120, maxParticipants: 300 };
const JOIN_TOKEN_TTL_S = 10 * 60;
/** How long a "joined" participant may be missing from the SFU before we mark them left. */
const CONNECT_GRACE_MS = 30_000;
/** The SFU keeps listing someone for a while after their tab closed: not proof they are back. */
const SFU_GHOST_MS = 60_000;
const SWEEP_EVERY_MS = 10_000;

/**
 * Someone who declined (or was busy) while hiding that from callers still looks like they are
 * ringing until their ring would have run out, and like a missed call after (docs/call-status.md).
 */
function shownState(c: CallDoc, p: CallParticipantDoc, now: number): CallParticipantDoc['state'] {
  if (!p.quietUntil || (p.state !== 'declined' && p.state !== 'missed')) return p.state;
  if (c.status === 'live' && p.quietUntil.getTime() > now) return 'ringing';
  return 'missed';
}

/** LiveKit Egress (the server recorder) joins rooms with its egress id as identity. */
/** Rooms of VibeLive broadcasts: `sc_<tenantId>_live-<id>` (docs/vibelive.md). */
const LIVE_ROOM = /^sc_[^_]+_live-/;

/** A LiveKit webhook's track is a shared screen's picture (its sound is a separate track). */
export function isScreenShareTrack(track?: { source?: string | number } | null): boolean {
  // JSON webhooks name the source; binary-decoded ones give its number (SCREEN_SHARE = 3).
  return track?.source === 'SCREEN_SHARE' || track?.source === 3;
}

export const isRecorderIdentity = (identity: string) => /^EG_[A-Za-z0-9]+$/.test(identity);

/** Left without hanging up and may still come back (the call waits for them). */
export const reconnecting = (c: CallDoc, p: CallParticipantDoc, now = Date.now()) =>
  c.status === 'live' &&
  p.state === 'left' &&
  !!p.reconnectUntil &&
  p.reconnectUntil.getTime() > now;

export const toCall = (c: CallDoc, now = Date.now()): Call => ({
  callId: c._id,
  conversationId: c.conversationId,
  media: c.media,
  status: c.status,
  startedBy: c.startedBy,
  startedAt: c.startedAt.toISOString(),
  endedAt: c.endedAt?.toISOString() ?? null,
  participants: c.participants.map((p) => {
    const state = shownState(c, p, now);
    return {
      userId: p.userId,
      state,
      joinedAt: p.joinedAt?.toISOString() ?? null,
      leftAt: p.leftAt?.toISOString() ?? null,
      ...(p.addedBy ? { addedBy: p.addedBy } : {}),
      ...(p.ackAt || (state === 'ringing' && p.quietUntil) ? { rang: true } : {}),
      ...(state === 'ringing' && p.reach?.busyShown ? { busy: true } : {}),
      ...(reconnecting(c, p, now) ? { reconnecting: true } : {}),
    };
  }),
  ...(c.mediaChangedBy ? { mediaChangedBy: c.mediaChangedBy } : {}),
  ...(c.unanswered ? { unanswered: c.unanswered } : {}),
  ...(c.voicemailOpen ? { voicemailOpen: true } : {}),
  ...(c.voicemail ? { voicemail: toVoicemail(c.voicemail) } : {}),
  recording: c.recording
    ? {
        status: c.recording.status,
        startedBy: c.recording.startedBy,
        startedAt: c.recording.startedAt.toISOString(),
      }
    : null,
  lobby: (c.lobby ?? []).map((l) => ({
    guestId: l.guestId,
    meetingId: l.meetingId,
    name: l.name,
    email: l.email,
    requestedAt: l.requestedAt.toISOString(),
  })),
  guests: (c.guests ?? []).map((g) => ({
    guestId: g.guestId,
    meetingId: g.meetingId,
    name: g.name,
    email: g.email,
    state: g.state,
    decidedBy: g.decidedBy,
    joinedAt: g.joinedAt?.toISOString() ?? null,
  })),
});

/** A guest who stops polling the lobby (closed the tab) drops out of it after this long. */
export const LOBBY_STALE_MS = 30_000;

/** A starting/stopping recording that hasn't heard from egress for this long is re-checked. */
const RECORDING_RECHECK_MS = 60_000;

/**
 * Call records and SFU access. MongoDB is the source of truth for who was invited, who joined
 * and when the call ended; the SFU (LiveKit) carries the media. Three paths keep the two in
 * step: explicit REST join/leave from clients, signed LiveKit webhooks, and a sweeper that
 * reconciles live calls against the SFU's participant list (covers crashed clients and
 * deployments without webhooks).
 */
@Injectable()
export class CallsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger(CallsService.name);
  /** Clients by settings fingerprint (organizations on the same server share one). */
  private readonly clients = new Map<string, LiveKitClient>();
  private readonly stopListening: () => void;
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly recordings: RecordingsService,
    private readonly settings: IntegrationSettingsService,
    private readonly transcripts: TranscriptsService,
    private readonly callLog: CallLogService,
    private readonly networkTenant: NetworkTenant,
    private readonly reach: CallReachService,
    private readonly entitlements: EntitlementsService,
    private readonly streaks: StreaksService,
    private readonly contacts: ContactRules,
  ) {
    // Hot reload: a saved change (on any API node) drops the old clients.
    this.stopListening = settings.onChange('livekit', () => this.clients.clear());
  }

  /** The organization's Jitsi Meet server (Integrations → Calls (Jitsi Meet)), or null. */
  async jitsi(tenantId: string): Promise<JitsiSettings | null> {
    const r = await this.settings.get(tenantId, 'jitsi');
    return r?.enabled ? jitsiFromValues(r.values) : null;
  }

  /**
   * The engine new calls start on: Jitsi when it is saved for "every call" (or LiveKit isn't
   * set up), else LiveKit. null when neither is set up.
   */
  async engineFor(tenantId: string): Promise<CallEngine | null> {
    const [jitsi, sfu] = await Promise.all([this.jitsi(tenantId), this.sfu(tenantId)]);
    if (jitsi && (jitsi.use === 'all' || !sfu)) return 'jitsi';
    return sfu ? 'livekit' : null;
  }

  /**
   * Why new calls here don't start on Jitsi Meet, in plain words with the fix, or null when
   * they do (or when Jitsi isn't saved anywhere and this is an organization, the normal case).
   * Shown by the call diagnostics so a saved-but-unused Jitsi server is never a mystery.
   */
  async whyNotJitsi(tenantId: string): Promise<{ detail: string; fix: string } | null> {
    if ((await this.engineFor(tenantId)) === 'jitsi') return null;
    const [row, personal] = await Promise.all([
      this.settings.get(tenantId, 'jitsi'),
      this.networkTenant.isNetwork(tenantId).catch(() => false),
    ]);
    const where =
      row?.source === 'platform' || personal
        ? 'Console → Platform integrations → Calls (Jitsi Meet)'
        : 'Integrations → Calls (Jitsi Meet)';
    if (!row) {
      if (!personal) return null;
      return {
        detail:
          'Personal (SampConnect Network) calls use the platform’s call settings, and no Jitsi Meet server is set there. A Jitsi server saved in an organization’s Integrations only applies to that organization’s calls.',
        fix: `${where}: add the server, set "Use Jitsi Meet for" to "Every call and meeting", switch it on and Save.`,
      };
    }
    if (!row.enabled)
      return {
        detail: 'Jitsi Meet is saved but switched off, so new calls use LiveKit.',
        fix: `${where}: switch on "Enable Calls (Jitsi Meet)" and Save.`,
      };
    const j = jitsiFromValues(row.values);
    if (!j)
      return {
        detail:
          'Jitsi Meet is switched on but its settings are incomplete (server URL, app ID and app secret are all needed) or point at the public meet.jit.si, which can’t be used.',
        fix: `${where}: fill in your own Jitsi server’s URL, app ID and app secret, press Test connection, then Save.`,
      };
    if (j.use === 'fallback')
      return {
        detail:
          'Jitsi Meet is set to "Only when LiveKit isn’t set up", and LiveKit is set up, so new calls use LiveKit.',
        fix: `${where}: set "Use Jitsi Meet for" to "Every call and meeting" and Save. Calls already in progress keep LiveKit.`,
      };
    return null;
  }

  private async requireJitsi(tenantId: string): Promise<JitsiSettings> {
    const j = await this.jitsi(tenantId);
    if (!j)
      throw new AppError(
        'UNAVAILABLE',
        'This call runs on Jitsi Meet, which is no longer set up. An administrator can add it again in Integrations → Calls (Jitsi Meet).',
      );
    return j;
  }

  /**
   * The media server for an organization: its own (Integrations → Calls), else the platform
   * default, else legacy env. null when calls aren't set up.
   */
  async sfu(tenantId: string): Promise<{ client: LiveKitClient; shared: boolean } | null> {
    const r = await this.settings.get(tenantId, 'livekit');
    const s = r?.enabled ? liveKitFromValues(r.values) : null;
    if (!s) return null;
    const key = JSON.stringify(s);
    let client = this.clients.get(key);
    if (!client) {
      client = new LiveKitClient(s);
      this.clients.set(key, client);
    }
    return { client, shared: r!.source !== 'tenant' };
  }

  private async lk(tenantId: string): Promise<LiveKitClient | null> {
    return (await this.sfu(tenantId))?.client ?? null;
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests drive sweep() directly
    this.sweepTimer = setInterval(
      () => void runJob('calls.sweep', () => this.sweep()),
      SWEEP_EVERY_MS,
    );
    this.sweepTimer.unref();
  }
  onApplicationShutdown() {
    this.stopListening();
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  async config(ctx: TenantContext): Promise<CallsConfig> {
    const engine = await this.engineFor(ctx.tenantId);
    // Recording and captions are SampConnect's own (LiveKit) call screen features; Jitsi
    // brings its own controls.
    const own = engine === 'livekit';
    return {
      enabled: !!engine,
      provider: engine,
      ringTimeoutSeconds: this.cfg.CALL_RING_TIMEOUT_SECONDS,
      recordingEnabled: own && (await this.recordingAllowed(ctx.tenantId)),
      captionsEnabled: own && !!(await this.transcripts.settings(ctx.tenantId)),
      captionsSaved: !!(
        await this.db.for(ctx.tenantId).tenant_settings.findOne({}, { projection: { minutes: 1 } })
      )?.minutes?.keepCaptions,
    };
  }

  /**
   * Recording needs the media server's Egress to write into this API's spool directory, which
   * only the deployment's own server (platform settings or env) is set up to do.
   */
  private async recordingAllowed(tenantId: string) {
    const sfu = await this.sfu(tenantId);
    if (!sfu?.shared || !this.cfg.RECORDINGS_SPOOL_DIR) return false;
    return (await this.recordings.settings(tenantId)).callRecordingEnabled;
  }

  // ---------- recording ----------

  /**
   * Starts recording the call (everyone, including screen shares) through the self-hosted
   * egress service. Anyone in the call may start it; everyone sees the indicator at once.
   */
  async startRecording(ctx: TenantContext, callId: string): Promise<Call> {
    const lk = await this.requireSfu(ctx.tenantId);
    const call = await this.load(ctx, callId);
    if (call.status !== 'live') throw new AppError('CONFLICT', 'This call has ended');
    if (call.engine === 'jitsi')
      throw new AppError('FORBIDDEN', 'Recording isn’t available in Jitsi Meet calls yet');
    if (!(await this.recordingAllowed(ctx.tenantId)))
      throw new AppError(
        'FORBIDDEN',
        this.cfg.RECORDINGS_SPOOL_DIR
          ? 'Call recording is turned off for your organization'
          : 'Call recording is not set up on this server yet (RECORDINGS_SPOOL_DIR and the egress service)',
      );
    const me = call.participants.find((p) => p.userId === ctx.userId);
    if (me?.state !== 'joined') throw forbidden('Join the call to record it');
    return toCall(await this.beginEgress(ctx.tenantId, call, ctx.userId));
  }

  /** Whether this workspace's calls can be recorded by the server recorder (egress). */
  async serverRecorderReady(tenantId: string): Promise<boolean> {
    const sfu = await this.sfu(tenantId);
    return !!sfu?.shared && !!this.cfg.RECORDINGS_SPOOL_DIR;
  }

  /**
   * Starts the server recorder for a call (Call Recordings & Transcripts uses it once everyone
   * agreed, and for phones, which can't record in the app). The caller checked the rules.
   */
  async beginEgress(
    tenantId: string,
    call: CallDoc,
    userId: string,
    opts: { audioOnly?: boolean; layout?: 'grid' | 'single-speaker' | 'speaker' } = {},
  ): Promise<CallDoc> {
    const lk = await this.requireSfu(tenantId);
    const ctx = { tenantId, userId };
    if (call.recording) return call;
    const now = new Date();
    const audioOnly = call.media === 'audio' || !!opts.audioOnly;
    const rec: CallRecordingDoc = {
      egressId: null,
      status: 'starting',
      startedBy: ctx.userId,
      startedAt: now,
      audioOnly,
      // Always .mp4: egress makes the name end in the file type's own extension (an `.m4a`
      // name became `.m4a.mp4`, so audio-only recordings were never found). The stored file is
      // still named .m4a for people (RecordingsService.importCallRecording).
      fileName: `${ctx.tenantId}-${call._id}-${now.getTime()}.mp4`,
    };
    const t = this.db.for(ctx.tenantId);
    const claimed = await t.calls.findOneAndUpdate(
      { _id: call._id, status: 'live', recording: null },
      { $set: { recording: rec } },
      { returnDocument: 'after' },
    );
    if (!claimed) return (await t.calls.findOne({ _id: call._id })) ?? call;
    this.broadcast(ctx.tenantId, claimed);
    let info: EgressInfo;
    try {
      info = await lk.startRoomRecording(call.room, {
        filepath: `${this.cfg.LIVEKIT_EGRESS_OUTPUT_DIR.replace(/\/$/, '')}/${rec.fileName}`,
        audioOnly,
        layout: opts.layout,
      });
    } catch (e) {
      this.log.warn(`recording start failed for ${call._id}: ${String(e)}`);
      const cleared = await t.calls.findOneAndUpdate(
        { _id: call._id, 'recording.startedAt': now },
        { $set: { recording: null } },
        { returnDocument: 'after' },
      );
      if (cleared) this.broadcast(ctx.tenantId, cleared);
      throw new AppError(
        'UNAVAILABLE',
        "The recording service isn't reachable right now. Try again shortly.",
      );
    }
    const active = await t.calls.findOneAndUpdate(
      { _id: call._id, 'recording.startedAt': now, 'recording.egressId': null },
      {
        $set: {
          'recording.egressId': info.egressId,
          'recording.status': info.status === 'EGRESS_ACTIVE' ? 'active' : 'starting',
        },
      },
      { returnDocument: 'after' },
    );
    if (active) this.broadcast(ctx.tenantId, active);
    await this.recordings.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call.recording.start',
      target: { type: 'call', id: call._id },
    });
    return active ?? claimed;
  }

  /** Stops the server recorder of a call, if one runs (Call Recordings & Transcripts). */
  async endEgress(tenantId: string, callId: string): Promise<void> {
    const call = await this.db.for(tenantId).calls.findOne({ _id: callId });
    if (call?.recording && call.recording.status !== 'stopping')
      await this.requestStop(tenantId, call);
  }

  /** Stops the recording; the file arrives in the chat once egress has finished writing it. */
  async stopRecording(ctx: TenantContext, callId: string): Promise<Call> {
    const call = await this.load(ctx, callId);
    if (!call.recording || call.recording.status === 'stopping') return toCall(call);
    const me = call.participants.find((p) => p.userId === ctx.userId);
    if (me?.state !== 'joined' && call.recording.startedBy !== ctx.userId)
      throw forbidden('Join the call to stop the recording');
    return toCall(await this.requestStop(ctx.tenantId, call));
  }

  private async requestStop(tenantId: string, call: CallDoc): Promise<CallDoc> {
    const t = this.db.for(tenantId);
    const stopping = await t.calls.findOneAndUpdate(
      { _id: call._id, 'recording.startedAt': call.recording!.startedAt },
      { $set: { 'recording.status': 'stopping' } },
      { returnDocument: 'after' },
    );
    if (!stopping) return call;
    this.broadcast(tenantId, stopping);
    const egressId = stopping.recording?.egressId;
    const lk = egressId ? await this.lk(tenantId) : null;
    if (egressId && lk) {
      try {
        const info = await lk.stopEgress(egressId);
        if (info && egressFinished(info.status)) await this.applyEgress(info);
      } catch (e) {
        // The sweeper re-checks it; egress also stops by itself when the room closes.
        this.log.warn(`stop egress ${egressId} failed: ${String(e)}`);
      }
    }
    return (await t.calls.findOne({ _id: call._id })) ?? stopping;
  }

  /** Applies an egress status (webhook, stop response or sweeper check). */
  async applyEgress(info: EgressInfo): Promise<void> {
    const call = await this.rawDb
      .collection<CallDoc>('calls')
      .findOne({ 'recording.egressId': info.egressId });
    if (!call?.recording) return;
    const t = this.db.for(call.tenantId);
    if (info.status === 'EGRESS_ACTIVE' && call.recording.status === 'starting') {
      const u = await t.calls.findOneAndUpdate(
        { _id: call._id, 'recording.egressId': info.egressId, 'recording.status': 'starting' },
        { $set: { 'recording.status': 'active' } },
        { returnDocument: 'after' },
      );
      if (u) this.broadcast(call.tenantId, u);
      return;
    }
    if (!egressFinished(info.status)) return;
    // Exactly one path (webhook, stop, sweeper) gets to import the file.
    const cleared = await t.calls.findOneAndUpdate(
      { _id: call._id, 'recording.egressId': info.egressId },
      { $set: { recording: null } },
      { returnDocument: 'after' },
    );
    if (!cleared) return;
    this.broadcast(call.tenantId, cleared);
    const rec = call.recording;
    const file = info.files[0];
    if (info.status === 'EGRESS_COMPLETE' || info.status === 'EGRESS_LIMIT_REACHED') {
      const durationMs = file?.durationMs || Math.max(0, Date.now() - rec.startedAt.getTime());
      await this.recordings
        .importCallRecording(call, rec, durationMs)
        .catch((e) => this.log.warn(`import of recording for ${call._id} failed: ${String(e)}`));
    } else {
      this.log.warn(`recording ${info.egressId} ended ${info.status}: ${info.error}`);
      await this.recordings.postFailed(call, rec, info.error || info.status);
    }
  }

  private broadcast(tenantId: string, call: CallDoc) {
    this.emitCall(tenantId, call, 'call:updated');
  }

  /** Stops over-long recordings and re-checks ones egress hasn't reported on. */
  private async sweepRecordings(now: Date) {
    const calls = await this.rawDb
      .collection<CallDoc>('calls')
      // recording.startedAt uses the recording_sweep index (migration 114).
      .find({ recording: { $type: 'object' }, 'recording.startedAt': { $type: 'date' } })
      .limit(200)
      .toArray();
    for (const call of calls) {
      const rec = call.recording!;
      try {
        const age = now.getTime() - rec.startedAt.getTime();
        if (rec.status !== 'stopping' && age > this.cfg.RECORDING_MAX_MINUTES * 60_000) {
          await this.requestStop(call.tenantId, call);
          continue;
        }
        if (call.status === 'ended' && rec.status !== 'stopping') {
          await this.requestStop(call.tenantId, call);
          continue;
        }
        if (rec.status === 'active' && call.status === 'live') continue;
        if (age < RECORDING_RECHECK_MS) continue;
        if (!rec.egressId) {
          // Start never got an egress id back (API crashed mid-start): drop it.
          const t = this.db.for(call.tenantId);
          const u = await t.calls.findOneAndUpdate(
            { _id: call._id, 'recording.startedAt': rec.startedAt, 'recording.egressId': null },
            { $set: { recording: null } },
            { returnDocument: 'after' },
          );
          if (u) this.broadcast(call.tenantId, u);
          continue;
        }
        const lk = await this.lk(call.tenantId);
        if (!lk) continue;
        const info = await lk.getEgress(rec.egressId);
        if (info) await this.applyEgress(info);
      } catch (e) {
        this.log.warn(`recording sweep for ${call._id} failed: ${String(e)}`);
      }
    }
  }

  private async requireSfu(tenantId: string): Promise<LiveKitClient> {
    const lk = await this.lk(tenantId);
    if (!lk)
      throw new AppError(
        'UNAVAILABLE',
        'Calls are not set up yet. An administrator needs to add the media server in Integrations → Calls.',
      );
    return lk;
  }

  // ---------- client actions ----------

  /** Starts a call in a conversation, or joins the one already live there. */
  async start(
    ctx: TenantContext,
    conversationId: string,
    input: unknown,
  ): Promise<CallJoinResponse> {
    const engine = await this.engineFor(ctx.tenantId);
    if (!engine) await this.requireSfu(ctx.tenantId); // throws the "not set up" error
    const lk = engine === 'livekit' ? await this.requireSfu(ctx.tenantId) : null;
    const req = parse(StartCallRequestSchema, input ?? {});
    const { conversation } = await this.conversations.authorize(
      ctx,
      conversationId,
      'message.send',
    );
    const t = this.db.for(ctx.tenantId);

    const live = await this.liveToJoin(ctx, conversationId);
    if (live) return this.join(ctx, live._id, input);

    const now = new Date();
    const ringUntil = new Date(now.getTime() + this.cfg.CALL_RING_TIMEOUT_SECONDS * 1000);
    const members = await this.conversations.memberIds(ctx.tenantId, conversationId);
    const callId = newId();
    // What the caller's status screen needs later (docs/call-status.md): who is already in a
    // call, who has an app open, and their calling privacy.
    // People whose console settings give them no calls of this size aren't rung.
    const others = await this.callable(
      ctx.tenantId,
      await this.contacts.callable(
        ctx.tenantId,
        ctx.userId,
        members.filter((m) => m !== ctx.userId),
      ),
      members.length > 2,
    );
    if (!others.length && members.length > 1)
      throw new AppError(
        'FORBIDDEN',
        members.length === 2
          ? 'Calls are switched off for this person.'
          : 'Calls are switched off for everyone else here.',
      );
    const [busy, prefs, sockets] = await Promise.all([
      this.reach.busy(others, callId).catch(() => new Set<string>()),
      this.reach.prefs(ctx.tenantId, others).catch(() => new Map<string, CallSoundPrefs>()),
      Promise.all(
        others.map(async (id) => [id, await this.reach.connected(ctx.tenantId, id)] as const),
      ).then((rows) => new Map(rows)),
    ]);
    const direct = conversation.kind === 'dm' && others.length === 1;
    /** Busy with call waiting off: not rung. Hidden busy still sounds like ringing to the caller. */
    const busyNoWait = new Map<string, boolean>();
    /** Busy with call waiting on, and the caller may know: "On another call" while it rings. */
    const busyShown = new Set<string>();
    for (const id of others)
      if (busy.has(id)) {
        const v = await this.reach
          .visibility(ctx.tenantId, id, ctx.userId, prefs.get(id)!, direct)
          .catch(() => ({ busy: false }));
        if (prefs.get(id)?.callWaiting === false) busyNoWait.set(id, v.busy);
        else if (v.busy) busyShown.add(id);
      }
    // Jitsi rooms live under the organization's path, which also picks its branding.
    const room =
      engine === 'jitsi'
        ? `${jitsiTenant(ctx.tenantId)}/${callId}`
        : `sc_${ctx.tenantId}_${callId}`;
    if (lk) {
      try {
        await lk.createRoom(room, SFU_ROOM);
      } catch {
        throw new AppError(
          'UNAVAILABLE',
          "The media server isn't reachable right now. Try again shortly.",
        );
      }
    }
    let doc: CallDoc;
    try {
      doc = await t.calls.insertOne({
        _id: callId,
        conversationId,
        media: req.media,
        status: 'live',
        startedBy: ctx.userId,
        startedAt: now,
        endedAt: null,
        room,
        engine: engine ?? 'livekit',
        participants: [ctx.userId, ...others].map((userId): CallParticipantDoc => {
          if (userId === ctx.userId)
            return {
              userId,
              state: 'joined',
              joinedAt: now,
              leftAt: null,
              ringUntil: null,
              seenAt: now,
              ...(req.device ? { device: req.device } : {}),
            };
          const reach = {
            sockets: sockets.get(userId) ?? false,
            ackable: 0,
            blind: 0,
            busy: busy.has(userId),
            busyShown: busyShown.has(userId),
            pushing: true,
          };
          if (busyNoWait.has(userId))
            return {
              userId,
              state: 'missed',
              joinedAt: null,
              leftAt: null,
              ringUntil: null,
              reach: { ...reach, pushing: false },
              unanswered: 'busy',
              // Busy hidden from callers: it rings out like an unanswered call.
              ...(busyNoWait.get(userId) ? {} : { quietUntil: ringUntil }),
            };
          return { userId, state: 'ringing', joinedAt: null, leftAt: null, ringUntil, reach };
        }),
        messageId: null,
        lastActivityAt: now,
        recording: null,
      });
    } catch (e) {
      // Someone else started a call here at the same moment: join theirs.
      if (e instanceof MongoServerError && e.code === 11000) {
        const winner = await t.calls.findOne({ conversationId, status: 'live' });
        if (winner) return this.join(ctx, winner._id, input);
      }
      throw e;
    }

    await this.leaveOtherCalls(ctx, callId);
    try {
      const msg = await this.messages.postSystem(
        ctx.tenantId,
        conversationId,
        ctx.userId,
        `${req.media === 'video' ? 'Video' : 'Voice'} call started`,
        { call: this.systemMetadata(doc) },
      );
      await t.calls.updateOne({ _id: callId }, { $set: { messageId: msg.messageId } });
      doc.messageId = msg.messageId;
    } catch (e) {
      this.log.warn(`call card for ${callId} not posted: ${String(e)}`);
    }

    const dto = toCall(doc);
    this.emitCall(ctx.tenantId, doc, 'call:updated');
    this.callLog.callChanged(doc);
    void noteCallEvent(this.db, ctx.tenantId, callId, 'call.started', ctx.userId, {
      media: req.media,
    });
    const invitees = doc.participants.filter((p) => p.state === 'ringing').map((p) => p.userId);
    if (busyNoWait.size)
      this.notifyMissed(
        {
          ...doc,
          participants: doc.participants.map((p) => ({ ...p, state: 'ringing' as const })),
        },
        doc,
      );
    // What the ringing screens need: who is calling, which ringtone (group, business or
    // personal), and who is in Do Not Disturb (their screen shows the call silently).
    const ring = await this.ringDetails(ctx.tenantId, doc, conversation.kind, invitees);
    // They may have picked up from the "call started" event, or called us at the same moment:
    // only ring people the call is still ringing for.
    const fresh = (await t.calls.findOne({ _id: callId })) ?? doc;
    const toRing = invitees.filter(
      (id) =>
        fresh.status === 'live' &&
        fresh.participants.some((p) => p.userId === id && p.state === 'ringing'),
    );
    for (const userId of toRing)
      this.realtime.toUser(
        ctx.tenantId,
        userId,
        'call:ringing',
        this.ringEvent(fresh, userId, ring),
      );
    void this.notifications
      .pushCallRinging(
        ctx.tenantId,
        doc,
        conversation,
        toRing,
        ringUntil,
        { kind: ring.kind, group: ring.group },
        (userId) => this.reach.ackToken(ctx.tenantId, callId, userId),
      )
      .catch((e) => {
        this.log.warn(`call push failed for ${callId}: ${String(e)}`);
        return null;
      })
      .then((res) => this.recordPush(ctx.tenantId, callId, toRing, res?.byUser ?? null));
    this.scheduleRingChecks(ctx.tenantId, callId);

    // Everyone was busy with call waiting off: the call is over before it rang.
    const over = await this.maybeFinish(ctx.tenantId, doc);
    if (over) return { call: toCall(over), join: await this.joinToken(ctx, doc) };
    return { call: dto, join: await this.joinToken(ctx, doc) };
  }

  /**
   * The live call here that pressing Call should join, or null to start a new one. A call that
   * is really over (its people are gone but nothing told us yet) is closed first, so dialling
   * always rings the other person instead of silently opening an empty old call.
   */
  private async liveToJoin(ctx: TenantContext, conversationId: string): Promise<CallDoc | null> {
    const t = this.db.for(ctx.tenantId);
    const found = await t.calls.findOne({ conversationId, status: 'live' });
    if (!found) return null;
    await this.sweepOne(found, new Date()).catch((e) =>
      this.log.debug(`check of live call ${found._id} failed: ${String(e)}`),
    );
    const live = await t.calls.findOne({ _id: found._id, status: 'live' });
    if (!live || !isOneToOneCall(live)) return live;
    const now = Date.now();
    const someone = live.participants.some(
      (p) =>
        p.userId !== ctx.userId &&
        (p.state === 'joined' ||
          p.state === 'ringing' ||
          reconnecting(live, p, now) ||
          (p.quietUntil?.getTime() ?? 0) > now),
    );
    if (someone) return live;
    await this.finish(ctx.tenantId, live._id);
    return null;
  }

  /**
   * One person, one call: starting or joining a call takes them out of any other they are
   * still in (another tab or device), so two calls never fight over one person. The other
   * device's media is closed too.
   */
  private async leaveOtherCalls(ctx: TenantContext, keepCallId: string): Promise<void> {
    try {
      const t = this.db.for(ctx.tenantId);
      const others = await t.calls
        .find({
          _id: { $ne: keepCallId },
          status: 'live',
          participants: { $elemMatch: { userId: ctx.userId, state: 'joined' } },
        })
        .toArray();
      for (const call of others) {
        const updated = await this.setState(ctx.tenantId, call, ctx.userId, 'left');
        const over = await this.maybeFinish(ctx.tenantId, updated ?? call);
        if (over || call.engine === 'jitsi') continue;
        const lk = await this.lk(ctx.tenantId);
        await lk?.removeParticipant(call.room, ctx.userId).catch(() => undefined);
      }
    } catch (e) {
      this.log.warn(`leaving other calls of ${ctx.userId} failed: ${String(e)}`);
    }
  }

  /** What a ringing device needs to show the call (`call:ringing`, and after a reconnect). */
  private ringEvent(
    call: CallDoc,
    userId: string,
    ring: Awaited<ReturnType<CallsService['ringDetails']>>,
    callerId = call.startedBy,
  ): CallRingingEvent {
    const p = call.participants.find((x) => x.userId === userId);
    return {
      call: toCall(call),
      callerId,
      conversationId: call.conversationId,
      media: call.media,
      expiresAt: (p?.ringUntil ?? new Date()).toISOString(),
      ringForMs: Math.max(0, (p?.ringUntil?.getTime() ?? 0) - Date.now()),
      group: ring.group,
      kind: ring.kind,
      quiet: ring.quiet.has(userId),
      ...(p?.reach?.busy ? { waiting: true } : {}),
      caller: ring.caller,
    };
  }

  /**
   * Calls ringing for me right now. Apps ask when they connect, so a call that started while
   * the page was reloading or offline still rings.
   */
  async listRinging(ctx: TenantContext): Promise<CallRingingEvent[]> {
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const calls = await t.calls
      .find({
        status: 'live',
        participants: {
          $elemMatch: { userId: ctx.userId, state: 'ringing', ringUntil: { $gt: now } },
        },
      })
      .limit(10)
      .toArray();
    return Promise.all(
      calls.map(async (call) => {
        const by = call.participants.find((p) => p.userId === ctx.userId)?.addedBy;
        const conv = await t.conversations.findOne(
          { _id: call.conversationId },
          { projection: { kind: 1 } },
        );
        const from = by ?? call.startedBy;
        const ring = await this.ringDetails(
          ctx.tenantId,
          { ...call, startedBy: from },
          conv?.kind ?? 'group',
          call.participants.filter((p) => p.userId !== from).map((p) => p.userId),
        );
        return this.ringEvent(call, ctx.userId, ring, from);
      }),
    );
  }

  async join(ctx: TenantContext, callId: string, input?: unknown): Promise<CallJoinResponse> {
    const { answer, device } = parse(JoinCallRequestSchema, input ?? {});
    const call = await this.load(ctx, callId);
    if (call.engine === 'jitsi') await this.requireJitsi(ctx.tenantId);
    else await this.requireSfu(ctx.tenantId);
    if (call.status !== 'live') throw new AppError('CONFLICT', 'This call has ended');
    await this.assertMayJoin(ctx, call);
    const updated = await this.setState(ctx.tenantId, call, ctx.userId, 'joined', {
      device,
      answer,
    });
    if (!updated) throw new AppError('CONFLICT', 'This call has ended');
    // Accepting: only the first device gets in, the others stop ringing.
    if (answer && device) {
      const me = updated.participants.find((p) => p.userId === ctx.userId);
      if (me?.device && me.device !== device)
        throw new AppError('CONFLICT', 'You already answered this call on another device', {
          reason: 'answered_elsewhere',
        });
    }
    await this.leaveOtherCalls(ctx, callId);
    if (call.engine !== 'jitsi') {
      // The media server forgets its rooms when it restarts: open this one again, so everyone's
      // app can rejoin the call. Does nothing while the room is there.
      const lk = await this.lk(ctx.tenantId);
      await lk
        ?.createRoom(call.room, SFU_ROOM)
        .catch((e) => this.log.debug(`room for ${callId} not confirmed: ${String(e)}`));
    }
    return { call: toCall(updated), join: await this.joinToken(ctx, updated) };
  }

  /**
   * Leaves the call. `reason: 'unload'` is the page going away (reload, closed tab): the call
   * keeps their place for CALL_RECONNECT_GRACE_MS, so a reload doesn't hang up a one-to-one
   * call or stop its recording. A plain leave is hanging up.
   */
  async leave(ctx: TenantContext, callId: string, input?: unknown): Promise<Call> {
    const call = await this.load(ctx, callId);
    if (call.status !== 'live') return toCall(call);
    const unload = (input as { reason?: unknown } | undefined)?.reason === 'unload';
    const updated = await this.setState(ctx.tenantId, call, ctx.userId, 'left', {
      graceMs: unload ? CALL_RECONNECT_GRACE_MS : 0,
    });
    return toCall((await this.maybeFinish(ctx.tenantId, updated ?? call)) ?? updated ?? call);
  }

  /**
   * Jitsi calls: "I'm still in the call", sent by the app every JITSI_PRESENCE_EVERY_SECONDS.
   * The Jitsi server doesn't tell us who is in a room, so this is how a closed tab or a
   * crashed phone gets noticed (the sweeper marks silent people as left). Someone the sweeper
   * marked as left by mistake is put back.
   */
  async presence(ctx: TenantContext, callId: string): Promise<Call> {
    const call = await this.load(ctx, callId);
    if (call.status !== 'live') return toCall(call);
    const me = call.participants.find((p) => p.userId === ctx.userId);
    if (!me || me.state !== 'joined') {
      const updated = await this.setState(ctx.tenantId, call, ctx.userId, 'joined');
      return toCall(updated ?? call);
    }
    const updated = await this.db
      .for(ctx.tenantId)
      .calls.findOneAndUpdate(
        { _id: call._id, status: 'live', 'participants.userId': ctx.userId },
        { $set: { 'participants.$.seenAt': new Date() } },
        { returnDocument: 'after' },
      );
    return toCall(updated ?? call);
  }

  /** Jitsi calls: an admitted guest's page says they are in the call (see presence()). */
  async guestPresence(tenantId: string, call: CallDoc, guestId: string): Promise<CallDoc> {
    const g = call.guests?.find((x) => x.guestId === guestId);
    if (!g || g.state === 'denied' || call.status !== 'live') return call;
    const now = new Date();
    const changed = g.state !== 'joined';
    const updated = await this.db.for(tenantId).calls.findOneAndUpdate(
      { _id: call._id, status: 'live', 'guests.guestId': guestId },
      {
        $set: {
          'guests.$.seenAt': now,
          ...(changed
            ? {
                'guests.$.state': 'joined',
                'guests.$.leftAt': null,
                ...(g.joinedAt ? {} : { 'guests.$.joinedAt': now }),
                lastActivityAt: now,
              }
            : {}),
        },
      },
      { returnDocument: 'after' },
    );
    if (updated && changed) this.broadcast(tenantId, updated);
    return updated ?? call;
  }

  async decline(ctx: TenantContext, callId: string): Promise<Call> {
    return this.declineAs(ctx, await this.load(ctx, callId));
  }

  /** Decline pressed on a notification: the signed token from the push stands for the person. */
  async declineByToken(token: unknown): Promise<void> {
    const t = this.reach.readAckToken(token);
    if (!t) throw new AppError('VALIDATION_FAILED', 'Invalid ring confirmation');
    const call = await this.db.for(t.tenantId).calls.findOne({ _id: t.callId });
    if (call) await this.declineAs(t, call);
  }

  /** Whether a call notification should keep ringing (same signed token). */
  async ringState(token: unknown): Promise<{ ringing: boolean }> {
    const t = this.reach.readAckToken(token);
    if (!t) throw new AppError('VALIDATION_FAILED', 'Invalid ring confirmation');
    const call = await this.db.for(t.tenantId).calls.findOne({ _id: t.callId, status: 'live' });
    return {
      ringing: !!call?.participants.some((p) => p.userId === t.userId && p.state === 'ringing'),
    };
  }

  private async declineAs(ctx: { tenantId: string; userId: string }, call: CallDoc): Promise<Call> {
    const callId = call._id;
    if (call.status !== 'live') return toCall(call);
    const me = call.participants.find((p) => p.userId === ctx.userId);
    if (!me || me.state !== 'ringing') return toCall(call);
    // Hiding declines from callers (one-to-one calls): the caller keeps hearing it ring until
    // the ring would have run out, then hears "not answering". My other devices stop now.
    if (isOneToOneCall(call) && me.ringUntil) {
      const prefs = (await this.reach.prefs(ctx.tenantId, [ctx.userId])).get(ctx.userId);
      if (prefs && !prefs.showDeclined) {
        const updated = await this.db.for(ctx.tenantId).calls.findOneAndUpdate(
          { _id: call._id, status: 'live', 'participants.userId': ctx.userId },
          {
            $set: {
              'participants.$.state': 'declined',
              'participants.$.quietUntil': me.ringUntil,
              lastActivityAt: new Date(),
            },
          },
          { returnDocument: 'after' },
        );
        this.realtime.toUser(ctx.tenantId, ctx.userId, 'call:ring-stop', { callId });
        if (updated) this.callLog.callChanged(updated);
        return toCall(updated ?? call);
      }
    }
    const updated = await this.setState(ctx.tenantId, call, ctx.userId, 'declined');
    return toCall((await this.maybeFinish(ctx.tenantId, updated ?? call)) ?? updated ?? call);
  }

  /** A device of `userId` shows the incoming call: the caller's screen moves to "Ringing…". */
  /**
   * Leaves a voice message after a one-to-one call nobody answered (docs/call-status.md →
   * Voicemail). It is sent into the chat like any voice message and linked to the call, so it
   * also shows in the other person's Calls → Voicemail.
   */
  async leaveVoicemail(ctx: TenantContext, callId: string, input: unknown): Promise<Call> {
    const req = parse(LeaveVoicemailRequestSchema, input ?? {});
    const call = await this.load(ctx, callId);
    if (call.startedBy !== ctx.userId) throw forbidden('Only the caller can leave a voice message');
    if (call.status !== 'ended' || !call.unanswered || !isOneToOneCall(call))
      throw new AppError('CONFLICT', 'Voice messages are for calls that went unanswered');
    if (call.voicemail) return toCall(call);
    if (!call.voicemailOpen) throw forbidden('This person doesn’t take voice messages after calls');
    if (Date.now() - (call.endedAt?.getTime() ?? 0) > VOICEMAIL_WINDOW_MS)
      throw new AppError('CONFLICT', 'It’s too late to leave a voice message for this call');
    const t = this.db.for(ctx.tenantId);
    const file = await t.attachments.findOne({ _id: req.attachmentId });
    if (!file || file.recording !== 'voice' || file.conversationId !== call.conversationId)
      throw new AppError('VALIDATION_FAILED', 'Record a voice message in this chat first');
    if ((file.durationMs ?? 0) > MAX_VOICEMAIL_MS)
      throw new AppError('VALIDATION_FAILED', 'Voice messages after a call are 3 minutes at most');
    // Ownership, readiness and "not used yet" are checked by the normal send.
    const ack = await this.messages.send(ctx, {
      conversationId: call.conversationId,
      clientMessageId: req.clientMessageId,
      content: { text: VOICEMAIL_MESSAGE_TEXT, mentions: [] },
      attachmentIds: [req.attachmentId],
    });
    const updated = await t.calls.findOneAndUpdate(
      { _id: call._id, voicemail: { $in: [null] } },
      {
        $set: {
          voicemail: {
            attachmentId: req.attachmentId,
            messageId: ack.message.messageId,
            durationMs: file.durationMs ?? null,
            at: new Date(),
            listenedAt: null,
          },
        },
      },
      { returnDocument: 'after' },
    );
    const out = updated ?? (await t.calls.findOne({ _id: call._id })) ?? call;
    this.emitCall(ctx.tenantId, out, 'call:updated');
    return toCall(out);
  }

  /** The person a voicemail was left for played it (clears the "new" mark everywhere). */
  async voicemailListened(ctx: TenantContext, callId: string): Promise<Call> {
    const call = await this.load(ctx, callId);
    if (!call.voicemail) throw notFound('Voice message');
    if (call.startedBy === ctx.userId || !call.participants.some((p) => p.userId === ctx.userId))
      throw forbidden('Only the person it was left for can mark it played');
    if (call.voicemail.listenedAt) return toCall(call);
    const updated = await this.db
      .for(ctx.tenantId)
      .calls.findOneAndUpdate(
        { _id: call._id },
        { $set: { 'voicemail.listenedAt': new Date() } },
        { returnDocument: 'after' },
      );
    if (updated) this.emitCall(ctx.tenantId, updated, 'call:updated');
    return toCall(updated ?? call);
  }

  async ringing(tenantId: string, callId: string, userId: string): Promise<{ ok: true }> {
    const updated = await this.db.for(tenantId).calls.findOneAndUpdate(
      {
        _id: callId,
        status: 'live',
        participants: { $elemMatch: { userId, state: 'ringing', ackAt: { $in: [null] } } },
      },
      // lastActivityAt: a sweep that read the call before this must not overwrite it.
      { $set: { 'participants.$.ackAt': new Date(), lastActivityAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (updated) this.emitCall(tenantId, updated, 'call:updated');
    return { ok: true };
  }

  /** Ring confirmation from a browser's service worker (signed token from the push). */
  async ringAck(token: unknown): Promise<void> {
    const t = this.reach.readAckToken(token);
    if (!t) throw new AppError('VALIDATION_FAILED', 'Invalid ring confirmation');
    await this.ringing(t.tenantId, t.callId, t.userId);
  }

  /** Stores how each invitee's push went (browsers confirm by themselves, phones can't). */
  private async recordPush(
    tenantId: string,
    callId: string,
    invitees: string[],
    byUser: Map<string, { web: number; phone: number }> | null,
  ) {
    const t = this.db.for(tenantId);
    for (const userId of invitees) {
      const r = byUser?.get(userId) ?? { web: 0, phone: 0 };
      await t.calls
        .updateOne(
          { _id: callId, 'participants.userId': userId },
          {
            $set: {
              'participants.$.reach.ackable': r.web,
              'participants.$.reach.blind': r.phone,
              'participants.$.reach.pushing': false,
            },
          },
        )
        .catch(() => undefined);
    }
  }

  /**
   * Looks again just after the moments a ring can be judged offline or unreachable, so the
   * caller hears it within seconds instead of at the next sweep (multi-replica safe: the
   * update is conditional, like the sweeper's).
   */
  private scheduleRingChecks(tenantId: string, callId: string) {
    if (this.cfg.NODE_ENV === 'test') return;
    for (const ms of [RING_ACK_GRACE_MS + 300, RING_ACK_DEADLINE_MS + 300]) {
      const timer = setTimeout(() => {
        void (async () => {
          const call = await this.db.for(tenantId).calls.findOne({ _id: callId, status: 'live' });
          if (call) await this.sweepOne(call, new Date());
        })().catch((e) => this.log.debug(`ring check failed: ${String(e)}`));
      }, ms);
      timer.unref();
    }
  }

  /** Ends the call for everyone. Allowed for whoever started it and for conversation moderators. */
  async end(ctx: TenantContext, callId: string): Promise<Call> {
    const call = await this.load(ctx, callId);
    if (call.status !== 'live') return toCall(call);
    if (call.startedBy !== ctx.userId) {
      const { membership } = await this.conversations.authorize(
        ctx,
        call.conversationId,
        'conversation.read',
      );
      const isAdmin = ctx.role === 'owner' || ctx.role === 'admin';
      if (!(
        membership?.role === 'owner' ||
        membership?.role === 'moderator' ||
        (isAdmin && membership)
      ))
        throw forbidden(
          'Only the person who started the call or a moderator can end it for everyone',
        );
    }
    return toCall((await this.finish(ctx.tenantId, call._id)) ?? call);
  }

  async get(ctx: TenantContext, callId: string): Promise<Call> {
    return toCall(await this.load(ctx, callId));
  }

  /** The live call in a conversation, or null. */
  async active(ctx: TenantContext, conversationId: string): Promise<Call | null> {
    await this.conversations.authorize(ctx, conversationId, 'conversation.read');
    const c = await this.db.for(ctx.tenantId).calls.findOne({ conversationId, status: 'live' });
    return c ? toCall(c) : null;
  }

  /** Live calls in every conversation the caller belongs to (to show "Join" banners on load). */
  async listActive(ctx: TenantContext): Promise<Call[]> {
    const t = this.db.for(ctx.tenantId);
    const mine = await t.conversation_members
      .find({ userId: ctx.userId }, { projection: { conversationId: 1 } })
      .toArray();
    const calls = await t.calls
      .find({
        status: 'live',
        $or: [
          { conversationId: { $in: mine.map((m) => m.conversationId) } },
          // Calls I was added to without being in the chat.
          { participants: { $elemMatch: { userId: ctx.userId, addedBy: { $ne: null } } } },
        ],
      })
      .toArray();
    return calls.map((c) => toCall(c));
  }

  // ---------- SFU events ----------

  /**
   * Room names carry the organization (`sc_<tenantId>_<callId>`), so the event is checked
   * against that organization's media server secret. Anything else is rejected.
   */
  async handleWebhook(rawBody: Buffer, authorization: string | undefined): Promise<void> {
    let tenantId: string | null = null;
    try {
      const body = JSON.parse(rawBody.toString('utf8')) as {
        room?: { name?: string };
        egressInfo?: { roomName?: string; room_name?: string };
        egress_info?: { roomName?: string; room_name?: string };
      };
      const eg = body.egressInfo ?? body.egress_info;
      const room = body.room?.name ?? eg?.roomName ?? eg?.room_name ?? '';
      tenantId = /^sc_([^_]+)_/.exec(room)?.[1] ?? null;
    } catch {
      tenantId = null;
    }
    const lk = tenantId ? await this.lk(tenantId) : null;
    if (!lk) throw new AppError('UNAUTHENTICATED', 'Invalid webhook signature');
    const event = await lk.verifyWebhook(rawBody, authorization);
    if (!event) throw new AppError('UNAUTHENTICATED', 'Invalid webhook signature');
    void this.redis.set('calls:livekit:last-webhook', String(Date.now())).catch(() => undefined);
    // The recorder's events name the room too (LiveKit 1.13); they go the recorder's way.
    if (LIVE_ROOM.test(event.room?.name ?? '') && !event.event?.startsWith('egress_')) {
      for (const fn of this.liveRoomListeners) await fn(event);
      return;
    }
    await this.applySfuEvent(event);
  }

  private readonly liveRoomListeners = new Set<(e: LiveKitWebhookEvent) => Promise<void>>();
  /** VibeLive's rooms run on the same media server; its service gets their verified events. */
  onLiveRoomEvent(fn: (e: LiveKitWebhookEvent) => Promise<void>): () => void {
    this.liveRoomListeners.add(fn);
    return () => this.liveRoomListeners.delete(fn);
  }

  private readonly liveEgressListeners = new Set<(e: EgressInfo) => Promise<void>>();
  /** The recorder's news, for VibeLive's recordings. */
  onLiveEgress(fn: (e: EgressInfo) => Promise<void>): () => void {
    this.liveEgressListeners.add(fn);
    return () => this.liveEgressListeners.delete(fn);
  }

  async applySfuEvent(event: LiveKitWebhookEvent): Promise<void> {
    if (event.event?.startsWith('egress_')) {
      const info = normalizeEgress(event.egressInfo ?? event.egress_info);
      if (info) {
        await this.applyEgress(info);
        for (const fn of this.liveEgressListeners) await fn(info);
      }
      return;
    }
    const room = event.room?.name;
    if (!room?.startsWith('sc_')) return;
    const call = await this.rawDb.collection<CallDoc>('calls').findOne({ room });
    if (!call || call.status !== 'live') return;
    const identity = event.participant?.identity;
    // The server recorder joins the room as a hidden participant (`EG_…`): it is not a person
    // in the call (it used to be added, which turned 1:1 calls into 3-person calls).
    if (identity && isRecorderIdentity(identity)) return;
    if (identity && isGuestIdentity(identity) && event.event !== 'room_finished') {
      const guestId = identity.slice(GUEST_IDENTITY_PREFIX.length);
      if (event.event === 'participant_joined')
        await this.setGuestState(call.tenantId, call, guestId, 'joined');
      else if (event.event === 'participant_left') {
        const updated = await this.setGuestState(call.tenantId, call, guestId, 'left');
        await this.maybeFinish(call.tenantId, updated ?? call);
      }
      return;
    }
    if (
      (event.event === 'track_published' || event.event === 'track_unpublished') &&
      identity &&
      isScreenShareTrack(event.track)
    ) {
      const userId = isGuestIdentity(identity) ? null : identity;
      void noteCallEvent(
        this.db,
        call.tenantId,
        call._id,
        event.event === 'track_published' ? 'screen.started' : 'screen.stopped',
        userId,
        {},
        userId ? null : (event.participant?.name ?? 'Guest'),
      );
      return;
    }
    if (event.event === 'room_finished') {
      await this.finish(call.tenantId, call._id);
    } else if (event.event === 'participant_joined' && identity) {
      // This can arrive just after they hung up (dialled and cancelled at once): it must not put
      // them back and keep the other person ringing. Coming back always goes through join().
      const was = call.participants.find((p) => p.userId === identity);
      if (was?.state === 'left' && !was.reconnectUntil) return;
      await this.setState(call.tenantId, call, identity, 'joined');
    } else if (event.event === 'participant_left' && identity) {
      // The media server can't tell a hang-up from a reload or a lost connection; the app's own
      // leave (sent first when hanging up) has already cleared the wait in that case.
      const updated = await this.setState(call.tenantId, call, identity, 'left', {
        graceMs: CALL_RECONNECT_GRACE_MS,
      });
      await this.maybeFinish(call.tenantId, updated ?? call);
    }
  }

  /**
   * Housekeeping across tenants: expire unanswered rings, and reconcile live calls with the
   * SFU so a closed tab or a crashed phone never leaves a call "live" forever.
   * Guarded by a Redis lock so only one API replica sweeps at a time.
   */
  async sweep(now = new Date()): Promise<void> {
    const ok = await this.redis.set('lock:calls:sweep', '1', 'PX', SWEEP_EVERY_MS - 500, 'NX');
    if (ok !== 'OK' && this.cfg.NODE_ENV !== 'test') return;
    const calls = await this.rawDb
      .collection<CallDoc>('calls')
      .find({ status: 'live' })
      .limit(500)
      .toArray();
    for (const call of calls) {
      try {
        await this.sweepOne(call, now);
      } catch (e) {
        this.log.warn(`sweep of call ${call._id} failed: ${String(e)}`);
      }
    }
    await this.sweepRecordings(now);
  }

  private async sweepOne(call: CallDoc, now: Date) {
    const t = this.db.for(call.tenantId);
    let changed = false;
    const participants = call.participants.map((p) => ({ ...p }));
    for (const p of participants) {
      if (p.state !== 'ringing') continue;
      if (p.ringUntil && p.ringUntil <= now) {
        p.state = 'missed';
        // Rang out while in another call (call waiting): the caller may hear "busy".
        if (p.reach?.busy) p.unanswered = 'busy';
        changed = true;
        continue;
      }
      // No device can ring, or none confirmed: tell the caller now (docs/call-status.md).
      if (p.reach) {
        const verdict = earlyRingVerdict({
          elapsedMs: now.getTime() - call.startedAt.getTime(),
          acked: !!p.ackAt,
          sockets: p.reach.sockets,
          ackable: p.reach.ackable,
          blind: p.reach.pushing ? 1 : p.reach.blind,
        });
        if (verdict) {
          p.state = 'missed';
          p.unanswered = verdict;
          p.ringUntil = null;
          changed = true;
        }
      }
    }
    let presentIds: Set<string> | null = null;
    const jitsi = call.engine === 'jitsi';
    const lk = jitsi ? null : await this.lk(call.tenantId).catch(() => null);
    if (jitsi) {
      // No participant list from Jitsi: people whose app stopped confirming have left.
      const cutoff = now.getTime() - JITSI_PRESENCE_TIMEOUT_SECONDS * 1000;
      for (const p of participants) {
        const last = Math.max(p.seenAt?.getTime() ?? 0, p.joinedAt?.getTime() ?? 0);
        if (p.state === 'joined' && last < cutoff) {
          p.state = 'left';
          p.leftAt = now;
          changed = true;
        }
      }
    }
    if (lk) {
      let present: Set<string> | null = null;
      try {
        present = new Set(await lk.listParticipants(call.room));
      } catch {
        present = null; // SFU unreachable: don't guess.
      }
      presentIds = present;
      if (present) {
        for (const p of participants) {
          if (p.state === 'joined' && !present.has(p.userId)) {
            const since = Math.max(call.lastActivityAt.getTime(), p.joinedAt?.getTime() ?? 0);
            if (now.getTime() - since > CONNECT_GRACE_MS) {
              p.state = 'left';
              p.leftAt = now;
              changed = true;
            }
          } else if (
            present.has(p.userId) &&
            p.state !== 'joined' &&
            !(p.leftAt && now.getTime() - p.leftAt.getTime() < SFU_GHOST_MS)
          ) {
            p.state = 'joined';
            p.joinedAt ??= now;
            p.leftAt = null;
            changed = true;
          }
        }
      }
    }
    const lobby = (call.lobby ?? []).filter(
      (l) => now.getTime() - (l.seenAt ?? l.requestedAt).getTime() <= LOBBY_STALE_MS,
    );
    if (lobby.length !== (call.lobby ?? []).length) changed = true;
    const guests = (call.guests ?? []).map((g) => ({ ...g }));
    if (jitsi) {
      const cutoff = now.getTime() - JITSI_PRESENCE_TIMEOUT_SECONDS * 1000;
      for (const g of guests) {
        const last = Math.max(g.seenAt?.getTime() ?? 0, g.joinedAt?.getTime() ?? 0);
        if (g.state === 'joined' && last < cutoff) {
          g.state = 'left';
          g.leftAt = now;
          changed = true;
        }
      }
    }
    if (presentIds) {
      for (const g of guests) {
        const here = presentIds.has(guestIdentity(g.guestId));
        if (g.state === 'joined' && !here) {
          const since = Math.max(call.lastActivityAt.getTime(), g.joinedAt?.getTime() ?? 0);
          if (now.getTime() - since > CONNECT_GRACE_MS) {
            g.state = 'left';
            g.leftAt = now;
            changed = true;
          }
        } else if (here && g.state !== 'joined' && g.state !== 'denied') {
          g.state = 'joined';
          g.joinedAt ??= now;
          g.leftAt = null;
          changed = true;
        }
      }
    }
    let current: CallDoc = call;
    if (changed) {
      const updated = await t.calls.findOneAndUpdate(
        { _id: call._id, status: 'live', lastActivityAt: call.lastActivityAt },
        { $set: { participants, lobby, guests } },
        { returnDocument: 'after' },
      );
      if (!updated) return; // changed underneath us; next sweep will look again
      current = updated;
      this.notifyMissed(call, updated);
      this.emitCall(call.tenantId, updated, 'call:updated');
      this.callLog.callChanged(updated);
    }
    await this.maybeFinish(call.tenantId, current, now);
  }

  // ---------- external guests (lobby) ----------

  /** The live call in a conversation, across tenants' scoping (guest flows have no user context). */
  async liveCall(tenantId: string, conversationId: string): Promise<CallDoc | null> {
    return this.db.for(tenantId).calls.findOne({ conversationId, status: 'live' });
  }

  /**
   * Puts a guest in the lobby of a live call (or refreshes their place in it, which the guest
   * page does on every poll). Returns the call as it now stands. A guest already admitted
   * (who reloaded the page) or denied stays as they are.
   */
  async enterLobby(
    tenantId: string,
    call: CallDoc,
    entry: Omit<CallLobbyDoc, 'requestedAt' | 'seenAt'>,
  ): Promise<CallDoc> {
    const t = this.db.for(tenantId);
    const decided = call.guests?.find((g) => g.guestId === entry.guestId);
    if (decided) return call;
    const now = new Date();
    const waiting = call.lobby?.find((l) => l.guestId === entry.guestId);
    if (waiting) {
      const updated = await t.calls.findOneAndUpdate(
        { _id: call._id, status: 'live', 'lobby.guestId': entry.guestId },
        { $set: { 'lobby.$.seenAt': now, 'lobby.$.name': entry.name } },
        { returnDocument: 'after' },
      );
      if (updated && waiting.name !== entry.name) this.broadcast(tenantId, updated);
      return updated ?? call;
    }
    const updated = await t.calls.findOneAndUpdate(
      {
        _id: call._id,
        status: 'live',
        'lobby.guestId': { $ne: entry.guestId },
        'guests.guestId': { $ne: entry.guestId },
      },
      { $push: { lobby: { $each: [{ ...entry, requestedAt: now, seenAt: now }], $slice: -200 } } },
      { returnDocument: 'after' },
    );
    if (!updated) return (await t.calls.findOne({ _id: call._id })) ?? call;
    this.broadcast(tenantId, updated);
    return updated;
  }

  /** A guest closed the join page: leave the lobby. */
  async leaveLobby(tenantId: string, callId: string, guestId: string): Promise<void> {
    const updated = await this.db
      .for(tenantId)
      .calls.findOneAndUpdate(
        { _id: callId, status: 'live', 'lobby.guestId': guestId },
        { $pull: { lobby: { guestId } } },
        { returnDocument: 'after' },
      );
    if (updated) this.broadcast(tenantId, updated);
  }

  /** Admit or deny someone waiting in the lobby. Anyone currently in the call may decide. */
  async decideGuest(
    ctx: TenantContext,
    callId: string,
    guestId: string,
    allow: boolean,
  ): Promise<Call> {
    const call = await this.load(ctx, callId);
    if (call.status !== 'live') throw new AppError('CONFLICT', 'This call has ended');
    const me = call.participants.find((p) => p.userId === ctx.userId);
    if (me?.state !== 'joined') throw forbidden('Join the call to let people in from the lobby');
    const waiting = call.lobby?.find((l) => l.guestId === guestId);
    if (!waiting) {
      const decided = call.guests?.find((g) => g.guestId === guestId);
      if (decided) return toCall(call); // someone else got there first
      throw notFound('Lobby entry');
    }
    const guest: CallGuestDoc = {
      guestId,
      meetingId: waiting.meetingId,
      name: waiting.name,
      email: waiting.email,
      state: allow ? 'admitted' : 'denied',
      decidedBy: ctx.userId,
      joinedAt: null,
      leftAt: null,
    };
    const updated = await this.db.for(ctx.tenantId).calls.findOneAndUpdate(
      { _id: call._id, status: 'live', 'lobby.guestId': guestId },
      {
        $pull: { lobby: { guestId } },
        $push: { guests: guest },
        $set: { lastActivityAt: new Date() },
      },
      { returnDocument: 'after' },
    );
    if (!updated)
      return toCall((await this.db.for(ctx.tenantId).calls.findOne({ _id: callId })) ?? call);
    this.broadcast(ctx.tenantId, updated);
    return toCall(updated);
  }

  /**
   * Admits a guest waiting in the lobby without anyone in the call deciding (the meeting lets
   * guests in automatically). `decidedBy` is the organizer. Returns the call as it now stands.
   */
  async admitFromLobby(
    tenantId: string,
    call: CallDoc,
    guestId: string,
    decidedBy: string,
  ): Promise<CallDoc> {
    const waiting = call.lobby?.find((l) => l.guestId === guestId);
    if (!waiting) return call;
    const guest: CallGuestDoc = {
      guestId,
      meetingId: waiting.meetingId,
      name: waiting.name,
      email: waiting.email,
      state: 'admitted',
      decidedBy,
      joinedAt: null,
      leftAt: null,
    };
    const updated = await this.db.for(tenantId).calls.findOneAndUpdate(
      { _id: call._id, status: 'live', 'lobby.guestId': guestId },
      {
        $pull: { lobby: { guestId } },
        $push: { guests: guest },
        $set: { lastActivityAt: new Date() },
      },
      { returnDocument: 'after' },
    );
    if (!updated) return (await this.db.for(tenantId).calls.findOne({ _id: call._id })) ?? call;
    this.broadcast(tenantId, updated);
    return updated;
  }

  /** SFU token for an admitted guest. Identity `guest:<id>` keeps them apart from members. */
  async guestJoinToken(call: CallDoc, guest: { guestId: string; name: string }): Promise<CallJoin> {
    // Guests have no plan of their own: they get what whoever started the call has.
    const can = await this.rightsIn(call, call.startedBy);
    if (call.engine === 'jitsi')
      return jitsiJoin(await this.requireJitsi(call.tenantId), {
        tenantId: call.tenantId,
        callId: call._id,
        user: { id: guestIdentity(guest.guestId), name: `${guest.name} (guest)` },
        moderator: false,
        media: call.media,
        can,
      }).then((j) => ({ ...j, can }));
    const lk = await this.requireSfu(call.tenantId);
    const { token, expiresAt } = await lk.token({
      identity: guestIdentity(guest.guestId),
      name: `${guest.name} (guest)`,
      metadata: JSON.stringify({ guestId: guest.guestId, guest: true }),
      grant: {
        room: call.room,
        roomJoin: true,
        canPublish: true,
        // A voice call carries sound only: no camera or screen until it is switched to video.
        canPublishSources: publishSourcesWith(publishSourcesFor(call.media), can),
        canSubscribe: true,
        canPublishData: true,
        canUpdateOwnMetadata: true,
      },
      ttlSeconds: JOIN_TOKEN_TTL_S,
    });
    return {
      engine: 'livekit',
      url: lk.settings.publicUrl,
      token,
      expiresAt: expiresAt.toISOString(),
      can,
    };
  }

  /** Takes a guest out of a call (their invite was withdrawn). */
  async removeGuest(tenantId: string, conversationId: string, guestId: string): Promise<void> {
    const call = await this.liveCall(tenantId, conversationId);
    if (!call) return;
    const known =
      call.lobby?.some((l) => l.guestId === guestId) ||
      call.guests?.some((g) => g.guestId === guestId);
    if (!known) return;
    const updated = await this.db.for(tenantId).calls.findOneAndUpdate(
      { _id: call._id, status: 'live' },
      {
        $pull: { lobby: { guestId } },
        $set: {
          guests: (call.guests ?? []).map((g) =>
            g.guestId === guestId ? { ...g, state: 'denied' as const, leftAt: new Date() } : g,
          ),
        },
      },
      { returnDocument: 'after' },
    );
    // Jitsi: the guest's page sees "denied" on its next presence call and closes the call.
    const lk = call.engine === 'jitsi' ? null : await this.lk(tenantId);
    if (lk) await lk.removeParticipant(call.room, guestIdentity(guestId)).catch(() => undefined);
    if (updated) this.broadcast(tenantId, updated);
  }

  private async setGuestState(
    tenantId: string,
    call: CallDoc,
    guestId: string,
    state: 'joined' | 'left',
  ): Promise<CallDoc | null> {
    const g = call.guests?.find((x) => x.guestId === guestId);
    // Only admitted guests can hold a token; anything else is ignored.
    if (!g || g.state === 'denied' || g.state === state) return call;
    const now = new Date();
    const updated = await this.db.for(tenantId).calls.findOneAndUpdate(
      { _id: call._id, status: 'live', 'guests.guestId': guestId },
      {
        $set: {
          'guests.$.state': state,
          ...(state === 'joined'
            ? { 'guests.$.leftAt': null, ...(g.joinedAt ? {} : { 'guests.$.joinedAt': now }) }
            : { 'guests.$.leftAt': now }),
          lastActivityAt: now,
        },
      },
      { returnDocument: 'after' },
    );
    if (updated) {
      this.broadcast(tenantId, updated);
      void noteCallEvent(
        this.db,
        tenantId,
        call._id,
        state === 'joined' ? 'guest.joined' : 'guest.left',
        null,
        { guestId },
        g.name || 'Guest',
      );
    }
    return updated;
  }

  // ---------- internals ----------

  /**
   * Sends a call change to the conversation's room and to anyone added to the call who is
   * not a member of the conversation (they aren't in its room).
   */
  private emitCall(tenantId: string, call: CallDoc, event: 'call:updated' | 'call:ended') {
    const dto = toCall(call);
    this.realtime.toConversation(tenantId, call.conversationId, event, dto);
    for (const p of call.participants)
      if (p.addedBy) this.realtime.toUser(tenantId, p.userId, event, dto);
  }

  /** The caller must be in the call (joined) to change it. */
  private requireJoined(call: CallDoc, userId: string) {
    if (call.status !== 'live') throw new AppError('CONFLICT', 'This call has ended');
    const me = call.participants.find((p) => p.userId === userId);
    if (me?.state !== 'joined') throw forbidden('Join the call first');
  }

  /**
   * Switches a voice call to video (or a video call to voice) for everyone. Each person's
   * permission changes at once; nobody's camera turns on by itself, each person chooses.
   */
  async switchMedia(ctx: TenantContext, callId: string, input: unknown): Promise<Call> {
    const { media } = parse(SwitchCallMediaRequestSchema, input ?? {});
    const call = await this.load(ctx, callId);
    this.requireJoined(call, ctx.userId);
    if (call.media === media) return toCall(call);
    const updated = await this.db
      .for(ctx.tenantId)
      .calls.findOneAndUpdate(
        { _id: call._id, status: 'live' },
        { $set: { media, mediaChangedBy: ctx.userId, lastActivityAt: new Date() } },
        { returnDocument: 'after' },
      );
    if (!updated) throw new AppError('CONFLICT', 'This call has ended');
    if (updated.engine !== 'jitsi') {
      const lk = await this.lk(ctx.tenantId);
      if (lk) {
        const people = await lk.listParticipants(updated.room).catch(() => [] as string[]);
        await Promise.all(
          people.map(async (identity) => {
            try {
              const can = await this.rightsIn(
                updated,
                isGuestIdentity(identity) ? updated.startedBy : identity,
              );
              await lk.updatePermission(updated.room, identity, {
                canPublishSources: publishSourcesWith(publishSourcesFor(media), can),
              });
            } catch (e) {
              this.log.warn(`permission for ${identity} not changed: ${String(e)}`);
            }
          }),
        );
      }
    }
    this.emitCall(ctx.tenantId, updated, 'call:updated');
    this.callLog.callChanged(updated);
    if (media === 'video')
      void noteCallEvent(this.db, ctx.tenantId, call._id, 'media.video', ctx.userId);
    return toCall(updated);
  }

  /**
   * "Add people": rings more people into the call. Conversation members who left, missed or
   * declined are rung again; anyone else is added to this call only.
   */
  async invite(ctx: TenantContext, callId: string, input: unknown): Promise<Call> {
    const { userIds } = parse(InviteToCallRequestSchema, input ?? {});
    const call = await this.load(ctx, callId);
    this.requireJoined(call, ctx.userId);
    const members = new Set(await this.conversations.memberIds(ctx.tenantId, call.conversationId));
    const now = new Date();
    const ringUntil = new Date(now.getTime() + this.cfg.CALL_RING_TIMEOUT_SECONDS * 1000);
    const t = this.db.for(ctx.tenantId);
    const rung: string[] = [];
    for (const userId of [...new Set(userIds)]) {
      if (userId === ctx.userId) continue;
      const existing = call.participants.find((p) => p.userId === userId);
      if (existing?.state === 'joined' || existing?.state === 'ringing') continue;
      if (!members.has(userId)) await this.conversations.assertCanReach(ctx, userId);
      if (
        !(await this.contacts.callable(ctx.tenantId, ctx.userId, [userId])).length ||
        !(await this.callable(ctx.tenantId, [userId], true)).length
      )
        throw new AppError('FORBIDDEN', 'Calls are switched off for someone you picked.');
      if (existing) {
        await t.calls.updateOne(
          { _id: call._id, status: 'live', 'participants.userId': userId },
          {
            $set: {
              'participants.$.state': 'ringing',
              'participants.$.ringUntil': ringUntil,
              // A fresh ring: how the last one went must not end this one at once.
              'participants.$.ackAt': null,
              'participants.$.reach': null,
              'participants.$.quietUntil': null,
              'participants.$.unanswered': null,
              'participants.$.reconnectUntil': null,
            },
          },
        );
      } else {
        await t.calls.updateOne(
          { _id: call._id, status: 'live', 'participants.userId': { $ne: userId } },
          {
            $push: {
              participants: {
                userId,
                state: 'ringing',
                joinedAt: null,
                leftAt: null,
                ringUntil,
                addedBy: members.has(userId) ? null : ctx.userId,
              },
            },
          },
        );
      }
      rung.push(userId);
    }
    if (!rung.length) return toCall((await t.calls.findOne({ _id: call._id })) ?? call);
    const updated =
      (await t.calls.findOneAndUpdate(
        { _id: call._id },
        { $set: { lastActivityAt: now } },
        { returnDocument: 'after' },
      )) ?? call;
    this.emitCall(ctx.tenantId, updated, 'call:updated');
    this.callLog.callChanged(updated);
    const conversation = await t.conversations.findOne({ _id: call.conversationId });
    // The ringing screen shows who is adding them (not who started the call).
    const asAdder = { ...updated, startedBy: ctx.userId };
    const ring = await this.ringDetails(ctx.tenantId, asAdder, conversation?.kind ?? 'group', rung);
    const dto = toCall(updated);
    for (const userId of rung)
      this.realtime.toUser(ctx.tenantId, userId, 'call:ringing', {
        ...this.ringEvent(updated, userId, ring, ctx.userId),
        group: true,
      });
    if (conversation)
      void this.notifications
        .pushCallRinging(ctx.tenantId, asAdder, conversation, rung, ringUntil, {
          kind: ring.kind,
          group: true,
        })
        .catch((e) => this.log.warn(`call push failed for ${callId}: ${String(e)}`));
    return dto;
  }

  /**
   * Mutes someone's microphone or takes them out of the call. For whoever started the call
   * and conversation owners and moderators (the same people who can end it for everyone).
   */
  async moderate(
    ctx: TenantContext,
    callId: string,
    userId: string,
    action: CallModerationAction,
  ): Promise<Call> {
    const call = await this.load(ctx, callId);
    this.requireJoined(call, ctx.userId);
    if (userId === ctx.userId) throw new AppError('VALIDATION_FAILED', 'Use your own controls');
    await this.assertCanModerate(ctx, call);
    // An outside guest (identity guest:<id>): remove takes them out of this call for good.
    if (isGuestIdentity(userId)) {
      const guestId = userId.slice(GUEST_IDENTITY_PREFIX.length);
      if (!call.guests?.some((g) => g.guestId === guestId)) throw notFound('Participant');
      if (action === 'remove') {
        await this.removeGuest(ctx.tenantId, call.conversationId, guestId);
        return toCall((await this.db.for(ctx.tenantId).calls.findOne({ _id: call._id })) ?? call);
      }
    }
    const target = call.participants.find((p) => p.userId === userId);
    if (!target && !isGuestIdentity(userId)) throw notFound('Participant');
    if (call.engine === 'jitsi')
      throw new AppError('VALIDATION_FAILED', 'Use the Jitsi Meet controls for this call');
    const lk = await this.requireSfu(ctx.tenantId);
    if (action === 'mute') {
      const tracks = await lk.participantTracks(call.room, userId).catch(() => []);
      for (const tr of tracks)
        if (tr.source === 'microphone' && !tr.muted)
          await lk.mutePublishedTrack(call.room, userId, tr.sid);
      return toCall(call);
    }
    await lk.removeParticipant(call.room, userId).catch(() => undefined);
    const updated = await this.setState(ctx.tenantId, call, userId, 'left');
    return toCall((await this.maybeFinish(ctx.tenantId, updated ?? call)) ?? updated ?? call);
  }

  private async assertCanModerate(ctx: TenantContext, call: CallDoc) {
    if (call.startedBy === ctx.userId) return;
    const { membership } = await this.conversations
      .authorize(ctx, call.conversationId, 'conversation.read')
      .catch(() => ({ membership: null }));
    const isAdmin = ctx.role === 'owner' || ctx.role === 'admin';
    if (membership?.role === 'owner' || membership?.role === 'moderator' || (isAdmin && membership))
      return;
    throw forbidden('Only the person who started the call or a moderator can do this');
  }

  /**
   * A call's activity history (call details page): only for people who were in the call or
   * were invited to it, like the call log.
   */
  async timeline(ctx: TenantContext, callId: string): Promise<CallTimeline> {
    const t = this.db.for(ctx.tenantId);
    const call = await t.calls.findOne({ _id: callId }, { projection: { participants: 1 } });
    if (!call || !call.participants.some((p) => p.userId === ctx.userId)) throw notFound('Call');
    const events = await t.call_events.find({ callId }, { sort: { at: 1 }, limit: 1000 }).toArray();
    return {
      callId,
      events: events.map((e) => ({
        eventId: e._id,
        callId,
        at: e.at.toISOString(),
        type: e.type,
        userId: e.userId,
        name: e.name,
        data: e.data ?? {},
      })),
    };
  }

  private async load(ctx: TenantContext, callId: string): Promise<CallDoc> {
    const call = await this.db.for(ctx.tenantId).calls.findOne({ _id: callId });
    if (!call) throw notFound('Call');
    // People added to this call ("Add people") may use it without being in the conversation.
    if (call.participants.some((p) => p.userId === ctx.userId && p.addedBy)) return call;
    // Same visibility as the conversation: non-members get 404, not 403.
    await this.conversations.authorize(ctx, call.conversationId, 'message.send').catch((e) => {
      if (e instanceof AppError && e.code === 'FORBIDDEN') throw notFound('Call');
      throw e;
    });
    return call;
  }

  /** Sets one participant's state (adding them if they weren't invited) and broadcasts it. */
  private async setState(
    tenantId: string,
    call: CallDoc,
    userId: string,
    state: CallParticipantDoc['state'],
    opts: { graceMs?: number; device?: string; answer?: boolean } = {},
  ): Promise<CallDoc | null> {
    const t = this.db.for(tenantId);
    const now = new Date();
    const existing = call.participants.find((p) => p.userId === userId);
    let updated: CallDoc | null;
    // Leaving without hanging up keeps a place for them for a short while (reload, dropped
    // connection); hanging up, or joining again, clears it.
    const reconnectUntil =
      state === 'left' && opts.graceMs ? new Date(now.getTime() + opts.graceMs) : null;
    if (existing) {
      if (existing.state === state) {
        // Rejoining from another tab or device: the call moves there.
        if (state === 'joined' && opts.device && !opts.answer && existing.device !== opts.device)
          await t.calls.updateOne(
            { _id: call._id, status: 'live', 'participants.userId': userId },
            { $set: { 'participants.$.device': opts.device } },
          );
        if (state !== 'left' || !existing.reconnectUntil || reconnectUntil) return call;
        // Hung up after a reload/drop was noted: no more waiting for them.
        updated = await t.calls.findOneAndUpdate(
          { _id: call._id, status: 'live', 'participants.userId': userId },
          { $set: { 'participants.$.reconnectUntil': null, lastActivityAt: now } },
          { returnDocument: 'after' },
        );
        if (updated) {
          this.emitCall(tenantId, updated, 'call:updated');
          this.callLog.callChanged(updated);
          void noteCallEvent(this.db, tenantId, call._id, 'person.left', userId);
        }
        return updated;
      }
      updated = await t.calls.findOneAndUpdate(
        {
          _id: call._id,
          status: 'live',
          participants: {
            $elemMatch: {
              userId,
              // Two devices accepting at once: the first one to get here is in.
              ...(opts.answer ? { state: { $ne: 'joined' as const } } : {}),
              // A dropped connection noticed while they hang up must not undo the hang-up (the
              // call would wait for them, still ringing the other person).
              ...(reconnectUntil ? { state: 'joined' as const } : {}),
            },
          },
        },
        {
          $set: {
            'participants.$.state': state,
            ...(opts.device ? { 'participants.$.device': opts.device } : {}),
            'participants.$.ringUntil': null,
            'participants.$.reconnectUntil': reconnectUntil,
            ...(state === 'joined'
              ? {
                  'participants.$.leftAt': null,
                  'participants.$.seenAt': now,
                  ...(existing.joinedAt ? {} : { 'participants.$.joinedAt': now }),
                }
              : state === 'left'
                ? { 'participants.$.leftAt': now }
                : {}),
            lastActivityAt: now,
          },
        },
        { returnDocument: 'after' },
      );
      if (!updated && (opts.answer || reconnectUntil))
        return t.calls.findOne({ _id: call._id, status: 'live' });
    } else {
      if (state !== 'joined') return call;
      updated = await t.calls.findOneAndUpdate(
        { _id: call._id, status: 'live', 'participants.userId': { $ne: userId } },
        {
          $push: {
            participants: {
              userId,
              state,
              joinedAt: now,
              leftAt: null,
              ringUntil: null,
              seenAt: now,
              ...(opts.device ? { device: opts.device } : {}),
            },
          },
          $set: { lastActivityAt: now },
        },
        { returnDocument: 'after' },
      );
    }
    if (updated) {
      this.emitCall(tenantId, updated, 'call:updated');
      this.callLog.callChanged(updated);
      const type =
        state === 'joined'
          ? existing?.joinedAt
            ? 'person.rejoined'
            : 'person.joined'
          : state === 'left'
            ? reconnectUntil
              ? 'person.dropped'
              : 'person.left'
            : state === 'declined'
              ? 'person.declined'
              : null;
      if (type) void noteCallEvent(this.db, tenantId, call._id, type, userId);
    }
    return updated;
  }

  /**
   * A call ends when nobody is left in it, when one person hangs up a one-to-one call (it
   * ends for the other person too, like a phone call), or when the caller is alone and every
   * invitee has declined or missed it (an unanswered call should not stay open forever).
   * Group calls and meetings stay open while two or more people are in them.
   */
  private async maybeFinish(
    tenantId: string,
    call: CallDoc,
    at = new Date(),
    retried = 0,
  ): Promise<CallDoc | null> {
    if (call.status !== 'live') return null;
    // A hidden decline or busy keeps "ringing" for the caller until its ring runs out.
    const now = at.getTime();
    const holding = call.participants.some((p) => p.quietUntil && p.quietUntil.getTime() > now);
    if (holding && call.participants.some((p) => p.state === 'joined')) return null;
    const shape = {
      ...call,
      participants: call.participants.map((p) => ({
        ...p,
        reconnecting: reconnecting(call, p, now),
      })),
    };
    if (!callShouldEnd(shape)) return null;
    const ended = await this.finish(tenantId, call._id, at, call.lastActivityAt);
    if (ended || retried > 3) return ended;
    // Someone joined, left or was invited meanwhile: decide again on what is true now.
    const latest = await this.db.for(tenantId).calls.findOne({ _id: call._id, status: 'live' });
    return latest ? this.maybeFinish(tenantId, latest, at, retried + 1) : null;
  }

  /**
   * Why a one-to-one call nobody picked up ended, as the caller may hear it, or null (it was
   * answered, it is a group call, or the caller hung up while it was still ringing).
   */
  private async unansweredReason(
    tenantId: string,
    call: CallDoc,
    now: Date,
  ): Promise<{ reason: CallUnanswered; voicemail: boolean } | null> {
    if (!isOneToOneCall(call)) return null;
    const other = call.participants.find((p) => p.userId !== call.startedBy);
    if (
      !other ||
      other.joinedAt ||
      call.participants.some((p) => p.userId !== call.startedBy && p.joinedAt)
    )
      return null;
    if (other.state === 'ringing') return null; // the caller cancelled
    if (other.quietUntil && other.quietUntil.getTime() > now.getTime()) return null;
    const raw: CallUnanswered =
      other.state === 'declined' ? 'declined' : (other.unanswered ?? 'no_answer');
    const conv = await this.db
      .for(tenantId)
      .conversations.findOne({ _id: call.conversationId }, { projection: { kind: 1 } });
    const prefs = (await this.reach.prefs(tenantId, [other.userId])).get(other.userId)!;
    const vis = await this.reach.visibility(
      tenantId,
      other.userId,
      call.startedBy,
      prefs,
      conv?.kind === 'dm',
    );
    const directChat = conv?.kind === 'dm';
    return {
      reason: visibleUnanswered(raw, vis),
      voicemail: directChat && (prefs.voicemail === 'everyone' || prefs.voicemail === 'contacts'),
    };
  }

  /** Takes people out of running calls when `stopped` says so; the calls of the others go on. */
  async dropPeople(stopped: (tenantId: string, userId: string) => Promise<boolean>) {
    const live = await this.db.raw.collection<CallDoc>('calls').find({ status: 'live' }).toArray();
    for (const call of live)
      for (const p of call.participants) {
        if (p.state !== 'joined' || !(await stopped(call.tenantId, p.userId))) continue;
        const lk = call.engine === 'jitsi' ? null : await this.lk(call.tenantId).catch(() => null);
        await lk?.removeParticipant(call.room, p.userId).catch(() => undefined);
        const now = await this.setState(call.tenantId, call, p.userId, 'left');
        await this.maybeFinish(call.tenantId, now ?? call);
      }
  }

  /**
   * Ends live calls from the console: all of one organization's (lockdown), or everywhere for
   * features that were just switched off. Returns how many ended.
   */
  async endLive(by: { tenantId?: string; features?: readonly string[] }): Promise<number> {
    const kinds = (by.features ?? []).flatMap((k) => {
      const m = /^calls\.(group_)?(voice|video)$/.exec(k);
      return m
        ? [{ media: m[2] === 'voice' ? 'audio' : 'video', 'participants.2': { $exists: !!m[1] } }]
        : [];
    });
    if (by.features && !kinds.length) return 0;
    const live = await this.db.raw
      .collection<CallDoc>('calls')
      .find(
        {
          status: 'live',
          ...(by.tenantId ? { tenantId: by.tenantId } : {}),
          ...(kinds.length ? { $or: kinds } : {}),
        } as never,
        { projection: { tenantId: 1 } },
      )
      .toArray();
    let ended = 0;
    for (const c of live) if (await this.finish(c.tenantId, c._id).catch(() => null)) ended++;
    return ended;
  }

  private async finish(
    tenantId: string,
    callId: string,
    /** The sweeper's clock (tests run it ahead); the end time itself is always now. */
    at = new Date(),
    /** End it only if nothing changed since this (the decision was made on that version). */
    unchangedSince?: Date,
  ): Promise<CallDoc | null> {
    const t = this.db.for(tenantId);
    const same = unchangedSince ? { lastActivityAt: unchangedSince } : {};
    const call = await t.calls.findOne({ _id: callId, status: 'live', ...same });
    if (!call) return null;
    const now = new Date();
    const participants = call.participants.map((p) => ({
      ...p,
      state:
        p.state === 'ringing'
          ? ('missed' as const)
          : p.state === 'joined'
            ? ('left' as const)
            : p.state,
      leftAt: p.state === 'joined' ? now : p.leftAt,
      ringUntil: null,
    }));
    const guests = (call.guests ?? []).map((g) =>
      g.state === 'joined' || g.state === 'admitted'
        ? { ...g, state: g.joinedAt ? ('left' as const) : g.state, leftAt: now }
        : g,
    );
    const why = await this.unansweredReason(tenantId, call, at).catch(() => null);
    const ended = await t.calls.findOneAndUpdate(
      { _id: callId, status: 'live', ...same },
      {
        $set: {
          status: 'ended',
          endedAt: now,
          participants,
          lobby: [],
          guests,
          lastActivityAt: now,
          unanswered: why?.reason ?? null,
          voicemailOpen: !!why?.voicemail,
        },
      },
      { returnDocument: 'after' },
    );
    if (!ended) return null; // another path finished it first
    void noteCallEvent(this.db, tenantId, callId, 'call.ended', null, {
      durationSec: Math.round(
        (now.getTime() - (callConnectedAt(call) ?? call.startedAt).getTime()) / 1000,
      ),
    });
    this.emitCall(tenantId, ended, 'call:ended');
    this.callLog.callChanged(ended);
    void this.streaks.onCallEnded(tenantId, ended);
    this.notifyMissed(call, ended);
    if (ended.messageId) {
      const meta = this.systemMetadata(ended);
      const media = ended.media === 'video' ? 'video' : 'voice';
      const text =
        meta.status === 'ended'
          ? `${media === 'video' ? 'Video' : 'Voice'} call ended · ${formatCallDuration(meta.durationSec ?? 0)}`
          : meta.status === 'declined'
            ? `${media === 'video' ? 'Video' : 'Voice'} call declined`
            : `Missed ${media} call`;
      await this.messages
        .updateSystem(tenantId, ended.messageId, text, { call: meta })
        .catch((e) => this.log.warn(`call card update failed: ${String(e)}`));
    }
    if (ended.recording && ended.recording.status !== 'stopping') {
      // Stop before closing the room so egress finalizes the file cleanly.
      await this.requestStop(tenantId, ended).catch(() => undefined);
    }
    const lk = ended.engine === 'jitsi' ? null : await this.lk(tenantId).catch(() => null);
    if (lk) void lk.deleteRoom(ended.room).catch(() => undefined);
    return ended;
  }

  private systemMetadata(call: CallDoc): CallSystemMetadata {
    const joined = call.participants.filter((p) => p.joinedAt);
    const others = call.participants.filter((p) => p.userId !== call.startedBy);
    let status: CallSystemMetadata['status'] = 'started';
    if (call.status === 'ended') {
      if (joined.length >= 2) status = 'ended';
      else if (others.length > 0 && others.every((p) => p.state === 'declined'))
        status = 'declined';
      else status = 'missed';
    }
    return {
      callId: call._id,
      media: call.media,
      status,
      startedBy: call.startedBy,
      startedAt: call.startedAt.toISOString(),
      endedAt: call.endedAt?.toISOString() ?? null,
      // Talking time, from when they picked up (not from when it started ringing).
      durationSec: call.endedAt
        ? Math.max(
            0,
            Math.round(
              (call.endedAt.getTime() - (callConnectedAt(call) ?? call.startedAt).getTime()) / 1000,
            ),
          )
        : null,
      participantIds: joined.map((p) => p.userId),
    };
  }

  /** Caller card, ringtone kind and Do Not Disturb for a new call's invitees. */
  private async ringDetails(
    tenantId: string,
    call: CallDoc,
    conversationKind: string,
    invitees: string[],
  ) {
    const caller = await this.db
      .for(tenantId)
      .users.findOne(
        { _id: call.startedBy },
        { projection: { displayName: 1, title: 1, avatarKey: 1 } },
      );
    const personal = await this.networkTenant.isNetwork(tenantId).catch(() => false);
    return {
      group: conversationKind !== 'dm' || invitees.length > 1,
      kind: personal ? ('personal' as const) : ('business' as const),
      quiet: await this.notifications.inDnd(tenantId, invitees).catch(() => new Set<string>()),
      caller: {
        name: caller?.displayName ?? 'Someone',
        avatarUrl: caller?.avatarKey ? `/v1/avatars/${tenantId}/${caller.avatarKey}` : null,
        headline: caller?.title ?? null,
      },
    };
  }

  /**
   * People whose ring ran out (or whose call ended before they answered) get a "Missed call"
   * push on devices that aren't open, and an entry in Alert, so they can call back.
   */
  private notifyMissed(before: CallDoc, after: CallDoc) {
    const was = new Map(before.participants.map((p) => [p.userId, p.state]));
    const missed = after.participants
      .filter((p) => p.state === 'missed' && was.get(p.userId) === 'ringing')
      .map((p) => p.userId);
    if (!missed.length) return;
    void (async () => {
      const caller = await this.db
        .for(after.tenantId)
        .users.findOne({ _id: after.startedBy }, { projection: { displayName: 1 } });
      const what = `Missed ${after.media === 'video' ? 'video' : 'voice'} call`;
      await this.notifications.notifyEvent(after.tenantId, missed, {
        kind: 'call_missed',
        key: `call:${after._id}`,
        actorId: after.startedBy,
        actorName: caller?.displayName ?? null,
        callId: after._id,
        preview: what,
        push: {
          title: what,
          body: `${caller?.displayName ?? 'Someone'} called you`,
          data: {
            type: 'call.missed',
            callId: after._id,
            conversationId: after.conversationId,
            media: after.media,
            callerId: after.startedBy,
          },
        },
      });
    })().catch((e) => this.log.warn(`missed-call push failed: ${String(e)}`));
  }

  /** My noise cancellation level (saved with my voice settings; Standard when unset). */
  private async noiseLevelOf(ctx: TenantContext): Promise<NoiseLevel> {
    const row = await this.db
      .for(ctx.tenantId)
      .call_background_prefs.findOne({ userId: ctx.userId }, { projection: { voice: 1 } })
      .catch(() => null);
    const ok = VoiceEffectPrefsSchema.safeParse(row?.voice ?? {});
    return ok.success ? ok.data.noise : DEFAULT_NOISE_LEVEL;
  }

  /** What someone may do in this call. */
  private async rightsIn(call: CallDoc, userId: string) {
    return this.entitlements.callRights(call.tenantId, userId, await this.isGroup(call));
  }

  /** A call in a chat with more than two people, or that people were added to, is a group call. */
  private async isGroup(call: CallDoc): Promise<boolean> {
    if (call.participants.length > 2) return true;
    return (await this.conversations.memberIds(call.tenantId, call.conversationId)).length > 2;
  }

  /** The people who may take part in calls of this size at all (voice or video). */
  private async callable(tenantId: string, userIds: string[], group: boolean): Promise<string[]> {
    const [voice, video] = await Promise.all(
      ['voice', 'video'].map((m) =>
        this.entitlements.withFeature(tenantId, userIds, `calls.${group ? 'group_' : ''}${m}`),
      ),
    );
    return userIds.filter((id) => voice!.has(id) || video!.has(id));
  }

  /** Joining needs voice or video; with voice only, a video call is joined without a camera. */
  private async assertMayJoin(ctx: TenantContext, call: CallDoc): Promise<void> {
    const can: CallRights = await this.rightsIn(call, ctx.userId);
    if (can.voice || can.video) return;
    await this.entitlements.check(
      ctx,
      (await this.isGroup(call)) ? 'calls.group_voice' : 'calls.voice',
    );
  }

  private async joinToken(ctx: TenantContext, call: CallDoc): Promise<CallJoin> {
    const can = await this.rightsIn(call, ctx.userId);
    const user = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    if (call.engine === 'jitsi')
      return jitsiJoin(await this.requireJitsi(ctx.tenantId), {
        tenantId: ctx.tenantId,
        callId: call._id,
        user: { id: ctx.userId, name: user?.displayName ?? 'Member' },
        moderator: true,
        media: call.media,
        noise: await this.noiseLevelOf(ctx),
        can,
      }).then((j) => ({ ...j, can }));
    const lk = await this.requireSfu(ctx.tenantId);
    const { token, expiresAt } = await lk.token({
      identity: ctx.userId,
      name: user?.displayName ?? 'Guest',
      metadata: JSON.stringify({ userId: ctx.userId }),
      grant: {
        room: call.room,
        roomJoin: true,
        canPublish: true,
        // A voice call carries sound only: no camera or screen until it is switched to video.
        canPublishSources: publishSourcesWith(publishSourcesFor(call.media), can),
        canSubscribe: true,
        canPublishData: true,
        canUpdateOwnMetadata: true,
      },
      ttlSeconds: JOIN_TOKEN_TTL_S,
    });
    return {
      engine: 'livekit',
      url: lk.settings.publicUrl,
      token,
      expiresAt: expiresAt.toISOString(),
      can,
    };
  }
}
