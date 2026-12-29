import { createReadStream } from 'node:fs';
import { stat, unlink } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import {
  UpdateLiveReplaySchema,
  type LiveReplay,
  type LiveReplayPage,
  type LiveReplayUrl,
  type LiveView,
} from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { CallsService } from '../calls/calls.service.js';
import { egressFinished, type EgressInfo } from '../calls/livekit.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type {
  LiveRecordingDoc,
  LiveReplayDoc,
  LiveSessionDoc,
  NetworkProfileDoc,
} from '../database/documents.js';
import { newId, type ScopedDb } from '../database/tenant-db.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { LiveStageService } from './live-stage.service.js';
import { LiveSettingsService } from './live-settings.service.js';
import { LiveService, type Eyes } from './live.service.js';

const RECHECK_MS = 60_000;
const DAY_MS = 86_400_000;
const linkPayload = (r: LiveReplayDoc, exp: number, download: boolean) =>
  // Changing who may watch, or taking downloads away, ends the links given before.
  `live-replay.${r.tenantId}.${r._id}.${exp}.${download ? 1 : 0}.${r.audience}.${r.allowDownload}`;

/**
 * Recording a broadcast on the server and watching it later (docs/vibelive.md → Recordings).
 * Off until the Console turns it on. Nothing is recorded before everyone on screen said yes.
 */
@Injectable()
export class LiveRecordingsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('VibeLiveRecordings');
  private unlisten: (() => void) | null = null;

  constructor(
    private readonly live: LiveService,
    private readonly stage: LiveStageService,
    private readonly network: NetworkService,
    private readonly settings: LiveSettingsService,
    private readonly calls: CallsService,
    private readonly attachments: AttachmentsService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    const h = this.live.hooks;
    h.recorder = async () => this.calls.serverRecorderReady(await this.live.tenantId());
    this.stage.onConsent = (net, id) => this.consented(net, id);
    const { offStage, ended } = h;
    h.offStage = async (net, l, userId) => {
      await offStage?.(net, l, userId);
      await this.begin(net, l._id);
    };
    h.ended = async (net, l) => {
      await ended?.(net, l);
      await this.halt(net, l._id);
    };
    this.unlisten = this.calls.onLiveEgress((e) => this.apply(e));
  }
  onApplicationShutdown() {
    this.unlisten?.();
  }

  // ─── while live ───────────────────────────────────────────────────────────

  async start(ctx: TenantContext, liveId: string): Promise<LiveView> {
    const { net, live } = await this.live.asHostOnAir(ctx, liveId);
    if (live.state !== 'live') throw new AppError('CONFLICT', 'This broadcast isn’t on air');
    if (live.recording) return this.live.view(ctx, liveId);
    const s = await this.settings.get();
    const me = await this.network.requireProfile(ctx.userId);
    if (!(await this.live.mayRecord(ctx, me, s)))
      throw forbidden('Recording isn’t available for this broadcast');
    const [busy, used] = await Promise.all([
      net.live_sessions.countDocuments({ 'recording.at': { $gt: new Date(0) } } as never),
      this.used(net, ctx.userId),
    ]);
    if (busy >= s.maxRecordings)
      throw new AppError('CONFLICT', 'The recorder is busy with another broadcast. Try again soon');
    if (used >= s.recordingStorageMb * 1024 * 1024)
      throw new AppError('CONFLICT', 'Your space for recordings is full. Delete an old one first');
    const now = new Date();
    const recording: LiveRecordingDoc = {
      state: 'asking',
      replayId: newId(),
      egressId: null,
      fileName: `live-${liveId}-${now.getTime()}.mp4`,
      at: now,
      since: null,
      refused: [],
    };
    // Asked again for every recording.
    await net.live_sessions.updateOne(
      { _id: liveId, state: 'live', recording: null },
      { $set: { recording, stage: live.stage.map((g) => ({ ...g, consent: false })) } },
    );
    for (const g of live.stage) await this.live.tellMe(net, liveId, g.userId);
    await this.begin(net, liveId);
    await this.live.tellStatus(net, liveId);
    return this.live.view(ctx, liveId);
  }

  async stop(ctx: TenantContext, liveId: string): Promise<LiveView> {
    const { net } = await this.live.asHostOnAir(ctx, liveId);
    await this.halt(net, liveId);
    await this.live.tellStatus(net, liveId);
    return this.live.view(ctx, liveId);
  }

  private async consented(net: ScopedDb, liveId: string) {
    const l = await net.live_sessions.findOne({ _id: liveId });
    // Somebody took their yes back.
    if (l?.recording && l.recording.state !== 'asking' && l.recording.refused.length)
      return this.halt(net, liveId);
    await this.begin(net, liveId);
  }

  /** Starts the recorder once nobody on screen is still to be asked. */
  private async begin(net: ScopedDb, liveId: string) {
    const l = await net.live_sessions.findOneAndUpdate(
      {
        _id: liveId,
        state: 'live',
        'recording.state': 'asking',
        stage: { $not: { $elemMatch: { consent: false } } },
      } as never,
      { $set: { 'recording.state': 'starting', 'recording.at': new Date() } } as never,
      { returnDocument: 'after' },
    );
    const rec = l?.recording;
    if (!rec) return;
    try {
      const lk = await this.live.requireMedia();
      const info = await lk.startRoomRecording(l.room, {
        filepath: `${this.cfg.LIVEKIT_EGRESS_OUTPUT_DIR.replace(/\/$/, '')}/${rec.fileName}`,
        audioOnly: false,
        layout: 'grid',
      });
      await net.live_replays.insertOne({
        _id: rec.replayId,
        liveId,
        hostId: l.hostId,
        state: 'saving',
        title: l.title,
        category: l.category,
        audience: 'private',
        allowDownload: false,
        key: null,
        sizeBytes: 0,
        durationMs: 0,
        views: 0,
        recordedAt: new Date(),
        announced: false,
      } as never);
      const saved = await net.live_sessions.findOneAndUpdate(
        { _id: liveId, 'recording.replayId': rec.replayId } as never,
        { $set: { 'recording.egressId': info.egressId } } as never,
        { returnDocument: 'after' },
      );
      // Stopped before the recorder had answered.
      if (saved?.recording?.state !== 'starting') await lk.stopEgress(info.egressId);
      await this.apply(info);
    } catch (e) {
      this.log.warn(`recording of ${liveId} didn’t start: ${String(e)}`);
      await this.clear(net, liveId, rec.replayId);
      await this.failed(net, rec.replayId);
    }
    await this.live.tellStatus(net, liveId);
  }

  private async halt(net: ScopedDb, liveId: string) {
    await net.live_sessions.updateOne({ _id: liveId, 'recording.state': 'asking' } as never, {
      $set: { recording: null },
    });
    const l = await net.live_sessions.findOneAndUpdate(
      { _id: liveId, 'recording.state': { $in: ['starting', 'on'] } } as never,
      { $set: { 'recording.state': 'stopping', 'recording.at': new Date() } } as never,
      { returnDocument: 'after' },
    );
    const id = l?.recording?.egressId;
    if (!id) return;
    try {
      const info = await (await this.live.requireMedia()).stopEgress(id);
      if (info) await this.apply(info);
    } catch (e) {
      // The recorder stops by itself when the room closes; the sweep looks again.
      this.log.warn(`stopping the recording of ${liveId}: ${String(e)}`);
    }
  }

  private clear(net: ScopedDb, liveId: string, replayId: string) {
    return net.live_sessions.findOneAndUpdate(
      { _id: liveId, 'recording.replayId': replayId } as never,
      { $set: { recording: null } },
      { returnDocument: 'before' },
    );
  }

  /** News of the recorder: from its webhook, an answer, or the sweep. */
  async apply(info: EgressInfo): Promise<void> {
    const net = await this.network.net();
    const l = await net.live_sessions.findOne({ 'recording.egressId': info.egressId } as never);
    if (!l?.recording) return;
    if (info.status === 'EGRESS_ACTIVE') {
      const r = await net.live_sessions.updateOne(
        { _id: l._id, 'recording.egressId': info.egressId, 'recording.state': 'starting' } as never,
        { $set: { 'recording.state': 'on', 'recording.since': new Date() } } as never,
      );
      if (r.modifiedCount) await this.live.tellStatus(net, l._id);
      return;
    }
    if (!egressFinished(info.status)) return;
    // Exactly one of the paths gets to move the file.
    if (!(await this.clear(net, l._id, l.recording.replayId))) return;
    await this.live.tellStatus(net, l._id);
    const ok = ['EGRESS_COMPLETE', 'EGRESS_LIMIT_REACHED'].includes(info.status);
    if (!ok) this.log.warn(`recording ${info.egressId} ended ${info.status}: ${info.error}`);
    // The webhook isn't kept waiting while a big file is copied.
    void (ok ? this.keep(net, l, l.recording, info) : this.failed(net, l.recording.replayId)).catch(
      (e) => this.log.warn(`keeping the recording of ${l._id}: ${String(e)}`),
    );
  }

  private async keep(
    net: ScopedDb,
    l: LiveSessionDoc,
    rec: LiveRecordingDoc,
    info: Pick<EgressInfo, 'egressId' | 'files'>,
  ) {
    const dir = this.cfg.RECORDINGS_SPOOL_DIR?.replace(/\/$/, '');
    // The name is ours; nothing from the webhook makes a path.
    const path = `${dir}/${rec.fileName}`;
    const key = this.live.fileKey(l.tenantId, `${rec.replayId}.mp4`);
    try {
      const { size } = await stat(path);
      if (!size) throw new Error('empty file');
      await this.storage.put(key, createReadStream(path), {
        tenantId: l.tenantId,
        contentType: 'video/mp4',
      });
      const days = (await this.settings.get()).keepRecordingDays;
      const r = await net.live_replays.updateOne(
        { _id: rec.replayId, state: 'saving' },
        {
          $set: {
            state: 'ready',
            key,
            sizeBytes: size,
            durationMs: info.files[0]?.durationMs || Date.now() - (rec.since ?? rec.at).getTime(),
            expiresAt: new Date(Date.now() + days * DAY_MS),
          },
        },
      );
      if (!r.modifiedCount) await this.storage.delete(key);
      else
        await this.live.notify(
          { tenantId: l.tenantId, _id: rec.replayId, title: l.title },
          [l.hostId],
          l.hostId,
          'live_replay',
          'Your recording is ready',
        );
    } catch (e) {
      this.log.warn(`recording file of ${l._id}: ${String(e)}`);
      await this.storage.delete(key).catch(() => undefined);
      await this.failed(net, rec.replayId);
    }
    await unlink(path).catch(() => undefined);
    if (/^EG_[A-Za-z0-9]+$/.test(info.egressId))
      await unlink(`${dir}/${info.egressId}.json`).catch(() => undefined);
  }
  private async failed(net: ScopedDb, replayId: string) {
    await net.live_replays.updateOne(
      { _id: replayId, state: 'saving' },
      { $set: { state: 'failed', expiresAt: new Date(Date.now() + 7 * DAY_MS) } },
    );
  }

  async sweep(net: ScopedDb, now: Date): Promise<void> {
    for (const r of await net.live_replays
      .find({ expiresAt: { $lte: now, $gt: new Date(0) } }, { limit: 20 })
      .toArray())
      await this.erase(net, r);
    const old = new Date(now.getTime() - RECHECK_MS);
    for (const l of await net.live_sessions
      .find({ 'recording.at': { $gt: new Date(0), $lte: old } } as never, { limit: 50 })
      .toArray()) {
      const rec = l.recording!;
      if (l.state === 'live' && (rec.state === 'asking' || rec.state === 'on')) continue;
      if (rec.state === 'starting' || rec.state === 'on') {
        if (l.state !== 'live') await this.halt(net, l._id);
      }
      const lk = await this.live.media();
      const info = rec.egressId ? await lk?.getEgress(rec.egressId).catch(() => null) : null;
      if (info) await this.apply(info);
      else if (!rec.egressId || now.getTime() - rec.at.getTime() > 10 * RECHECK_MS) {
        // The recorder doesn't know it (any more): the file may still be there.
        await this.clear(net, l._id, rec.replayId);
        await this.keep(net, l, rec, { egressId: rec.egressId ?? '', files: [] });
      }
    }
  }

  // ─── replays ──────────────────────────────────────────────────────────────

  async used(net: ScopedDb, hostId: string): Promise<number> {
    const r = await net.live_replays
      .aggregate<{ n: number }>([
        { $match: { hostId } },
        { $group: { _id: null, n: { $sum: '$sizeBytes' } } },
      ])
      .toArray();
    return r[0]?.n ?? 0;
  }

  mayWatch(
    r: LiveReplayDoc,
    l: LiveSessionDoc | null | undefined,
    host: NetworkProfileDoc | undefined,
    e: Eyes,
  ): boolean {
    if (r.hostId === e.userId) return true;
    if (r.state !== 'ready' || r.audience === 'private' || !l) return false;
    const same = r.audience === 'same';
    return this.live.mayWatch(
      {
        hostId: r.hostId,
        homeTenantId: l.homeTenantId,
        audience: r.audience === 'same' ? l.audience : r.audience,
        groupId: same ? l.groupId : null,
        invitedUserIds: same ? l.invitedUserIds : [],
      },
      host,
      e,
    );
  }

  toReplay(
    r: LiveReplayDoc,
    l: LiveSessionDoc | null | undefined,
    host: NetworkProfileDoc,
    me: string,
  ): LiveReplay {
    const isHost = r.hostId === me;
    return {
      replayId: r._id,
      liveId: r.liveId,
      state: r.state,
      host: toPerson(host),
      isHost,
      title: r.title,
      category: r.category,
      audience: isHost ? r.audience : 'public',
      allowDownload: r.allowDownload,
      hasCover: !!l?.coverKey,
      recordedAt: r.recordedAt.toISOString(),
      durationSeconds: Math.round(r.durationMs / 1000),
      sizeBytes: r.sizeBytes,
      expiresAt: r.expiresAt?.toISOString() ?? null,
      views: isHost ? r.views : null,
    };
  }

  /** Those of these that this person may watch. */
  async seen(net: ScopedDb, rows: LiveReplayDoc[], e: Eyes): Promise<LiveReplay[]> {
    if (!rows.length) return [];
    const [lives, hosts] = await Promise.all([
      net.live_sessions.find({ _id: { $in: rows.map((r) => r.liveId) } }).toArray(),
      net.network_profiles.find({ userId: { $in: rows.map((r) => r.hostId) } }).toArray(),
    ]);
    return rows.flatMap((r) => {
      const l = lives.find((x) => x._id === r.liveId);
      const host = hosts.find((h) => h.userId === r.hostId);
      return host && this.mayWatch(r, l, host, e) ? [this.toReplay(r, l, host, e.userId)] : [];
    });
  }

  private async access(ctx: TenantContext, id: string) {
    const { net, me } = await this.live.enterSection(ctx);
    const r = await net.live_replays.findOne({ _id: id });
    const [l, host, eyes] = await Promise.all([
      r && net.live_sessions.findOne({ _id: r.liveId }),
      r && this.network.profileOf(r.hostId),
      this.live.eyes(net, me),
    ]);
    if (!r || !host || !this.mayWatch(r, l, host, eyes)) throw notFound('Recording');
    return { net, r, l, host, eyes };
  }
  private async own(ctx: TenantContext, id: string) {
    const net = await this.network.assertNetwork(ctx);
    const r = await net.live_replays.findOne({ _id: id, hostId: ctx.userId });
    if (!r) throw notFound('Recording');
    return { net, r };
  }

  async mine(ctx: TenantContext): Promise<LiveReplayPage> {
    const { net, me } = await this.live.enterSection(ctx);
    const rows = await net.live_replays
      .find({ hostId: ctx.userId }, { sort: { recordedAt: -1 }, limit: 200 })
      .toArray();
    const [eyes, used, s] = await Promise.all([
      this.live.eyes(net, me),
      this.used(net, ctx.userId),
      this.settings.get(),
    ]);
    return {
      items: await this.seen(net, rows, eyes),
      usedBytes: used,
      limitBytes: s.recordingStorageMb * 1024 * 1024,
    };
  }

  async one(ctx: TenantContext, id: string): Promise<LiveReplay> {
    const { r, l, host } = await this.access(ctx, id);
    return this.toReplay(r, l, host, ctx.userId);
  }
  async cover(ctx: TenantContext, id: string) {
    return this.live.readPicture((await this.access(ctx, id)).l?.coverKey);
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<LiveReplay> {
    const { net, r } = await this.own(ctx, id);
    const { keepDays, ...set } = parse(UpdateLiveReplaySchema, body);
    if (r.state !== 'ready') throw new AppError('CONFLICT', 'This recording isn’t ready yet');
    const s = await this.settings.get();
    if (set.audience === 'public') {
      const me = await this.network.requireProfile(ctx.userId);
      if (!(await this.live.audiencesFor(ctx, me, s)).includes('public'))
        throw forbidden('You can’t share with everyone');
    }
    const share = !!set.audience && set.audience !== 'private' && !r.announced;
    await net.live_replays.updateOne(
      { _id: id },
      {
        $set: {
          ...set,
          ...(share ? { announced: true } : {}),
          ...(keepDays
            ? {
                expiresAt: new Date(Date.now() + Math.min(keepDays, s.keepRecordingDays) * DAY_MS),
              }
            : {}),
        },
      },
    );
    if (share) await this.announce(net, id);
    return this.one(ctx, id);
  }

  /** The people who were there hear about it once, if they may watch it. */
  private async announce(net: ScopedDb, id: string) {
    const r = (await net.live_replays.findOne({ _id: id }))!;
    const [l, host, viewers] = await Promise.all([
      net.live_sessions.findOne({ _id: r.liveId }),
      this.network.requireProfile(r.hostId),
      net.live_viewers
        .find({ liveId: r.liveId, removed: false }, { projection: { userId: 1 }, limit: 500 })
        .toArray(),
    ]);
    const people = await net.network_profiles
      .find({ userId: { $in: viewers.map((v) => v.userId) } })
      .toArray();
    const to: string[] = [];
    for (const p of people)
      if (this.mayWatch(r, l, host, await this.live.eyes(net, p))) to.push(p.userId);
    await this.live.notify(r, to, r.hostId, 'live_replay', 'You can watch it again');
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const { net, r } = await this.own(ctx, id);
    if (r.state === 'saving')
      throw new AppError('CONFLICT', 'It is still being saved. Try again in a minute');
    await this.erase(net, r);
  }
  async erase(net: ScopedDb, r: LiveReplayDoc) {
    if (r.key) await this.storage.delete(r.key).catch(() => undefined);
    await net.live_replay_views.deleteMany({ replayId: r._id });
    await net.live_replays.deleteMany({ _id: r._id });
  }

  /** A link that plays (or downloads) it, for this person now. */
  async url(ctx: TenantContext, id: string, download: boolean): Promise<LiveReplayUrl> {
    const { net, r } = await this.access(ctx, id);
    if (r.state !== 'ready') throw new AppError('CONFLICT', 'This recording isn’t ready yet');
    const isHost = r.hostId === ctx.userId;
    if (download && !isHost && !r.allowDownload)
      throw forbidden('The host doesn’t allow downloads');
    if (!isHost && !download) {
      const seen = await net.live_replay_views.updateOne(
        { replayId: id, userId: ctx.userId },
        { $setOnInsert: { at: new Date() } },
        { upsert: true },
      );
      if (seen.upsertedCount) await net.live_replays.updateOne({ _id: id }, { $inc: { views: 1 } });
    }
    // Long enough to watch it with a break.
    const exp = Math.floor((Date.now() + r.durationMs * 2 + 3_600_000) / 1000);
    const sig = this.attachments.signPayload(linkPayload(r, exp, download));
    return {
      url: `${this.cfg.PUBLIC_API_URL ?? ''}/v1/live-replays/${r.tenantId}/${id}?exp=${exp}&sig=${sig}${download ? '&download=1' : ''}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  async open(tenantId: string, id: string, exp: string, sig: string, download: boolean) {
    const net = await this.network.net();
    const e = Number(exp);
    const r = await net.live_replays.findOne({ _id: id, state: 'ready' });
    if (!r?.key || r.tenantId !== tenantId) throw notFound('Recording');
    if (
      !Number.isInteger(e) ||
      e < Date.now() / 1000 ||
      !this.attachments.verifyPayload(linkPayload(r, e, download), String(sig))
    )
      throw forbidden('This link has ended');
    const key = r.key;
    return {
      size: r.sizeBytes,
      fileName: `${r.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Vibe Live'}.mp4`,
      open: (range?: { start: number; end: number }): Readable => this.storage.get(key, range),
    };
  }
}
