import { createHash } from 'node:crypto';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import {
  CARD_CODE,
  GreetingOccasionIdSchema,
  LIBRARY_MAX,
  LIBRARY_SCHEMAS,
  LibraryIdSchema,
  SaveLibraryEntrySchema,
  isLibraryKind,
  setCreativeLibrary,
  type CreativeLibrary,
  type LibraryEntry,
  type LibraryEntryList,
  type LibraryFromLink,
  type LibraryKind,
} from '@sampledge/contracts';
import { libraryEmoji } from '@sampledge/contracts/emoji-library';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { CreativeLibraryDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { CreativeLinksService } from './creative-links.service.js';
import { CreativeService } from './creative.service.js';

const TTL_MS = 10_000;
/** Every app downloads the published list, so it stays small. */
const MAX_CHARS = 3_000_000;

/**
 * The studio library beyond what the apps bring along (docs/creative-studio.md → Adding to the
 * library): occasions, designs and stickers from Console → Creative library, `content.manage`.
 * Published ones reach every open app at once, without a new version of anything.
 */
@Injectable()
export class CreativeLibraryService implements OnApplicationBootstrap {
  private cache: { at: number; library: CreativeLibrary } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
    private readonly creative: CreativeService,
    private readonly links: CreativeLinksService,
  ) {}

  /** So the plain text of a card has the emoji of an added occasion from the start. */
  onApplicationBootstrap() {
    void this.current().catch(() => undefined);
  }

  async current(): Promise<CreativeLibrary> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.library;
    const live = (await this.entries({ live: true })).reverse();
    const of = <K extends LibraryKind>(kind: K) =>
      live.flatMap((e) =>
        e.kind === kind ? [e.data as Extract<LibraryEntry, { kind: K }>['data']] : [],
      );
    const occasions = of('occasion');
    const known = (id: string) =>
      GreetingOccasionIdSchema.safeParse(id).success || occasions.some((o) => o.id === id);
    const all = {
      occasions,
      designs: of('design').filter((d) => known(d.occasionId)),
      stickers: of('sticker'),
    };
    const library = {
      version: live.length
        ? createHash('sha256').update(JSON.stringify(all)).digest('base64url').slice(0, 16)
        : '',
      ...all,
    };
    setCreativeLibrary(library);
    this.cache = { at: Date.now(), library };
    return library;
  }

  /** Newest first. An entry a newer version no longer understands is left out. */
  private async entries(filter: { live?: true }): Promise<LibraryEntry[]> {
    const docs = await this.db.creativeLibrary.find(filter).sort({ createdAt: -1 }).toArray();
    return docs.flatMap((d) => {
      const r = LIBRARY_SCHEMAS[d.kind]?.safeParse(d.data);
      return r?.success
        ? [
            {
              kind: d.kind,
              live: d.live,
              updatedAt: d.updatedAt.toISOString(),
              data: r.data,
            } as LibraryEntry,
          ]
        : [];
    });
  }

  async list(ctx: TenantContext): Promise<LibraryEntryList> {
    await this.admins.assert(ctx, 'content.manage');
    return { entries: await this.entries({}) };
  }

  /** What a share link from the studio shows, to add it as a design. */
  async fromLink(ctx: TenantContext, link: string): Promise<LibraryFromLink> {
    await this.admins.assert(ctx, 'content.manage');
    const code = link.trim().split(/[?#]/)[0]!.replace(/\/+$/, '').split('/').pop()!;
    if (!CARD_CODE.test(code))
      throw new AppError('VALIDATION_FAILED', 'Paste a card link from the Creative Studio');
    return { creative: (await this.links.open(code, false)).creative };
  }

  private key(kind: string, id: string): { kind: LibraryKind; _id: string } {
    if (!isLibraryKind(kind)) throw notFound('Library');
    return { kind, _id: `${kind}:${parse(LibraryIdSchema, id)}` };
  }

  async save(
    ctx: TenantContext,
    kindName: string,
    id: string,
    body: unknown,
    ip: string | null,
  ): Promise<LibraryEntryList> {
    await this.admins.assert(ctx, 'content.manage');
    const { kind, _id } = this.key(kindName, id);
    const req = parse(SaveLibraryEntrySchema, body);
    const col = this.db.creativeLibrary;
    const data = await this.checked(ctx, kind, id, req.data);
    const others = await col
      .find({ _id: { $ne: _id } }, { projection: { live: 1, data: 1 } })
      .toArray();
    if (others.length >= LIBRARY_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        `The library holds up to ${LIBRARY_MAX} additions. Remove some first.`,
      );
    const size = [data, ...others.filter((d) => d.live).map((d) => d.data)].reduce<number>(
      (n, d) => n + JSON.stringify(d).length,
      0,
    );
    if (req.live && size > MAX_CHARS)
      throw new AppError(
        'VALIDATION_FAILED',
        'The published additions are too large for phones together. Unpublish some first.',
      );
    const at = new Date();
    await col.updateOne(
      { _id },
      {
        $set: { kind, live: req.live, data, updatedAt: at, updatedBy: ctx.userId },
        $setOnInsert: { createdAt: at },
      },
      { upsert: true },
    );
    await this.changed(ctx, 'platform.creative_library_saved', { kind, id, live: req.live }, ip);
    return this.list(ctx);
  }

  async remove(
    ctx: TenantContext,
    kindName: string,
    id: string,
    ip: string | null,
  ): Promise<LibraryEntryList> {
    await this.admins.assert(ctx, 'content.manage');
    const { kind, _id } = this.key(kindName, id);
    const { deletedCount } = await this.db.creativeLibrary.deleteOne({ _id });
    if (deletedCount)
      await this.changed(ctx, 'platform.creative_library_removed', { kind, id }, ip);
    return this.list(ctx);
  }

  /** Checks an entry, and makes what it shows safe and its pictures the library's own. */
  private async checked(
    ctx: TenantContext,
    kind: LibraryKind,
    id: string,
    asked: unknown,
  ): Promise<CreativeLibraryDoc['data']> {
    if (kind === 'occasion') {
      const o = parse(LIBRARY_SCHEMAS.occasion, asked);
      this.same(id, o.id);
      if (GreetingOccasionIdSchema.safeParse(id).success)
        throw new AppError('VALIDATION_FAILED', 'The library already has this occasion');
      const flat = [...o.look.art, ...o.look.fall].find((e) => !libraryEmoji(e)?.has3d);
      if (flat)
        throw new AppError('VALIDATION_FAILED', `${flat} has no 3D picture. Choose another.`);
      return o;
    }
    if (kind === 'sticker') {
      const s = parse(LIBRARY_SCHEMAS.sticker, asked);
      this.same(id, s.id);
      const c = await this.creative.forLibrary(ctx, { kind: 'sticker', spec: s.spec });
      return { ...s, spec: c.spec };
    }
    const d = parse(LIBRARY_SCHEMAS.design, asked);
    this.same(id, d.id);
    if (
      !GreetingOccasionIdSchema.safeParse(d.occasionId).success &&
      !(await this.db.creativeLibrary.findOne({ _id: `occasion:${d.occasionId}` }))
    )
      throw new AppError('VALIDATION_FAILED', 'Choose an occasion for this design');
    const mine = { occasion: d.occasionId, to: '', from: '' };
    // The person who gets it from the library is not the person who made it.
    const c = await this.creative.forLibrary(
      ctx,
      d.creative.kind === 'card'
        ? { kind: 'card', card: { ...d.creative.card, ...mine, brand: undefined } }
        : { kind: 'html', card: { ...d.creative.card, ...mine, brand: undefined } },
    );
    return { ...d, creative: c };
  }
  private same(id: string, own: string) {
    if (id !== own) throw new AppError('VALIDATION_FAILED', 'The address and the entry differ');
  }

  private async changed(
    ctx: TenantContext,
    action: 'platform.creative_library_saved' | 'platform.creative_library_removed',
    metadata: Record<string, unknown>,
    ip: string | null,
  ) {
    this.cache = null;
    await this.audit.record({ ctx, action, metadata, ip });
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.realtime.toEveryone('creative:changed', { scope: 'library' });
  }
}
