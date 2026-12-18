import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Db } from 'mongodb';
import {
  CallSoundPrefsSchema,
  DEFAULT_CALL_SOUND_PREFS,
  type CallSoundPrefs,
  type CallStatusVisibility,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { CallDoc } from '../database/documents.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb } from '../database/tenant-db.js';
import { PresenceService } from '../presence/presence.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

/**
 * The facts behind a caller's call status (docs/call-status.md): is the person already in a
 * call, do they have a connected app, what may callers be told about them, and the signed
 * tokens their browser uses to confirm a ring from a push notification.
 */
@Injectable()
export class CallReachService {
  private readonly secret: Buffer;

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    private readonly realtime: RealtimePublisher,
    private readonly presence: PresenceService,
    @Inject(APP_CONFIG) cfg: AppConfig,
  ) {
    this.secret = createHmac(
      'sha256',
      cfg.FILES_URL_SECRET ?? cfg.SETTINGS_ENCRYPTION_KEY ?? 'sampconnect-dev-ring-ack',
    )
      .update('call-ring-ack')
      .digest();
  }

  /** People among `userIds` who are in another live call right now. */
  async busy(userIds: string[], exceptCallId: string): Promise<Set<string>> {
    if (!userIds.length) return new Set();
    const rows = await this.rawDb
      .collection<CallDoc>('calls')
      .find(
        {
          status: 'live',
          _id: { $ne: exceptCallId },
          participants: { $elemMatch: { userId: { $in: userIds }, state: 'joined' } },
        },
        { projection: { participants: 1 } },
      )
      .limit(50)
      .toArray();
    const out = new Set<string>();
    for (const r of rows)
      for (const p of r.participants)
        if (p.state === 'joined' && userIds.includes(p.userId)) out.add(p.userId);
    return out;
  }

  /** Whether an app of theirs (in front) is connected now. */
  async connected(tenantId: string, userId: string): Promise<boolean> {
    return (await this.realtime.liveSessions(tenantId, userId)).size > 0;
  }

  /** Calling preferences (sounds, announcements and calling privacy) of several people. */
  async prefs(tenantId: string, userIds: string[]): Promise<Map<string, CallSoundPrefs>> {
    const rows = await this.db
      .for(tenantId)
      .call_background_prefs.find(
        { userId: { $in: userIds } },
        { projection: { userId: 1, sounds: 1 } },
      )
      .toArray();
    const out = new Map<string, CallSoundPrefs>();
    for (const id of userIds) out.set(id, DEFAULT_CALL_SOUND_PREFS);
    for (const r of rows) {
      const ok = CallSoundPrefsSchema.safeParse(r.sounds ?? {});
      if (ok.success) out.set(r.userId, ok.data);
    }
    return out;
  }

  /** What `callerId` may learn about `calleeId` when a call isn't picked up. */
  async visibility(
    tenantId: string,
    calleeId: string,
    callerId: string,
    prefs: CallSoundPrefs,
    directChat: boolean,
  ): Promise<CallStatusVisibility> {
    const online = await this.presence
      .canSeeOnline(tenantId, calleeId, [callerId])
      .then((s) => s.has(callerId))
      .catch(() => false);
    return {
      online,
      // "Contacts" means people you share a chat with, as in presence privacy.
      busy: prefs.showBusyTo === 'everyone' || (prefs.showBusyTo === 'contacts' && directChat),
      declined: prefs.showDeclined,
    };
  }

  ackToken(tenantId: string, callId: string, userId: string): string {
    const body = `${tenantId}.${callId}.${userId}`;
    const sig = createHmac('sha256', this.secret).update(body).digest('base64url');
    return `${Buffer.from(body).toString('base64url')}.${sig}`;
  }

  readAckToken(token: unknown): { tenantId: string; callId: string; userId: string } | null {
    if (typeof token !== 'string' || token.length > 600) return null;
    const [b, sig] = token.split('.');
    if (!b || !sig) return null;
    const body = Buffer.from(b, 'base64url').toString();
    const want = createHmac('sha256', this.secret).update(body).digest();
    const got = Buffer.from(sig, 'base64url');
    if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
    const [tenantId, callId, userId] = body.split('.');
    return tenantId && callId && userId ? { tenantId, callId, userId } : null;
  }
}
