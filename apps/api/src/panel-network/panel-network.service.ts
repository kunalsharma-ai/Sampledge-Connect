import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import argon2 from 'argon2';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import type { Redis } from 'ioredis';
import { ZodError } from 'zod';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_NETWORK_PRIVACY,
  PANEL_STATES,
  PanelIdSchema,
  PanelLaunchSchema,
  PanelPersonSchema,
  ProvisionPeopleSchema,
  SuspendPanelPersonSchema,
  UpdatePanelNetworkSettingsSchema,
  UpsertPanelSchema,
  type MyConnect,
  type PanelLaunchTicket,
  type PanelNetworkCounts,
  type PanelNetworkSettings,
  type PanelPerson,
  type PanelState,
  type PanelView,
  type ProvisionOutcome,
  type ProvisionResult,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { newId } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { ARGON2_OPTIONS } from '../auth/auth.service.js';
import { SessionService } from '../auth/session.service.js';
import { hashKey } from '../integrations/signing.js';
import { NetworkService, colorFor } from '../network/network.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NetworkGate } from '../network/network-gate.js';
import { DiscoveryIndexer } from '../network/discovery-index.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { PanelAccess, sectionsFor } from './panel-access.js';
import { PanelStore, type PanelDoc, type PanelPersonDoc } from './panel-store.js';

const DAY_MS = 86_400_000;
const LAUNCH_TTL_S = 60;
const PANEL_KEY_PREFIX = 'scpn_';

/** The facts a state follows from. Kept pure so every rule can be tested on its own. */
export type StateFacts = Pick<
  PanelPersonDoc,
  | 'audience'
  | 'active'
  | 'noticeAt'
  | 'optedOutAt'
  | 'guardianConsentAt'
  | 'joinedAt'
  | 'leftAt'
  | 'suspended'
  | 'mergedInto'
> & {
  /** On at least one enabled panel that may list adults by notice. */
  noticePanel: boolean;
  accounts: number;
};

export function stateOf(f: StateFacts, noticeDays: number, now = Date.now()): PanelState {
  if (!f.active || f.mergedInto || f.accounts === 0) return 'off';
  if (f.suspended) return 'suspended';
  if (f.audience === 'teen') return f.guardianConsentAt ? 'teen' : 'guardian';
  const out = Math.max(f.leftAt?.getTime() ?? 0, f.optedOutAt?.getTime() ?? 0);
  if (f.joinedAt && f.joinedAt.getTime() > out) return 'listed';
  if (out) return 'left';
  if (f.noticePanel && f.noticeAt && f.noticeAt.getTime() + noticeDays * DAY_MS <= now)
    return 'listed';
  return 'waiting';
}

const date = (s: string | null) => (s ? new Date(s) : null);
const sameTime = (a: Date | null, b: Date | null) =>
  (a?.getTime() ?? null) === (b?.getTime() ?? null);

/**
 * Connect for the members of MADP's panels (docs/panel-network.md): MADP hands over its people,
 * each gets exactly one account, and the panels open it with a one-use code. MADP also holds the
 * settings, the panels' keys and suspensions, so there is no second place to administer.
 */
@Injectable()
export class PanelNetworkService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('PanelNetwork');
  private timer: NodeJS.Timeout | null = null;
  private lockedPassword: Promise<string> | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly store: PanelStore,
    private readonly access: PanelAccess,
    private readonly tenant: NetworkTenant,
    private readonly network: NetworkService,
    private readonly gate: NetworkGate,
    private readonly indexer: DiscoveryIndexer,
    private readonly sessions: SessionService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
    private readonly rateLimit: RateLimitService,
  ) {}

  onModuleInit() {
    if (!this.access.on || this.cfg.NODE_ENV === 'test') return;
    // Notice periods end by themselves.
    this.timer = setInterval(
      () =>
        void this.recalculate({ state: 'waiting' }).catch((e) =>
          this.log.warn(`recalculate: ${String(e)}`),
        ),
      60 * 60_000,
    );
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── who is calling ─────────────────────────────────────────────────────────

  private bearer(header: string | undefined): string {
    if (!this.access.on) throw notFound('Page');
    if (!header?.startsWith('Bearer ')) throw new AppError('UNAUTHENTICATED', 'Missing key');
    return header.slice(7).trim();
  }

  /** MADP itself. */
  assertMadp(header: string | undefined): void {
    const given = Buffer.from(hashKey(this.bearer(header)));
    const real = Buffer.from(hashKey(this.cfg.PANEL_NETWORK_KEY ?? ''));
    if (!this.cfg.PANEL_NETWORK_KEY || !timingSafeEqual(given, real))
      throw new AppError('UNAUTHENTICATED', 'Wrong key');
  }

  /** A panel's own server. MADP's key is not a panel's key. */
  async panelOf(header: string | undefined): Promise<PanelDoc> {
    const key = this.bearer(header);
    const panel = key.startsWith(PANEL_KEY_PREFIX)
      ? await this.store.panels.findOne({ keyHash: hashKey(key) })
      : null;
    if (!panel) throw new AppError('UNAUTHENTICATED', 'Wrong key');
    if (!panel.enabled) throw forbidden('Connect is switched off for this panel');
    if (!panel.lastUsedAt || Date.now() - panel.lastUsedAt.getTime() > 60_000)
      void this.store.panels.updateOne({ _id: panel._id }, { $set: { lastUsedAt: new Date() } });
    return panel;
  }

  private async record(
    by: string,
    action: string,
    target: { type: string; id: string } | null,
    metadata: Record<string, unknown> = {},
  ) {
    await this.audit.record({
      tenantId: await this.tenant.id(),
      actorId: null,
      action,
      target,
      metadata: { ...metadata, by },
    });
  }

  // ─── settings and panels ────────────────────────────────────────────────────

  settings(): Promise<PanelNetworkSettings> {
    return this.store.settings();
  }

  async updateSettings(body: unknown, by: string): Promise<PanelNetworkSettings> {
    const patch = parse(UpdatePanelNetworkSettingsSchema, body);
    const before = await this.store.settings();
    const after = await this.store.saveSettings(patch as Partial<PanelNetworkSettings>);
    this.access.forget();
    await this.record(by, 'panel_network.settings', null, { changed: Object.keys(patch) });
    // Off means nobody sees members any more, wherever people are found; on brings them back.
    if (before.enabled !== after.enabled) {
      const net = await this.tenant.scoped();
      await net.network_profiles.updateMany(
        after.enabled
          ? { 'panel.state': 'listed', accountOff: true }
          : { 'panel.state': 'listed', suspendedAt: null },
        {
          $set: after.enabled
            ? { suspendedAt: null, accountOff: false }
            : { suspendedAt: new Date(), accountOff: true },
        },
      );
      this.gate.forget();
    }
    if (before.enabled && !after.enabled) await this.closeAll();
    if (before.noticeDays !== after.noticeDays) await this.recalculate({});
    return after;
  }

  /** Connect was switched off: open screens lose their live connection now, not in a minute. */
  private async closeAll() {
    const tenantId = await this.tenant.id();
    for await (const p of this.store.people.find(
      { state: 'listed' },
      { projection: { userId: 1 } },
    ))
      this.realtime.toUser(tenantId, p.userId, 'session:expired', { reason: 'revoked' });
  }

  private view(p: PanelDoc): PanelView {
    return {
      panel: p._id,
      name: p.name,
      origins: p.origins,
      enabled: p.enabled,
      listing: p.listing,
      keyPrefix: p.keyPrefix,
      lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
    };
  }

  async panels(): Promise<PanelView[]> {
    return (await this.store.panels.find({}, { sort: { _id: 1 } }).toArray()).map((p) =>
      this.view(p),
    );
  }

  async upsertPanel(id: string, body: unknown, by: string): Promise<PanelView> {
    const panel = parse(PanelIdSchema, id);
    const req = parse(UpsertPanelSchema, body);
    const now = new Date();
    const before = await this.store.panels.findOne({ _id: panel });
    const doc = await this.store.panels.findOneAndUpdate(
      { _id: panel },
      {
        $set: { ...req, updatedAt: now },
        $setOnInsert: { keyHash: null, keyPrefix: null, lastUsedAt: null, createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );
    await this.record(by, 'panel_network.panel', { type: 'panel', id: panel }, { ...req });
    // Who may be listed by notice depends on it.
    if (before && (before.listing !== req.listing || before.enabled !== req.enabled))
      await this.recalculate({});
    return this.view(doc!);
  }

  /** A new key for the panel's server; the old one stops at once. Shown this one time. */
  async renewPanelKey(id: string, by: string): Promise<{ key: string }> {
    const key = `${PANEL_KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
    const res = await this.store.panels.updateOne(
      { _id: id },
      { $set: { keyHash: hashKey(key), keyPrefix: key.slice(0, 11), updatedAt: new Date() } },
    );
    if (!res.matchedCount) throw notFound('Panel');
    await this.record(by, 'panel_network.panel_key', { type: 'panel', id });
    return { key };
  }

  /** Addresses that may show Connect inside their page. */
  async origins(): Promise<string[]> {
    if (!this.access.on) return [];
    const rows = await this.store.panels.find({ enabled: true }).toArray();
    return [...new Set(rows.flatMap((r) => r.origins))].sort();
  }

  // ─── people ─────────────────────────────────────────────────────────────────

  /**
   * MADP hands over up to 200 people. Safe to repeat: the same person gives the same account, and
   * a run that was cut short is finished by the next one. Each row has its own result, so MADP can
   * retry only what failed.
   */
  async provision(body: unknown, by: string): Promise<ProvisionResult> {
    const { people, dryRun } = parse(ProvisionPeopleSchema, body);
    const settings = await this.store.settings();
    const panels = new Map((await this.store.panels.find({}).toArray()).map((p) => [p._id, p]));
    const outcomes: ProvisionOutcome[] = [];
    for (const row of people) {
      const claimed = (row as { personId?: unknown } | null)?.personId;
      const personId = typeof claimed === 'string' ? claimed.slice(0, 128) : null;
      try {
        const person = parse(PanelPersonSchema, row);
        for (const a of person.accounts)
          if (!panels.has(a.panel))
            throw new AppError('VALIDATION_FAILED', `Unknown panel "${a.panel}"`);
        outcomes.push(await this.provisionOne(person, panels, settings, dryRun));
      } catch (e) {
        const known = e instanceof AppError || e instanceof ZodError;
        if (!known) this.log.error(`provision: ${e instanceof Error ? e.stack : String(e)}`);
        outcomes.push({
          personId,
          result: 'failed',
          state: null,
          movedFrom: [],
          error:
            e instanceof ZodError
              ? e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
              : known
                ? (e as Error).message
                : 'Something went wrong here. Try this person again.',
        });
      }
    }
    if (!dryRun) {
      const count = (r: ProvisionOutcome['result']) =>
        outcomes.filter((o) => o.result === r).length;
      await this.record(by, 'panel_network.provision', null, {
        created: count('created'),
        updated: count('updated'),
        unchanged: count('unchanged'),
        failed: count('failed'),
      });
    }
    return { dryRun, outcomes };
  }

  private async provisionOne(
    p: PanelPerson,
    panels: Map<string, PanelDoc>,
    settings: PanelNetworkSettings,
    dryRun: boolean,
  ): Promise<ProvisionOutcome> {
    const now = new Date();
    const ids = [...new Set(p.accounts.map((a) => `${a.panel}:${a.externalUserId}`))];
    const sources = p.mergedFrom.filter((id) => id !== p.personId);
    const [found, held, mine, merged] = await Promise.all([
      this.store.people.findOne({ _id: p.personId }),
      this.store.accounts.find({ _id: { $in: ids } }).toArray(),
      this.store.accounts.find({ personId: p.personId }).toArray(),
      sources.length ? this.store.people.find({ _id: { $in: sources } }).toArray() : [],
    ]);
    const movedFrom = [
      ...new Set(held.filter((a) => a.personId !== p.personId).map((a) => a.personId)),
    ];
    // MADP merged somebody who already has an account into a person who has none: it is theirs now.
    const carried = found ? null : (merged[0] ?? null);
    const before = found ?? carried;
    const facts = {
      displayName: p.displayName,
      audience: p.audience,
      active: p.active,
      noticeAt: date(p.noticeAt),
      optedOutAt: date(p.optedOutAt),
      guardianConsentAt: date(p.guardianConsentAt),
      groups: [...new Set(p.groups)].sort(),
      host: p.host,
      mergedInto: null,
    };
    const state = stateOf(
      {
        ...facts,
        joinedAt: before?.joinedAt ?? null,
        leftAt: before?.leftAt ?? null,
        suspended: before?.suspended ?? null,
        noticePanel: p.accounts.some((a) => this.byNotice(panels.get(a.panel))),
        accounts: ids.length,
      },
      settings.noticeDays,
      now.getTime(),
    );
    const same =
      !!found &&
      found.state === state &&
      found.displayName === facts.displayName &&
      found.audience === facts.audience &&
      found.active === facts.active &&
      found.mergedInto === null &&
      sameTime(found.noticeAt, facts.noticeAt) &&
      sameTime(found.optedOutAt, facts.optedOutAt) &&
      sameTime(found.guardianConsentAt, facts.guardianConsentAt) &&
      found.groups.join() === facts.groups.join() &&
      !!found.host === facts.host &&
      mine.length === ids.length &&
      mine.every((a) => ids.includes(a._id)) &&
      merged.every((m) => m.mergedInto === p.personId);
    const outcome: ProvisionOutcome = {
      personId: p.personId,
      result: before ? (same ? 'unchanged' : 'updated') : 'created',
      state,
      movedFrom,
      error: null,
    };
    if (dryRun) return outcome;

    // The row first: its id is the person, so two runs at once still give one account.
    const doc = (await this.store.people.findOneAndUpdate(
      { _id: p.personId },
      {
        $set: { ...facts, updatedAt: now },
        $setOnInsert: {
          userId: carried?.userId ?? newId(),
          joinedAt: carried?.joinedAt ?? null,
          leftAt: carried?.leftAt ?? null,
          suspended: carried?.suspended ?? null,
          state: carried?.state ?? 'off',
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: 'after' },
    ))!;
    for (const a of p.accounts)
      await this.store.accounts.updateOne(
        { _id: `${a.panel}:${a.externalUserId}` },
        {
          $set: { personId: p.personId },
          $setOnInsert: { panel: a.panel, externalUserId: a.externalUserId, linkedAt: now },
        },
        { upsert: true },
      );
    await this.store.accounts.deleteMany({ personId: p.personId, _id: { $nin: ids } });
    for (const m of merged) {
      // Carried over: the old row only pointed to the same account.
      if (m.userId === doc.userId) await this.store.people.deleteOne({ _id: m._id });
      else await this.store.people.updateOne({ _id: m._id }, { $set: { mergedInto: p.personId } });
    }
    await this.ensureAccount(doc);
    await this.settle(doc, panels, settings);
    for (const id of new Set([...movedFrom, ...merged.map((m) => m._id)])) {
      const other = await this.store.people.findOne({ _id: id });
      if (other) await this.settle(other, panels, settings);
    }
    return { ...outcome, state: (await this.store.people.findOne({ _id: doc._id }))!.state };
  }

  private byNotice(p: PanelDoc | undefined): boolean {
    return !!p && p.enabled && p.listing === 'notice';
  }

  /**
   * The account behind a person: a user, a membership and a hidden profile. No e-mail address, no
   * phone number and no password exist here, so there is nothing to sign in with except a panel.
   */
  private async ensureAccount(doc: PanelPersonDoc): Promise<void> {
    const net = await this.tenant.scoped();
    const { workspaceId } = await this.tenant.get();
    const { userId } = doc;
    const now = new Date();
    const already = (e: unknown) => {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
    };
    if (!(await net.users.findOne({ _id: userId }, { projection: { _id: 1 } }))) {
      // One hash of a secret nobody keeps, for all of them: hashing thousands would take minutes.
      this.lockedPassword ??= argon2.hash(randomBytes(32).toString('base64url'), ARGON2_OPTIONS);
      await net.users
        .insertOne({
          _id: userId,
          email: `${randomUUID()}@panel.invalid`,
          passwordHash: await this.lockedPassword,
          passwordUnset: true,
          displayName: doc.displayName,
          title: null,
          // Light or dark as the member's device has it, until they choose.
          appearance: { ...DEFAULT_APPEARANCE, mode: 'system' },
          status: 'active',
          createdAt: now,
        })
        .catch(already);
    }
    if (!(await net.memberships.findOne({ userId }, { projection: { _id: 1 } })))
      await net.memberships
        .insertOne({ userId, workspaceId, role: 'guest', createdAt: now })
        .catch(already);
    if (await net.network_profiles.findOne({ userId }, { projection: { _id: 1 } })) return;
    await net.network_profiles
      .insertOne({
        userId,
        handle: await this.network.uniqueHandle(net, doc.displayName),
        displayName: doc.displayName,
        headline: '',
        bio: '',
        kind: 'personal',
        homeTenantId: null,
        homeUserId: null,
        organizationName: null,
        email: null,
        emailDomain: null,
        phone: null,
        privacy: { ...DEFAULT_NETWORK_PRIVACY, findableByEmail: false, showOrganization: false },
        avatarColor: colorFor(userId),
        createdAt: now,
        updatedAt: now,
        // Hidden until settle() decides.
        suspendedAt: now,
        suspendedReason: '',
        accountOff: true,
        panel: { state: 'off', audience: doc.audience, groups: [] },
      })
      .catch(already);
    await this.indexer.reindex(userId);
  }

  /** Works out the person's state and makes the account match it. */
  private async settle(
    doc: PanelPersonDoc,
    panels?: Map<string, PanelDoc>,
    settings?: PanelNetworkSettings,
  ): Promise<PanelState> {
    const all =
      panels ?? new Map((await this.store.panels.find({}).toArray()).map((p) => [p._id, p]));
    const rules = settings ?? (await this.store.settings());
    const accounts = await this.store.accounts.find({ personId: doc._id }).toArray();
    const state = stateOf(
      {
        ...doc,
        accounts: accounts.length,
        noticePanel: accounts.some((a) => this.byNotice(all.get(a.panel))),
      },
      rules.noticeDays,
    );
    const net = await this.tenant.scoped();
    const profile = await net.network_profiles.findOne({ userId: doc.userId });
    if (!profile) return state;
    const listed = state === 'listed';
    const listedAt = profile.panel?.listedAt ?? (listed ? new Date() : null);
    // A suspension by SampConnect's own safety rules stays: only `accountOff` is ours to lift.
    const bySafety = !!profile.suspendedAt && !profile.accountOff;
    await net.network_profiles.updateOne(
      { userId: doc.userId },
      {
        $set: {
          panel: {
            state,
            audience: doc.audience,
            groups: doc.groups,
            host: !!doc.host,
            listedAt,
          },
          // New in the Network from the day they are listed, not from the day MADP made the account.
          ...(listedAt && !profile.panel?.listedAt ? { 'directory.since': listedAt } : {}),
          ...(bySafety
            ? {}
            : listed && rules.enabled
              ? { suspendedAt: null, accountOff: false }
              : { suspendedAt: profile.suspendedAt ?? new Date(), accountOff: true }),
        },
      },
    );
    if (doc.state !== state)
      await this.store.people.updateOne(
        { _id: doc._id },
        { $set: { state, updatedAt: new Date() } },
      );
    this.gate.forget(doc.userId);
    // What a host may do is kept for half a minute with everyone's features.
    if (!!profile.panel?.host !== !!doc.host)
      await this.entitlements.bump('override', await this.tenant.id());
    const was = profile.panel?.state;
    if (was === state) return state;
    // Closed, or moved to the teen side: every open screen starts again. Someone who only left the
    // Network stays signed in, to find the way back.
    if (!listed && state !== 'waiting' && state !== 'left') {
      const { tenantId } = await this.tenant.get();
      await this.sessions.revokeAllForUser(tenantId, doc.userId, 'panel_network');
      this.realtime.toUser(tenantId, doc.userId, 'session:expired', { reason: 'revoked' });
    }
    if (was === 'listed' || listed) await this.tellConnections(doc.userId);
    return state;
  }

  private async tellConnections(userId: string) {
    const net = await this.tenant.scoped();
    const rows = await net.network_connections
      .find({ userId }, { projection: { otherUserId: 1 } })
      .toArray();
    await this.network.changed([userId, ...rows.map((r) => r.otherUserId)], {
      scope: 'connections',
    });
  }

  /** Works the states out again (a notice period ended, a panel or a rule changed). */
  async recalculate(filter: { state?: PanelState }): Promise<number> {
    const settings = await this.store.settings();
    const panels = new Map((await this.store.panels.find({}).toArray()).map((p) => [p._id, p]));
    let changed = 0;
    for await (const doc of this.store.people.find(filter))
      if ((await this.settle(doc, panels, settings)) !== doc.state) changed++;
    return changed;
  }

  async counts(): Promise<PanelNetworkCounts> {
    const [states, panels, matched] = await Promise.all([
      this.store.people
        .aggregate<{ _id: PanelState; n: number }>([{ $group: { _id: '$state', n: { $sum: 1 } } }])
        .toArray(),
      this.store.accounts
        .aggregate<{ _id: string; n: number }>([{ $group: { _id: '$panel', n: { $sum: 1 } } }])
        .toArray(),
      this.store.accounts
        .aggregate<{ n: number }>([
          { $group: { _id: '$personId', panels: { $addToSet: '$panel' } } },
          { $match: { 'panels.1': { $exists: true } } },
          { $count: 'n' },
        ])
        .toArray(),
    ]);
    const byState = Object.fromEntries(
      PANEL_STATES.map((s) => [s, states.find((x) => x._id === s)?.n ?? 0]),
    ) as Record<PanelState, number>;
    return {
      people: states.reduce((a, x) => a + x.n, 0),
      byState,
      matched: matched[0]?.n ?? 0,
      accountsByPanel: Object.fromEntries(panels.map((x) => [x._id, x.n])),
    };
  }

  async suspend(personId: string, body: unknown, by: string): Promise<{ state: PanelState }> {
    const { reason } = parse(SuspendPanelPersonSchema, body);
    return this.change(personId, { suspended: { at: new Date(), reason, by } }, by, 'suspend');
  }
  async restore(personId: string, by: string): Promise<{ state: PanelState }> {
    return this.change(personId, { suspended: null }, by, 'restore');
  }

  private async change(
    personId: string,
    set: Partial<PanelPersonDoc>,
    by: string,
    action: string,
  ): Promise<{ state: PanelState }> {
    const doc = await this.store.people.findOneAndUpdate(
      { _id: personId },
      { $set: { ...set, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!doc) throw notFound('Person');
    const state = await this.settle(doc);
    await this.record(by, `panel_network.${action}`, { type: 'person', id: personId });
    return { state };
  }

  // ─── opening Connect ────────────────────────────────────────────────────────

  /** The panel's server asks for its signed-in member; the browser opens the address within a minute. */
  async launch(panel: PanelDoc, body: unknown): Promise<PanelLaunchTicket> {
    const req = parse(PanelLaunchSchema, body);
    await this.rateLimit.consume('module_api', `panel:${panel._id}`);
    if (!(await this.access.settings()).enabled) throw forbidden('Connect is closed right now');
    const account = await this.store.accounts.findOne({
      _id: `${panel._id}:${req.externalUserId}`,
    });
    const person = account && (await this.store.people.findOne({ _id: account.personId }));
    if (!person)
      throw new AppError('NOT_FOUND', 'This account is still being prepared for Connect', {
        reason: 'not_ready',
      });
    if (['off', 'guardian', 'suspended'].includes(person.state))
      throw new AppError('FORBIDDEN', 'Connect is not open for this account', {
        reason: person.state,
      });
    const tenantId = await this.tenant.id();
    const code = randomBytes(32).toString('base64url');
    // Read by LaunchController.exchange. The device list says "Connect", never which panel.
    await this.redis.set(
      `launch:x:${code}`,
      JSON.stringify({
        tenantId,
        userId: person.userId,
        module: 'connect',
        deviceName: req.deviceName ?? 'Connect',
      }),
      'EX',
      LAUNCH_TTL_S,
    );
    const hash = new URLSearchParams({
      code,
      u: person.userId,
      connect: '1',
      ...(req.section ? { s: req.section } : {}),
    });
    return {
      code,
      url: `${(this.cfg.PANEL_NETWORK_URL ?? this.network.webBase).replace(/\/+$/, '')}/launch#${hash.toString()}`,
      expiresAt: new Date(Date.now() + LAUNCH_TTL_S * 1000).toISOString(),
    };
  }

  // ─── the member ─────────────────────────────────────────────────────────────

  async me(ctx: TenantContext): Promise<MyConnect> {
    const [settings, m] = await Promise.all([
      this.access.settings(),
      this.access.member(ctx.userId),
    ]);
    if (!m) throw notFound('Person');
    const sections = sectionsFor(settings, m);
    const messaging = settings.messaging && sections.includes('messages');
    return {
      state: m.state,
      audience: m.audience,
      host: m.host,
      sections,
      messaging,
      attachments: messaging && settings.attachments,
      maxFileBytes: settings.maxFileBytes,
    };
  }

  async join(ctx: TenantContext): Promise<MyConnect> {
    return this.mine(ctx, 'join');
  }
  /** Out of the Network at once. Messages and connections are kept for a possible return. */
  async leave(ctx: TenantContext): Promise<MyConnect> {
    return this.mine(ctx, 'leave');
  }

  private async mine(ctx: TenantContext, what: 'join' | 'leave'): Promise<MyConnect> {
    const doc = await this.store.people.findOne({ userId: ctx.userId, mergedInto: null });
    if (!doc) throw notFound('Person');
    if (!['listed', 'waiting', 'left'].includes(doc.state))
      throw forbidden('Connect is not open for this account');
    const now = new Date();
    await this.change(doc._id, what === 'join' ? { joinedAt: now } : { leftAt: now }, 'self', what);
    return this.me(ctx);
  }
}
