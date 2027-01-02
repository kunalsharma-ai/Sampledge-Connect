import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  CALENDAR_FEED_LABELS,
  CALENDAR_FEED_PROVIDERS,
  FEATURE_MODULES,
  SAMPFORCE_PROVIDER_ID,
  SAMPLEDGE_MODULES,
  SOCIAL_PLATFORMS,
  featureModule,
  feedIntegrationId,
  maintenancePhase,
  moduleDef,
  socialProviderId,
} from '@sampledge/contracts';
import type { Redis } from 'ioredis';
import { SessionService } from '../auth/session.service.js';
import { CallsService } from '../calls/calls.service.js';
import { AppError, toApiError } from '../common/errors.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { FeatureControlService } from '../entitlements/feature-control.service.js';
import { LiveService } from '../live/live.service.js';
import { workspaceSignupPolicy } from '../platform/signup-policy.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { AppSwitches } from '../system/app-switches.service.js';
import { MaintenanceService } from '../system/maintenance.service.js';
import { SystemNoticesService } from '../system/system-notices.service.js';
import {
  controlChangeSchema,
  type Control,
  type ControlChange,
  type ControlResult,
  type ControlsStatus,
} from './controls.js';
import { MasterActing } from './master-acting.service.js';
import type { MasterContext } from './master-operators.js';

export const ControlsChange = controlChangeSchema;

const LOCK = 'lock:master-controls';
const LOCK_MS = 30_000;
/** What the maintenance notice has room for. */
const MAINTENANCE_MESSAGE = 300;

/** Switches that AppSwitches keeps itself, in the order of the Master Console. */
const OWN = ['application', 'login', 'registration', 'client-access', 'super-admin-access', 'admin-access', 'notifications'] as const; // prettier-ignore

/** Everything SampConnect exchanges data with for its clients, and where the server stops it. */
const INTEGRATIONS: { id: string; label: string; description: string }[] = [
  ...SAMPLEDGE_MODULES.map((m) => ({
    id: m,
    label: moduleDef(m).name,
    description: `Messages and updates from ${moduleDef(m).name}, and to it.`,
  })),
  {
    id: SAMPFORCE_PROVIDER_ID,
    label: 'SampForce calendar',
    description: 'Meetings and tasks shared with SampForce.',
  },
  ...CALENDAR_FEED_PROVIDERS.map((p) => ({
    id: feedIntegrationId(p),
    label: p === 'other' ? 'Other calendars (iCal)' : CALENDAR_FEED_LABELS[p],
    description: 'Busy times from calendars people connected.',
  })),
  {
    id: 'webhooks',
    label: 'Webhooks',
    description: 'Updates to addresses that organizations set up. What is due waits meanwhile.',
  },
  // Posts for the others are published by hand, so nothing leaves SampConnect.
  ...SOCIAL_PLATFORMS.filter((p) => p.auth !== 'manual').map((p) => ({
    id: socialProviderId(p.id),
    label: `Social Studio: ${p.name}`.slice(0, 120),
    description: 'Connecting accounts and publishing. Planned posts wait meanwhile.',
  })),
];

const shown = (when: string | null) =>
  when
    ? new Date(when).toLocaleString('en-GB', {
        timeZone: 'UTC',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      }) + ' UTC'
    : null;

/** Refused, with the reason for the person in the Master Console. */
class No extends Error {}

/**
 * The switches of the Master Console (docs/master-console.md → Switches). Maintenance and single
 * features use the services behind SampConnect's own Console, so both show the same state.
 */
@Injectable()
export class MasterControls {
  constructor(
    private readonly acting: MasterActing,
    private readonly db: TenantDb,
    private readonly switches: AppSwitches,
    private readonly engine: EntitlementsService,
    private readonly features: FeatureControlService,
    private readonly maintenance: MaintenanceService,
    private readonly notices: SystemNoticesService,
    private readonly sessions: SessionService,
    private readonly calls: CallsService,
    private readonly live: LiveService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  async status(): Promise<ControlsStatus> {
    const [stored, maintenance, signup, catalogue] = await Promise.all([
      this.switches.stored(),
      this.maintenance.settings(),
      workspaceSignupPolicy(this.db, this.cfg),
      this.engine.catalogue(),
    ]);
    const off = new Set(stored.map((s) => s.key));
    const control = (key: string, on: boolean, more: Partial<Control> = {}): Control => ({
      key,
      on,
      locked: null,
      note: null,
      ...more,
    });
    const own = (key: string, more?: Partial<Control>) => control(key, !off.has(key), more);
    const phase = maintenance.on ? maintenancePhase(maintenance) : 'off';
    const starts = shown(maintenance.startsAt);
    const ends = shown(maintenance.endsAt);
    const maintenanceNote =
      phase === 'planned'
        ? `Planned from ${starts}${ends ? ` until ${ends}` : ''}`
        : phase === 'on' && ends
          ? `Until ${ends}${maintenance.autoEnd ? '' : ', then it has to be ended here'}`
          : null;
    // Only what the server itself refuses. Some features are only a choice in the apps.
    const enforced = catalogue.filter((f) => f.enforcement === 'server');
    const modules = FEATURE_MODULES.filter((m) => enforced.some((f) => featureModule(f) === m.id));
    const controls = [
      own('application'),
      control('maintenance', phase === 'on', { note: maintenanceNote }),
      ...OWN.slice(1).map((key) =>
        own(key, {
          note:
            key === 'registration' && !signup.open
              ? 'Companies can’t make a workspace themselves: that is closed in SampConnect’s own console. This switch also closes personal accounts.'
              : null,
        }),
      ),
      ...modules.map((m) => own(`module.${m.id}`, { label: m.label })),
      ...enforced.map((f) =>
        control(`feature.${f.key}`, !f.emergencyOwn, {
          label: f.label.slice(0, 120),
          ...(f.description ? { description: f.description.slice(0, 400) } : {}),
          note: off.has(`module.${featureModule(f)}`)
            ? 'Closed now, because its module is switched off.'
            : f.rollout === 'off' && !f.emergencyOwn
              ? 'Closed now by its own setting under Features.'
              : null,
        }),
      ),
      ...INTEGRATIONS.map((i) =>
        own(`integration.${i.id}`, { label: i.label, description: i.description }),
      ),
    ];
    const version = createHash('sha256')
      .update(JSON.stringify(controls))
      .digest('base64url')
      .slice(0, 22);
    return { version, controls };
  }

  async change(ctx: MasterContext, c: ControlChange): Promise<ControlResult> {
    const answer = async (
      outcome: ControlResult['outcome'],
      message?: string,
    ): Promise<ControlResult> => ({
      outcome,
      ...(message ? { message } : {}),
      status: await this.status(),
    });
    // One change at a time: both would otherwise start from the same list.
    const mine = `${ctx.actor.id}:${Date.now()}:${Math.random()}`;
    if ((await this.redis.set(LOCK, mine, 'PX', LOCK_MS, 'NX')) !== 'OK')
      return answer('conflict', 'Somebody else is changing a switch right now. Try again.');
    try {
      const now = await this.status();
      const was = now.controls.find((x) => x.key === c.key);
      if (!was) return await answer('refused', 'SampConnect has no such switch.');
      if (c.baseVersion !== null && c.baseVersion !== now.version)
        return await answer('conflict', 'The switches were changed meanwhile.');
      await this.apply(ctx, c, was);
      return await answer('applied');
    } catch (e) {
      if (e instanceof No || (e instanceof AppError && e.status < 500))
        return answer('refused', e.message);
      throw e;
    } finally {
      if ((await this.redis.get(LOCK).catch(() => null)) === mine)
        await this.redis.del(LOCK).catch(() => undefined);
    }
  }

  private async apply(ctx: MasterContext, c: ControlChange, was: Control) {
    const a = await this.acting.for(ctx);
    const by = `Master Console: ${ctx.actor.name || 'unknown'}`;
    if (c.key === 'maintenance') {
      const now = await this.maintenance.settings();
      if (c.message.length > MAINTENANCE_MESSAGE)
        throw new No(`The message about maintenance can have ${MAINTENANCE_MESSAGE} characters.`);
      if (c.on === was.on && (!c.on || !c.message || c.message === now.message)) return;
      const next = c.on
        ? {
            ...now,
            on: true,
            // Running already: only the words change, its times stay.
            ...(was.on ? {} : { startsAt: null, endsAt: null, autoEnd: false }),
            message: c.message,
          }
        : { ...now, on: false };
      await a.use(this.notices).setMaintenance(a.own, next, null, c.reason);
      return;
    }
    const [kind, name] = [c.key.split('.')[0]!, c.key.slice(c.key.indexOf('.') + 1)];
    if (kind === 'feature') {
      if (c.on === was.on) return;
      const reason = c.reason.length >= 3 ? c.reason : `Switched ${c.on ? 'on' : 'off'}`;
      await a.use(this.features).emergency(a.own, { keys: [name], off: !c.on, reason }, null);
      return;
    }
    const before = (await this.switches.stored()).find((s) => s.key === c.key);
    if (c.on === was.on && (c.on || !c.message || c.message === before?.message)) return;
    await this.switches.set(
      c.key,
      c.on ? null : { message: c.message, reason: c.reason, by, at: new Date() },
    );
    await a.audit.record({
      ctx: a.own,
      action: 'platform.system_switch_changed',
      target: { type: 'switch', id: c.key, label: was.label ?? c.key },
      metadata: {
        reason: c.reason,
        before: { on: was.on, message: before?.message ?? '' },
        after: { on: c.on, message: c.on ? '' : c.message },
      },
    });
    if (kind === 'module') await this.engine.bump('catalogue');
    // After the switch itself, and never the reason for a failed answer: it is off already.
    if (!c.on) void this.endRunning(c.key, name).catch(() => undefined);
    this.realtime.toPlatform('platform:changed', { area: 'system' });
  }

  /** Calls and live videos that began before the switch. */
  private async endRunning(key: string, name: string) {
    if (key === 'application') {
      await Promise.all([this.calls.endLive({}), this.live.endAll()]);
    } else if (key.startsWith('module.')) {
      const features = (await this.engine.catalogue()).filter((f) => featureModule(f) === name);
      await this.calls.endLive({ features: features.map((f) => f.key) });
      if (name === 'live') await this.live.endAll();
    } else if (/^(client|super-admin|admin)-access$/.test(key)) {
      await this.calls.dropPeople((tenantId, userId) =>
        this.sessions.assertSwitchedOn(tenantId, userId).then(
          () => false,
          (e) => toApiError(e).code === 'UNAVAILABLE',
        ),
      );
    }
  }
}
