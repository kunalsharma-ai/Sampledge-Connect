import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CREATIVE_ITEMS_MAX,
  CreativeItemInputSchema,
  CreativeUploadRequestSchema,
  brandText,
  creativeMedia,
  type CardBrand,
  type CreativeBrandState,
  type SentCard,
  HtmlCardSchema,
  creativeOf,
  itemMessage,
  type HtmlCard,
  type CreativeItem,
  type CreativeMessage,
} from '@sampledge/contracts';
import { cleanHtml } from '@sampledge/contracts/html-studio';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import type { AttachmentDoc, CreativeItemDoc } from '../database/documents.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { BrandingService } from '../branding/branding.service.js';
import { GreetingsService } from '../greetings/greetings.controller.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { sniff } from '../directory/profile.controller.js';

const scope = (userId: string) => `creative:${userId}`;
/** Pictures of the library everyone gets. */
const LIBRARY_SCOPE = 'creative:library';
const ID = /^[a-f0-9]{24}$/;

/** What you make in the Creative Studio and keep (docs/creative-studio.md). */
@Injectable()
export class CreativeService {
  private readonly log = new Logger('Creative');
  private readonly secret: string;

  constructor(
    private readonly db: TenantDb,
    @Inject(APP_CONFIG) cfg: AppConfig,
    private readonly attachments: AttachmentsService,
    private readonly entitlements: EntitlementsService,
    private readonly realtime: RealtimePublisher,
    private readonly greetings: GreetingsService,
    private readonly network: NetworkTenant,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {
    // Stable across restarts and replicas: these links live on in chat history.
    this.secret = cfg.FILES_URL_SECRET ?? cfg.SETTINGS_ENCRYPTION_KEY ?? 'sampconnect-creative';
  }

  // ─── pictures ───────────────────────────────────────────────────────────────────────────

  private sig(target: string) {
    return createHmac('sha256', this.secret)
      .update(`creative.${target}`)
      .digest('base64url')
      .slice(0, 32);
  }
  private path(tenantId: string, id: string) {
    const target = `${tenantId}.${id}`;
    return `/v1/creative/media/${this.sig(target)}/${target}`;
  }
  private openPath(sig: string, target: string): { tenantId: string; id: string } | null {
    const expected = Buffer.from(this.sig(target));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const [tenantId, id] = target.split('.');
    return tenantId && id && ID.test(tenantId) && ID.test(id) ? { tenantId, id } : null;
  }
  private target(path: string) {
    const [sig, target] = path.split('/').slice(-2) as [string, string];
    return this.openPath(sig, target);
  }

  /**
   * Whose picture it is now: when two organizations became one (partner/org-merge.ts) the file moved,
   * and the address in old chats still names the organization it was made in.
   */
  private async holder(t: { tenantId: string; id: string }): Promise<string> {
    const file = await this.db.raw
      .collection<AttachmentDoc>('attachments')
      .findOne({ _id: t.id }, { projection: { tenantId: 1 } });
    return file?.tenantId ?? t.tenantId;
  }

  async upload(ctx: TenantContext, body: unknown) {
    await this.entitlements.check(ctx, 'messaging.creative');
    return this.attachments.createScopedUpload(
      ctx,
      scope(ctx.userId),
      parse(CreativeUploadRequestSchema, body),
    );
  }

  /** Finishes an upload: only a real PNG, JPEG, WebP or GIF gets a link. */
  async uploaded(ctx: TenantContext, uploadId: string): Promise<{ url: string }> {
    const files = this.db.for(ctx.tenantId).attachments;
    const mine = { _id: uploadId, uploaderId: ctx.userId, conversationId: scope(ctx.userId) };
    const pending = await files.findOne(mine);
    if (!pending) throw notFound('Upload');
    if (pending.status !== 'ready') await this.attachments.complete(ctx, uploadId);
    const file = await files.findOne(mine);
    if (!file?.storageKey) throw new AppError('CONFLICT', 'Upload the file first');
    const head = await this.head(file.storageKey);
    const gif = /^GIF8[79]a/.test(head.toString('latin1'));
    if ((gif ? 'image/gif' : sniff(head)) !== file.mimeType) {
      await this.attachments.erase(ctx.tenantId, file, ctx.userId);
      throw new AppError('VALIDATION_FAILED', 'That file isn’t a real picture', {
        reason: 'not-picture',
      });
    }
    return { url: this.path(ctx.tenantId, uploadId) };
  }

  private head(key: string): Promise<Buffer> {
    return new Promise((resolve) => {
      const parts: Buffer[] = [];
      this.storage
        .get(key, { start: 0, end: 31 })
        .on('data', (c: Buffer) => parts.push(c))
        .on('end', () => resolve(Buffer.concat(parts)))
        .on('error', () => resolve(Buffer.alloc(0)));
    });
  }

  /** The bytes behind a studio link. The signature is the permission. */
  async media(sig: string, target: string) {
    const t = this.openPath(sig, target);
    const file = t && (await this.db.for(await this.holder(t)).attachments.findOne({ _id: t.id }));
    if (!file || !file.conversationId.startsWith('creative:') || file.status !== 'ready')
      throw notFound('Picture');
    const key = file.storageKey;
    if (!key || (this.storage.exists && !(await this.storage.exists(key))))
      throw notFound('Picture');
    return { mimeType: file.mimeType, size: file.sizeBytes, open: () => this.storage.get(key) };
  }

  // ─── sending ────────────────────────────────────────────────────────────────────────────

  /**
   * HTML from outside is never trusted, also not when an app says it cleaned it: it is parsed and
   * written out again from the short list of safe tags, attributes and styles.
   */
  private safe(card: HtmlCard): HtmlCard {
    return parse(HtmlCardSchema, { ...card, html: cleanHtml(card.html).html });
  }

  /** Plan checks, and that every picture in it is one the studio stored. Returns what to store. */
  async prepareSend(ctx: TenantContext, asked: CreativeMessage): Promise<CreativeMessage> {
    let c = asked.kind === 'html' ? { ...asked, card: this.safe(asked.card) } : asked;
    if ((c.kind === 'card' || c.kind === 'html') && c.card.brand)
      c = { ...c, card: { ...c.card, brand: await this.signed(ctx, c.card.brand) } } as typeof c;
    await this.entitlements.check(ctx, 'messaging.creative');
    if (c.kind === 'sticker') await this.entitlements.check(ctx, 'messaging.stickers');
    if (c.kind === 'card' || c.kind === 'html')
      await this.entitlements.check(ctx, 'messaging.greetings');
    for (const path of creativeMedia(c)) await this.assertPicture(path);
    return c;
  }

  /** For the library everyone gets: clean HTML, and copies of the pictures that nobody can take away. */
  async forLibrary<T extends CreativeMessage>(ctx: TenantContext, asked: T): Promise<T> {
    let json = JSON.stringify(
      asked.kind === 'html' ? { ...asked, card: this.safe(asked.card) } : asked,
    );
    for (const path of creativeMedia(JSON.parse(json) as T)) {
      const t = this.target(path);
      const file =
        t &&
        (await this.db
          .for(await this.holder(t))
          .attachments.findOne({ _id: t.id, status: 'ready', deletedAt: null }));
      if (!file?.storageKey)
        throw new AppError('VALIDATION_FAILED', 'A picture in it isn’t there any more');
      if (file.conversationId === LIBRARY_SCOPE) continue;
      const copy = await this.attachments.ingest(
        ctx.tenantId,
        {
          conversationId: LIBRARY_SCOPE,
          uploaderId: ctx.userId,
          fileName: file.fileName,
          mimeType: file.mimeType,
          recording: null,
          durationMs: null,
          callId: null,
        },
        this.storage.get(file.storageKey),
      );
      json = json.replaceAll(path, this.path(ctx.tenantId, copy._id));
    }
    return JSON.parse(json) as T;
  }

  /** One of the studio's own uploads, kept from now on. */
  async assertPicture(path: string | undefined): Promise<void> {
    if (path) {
      const t = this.target(path);
      const file =
        t &&
        (await this.db.for(await this.holder(t)).attachments.findOneAndUpdate(
          { _id: t.id, status: 'ready', deletedAt: null },
          // Once it is in a chat, deleting it from "My stickers" must not empty that chat.
          { $set: { creativeSent: true } },
        ));
      if (!file)
        throw new AppError('VALIDATION_FAILED', 'That picture isn’t in the studio any more', {
          reason: 'creative-media',
        });
    }
  }

  // ─── company strip ─────────────────────────────────────────────────────────────────────

  /** The strip your organization lets you put on cards; null when it doesn't, or has none. */
  async brand(ctx: TenantContext): Promise<CardBrand | null> {
    if (await this.network.isNetwork(ctx.tenantId)) return null;
    const { branding } = await this.greetings.policy(ctx.tenantId);
    const admin = ['owner', 'super_admin', 'admin'].includes(ctx.role);
    if (branding === 'off' || (branding === 'admins' && !admin)) return null;
    const t = await this.db.tenants.findOne({ _id: ctx.tenantId });
    if (!t) return null;
    const logo = BrandingService.logoPath(t);
    return {
      org: true,
      name: t.name.slice(0, 60),
      ...(logo ? { logo } : {}),
      color: BrandingService.resolve(t).primary ?? '#12825c',
      sign: '',
    };
  }

  async brandState(ctx: TenantContext): Promise<CreativeBrandState> {
    return {
      brand: await this.brand(ctx),
      own: await this.network.isNetwork(ctx.tenantId),
    };
  }

  /** An organization's strip is always the real one; your own can never borrow a company logo. */
  private async signed(ctx: TenantContext, b: CardBrand): Promise<CardBrand | undefined> {
    if (!(await this.network.isNetwork(ctx.tenantId))) {
      const real = await this.brand(ctx);
      if (!real)
        throw new AppError('FORBIDDEN', 'Your organization doesn’t let you use its branding', {
          reason: 'creative-brand',
        });
      return { ...real, sign: b.sign };
    }
    const own = {
      ...b,
      org: false,
      ...(b.logo?.startsWith('/v1/branding/') ? { logo: undefined } : {}),
    };
    if (!own.logo) delete own.logo;
    return brandText(own) || own.logo ? own : undefined;
  }

  /** Cards you sent in chats, each design once, to use again. */
  async sent(ctx: TenantContext): Promise<{ cards: SentCard[] }> {
    const rows = await this.db
      .for(ctx.tenantId)
      .messages.find(
        {
          senderId: ctx.userId,
          'metadata.creative.kind': { $in: ['card', 'html'] },
          deletedAt: null,
        },
        { projection: { metadata: 1, createdAt: 1 }, sort: { createdAt: -1 }, limit: 200 },
      )
      .toArray();
    const seen = new Set<string>();
    const cards: SentCard[] = [];
    for (const r of rows) {
      const c = creativeOf(r);
      if (!c || (c.kind !== 'card' && c.kind !== 'html')) continue;
      const key = JSON.stringify({ ...c.card, to: '' });
      if (seen.has(key)) continue;
      seen.add(key);
      cards.push({ messageId: r._id, creative: c, sentAt: r.createdAt.toISOString() });
      if (cards.length === 40) break;
    }
    return { cards };
  }

  // ─── what you saved ─────────────────────────────────────────────────────────────────────

  private view(d: CreativeItemDoc): CreativeItem | null {
    const own = CreativeItemInputSchema.safeParse({
      kind: d.kind,
      name: d.name,
      data: d.data,
      ...(d.draft ? { draft: true } : {}),
    });
    return own.success
      ? ({ id: d._id, ...own.data, updatedAt: d.updatedAt.toISOString() } as CreativeItem)
      : null;
  }
  private changed(ctx: TenantContext) {
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'creative:changed', {});
  }

  async list(ctx: TenantContext): Promise<{ items: CreativeItem[] }> {
    const docs = await this.db
      .for(ctx.tenantId)
      .creative_items.find({ userId: ctx.userId })
      .sort({ updatedAt: -1 })
      .limit(CREATIVE_ITEMS_MAX)
      .toArray();
    return { items: docs.map((d) => this.view(d)).filter((x): x is CreativeItem => !!x) };
  }

  private input(body: unknown) {
    const asked = parse(CreativeItemInputSchema, body);
    const req = asked.kind === 'html' ? { ...asked, data: this.safe(asked.data) } : asked;
    if (!creativeMedia(itemMessage(req)).every((path) => this.target(path)))
      throw new AppError('VALIDATION_FAILED', 'Upload the picture to the studio first');
    return req;
  }

  async create(ctx: TenantContext, body: unknown): Promise<CreativeItem> {
    await this.entitlements.check(ctx, 'messaging.creative');
    const req = this.input(body);
    const items = this.db.for(ctx.tenantId).creative_items;
    if ((await items.countDocuments({ userId: ctx.userId })) >= CREATIVE_ITEMS_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can keep up to ${CREATIVE_ITEMS_MAX} of your own. Delete some first.`,
      );
    const at = new Date();
    const doc = await items.insertOne({
      userId: ctx.userId,
      kind: req.kind,
      name: req.name,
      data: req.data,
      draft: req.draft ?? false,
      createdAt: at,
      updatedAt: at,
    });
    this.changed(ctx);
    return this.view(doc)!;
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<CreativeItem> {
    const req = this.input(body);
    const doc = await this.db.for(ctx.tenantId).creative_items.findOneAndUpdate(
      { _id: id, userId: ctx.userId, kind: req.kind },
      {
        $set: {
          name: req.name,
          data: req.data,
          draft: req.draft ?? false,
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'before' },
    );
    if (!doc) throw notFound('Item');
    await this.dropMedia(ctx, doc);
    this.changed(ctx);
    return this.view({
      ...doc,
      name: req.name,
      data: req.data,
      draft: req.draft ?? false,
      updatedAt: new Date(),
    })!;
  }

  async remove(ctx: TenantContext, id: string): Promise<{ ok: true }> {
    const items = this.db.for(ctx.tenantId).creative_items;
    const doc = await items.findOne({ _id: id, userId: ctx.userId });
    if (doc) {
      await items.deleteMany({ _id: id, userId: ctx.userId });
      await this.dropMedia(ctx, doc);
      this.changed(ctx);
    }
    return { ok: true };
  }

  /** Frees pictures nothing uses: never sent, and in nothing else you kept. */
  private async dropMedia(ctx: TenantContext, was: CreativeItemDoc) {
    const old = this.view(was);
    const gone = old ? creativeMedia(itemMessage(old)) : [];
    if (!gone.length) return;
    const kept = new Set(
      (await this.list(ctx)).items.flatMap((x) => creativeMedia(itemMessage(x))),
    );
    for (const path of gone) {
      const t = this.target(path);
      if (kept.has(path) || !t || (await this.holder(t)) !== ctx.tenantId) continue;
      const file = await this.db
        .for(ctx.tenantId)
        .attachments.findOne({ _id: t.id, uploaderId: ctx.userId });
      if (file && !file.creativeSent)
        await this.attachments
          .erase(ctx.tenantId, file, ctx.userId)
          .catch((e) => this.log.warn(`could not free ${file._id}: ${String(e)}`));
    }
  }
}
