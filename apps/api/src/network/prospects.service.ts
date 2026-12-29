import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  CONSOLE_TENANT_SLUG,
  CreateProspectSchema,
  InviteProspectSchema,
  UpdateProspectSchema,
  inviteMessages,
  type Prospect,
  type ProspectInvite,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkProspectDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { NetworkSettingsService } from './network-settings.service.js';
import { NetworkService, toPerson } from './network.service.js';
import { NetworkTenant } from './network-tenant.js';
import { runJob } from '../health/jobs.js';

const SWEEP_MS = 60_000;
const LISTING_EVERY = 60; // sweeps: members are listed about once an hour

/**
 * The private To invite list (docs/discovery.md): people you met and want on SampConnect, with
 * a LinkedIn link you typed, status (to invite, invited, joined, connected) and reminders.
 * Only the owner ever sees it. Also runs the hourly "list members" sweep for organizations that
 * list their members in SampConnect Network.
 */
@Injectable()
export class ProspectsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('ProspectsService');
  private timer: NodeJS.Timeout | null = null;
  private ticks = 0;

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkService,
    private readonly networkTenant: NetworkTenant,
    private readonly notifications: NotificationsService,
    private readonly console: NetworkSettingsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    this.timer = setInterval(() => void runJob('network.sweep', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private async toProspect(d: NetworkProspectDoc, meId: string): Promise<Prospect> {
    return (await this.toProspects([d], meId))[0]!;
  }

  private async toProspects(rows: NetworkProspectDoc[], meId: string): Promise<Prospect[]> {
    const net = await this.network.net();
    const hidden = await this.network.hiddenFor(meId);
    // Joined: through your invite, or someone with the email you saved who lets people find them
    // by email.
    const emails = rows.filter((r) => !r.joinedUserId && r.email).map((r) => r.email!);
    const [byId, byEmail] = await Promise.all([
      net.network_profiles
        .find({ userId: { $in: rows.map((r) => r.joinedUserId).filter((x): x is string => !!x) } })
        .toArray(),
      emails.length
        ? net.network_profiles
            .find({ email: { $in: emails }, 'privacy.findableByEmail': true })
            .toArray()
        : Promise.resolve([]),
    ]);
    const ids = [...byId, ...byEmail].map((p) => p.userId);
    const conns = new Set(
      (
        await net.network_connections
          .find({ userId: meId, otherUserId: { $in: ids } }, { projection: { otherUserId: 1 } })
          .toArray()
      ).map((c) => c.otherUserId),
    );
    return rows.map((d) => {
      const p =
        (d.joinedUserId && byId.find((x) => x.userId === d.joinedUserId)) ||
        (d.email && byEmail.find((x) => x.email === d.email)) ||
        null;
      const person = p && !hidden.has(p.userId) && !p.suspendedAt ? p : null;
      return {
        prospectId: d._id,
        name: d.name,
        linkedinUrl: d.linkedinUrl,
        email: d.email,
        phone: d.phone,
        company: d.company,
        title: d.title,
        note: d.note,
        status: person ? (conns.has(person.userId) ? 'connected' : 'joined') : d.status,
        remindAt: d.remindAt?.toISOString() ?? null,
        invitedAt: d.invitedAt?.toISOString() ?? null,
        person: person ? toPerson(person) : null,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
      };
    });
  }

  async list(ctx: TenantContext): Promise<Prospect[]> {
    const net = await this.network.assertNetwork(ctx);
    const rows = await net.network_prospects
      .find({ ownerId: ctx.userId }, { sort: { updatedAt: -1 }, limit: 1000 })
      .toArray();
    return this.toProspects(rows, ctx.userId);
  }

  private async mine(ctx: TenantContext, id: string): Promise<NetworkProspectDoc> {
    const net = await this.network.assertNetwork(ctx);
    if (!/^[a-f0-9]{24}$/.test(id)) throw notFound('Person');
    const d = await net.network_prospects.findOne({ _id: id, ownerId: ctx.userId });
    if (!d) throw notFound('Person');
    return d;
  }

  async create(ctx: TenantContext, input: unknown): Promise<Prospect> {
    const net = await this.network.assertNetwork(ctx);
    const req = parse(CreateProspectSchema, input);
    const existing = await net.network_prospects.findOne({
      ownerId: ctx.userId,
      clientActionId: req.clientActionId,
    });
    if (existing) return this.toProspect(existing, ctx.userId);
    if ((await net.network_prospects.countDocuments({ ownerId: ctx.userId })) >= 1000)
      throw new AppError('VALIDATION_FAILED', 'Your To invite list is full (1,000 people)');
    const now = new Date();
    let d: NetworkProspectDoc;
    try {
      d = await net.network_prospects.insertOne({
        ownerId: ctx.userId,
        clientActionId: req.clientActionId,
        name: req.name,
        linkedinUrl: req.linkedinUrl ?? null,
        email: req.email ?? null,
        phone: req.phone ?? null,
        company: req.company ?? null,
        title: req.title ?? null,
        note: req.note ?? null,
        status: 'to_invite',
        remindAt: req.remindAt ? new Date(req.remindAt) : null,
        remindedAt: null,
        invitedAt: null,
        joinedUserId: null,
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const raced = await net.network_prospects.findOne({
          ownerId: ctx.userId,
          clientActionId: req.clientActionId,
        });
        if (raced) return this.toProspect(raced, ctx.userId);
      }
      throw e;
    }
    await this.network.changed([ctx.userId], { scope: 'prospects' });
    return this.toProspect(d, ctx.userId);
  }

  async update(ctx: TenantContext, id: string, input: unknown): Promise<Prospect> {
    const d = await this.mine(ctx, id);
    const req = parse(UpdateProspectSchema, input);
    const $set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of ['name', 'linkedinUrl', 'email', 'phone', 'company', 'title', 'note'] as const)
      if (req[k] !== undefined) $set[k] = req[k];
    if (req.remindAt !== undefined) {
      $set.remindAt = req.remindAt ? new Date(req.remindAt) : null;
      $set.remindedAt = null;
    }
    if (req.status) {
      $set.status = req.status;
      $set.invitedAt = req.status === 'invited' ? (d.invitedAt ?? new Date()) : null;
    }
    const net = await this.network.net();
    await net.network_prospects.updateOne({ _id: d._id }, { $set });
    await this.network.changed([ctx.userId], { scope: 'prospects' });
    return this.toProspect((await net.network_prospects.findOne({ _id: d._id }))!, ctx.userId);
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const net = await this.network.assertNetwork(ctx);
    if (!/^[a-f0-9]{24}$/.test(id)) return;
    const r = await net.network_prospects.deleteMany({ _id: id, ownerId: ctx.userId });
    if (r.deletedCount) await this.network.changed([ctx.userId], { scope: 'prospects' });
  }

  /**
   * An invite made for this person. Email and text go through the server's SMTP or SMS provider
   * when set up; LinkedIn, WhatsApp and link return the link and a ready message to send yourself.
   */
  async invite(ctx: TenantContext, id: string, input: unknown): Promise<ProspectInvite> {
    const d = await this.mine(ctx, id);
    const req = parse(InviteProspectSchema, input);
    if (req.channel === 'email' && !d.email)
      throw new AppError('VALIDATION_FAILED', 'Add their email first');
    if (req.channel === 'sms' && !d.phone)
      throw new AppError('VALIDATION_FAILED', 'Add their mobile number first');
    const channel = req.channel === 'email' || req.channel === 'sms' ? req.channel : 'link';
    const inv = await this.network.createInvite(
      ctx,
      {
        clientActionId: req.clientActionId,
        channel,
        name: d.name,
        ...(channel === 'email' ? { email: d.email } : {}),
        ...(channel === 'sms' ? { phone: d.phone } : {}),
      },
      { prospectId: d._id },
    );
    const now = new Date();
    const net = await this.network.net();
    await net.network_prospects.updateOne(
      { _id: d._id },
      { $set: { status: 'invited', invitedAt: d.invitedAt ?? now, updatedAt: now } },
    );
    await this.network.changed([ctx.userId], { scope: 'prospects' });
    const me = await this.network.requireProfile(ctx.userId);
    return {
      prospect: await this.toProspect(
        (await net.network_prospects.findOne({ _id: d._id }))!,
        ctx.userId,
      ),
      url: inv.url,
      messages: inviteMessages(me.displayName, inv.url, d.name),
      delivery: inv.delivery,
    };
  }

  // ─── reminders and member listing ────────────────────────────────────────────

  /** Due To invite reminders become notifications; once an hour, list members of organizations. */
  async sweep(now = new Date()): Promise<{ reminded: number; listed: number }> {
    const key = 'prospects:sweep';
    if ((await this.redis.set(key, '1', 'PX', SWEEP_MS - 5_000, 'NX')) !== 'OK')
      return { reminded: 0, listed: 0 };
    const reminded = await this.remind(now);
    let listed = 0;
    if (this.ticks++ % LISTING_EVERY === 0) listed = await this.listAllMembers();
    return { reminded, listed };
  }

  async remind(now = new Date()): Promise<number> {
    const net = await this.network.net();
    const due = await net.network_prospects
      // $type matches the partial index on remindAt, so only due rows are read.
      .find(
        { remindAt: { $type: 'date', $lte: now }, remindedAt: null, joinedUserId: null },
        { limit: 500 },
      )
      .toArray();
    const netId = await this.networkTenant.id();
    let n = 0;
    for (const d of due) {
      const claimed = await net.network_prospects.updateOne(
        { _id: d._id, remindedAt: null },
        { $set: { remindedAt: now } },
      );
      if (!claimed.modifiedCount) continue;
      const me = await this.network.profileOf(d.ownerId);
      if (!me) continue;
      const what = d.status === 'invited' ? 'Follow up with' : 'Invite';
      await this.notifications
        .notifyNetwork(
          netId,
          d.ownerId,
          'prospect_reminder',
          { userId: d.ownerId, displayName: d.name, avatarUrl: null },
          d._id,
          `${what} ${d.name} to SampConnect`,
          `Reminder: ${what.toLowerCase()} ${d.name} to SampConnect`,
          { self: true },
        )
        .catch(() => undefined);
      await this.network.changed([d.ownerId], { scope: 'prospects' });
      n += 1;
    }
    return n;
  }

  /** Every organization that lists its members (Administration → SampConnect Network). */
  async listAllMembers(): Promise<number> {
    const { listEveryone } = await this.console.current();
    const rows = listEveryone
      ? (
          await this.db.tenants
            .find(
              {
                _id: { $ne: await this.networkTenant.id() },
                // SampConnect's own team is never part of the Network.
                slug: { $ne: CONSOLE_TENANT_SLUG },
                status: 'active',
              } as never,
              { projection: { _id: 1 } },
            )
            .toArray()
        ).map((t) => ({ tenantId: t._id }))
      : await this.db.raw
          .collection<{ tenantId: string }>('tenant_settings')
          .find({ 'networkPolicy.listMembers': true } as never, { projection: { tenantId: 1 } })
          .toArray();
    let n = 0;
    for (const r of rows) {
      try {
        n += await this.network.listMembers(r.tenantId);
      } catch (e) {
        this.log.warn(`listing members of ${r.tenantId}: ${String(e)}`);
      }
    }
    return n;
  }
}
