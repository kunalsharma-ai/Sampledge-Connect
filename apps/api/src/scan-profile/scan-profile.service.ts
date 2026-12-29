import { Inject, Injectable } from '@nestjs/common';
import { coverInfo } from '../directory/rich-profile.controller.js';
import { createHash, randomInt } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import {
  DEFAULT_CARD_SHOW,
  profilePrivacyOf,
  shortName,
  DEFAULT_QR_DESIGN,
  DEFAULT_SHARE_MESSAGE,
  INSIGHT_RANGES,
  QrDesignSchema,
  SCAN_CODE_ALPHABET,
  SCAN_CODE_LENGTH,
  SHARE_CHANNELS,
  SaveScannedSchema,
  ScanCodeSchema,
  ShareEventSchema,
  UpdateCardSettingsSchema,
  buildVCard,
  checkScannability,
  qrFileName,
  scanProfileUrl,
  socialLink,
  type CardInsightTotals,
  type CardInsights,
  type CardSettings,
  type CardUnavailable,
  type DeviceKind,
  type InsightRange,
  type MyCard,
  type ProfileAudience,
  type PublicCard,
  type ScannedCard,
  type ShareChannel,
  type SocialAccount,
  type VisitSource,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import type {
  NetworkProfileDoc,
  ScanCardDoc,
  ScanEventDoc,
  UserDoc,
} from '../database/documents.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { ScanInsightsBridge } from './scan-insights.js';

/** What we know about a visitor, without keeping who they are. */
export interface VisitMeta {
  ip: string | null;
  userAgent: string | null;
  /** Anonymous id the web page keeps in localStorage (X-Visitor-Id). */
  visitorId: string | null;
  /** DNT: 1 or Sec-GPC: 1. Only a bare count is kept. */
  doNotTrack: boolean;
  /** Country from a trusted proxy header, if the deployment adds one. */
  country: string | null;
  acceptLanguage: string | null;
}

const BOT =
  /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|slack|linkedin|twitter|discord|embedly|preview|curl|wget|headless|python-requests|okhttp|go-http/i;

export function deviceOf(ua: string | null): { device: DeviceKind | null; os: string | null } {
  if (!ua) return { device: null, os: null };
  const os = /iphone|ipad|ipod/i.test(ua)
    ? 'iOS'
    : /android/i.test(ua)
      ? 'Android'
      : /windows/i.test(ua)
        ? 'Windows'
        : /mac os x|macintosh/i.test(ua)
          ? 'macOS'
          : /cros/i.test(ua)
            ? 'ChromeOS'
            : /linux/i.test(ua)
              ? 'Linux'
              : null;
  const device: DeviceKind =
    /ipad|tablet/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))
      ? 'tablet'
      : /mobi|iphone|ipod/i.test(ua)
        ? 'mobile'
        : 'desktop';
  return { device, os };
}

/** "IN" from a proxy country header, else the region of the browser language ("en-IN"). */
export function regionOf(country: string | null, acceptLanguage: string | null): string | null {
  const c = country?.trim().toUpperCase();
  if (c && /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1') return c;
  const m = /^[a-z]{2,3}-([A-Z]{2})\b/i.exec(acceptLanguage?.split(',')[0]?.trim() ?? '');
  return m ? m[1]!.toUpperCase() : null;
}

const sha = (s: string) => createHash('sha256').update(s).digest('base64url').slice(0, 32);
const DAY = 86_400_000;

function randomCode(): string {
  let s = '';
  for (let i = 0; i < SCAN_CODE_LENGTH; i++)
    s += SCAN_CODE_ALPHABET[randomInt(SCAN_CODE_ALPHABET.length)];
  return s;
}

function rangeStart(range: InsightRange, now: Date): Date {
  if (range === '12m') return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return new Date(d.getTime() - (days - 1) * DAY);
}

export class CardUnavailableError extends AppError {
  constructor(readonly reason: CardUnavailable) {
    super(
      'NOT_FOUND',
      reason === 'inactive'
        ? 'This QR code is turned off'
        : reason === 'sign_in'
          ? 'Sign in to SampConnect to see this profile'
          : 'Profile not found',
      { reason },
    );
  }
}

/**
 * Scan Profile cards (docs/scan-profile.md). One card per person per space (an organization
 * workspace or SampConnect Network), with a code that never changes unless the owner asks for a
 * new link. The public card shows only what the owner switched on, and never a part their
 * profile privacy keeps to "Only me". Every change emits `scan-profile:changed` to the owner's
 * devices.
 */
@Injectable()
export class ScanProfileService {
  private lastInsightPing = new Map<string, number>();

  constructor(
    private readonly db: TenantDb,
    private readonly networkTenant: NetworkTenant,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly bridge: ScanInsightsBridge,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  get webBase(): string {
    return (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  }

  private changed(tenantId: string, userId: string, area: 'card' | 'scanned' | 'insights') {
    this.realtime.toUser(tenantId, userId, 'scan-profile:changed', { area });
  }

  // ─── Owner ──────────────────────────────────────────────────────────────────

  /** The person's card, made on first use. */
  async ensureCard(tenantId: string, userId: string): Promise<ScanCardDoc> {
    const t = this.db.for(tenantId);
    const existing = await t.scan_cards.findOne({ userId });
    if (existing) return existing;
    for (let attempt = 0; attempt < 5; attempt++) {
      const now = new Date();
      const doc = {
        userId,
        code: randomCode(),
        active: true,
        access: 'everyone' as const,
        show: DEFAULT_CARD_SHOW,
        insights: true,
        insightDetails: true,
        message: DEFAULT_SHARE_MESSAGE,
        design: DEFAULT_QR_DESIGN,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };
      try {
        await t.scan_cards.insertOne(doc as never);
        return (await t.scan_cards.findOne({ userId }))!;
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        // Either the code was taken (try another) or another device made the card first.
        const made = await t.scan_cards.findOne({ userId });
        if (made) return made;
      }
    }
    throw new AppError('INTERNAL', 'Could not make a profile code. Try again.');
  }

  private settingsOf(c: ScanCardDoc): CardSettings {
    const design = QrDesignSchema.safeParse(c.design);
    return {
      active: c.active,
      access: c.access,
      show: { ...DEFAULT_CARD_SHOW, ...c.show },
      insights: c.insights ?? true,
      insightDetails: c.insightDetails ?? true,
      message: c.message ?? DEFAULT_SHARE_MESSAGE,
      design: design.success ? design.data : DEFAULT_QR_DESIGN,
    };
  }

  async myCard(ctx: TenantContext): Promise<MyCard> {
    const card = await this.ensureCard(ctx.tenantId, ctx.userId);
    const owner = await this.owner(card);
    if (!owner) throw notFound('Person');
    return {
      code: card.code,
      url: scanProfileUrl(this.webBase, card.code),
      qrUrl: scanProfileUrl(this.webBase, card.code, true),
      settings: this.settingsOf(card),
      preview: await this.toPublic(card, owner),
      photoDataUrl: await this.photoDataUrl(owner.user, owner.net),
      revision: card.revision,
      createdAt: card.createdAt.toISOString(),
      updatedAt: card.updatedAt.toISOString(),
    };
  }

  async update(ctx: TenantContext, body: unknown): Promise<MyCard> {
    const req = parse(UpdateCardSettingsSchema, body);
    const card = await this.ensureCard(ctx.tenantId, ctx.userId);
    if (req.design && !checkScannability(req.design).ok)
      throw new AppError(
        'VALIDATION_FAILED',
        'That design would be hard to scan. Pick a darker code colour or a lighter background.',
        { issues: checkScannability(req.design).issues },
      );
    const $set: Record<string, unknown> = { updatedAt: new Date() };
    for (const k of [
      'active',
      'access',
      'insights',
      'insightDetails',
      'message',
      'design',
    ] as const)
      if (req[k] !== undefined) $set[k] = req[k];
    if (req.show) $set.show = { ...DEFAULT_CARD_SHOW, ...card.show, ...req.show };
    await this.db
      .for(ctx.tenantId)
      .scan_cards.updateOne({ userId: ctx.userId }, { $set, $inc: { revision: 1 } });
    if (req.active !== undefined && req.active !== card.active)
      void this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: req.active ? 'scan_profile.activated' : 'scan_profile.deactivated',
        target: { type: 'user', id: ctx.userId },
        metadata: {},
      });
    this.changed(ctx.tenantId, ctx.userId, 'card');
    return this.myCard(ctx);
  }

  /** A new link and QR code. The old ones stop working at once. */
  async newLink(ctx: TenantContext): Promise<MyCard> {
    const card = await this.ensureCard(ctx.tenantId, ctx.userId);
    const t = this.db.for(ctx.tenantId);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomCode();
      try {
        await t.scan_cards.updateOne(
          { userId: ctx.userId },
          { $set: { code, updatedAt: new Date() }, $inc: { revision: 1 } },
        );
        void this.audit.record({
          tenantId: ctx.tenantId,
          actorId: ctx.userId,
          action: 'scan_profile.link_changed',
          target: { type: 'user', id: ctx.userId },
          metadata: { from: card.code.slice(0, 3) + '…', to: code.slice(0, 3) + '…' },
        });
        this.changed(ctx.tenantId, ctx.userId, 'card');
        return this.myCard(ctx);
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      }
    }
    throw new AppError('INTERNAL', 'Could not make a new link. Try again.');
  }

  async recordShare(ctx: TenantContext, body: unknown): Promise<void> {
    const { channel } = parse(ShareEventSchema, body);
    const card = await this.ensureCard(ctx.tenantId, ctx.userId);
    if (!card.insights) return;
    await this.db.for(ctx.tenantId).scan_events.insertOne({
      ownerId: ctx.userId,
      code: card.code,
      kind: 'share',
      source: null,
      channel,
      visitor: null,
      device: null,
      os: null,
      region: null,
      at: new Date(),
    } as never);
    void this.bridge.share(ctx.tenantId, ctx.userId, channel);
    this.changed(ctx.tenantId, ctx.userId, 'insights');
  }

  // ─── Building the public card ──────────────────────────────────────────────

  private async owner(card: ScanCardDoc) {
    const t = this.db.for(card.tenantId);
    const isNet = await this.networkTenant.isNetwork(card.tenantId);
    const [user, net] = await Promise.all([
      t.users.findOne({ _id: card.userId }),
      isNet ? t.network_profiles.findOne({ userId: card.userId }) : Promise.resolve(null),
    ]);
    if (!user || user.status !== 'active') return null;
    if (isNet && (!net || net.suspendedAt)) return null;
    if (
      !isNet &&
      !(await t.memberships.findOne({ userId: card.userId }, { projection: { _id: 1 } }))
    )
      return null;
    // A work account's own SampConnect Network identity (Connect / Follow go there).
    let linked: NetworkProfileDoc | null = null;
    if (!isNet) {
      const nt = await this.networkTenant.scoped();
      linked = await nt.network_profiles.findOne({
        homeTenantId: card.tenantId,
        homeUserId: card.userId,
      });
      if (linked?.suspendedAt) linked = null;
    }
    const tenantName = isNet
      ? null
      : ((await this.db.tenants.findOne({ _id: card.tenantId }, { projection: { name: 1 } }))
          ?.name ?? null);
    return { user, net, linked, isNet, tenantName };
  }

  private async toPublic(
    card: ScanCardDoc,
    o: NonNullable<Awaited<ReturnType<ScanProfileService['owner']>>>,
  ): Promise<PublicCard> {
    const s = this.settingsOf(card);
    const privacy = profilePrivacyOf(o.user.profilePrivacy);
    // The card is opened by people without an account; SampConnect users only means signed in.
    const may = (a: ProfileAudience) => a === 'everyone';
    // Email and phone are off until the owner puts them on the card on purpose, so "Connections
    // only" on the profile doesn't stop that; anything stricter does.
    const mayGive = (a: ProfileAudience) => a === 'everyone' || a === 'connections';
    const { user, net, linked } = o;
    const avatarUrl = user.avatarKey
      ? `/v1/avatars/${user.tenantId}/${user.avatarKey}`
      : ((user as UserDoc & { linkedAvatarUrl?: string | null }).linkedAvatarUrl ??
        (net as (NetworkProfileDoc & { avatarUrl?: string | null }) | null)?.avatarUrl ??
        null);
    const headline = net ? net.headline || null : (user.headline ?? null);
    const bio = net ? net.bio || null : (user.bio ?? null);
    const phone = net ? net.phone : (user.phone ?? null);
    const email = net ? net.email : user.email;
    const org = net ? (net.privacy.showOrganization ? net.organizationName : null) : o.tenantName;
    const handle = net?.handle ?? linked?.handle ?? null;
    return {
      code: card.code,
      url: scanProfileUrl(this.webBase, card.code),
      kind: net ? net.kind : 'work',
      displayName:
        net && !may(net.privacy.fullName ?? 'everyone')
          ? shortName(net.displayName)
          : (net?.displayName ?? user.displayName),
      avatarUrl: s.show.photo && may(privacy.photo) ? avatarUrl : null,
      bannerUrl:
        s.show.cover && may(privacy.banner) && user.bannerKey
          ? `/v1/avatars/${user.tenantId}/${user.bannerKey}`
          : null,
      bannerFraming: s.show.cover && may(privacy.banner) ? coverInfo(user) : null,
      headline: s.show.headline && may(privacy.about) ? headline : null,
      title: s.show.headline && !net ? (user.title ?? null) : null,
      organizationName: s.show.organization ? org : null,
      bio: s.show.bio && may(privacy.about) ? bio : null,
      location: s.show.location && may(privacy.location) ? (user.location ?? null) : null,
      email: s.show.email && mayGive(privacy.contact) ? email : null,
      phone: s.show.phone && mayGive(privacy.phone) ? phone : null,
      socials:
        s.show.socials && may(privacy.socials)
          ? ((user.socials ?? []) as SocialAccount[]).filter(
              // A public card shows only handles meant for everyone.
              (a) => !a.audience || a.audience === 'everyone',
            )
          : [],
      mood: user.mood ?? null,
      handle: s.show.connectId ? handle : null,
      networkUserId: net ? net.userId : (linked?.userId ?? null),
      design: s.design,
    };
  }

  /** The owner's photo as a data URL, for the centre of the QR code. */
  private async photoDataUrl(user: UserDoc, net: NetworkProfileDoc | null): Promise<string | null> {
    // The code is meant to be shown around.
    if ((net?.discovery?.aud.photo ?? profilePrivacyOf(user.profilePrivacy).photo) !== 'everyone')
      return null;
    const url = user.avatarKey
      ? `/v1/avatars/${user.tenantId}/${user.avatarKey}`
      : ((user as UserDoc & { linkedAvatarUrl?: string | null }).linkedAvatarUrl ??
        (net as (NetworkProfileDoc & { avatarUrl?: string | null }) | null)?.avatarUrl ??
        null);
    const m = url ? /\/v1\/avatars\/([a-f0-9]{24})\/([a-f0-9]{32})/.exec(url) : null;
    if (!m) return null;
    const a = await this.db.for(m[1]!).user_avatars.findOne({ _id: m[2]! });
    if (!a) return null;
    const data = Buffer.isBuffer(a.data)
      ? a.data
      : Buffer.from((a.data as unknown as { buffer: ArrayBuffer }).buffer);
    return `data:${a.mimeType};base64,${data.toString('base64')}`;
  }

  private async findByCode(code: string): Promise<ScanCardDoc> {
    if (!ScanCodeSchema.safeParse(code).success) throw new CardUnavailableError('not_found');
    const card = await this.db.scanCardsByCode.findOne({ code });
    if (!card) throw new CardUnavailableError('not_found');
    return card;
  }

  /** Anyone with the link (no session). */
  async publicCard(code: string, source: VisitSource | null, meta: VisitMeta): Promise<PublicCard> {
    const card = await this.findByCode(code);
    if (!card.active) throw new CardUnavailableError('inactive');
    if (card.access === 'signed_in') throw new CardUnavailableError('sign_in');
    const owner = await this.owner(card);
    if (!owner) throw new CardUnavailableError('not_found');
    if (source) await this.recordVisit(card, source, meta, null);
    return this.toPublic(card, owner);
  }

  /** A signed-in person opening a card in the app (scanner or link). */
  async viewCard(ctx: TenantContext, code: string): Promise<PublicCard> {
    const card = await this.findByCode(code);
    const isSelf = card.tenantId === ctx.tenantId && card.userId === ctx.userId;
    if (!card.active && !isSelf) throw new CardUnavailableError('inactive');
    const owner = await this.owner(card);
    if (!owner) throw new CardUnavailableError('not_found');
    const sameTenant = card.tenantId === ctx.tenantId;
    if (sameTenant && !isSelf) {
      const vis = owner.user.profileVisibility;
      if (vis?.hiddenFromUserIds?.includes(ctx.userId)) throw new CardUnavailableError('hidden');
    }
    // Blocks in SampConnect Network hide the card both ways.
    const viewerNet = await this.viewerNetworkId(ctx);
    const ownerNet = owner.net?.userId ?? owner.linked?.userId ?? null;
    let connected = false;
    if (viewerNet && ownerNet && viewerNet !== ownerNet) {
      const nt = await this.networkTenant.scoped();
      const [block, conn] = await Promise.all([
        nt.network_blocks.findOne({
          $or: [
            { userId: ownerNet, blockedUserId: viewerNet },
            { userId: viewerNet, blockedUserId: ownerNet },
          ],
        }),
        nt.network_connections.findOne({ userId: viewerNet, otherUserId: ownerNet }),
      ]);
      if (block) throw new CardUnavailableError('hidden');
      connected = !!conn;
    }
    const pub = await this.toPublic(card, owner);
    let saved = false;
    if (!isSelf) {
      await this.recordVisit(
        card,
        'app',
        {
          ip: null,
          userAgent: null,
          visitorId: null,
          doNotTrack: false,
          country: null,
          acceptLanguage: null,
        },
        `${ctx.tenantId}:${ctx.userId}`,
      );
      saved = await this.remember(ctx, pub);
    }
    let sameWorkspaceUserId: string | null = null;
    if (sameTenant && !isSelf && !owner.isNet) {
      const m = await this.db
        .for(ctx.tenantId)
        .memberships.findOne({ userId: ctx.userId }, { projection: { role: 1 } });
      if (m) sameWorkspaceUserId = card.userId;
    }
    return { ...pub, viewer: { isSelf, sameWorkspaceUserId, connected, saved } };
  }

  /** The viewer's SampConnect Network id: themselves in the Network, or their linked identity. */
  private async viewerNetworkId(ctx: TenantContext): Promise<string | null> {
    if (await this.networkTenant.isNetwork(ctx.tenantId)) return ctx.userId;
    const nt = await this.networkTenant.scoped();
    const p = await nt.network_profiles.findOne(
      { homeTenantId: ctx.tenantId, homeUserId: ctx.userId },
      { projection: { userId: 1 } },
    );
    return p?.userId ?? null;
  }

  // ─── Visits and insights ───────────────────────────────────────────────────

  private async recordVisit(
    card: ScanCardDoc,
    source: VisitSource,
    meta: VisitMeta,
    appViewer: string | null,
  ) {
    if (!card.insights) return;
    if (!appViewer && meta.userAgent && BOT.test(meta.userAgent)) return;
    const details = card.insightDetails && !meta.doNotTrack;
    const day = new Date().toISOString().slice(0, 10);
    const visitor = appViewer
      ? sha(`${card.code}:u:${appViewer}`)
      : meta.doNotTrack
        ? null
        : meta.visitorId && /^[A-Za-z0-9-]{8,64}$/.test(meta.visitorId)
          ? sha(`${card.code}:v:${meta.visitorId}`)
          : sha(`${card.code}:a:${day}:${meta.ip ?? ''}:${meta.userAgent ?? ''}`);
    const { device, os } = details ? deviceOf(meta.userAgent) : { device: null, os: null };
    await this.db.for(card.tenantId).scan_events.insertOne({
      ownerId: card.userId,
      code: card.code,
      kind: 'visit',
      source,
      channel: null,
      visitor,
      device: appViewer ? null : device,
      os: appViewer ? null : os,
      region: details && !appViewer ? regionOf(meta.country, meta.acceptLanguage) : null,
      at: new Date(),
    } as never);
    void this.bridge.visit(card.tenantId, card.userId, source, visitor);
    this.pingInsights(card.tenantId, card.userId);
  }

  private pingInsights(tenantId: string, userId: string) {
    const k = `${tenantId}:${userId}`;
    const now = Date.now();
    if (now - (this.lastInsightPing.get(k) ?? 0) < 3000) return;
    this.lastInsightPing.set(k, now);
    if (this.lastInsightPing.size > 5000) this.lastInsightPing.clear();
    this.changed(tenantId, userId, 'insights');
  }

  async vcard(code: string, meta: VisitMeta): Promise<{ body: string; fileName: string }> {
    const card = await this.findByCode(code);
    if (!card.active) throw new CardUnavailableError('inactive');
    if (card.access === 'signed_in') throw new CardUnavailableError('sign_in');
    return this.vcardFor(card, meta);
  }

  async vcardSignedIn(ctx: TenantContext, code: string) {
    await this.viewCard(ctx, code);
    const card = await this.findByCode(code);
    return this.vcardFor(card, {
      ip: null,
      userAgent: null,
      visitorId: null,
      doNotTrack: true,
      country: null,
      acceptLanguage: null,
    });
  }

  private async vcardFor(card: ScanCardDoc, meta: VisitMeta) {
    const owner = await this.owner(card);
    if (!owner) throw new CardUnavailableError('not_found');
    const pub = await this.toPublic(card, owner);
    let photo: { base64: string; type: 'JPEG' | 'PNG' } | null = null;
    if (pub.avatarUrl) {
      const data = await this.photoDataUrl(owner.user, owner.net);
      const m = data ? /^data:image\/(png|jpeg);base64,(.+)$/.exec(data) : null;
      if (m) photo = { type: m[1] === 'png' ? 'PNG' : 'JPEG', base64: m[2]! };
    }
    if (card.insights && !(meta.userAgent && BOT.test(meta.userAgent))) {
      await this.db.for(card.tenantId).scan_events.insertOne({
        ownerId: card.userId,
        code: card.code,
        kind: 'contact',
        source: null,
        channel: null,
        visitor: null,
        device: null,
        os: null,
        region: null,
        at: new Date(),
      } as never);
      void this.bridge.contactSaved(card.tenantId, card.userId);
      this.pingInsights(card.tenantId, card.userId);
    }
    return {
      body: buildVCard(pub, photo, (s) => socialLink(s.network, s.value)),
      fileName: qrFileName(pub.displayName, 'vcf'),
    };
  }

  async insights(ctx: TenantContext, rangeRaw: unknown): Promise<CardInsights> {
    const range = (INSIGHT_RANGES as readonly string[]).includes(String(rangeRaw))
      ? (rangeRaw as InsightRange)
      : '30d';
    const card = await this.ensureCard(ctx.tenantId, ctx.userId);
    const now = new Date();
    const start = rangeStart(range, now);
    const prevStart = new Date(start.getTime() - (now.getTime() - start.getTime()));
    const t = this.db.for(ctx.tenantId);
    const yearStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
    const from = new Date(Math.min(prevStart.getTime(), yearStart.getTime()));
    const events = (await t.scan_events
      .find({ ownerId: ctx.userId, at: { $gte: from } }, { maxTimeMS: 5000 })
      .sort({ at: -1 })
      .limit(100_000)
      .toArray()) as ScanEventDoc[];

    const inRange = events.filter((e) => e.at >= start);
    const prev = events.filter((e) => e.at >= prevStart && e.at < start);
    const totals = (list: ScanEventDoc[]): CardInsightTotals => {
      const visits = list.filter((e) => e.kind === 'visit');
      return {
        scans: visits.filter((e) => e.source === 'qr' || e.source === 'app').length,
        linkVisits: visits.filter((e) => e.source === 'link').length,
        visits: visits.length,
        uniqueVisitors: new Set(visits.map((e) => e.visitor).filter(Boolean)).size,
        shares: list.filter((e) => e.kind === 'share').length,
        contactsSaved: list.filter((e) => e.kind === 'contact').length,
      };
    };
    const count = <K extends string>(keys: (K | null)[]) => {
      const m = new Map<K, number>();
      for (const k of keys) if (k) m.set(k, (m.get(k) ?? 0) + 1);
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };
    const visits = inRange.filter((e) => e.kind === 'visit');

    // Series: per day, or per month for 12m.
    const series: CardInsights['series'] = [];
    const key = (d: Date) =>
      range === '12m' ? d.toISOString().slice(0, 7) : d.toISOString().slice(0, 10);
    const buckets = new Map<string, { scans: number; link: number }>();
    if (range === '12m')
      for (let i = 0; i < 12; i++) {
        const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
        buckets.set(key(d), { scans: 0, link: 0 });
      }
    else
      for (let d = start.getTime(); d <= now.getTime(); d += DAY)
        buckets.set(key(new Date(d)), { scans: 0, link: 0 });
    for (const e of visits) {
      const b = buckets.get(key(e.at));
      if (!b) continue;
      if (e.source === 'link') b.link++;
      else b.scans++;
    }
    for (const [date, v] of buckets) series.push({ date, ...v });

    const months = new Map<string, number>();
    for (let i = 0; i < 12; i++)
      months.set(
        new Date(Date.UTC(yearStart.getUTCFullYear(), yearStart.getUTCMonth() + i, 1))
          .toISOString()
          .slice(0, 7),
        0,
      );
    for (const e of events)
      if (e.kind === 'visit') {
        const k = e.at.toISOString().slice(0, 7);
        if (months.has(k)) months.set(k, months.get(k)! + 1);
      }

    const shareCounts = count(inRange.filter((e) => e.kind === 'share').map((e) => e.channel));
    return {
      range,
      tracking: { insights: card.insights ?? true, details: card.insightDetails ?? true },
      totals: totals(inRange),
      previous: totals(prev),
      series,
      months: [...months.entries()].map(([month, v]) => ({ month, visits: v })),
      shares: shareCounts
        .filter(([c]) => (SHARE_CHANNELS as readonly string[]).includes(c))
        .map(([channel, c]) => ({ channel: channel as ShareChannel, count: c })),
      devices: count(visits.map((e) => e.device)).map(([device, c]) => ({ device, count: c })),
      os: count(visits.map((e) => e.os)).map(([os, c]) => ({ os, count: c })),
      regions: count(visits.map((e) => e.region))
        .slice(0, 12)
        .map(([region, c]) => ({ region, count: c })),
      recent: inRange.slice(0, 50).map((e) => ({
        at: e.at.toISOString(),
        kind: e.kind,
        source: e.source,
        channel: e.channel,
        device: e.device,
        os: e.os,
        region: e.region,
      })),
    };
  }

  /** Forget all insights (the owner's choice). */
  async clearInsights(ctx: TenantContext): Promise<void> {
    await this.db.for(ctx.tenantId).scan_events.deleteMany({ ownerId: ctx.userId });
    this.changed(ctx.tenantId, ctx.userId, 'insights');
  }

  // ─── Cards you scanned ─────────────────────────────────────────────────────

  /** Keep (or refresh) a scanned card in the viewer's history. Returns whether it's saved. */
  private async remember(ctx: TenantContext, pub: PublicCard): Promise<boolean> {
    const t = this.db.for(ctx.tenantId);
    const r = await t.scan_saved.findOneAndUpdate(
      { userId: ctx.userId, code: pub.code },
      {
        $set: {
          displayName: pub.displayName,
          headline: pub.headline ?? pub.title,
          organizationName: pub.organizationName,
          avatarUrl: pub.avatarUrl,
          scannedAt: new Date(),
        },
        $setOnInsert: { saved: false },
        $inc: { count: 1 },
      },
      { upsert: true, returnDocument: 'after' },
    );
    this.changed(ctx.tenantId, ctx.userId, 'scanned');
    return !!r?.saved;
  }

  async scanned(ctx: TenantContext): Promise<{ items: ScannedCard[] }> {
    const rows = await this.db
      .for(ctx.tenantId)
      .scan_saved.find({ userId: ctx.userId })
      .sort({ saved: -1, scannedAt: -1 })
      .limit(500)
      .toArray();
    return {
      items: rows.map((r) => ({
        code: r.code,
        displayName: r.displayName,
        headline: r.headline,
        organizationName: r.organizationName,
        avatarUrl: r.avatarUrl,
        saved: r.saved,
        scannedAt: r.scannedAt.toISOString(),
        count: r.count ?? 1,
      })),
    };
  }

  async setSaved(
    ctx: TenantContext,
    code: string,
    body: unknown,
  ): Promise<{ items: ScannedCard[] }> {
    const { saved } = parse(SaveScannedSchema, body);
    if (!ScanCodeSchema.safeParse(code).success) throw notFound('Card');
    const r = await this.db
      .for(ctx.tenantId)
      .scan_saved.updateOne({ userId: ctx.userId, code }, { $set: { saved } });
    if (!r.matchedCount) throw notFound('Card');
    this.changed(ctx.tenantId, ctx.userId, 'scanned');
    return this.scanned(ctx);
  }

  async forget(ctx: TenantContext, code: string): Promise<void> {
    await this.db.for(ctx.tenantId).scan_saved.deleteMany({ userId: ctx.userId, code });
    this.changed(ctx.tenantId, ctx.userId, 'scanned');
  }
}
