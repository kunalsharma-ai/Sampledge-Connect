import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { MongoServerError, type Db } from 'mongodb';
import {
  BUILT_IN_PARTNER_APPS,
  CreatePartnerAppSchema,
  PARTNER_APP_LOGO_MAX_BYTES,
  UpdatePartnerAppSchema,
  appColors,
  partnerApp,
  setPartnerApps,
  type PartnerAppInfo,
  type PartnerAppView,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MONGO_DB } from '../database/database.module.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { partnerProducts } from './partner-links.js';

/** One app of the list. A built-in app has a row only once somebody restyled it. */
interface SampAppDoc {
  _id: string;
  name: string;
  color: string;
  sound: PartnerAppInfo['sound'];
  /** The uploaded picture as a data URL; null = the official logo or the initial. */
  logo: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const REFRESH_MS = 10_000;
const builtIn = (key: string) => BUILT_IN_PARTNER_APPS.find((a) => a.key === key);
const versionOf = (logo: string) =>
  createHash('sha256').update(logo).digest('base64url').slice(0, 16);
/** What the bytes are, whatever the data URL says. */
const pictureType = (b: Buffer) =>
  b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ? 'image/png'
    : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
      ? 'image/jpeg'
      : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'
        ? 'image/webp'
        : null;

/**
 * The list of Samp apps people can chat in (docs/app-chats.md → Adding an app). Operators add and style them in the
 * Console; the names and colours are also kept in memory (contracts partner-apps.ts) for notifications and live events,
 * read again every few seconds so every API node knows a new app long before its first person can sign in.
 */
@Injectable()
export class SampAppsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('SampApps');
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(MONGO_DB) private readonly raw: Db,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
  ) {}

  private get docs() {
    return this.raw.collection<SampAppDoc>('samp_apps');
  }

  async onModuleInit() {
    await this.refresh();
    this.timer = setInterval(() => void this.refresh(), REFRESH_MS);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async refresh() {
    try {
      setPartnerApps(await this.all());
    } catch (e) {
      this.log.warn(`app list refresh failed: ${(e as Error).message}`);
    }
  }

  private info(d: SampAppDoc): PartnerAppInfo {
    const own = builtIn(d._id);
    return {
      key: d._id,
      name: d.name,
      colors: own && partnerColor(own) === d.color ? own.colors : appColors(d.color),
      sound: d.sound,
      logo: d.logo ? `/v1/public/samp-apps/${d._id}/logo?v=${versionOf(d.logo)}` : null,
    };
  }

  /** Every app: the built-in ones first, then the others in the order they were added. */
  async all(): Promise<PartnerAppInfo[]> {
    const rows = await this.docs.find({}, { sort: { createdAt: 1 } }).toArray();
    const own = new Map(rows.map((d) => [d._id, this.info(d)]));
    return [
      ...BUILT_IN_PARTNER_APPS.map((a) => own.get(a.key) ?? a),
      ...rows.filter((d) => !builtIn(d._id)).map((d) => own.get(d._id)!),
    ];
  }

  async exists(key: string): Promise<boolean> {
    return !!builtIn(key) || !!(await this.docs.findOne({ _id: key }, { projection: { _id: 1 } }));
  }

  /** What one organization's people see: the built-in apps and the others their company uses. */
  async forTenant(tenantId: string): Promise<PartnerAppInfo[]> {
    const used = new Set(await partnerProducts(this.raw, tenantId));
    return (await this.all()).filter((a) => builtIn(a.key) || used.has(a.key));
  }

  async logo(key: string): Promise<{ type: string; bytes: Buffer; version: string }> {
    const d = await this.docs.findOne({ _id: key }, { projection: { logo: 1 } });
    if (!d?.logo) throw notFound('Logo');
    const bytes = Buffer.from(d.logo.slice(d.logo.indexOf(',') + 1), 'base64');
    return {
      type: pictureType(bytes) ?? 'application/octet-stream',
      bytes,
      version: versionOf(d.logo),
    };
  }

  // ─── Console ──────────────────────────────────────────────────────────────

  async list(ctx: TenantContext): Promise<PartnerAppView[]> {
    await this.operators.assert(ctx, 'integrations.manage');
    const keyed = new Set(await this.raw.collection('partners').distinct('product'));
    return (await this.all()).map((a) => ({
      ...a,
      builtIn: !!builtIn(a.key),
      removable: !builtIn(a.key) && !keyed.has(a.key),
    }));
  }

  private checkLogo(logo: string | null | undefined) {
    if (!logo) return;
    const bytes = Buffer.from(logo.slice(logo.indexOf(',') + 1), 'base64');
    if (bytes.length > PARTNER_APP_LOGO_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'The logo must be 256 KB or smaller');
    if (!pictureType(bytes))
      throw new AppError('VALIDATION_FAILED', 'The logo must be a PNG, JPEG or WebP picture');
  }

  async create(ctx: TenantContext, body: unknown, ip: string | null): Promise<PartnerAppView[]> {
    await this.operators.assert(ctx, 'integrations.manage');
    const req = parse(CreatePartnerAppSchema, body);
    this.checkLogo(req.logo);
    const taken = new AppError('CONFLICT', 'An app with this name or short id is already here.');
    if (builtIn(req.key)) throw taken;
    await this.assertFreeName(req.key, req.name, taken);
    const now = new Date();
    try {
      await this.docs.insertOne({
        _id: req.key,
        name: req.name,
        color: req.color,
        sound: req.sound,
        logo: req.logo,
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) throw taken;
      throw e;
    }
    await this.changed(ctx, 'platform.samp_app_added', req.key, req.name, ip);
    return this.list(ctx);
  }

  async update(
    ctx: TenantContext,
    key: string,
    body: unknown,
    ip: string | null,
  ): Promise<PartnerAppView[]> {
    await this.operators.assert(ctx, 'integrations.manage');
    const req = parse(UpdatePartnerAppSchema, body);
    this.checkLogo(req.logo);
    if (!(await this.exists(key))) throw notFound('App');
    if (req.name)
      await this.assertFreeName(
        key,
        req.name,
        new AppError('CONFLICT', 'Another app already has this name.'),
      );
    const now = new Date();
    const own = builtIn(key);
    const set = {
      ...(req.name ? { name: req.name } : {}),
      ...(req.color ? { color: req.color } : {}),
      ...(req.sound ? { sound: req.sound } : {}),
      ...(req.logo !== undefined ? { logo: req.logo } : {}),
    };
    const first = own
      ? { name: own.name, color: partnerColor(own), sound: own.sound, logo: null }
      : {};
    await this.docs.updateOne(
      { _id: key },
      {
        $set: { ...set, updatedAt: now },
        $setOnInsert: {
          createdAt: now,
          ...Object.fromEntries(Object.entries(first).filter(([k]) => !(k in set))),
        },
      },
      { upsert: !!own },
    );
    await this.changed(
      ctx,
      'platform.samp_app_updated',
      key,
      partnerApp(key).name,
      ip,
      Object.keys(set),
    );
    return this.list(ctx);
  }

  /** Only an app that never had a key: chats, people and links may hang on every other one. */
  async remove(ctx: TenantContext, key: string, ip: string | null): Promise<PartnerAppView[]> {
    await this.operators.assert(ctx, 'integrations.manage');
    if (builtIn(key)) throw new AppError('CONFLICT', 'This app comes with SampConnect.');
    if (await this.raw.collection('partners').findOne({ product: key }))
      throw new AppError(
        'CONFLICT',
        'This app already has a key, so people may have chats in it. Turn its key off instead.',
      );
    const gone = await this.docs.findOneAndDelete({ _id: key });
    if (!gone) throw notFound('App');
    await this.changed(ctx, 'platform.samp_app_removed', key, gone.name, ip);
    return this.list(ctx);
  }

  /** Two apps with one name could not be told apart in a chat. */
  private async assertFreeName(key: string, name: string, taken: AppError) {
    const same = (n: string) => n.toLowerCase().replace(/\s+/g, '');
    if (
      ['sampconnect', 'social'].includes(same(name)) ||
      (await this.all()).some((a) => a.key !== key && same(a.name) === same(name))
    )
      throw taken;
  }

  private async changed(
    ctx: TenantContext,
    action: string,
    key: string,
    label: string,
    ip: string | null,
    fields?: string[],
  ) {
    await this.refresh();
    this.realtime.toEveryone('samp-apps:changed');
    await this.platformAudit.record({
      ctx,
      action,
      target: { type: 'samp_app', id: key, label },
      ...(fields ? { metadata: { fields } } : {}),
      ip,
    });
  }
}

/** A built-in app's own colour, as the Console's colour field shows it. */
const partnerColor = (a: PartnerAppInfo) => a.colors[0];
