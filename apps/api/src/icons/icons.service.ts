import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  DEFAULT_ICON_POLICY,
  ICON_COLLECTIONS_MAX,
  ICON_UPLOADS_MAX,
  IconPolicySchema,
  IconPrefsSchema,
  SaveIconCollectionSchema,
  UploadIconSchema,
  iconPrefsProblem,
  readSvgIcon,
  tenantCan,
  type IconAudience,
  type IconCollection,
  type IconPolicy,
  type IconPrefs,
  type IconStudioState,
  type UploadedIcon,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { IconCollectionDoc, IconUploadDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { LinkedIdentity, type Identity } from '../network/linked-identity.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const FEATURE = 'personalisation.icon_studio';
/** What the whole workspace may share, on top of everyone's own. */
const SHARED_MAX = 100;
const ID = /^[a-f0-9]{24}$/;

/**
 * Iconverse Studio (docs/iconverse.md). A person's own icons live in their appearance
 * (`appearance.icons`); this service keeps the rest: the workspace's rules and default icons,
 * saved collections and uploaded SVG icons. Uploads are read into plain shapes and only those
 * are stored, so no SVG file from a person is ever served.
 *
 * A work account and its linked SampConnect Network account are one person: everything is kept
 * on the organization one, so both show the same.
 */
@Injectable()
export class IconsService {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly linked: LinkedIdentity,
    private readonly entitlements: EntitlementsService,
  ) {}

  private async tenantIcons(tenantId: string) {
    const t = await this.db.tenants.findOne(
      { _id: tenantId },
      { projection: { iconPolicy: 1, iconDefaults: 1 } },
    );
    const policy = IconPolicySchema.safeParse(t?.iconPolicy);
    const defaults = IconPrefsSchema.safeParse(t?.iconDefaults);
    return {
      policy: policy.success ? policy.data : DEFAULT_ICON_POLICY,
      defaults: defaults.success ? defaults.data : null,
    };
  }

  private isAdmin(ctx: TenantContext) {
    return ctx.role === 'owner' || ctx.role === 'admin';
  }
  private allowed(ctx: TenantContext, a: IconAudience) {
    return a === 'everyone' || (a === 'admins' && this.isAdmin(ctx));
  }
  private async may(ctx: TenantContext, policy: IconPolicy) {
    const manage = tenantCan(ctx, 'themes.manage');
    const plan = await this.entitlements.check(ctx, FEATURE).then(
      () => true,
      () => false,
    );
    const customize = plan && (manage || this.allowed(ctx, policy.customize));
    return { manage, customize, upload: customize && this.allowed(ctx, policy.uploads) };
  }

  private async home(ctx: TenantContext): Promise<Identity> {
    return (await this.linked.of(ctx))[0]!;
  }

  async state(ctx: TenantContext): Promise<IconStudioState> {
    const me = await this.home(ctx);
    const { policy, defaults } = await this.tenantIcons(me.tenantId);
    const t = this.db.for(me.tenantId);
    const visible = { $or: [{ userId: me.userId }, { shared: true }] };
    const [can, collections, uploads] = await Promise.all([
      this.may(ctx, policy),
      t.icon_collections
        .find(visible)
        .sort({ updatedAt: -1 })
        .limit(ICON_COLLECTIONS_MAX + SHARED_MAX)
        .toArray(),
      t.icon_uploads
        .find(visible)
        .sort({ updatedAt: -1 })
        .limit(ICON_UPLOADS_MAX + SHARED_MAX)
        .toArray(),
    ]);
    return {
      policy,
      defaults,
      collections: collections.map((c) => this.collection(c, me.userId)),
      uploads: uploads.map((u) => this.upload(u, me.userId)),
      can,
    };
  }

  private collection(c: IconCollectionDoc, me: string): IconCollection {
    return {
      id: String(c._id),
      name: c.name,
      prefs: c.prefs,
      shared: c.shared,
      mine: c.userId === me,
      updatedAt: c.updatedAt.toISOString(),
    };
  }
  private upload(u: IconUploadDoc, me: string): UploadedIcon {
    return {
      id: String(u._id),
      name: u.name,
      viewBox: u.viewBox,
      parts: u.parts,
      shared: u.shared,
      mine: u.userId === me,
    };
  }

  /**
   * Checks a person's icons before their appearance is saved. Apps send the whole appearance
   * with every change, so only icons that differ from the saved ones are checked: someone whose
   * workspace has since tightened its rules can still switch to dark mode.
   */
  async assertMayUse(ctx: TenantContext, next: IconPrefs, saved: IconPrefs | null | undefined) {
    if (JSON.stringify(next) === JSON.stringify(saved ?? null)) return;
    await this.entitlements.check(ctx, FEATURE);
    const me = await this.home(ctx);
    const { policy } = await this.tenantIcons(me.tenantId);
    const can = await this.may(ctx, policy);
    if (!can.customize) throw forbidden('Your workspace sets the icons for everyone');
    const problem = iconPrefsProblem(next, policy, can.upload);
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
  }

  private changed(me: Identity, shared: boolean) {
    if (shared) this.realtime.toTenant(me.tenantId, 'tenant:updated', { area: 'icons' });
    else this.realtime.toUser(me.tenantId, me.userId, 'icons:changed', {});
  }

  /** May this person write this one? Their own always, a shared one only with theme rights. */
  private async writer(ctx: TenantContext, shared: boolean, what: 'customize' | 'upload') {
    const me = await this.home(ctx);
    const { policy } = await this.tenantIcons(me.tenantId);
    const can = await this.may(ctx, policy);
    if (shared && !can.manage)
      throw forbidden('Only workspace admins can share icons with everyone');
    if (!can[what])
      throw forbidden(
        what === 'upload'
          ? 'Your workspace doesn’t let you add your own icons'
          : 'Your workspace sets the icons for everyone',
      );
    return { me, policy, can };
  }

  /** Creates or changes a collection; the device picks the id, so a retry never makes two. */
  async saveCollection(ctx: TenantContext, id: string, body: unknown): Promise<IconStudioState> {
    if (!ID.test(id)) throw new AppError('VALIDATION_FAILED', 'Invalid id');
    const input = parse(SaveIconCollectionSchema, body);
    const { me, policy, can } = await this.writer(ctx, input.shared, 'customize');
    const problem = iconPrefsProblem(input.prefs, policy, can.upload);
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
    const col = this.db.for(me.tenantId).icon_collections;
    const old = await col.findOne({ _id: id });
    if (old && old.userId !== me.userId && !(old.shared && can.manage))
      throw notFound('Collection');
    if (old?.shared && !can.manage)
      throw forbidden('Only workspace admins can change a shared collection');
    if (!old) {
      const count = await col.countDocuments(
        input.shared ? { shared: true } : { userId: me.userId, shared: false },
      );
      const max = input.shared ? SHARED_MAX : ICON_COLLECTIONS_MAX;
      if (count >= max)
        throw new AppError(
          'VALIDATION_FAILED',
          `You can keep up to ${max} collections. Delete one to save another.`,
        );
    }
    const now = new Date();
    const { favourites: _mine, ...prefs } = input.prefs;
    const set = { name: input.name, prefs, shared: input.shared, updatedAt: now };
    if (old) await col.updateOne({ _id: id }, { $set: set });
    else
      await col
        .insertOne({ _id: id, userId: me.userId, createdAt: now, ...set } as never)
        .catch((e: { code?: number }) => {
          // The same save arriving twice at once, or an id someone else already has.
          if (e.code !== 11000) throw e;
          throw new AppError('CONFLICT', 'That collection was just saved. Try again.');
        });
    this.changed(me, input.shared || !!old?.shared);
    return this.state(ctx);
  }

  async deleteCollection(ctx: TenantContext, id: string): Promise<IconStudioState> {
    const me = await this.home(ctx);
    const col = this.db.for(me.tenantId).icon_collections;
    const old = ID.test(id) ? await col.findOne({ _id: id }) : null;
    if (!old) return this.state(ctx);
    if (old.shared ? !tenantCan(ctx, 'themes.manage') : old.userId !== me.userId)
      throw notFound('Collection');
    await col.deleteMany({ _id: id });
    this.changed(me, old.shared);
    return this.state(ctx);
  }

  async uploadIcon(ctx: TenantContext, body: unknown): Promise<{ icon: UploadedIcon }> {
    const input = parse(UploadIconSchema, body);
    const { me } = await this.writer(ctx, input.shared, 'upload');
    const read = readSvgIcon(input.svg);
    if (!read.ok) throw new AppError('VALIDATION_FAILED', read.reason);
    const col = this.db.for(me.tenantId).icon_uploads;
    const count = await col.countDocuments(
      input.shared ? { shared: true } : { userId: me.userId, shared: false },
    );
    const max = input.shared ? SHARED_MAX : ICON_UPLOADS_MAX;
    if (count >= max)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can keep up to ${max} uploaded icons. Delete one to add another.`,
      );
    const now = new Date();
    const doc = {
      _id: randomBytes(12).toString('hex'),
      userId: me.userId,
      name: input.name,
      viewBox: read.viewBox,
      parts: read.parts,
      shared: input.shared,
      createdAt: now,
      updatedAt: now,
    };
    await col.insertOne(doc as never);
    this.changed(me, input.shared);
    return { icon: this.upload(doc as unknown as IconUploadDoc, me.userId) };
  }

  /** Icons drawn with a deleted upload go back to their normal drawing. */
  async deleteUpload(ctx: TenantContext, id: string): Promise<IconStudioState> {
    const me = await this.home(ctx);
    const col = this.db.for(me.tenantId).icon_uploads;
    const old = ID.test(id) ? await col.findOne({ _id: id }) : null;
    if (!old) return this.state(ctx);
    if (old.shared ? !tenantCan(ctx, 'themes.manage') : old.userId !== me.userId)
      throw notFound('Icon');
    await col.deleteMany({ _id: id });
    this.changed(me, old.shared);
    return this.state(ctx);
  }

  private manager(ctx: TenantContext) {
    if (!tenantCan(ctx, 'themes.manage'))
      throw forbidden('You can’t set the icon rules in this organization');
  }

  async setPolicy(ctx: TenantContext, body: unknown): Promise<IconStudioState> {
    this.manager(ctx);
    const policy = parse(IconPolicySchema, body);
    await this.db.tenants.updateOne({ _id: ctx.tenantId }, { $set: { iconPolicy: policy } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'tenant.icon_rules_updated',
      metadata: {
        customize: policy.customize,
        uploads: policy.uploads,
        styles: policy.styles?.length ?? 'all',
        packs: policy.packs?.length ?? 'all',
        animations: policy.animations,
      },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'icons' });
    return this.state(ctx);
  }

  /** The icons everyone sees until they choose their own; null = SampConnect's originals. */
  async setDefaults(ctx: TenantContext, body: unknown): Promise<IconStudioState> {
    this.manager(ctx);
    const raw = (body as { defaults?: unknown } | null)?.defaults ?? null;
    const input = raw === null ? null : parse(IconPrefsSchema, raw);
    if (input) {
      const problem = iconPrefsProblem(input, DEFAULT_ICON_POLICY, true);
      if (problem) throw new AppError('VALIDATION_FAILED', problem);
      const refs = Object.values(input.items ?? {}).flatMap((l) =>
        l.icon?.startsWith('my:') ? [l.icon.slice(3)] : [],
      );
      // Everyone will see these, so their drawings have to be shared too.
      if (refs.length)
        await this.db
          .for(ctx.tenantId)
          .icon_uploads.updateMany(
            { _id: { $in: refs }, userId: ctx.userId },
            { $set: { shared: true } },
          );
    }
    const { favourites: _mine, ...defaults } = input ?? {};
    await this.db.tenants.updateOne(
      { _id: ctx.tenantId },
      input ? { $set: { iconDefaults: defaults } } : { $unset: { iconDefaults: '' } },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'tenant.icon_defaults_updated',
      metadata: { pack: input?.pack ?? null, icons: Object.keys(input?.items ?? {}).length },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'icons' });
    return this.state(ctx);
  }
}
