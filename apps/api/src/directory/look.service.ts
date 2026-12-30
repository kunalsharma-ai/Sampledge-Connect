import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  DEFAULT_COVER_FRAMING,
  LOOK_FAVOURITES_MAX,
  LOOK_RECENT_MAX,
  WARDROBE_LIMITS,
  type CoverFraming,
  type CoverLook,
  type LookState,
  type PhotoLook,
  type WardrobeKind,
} from '@sampledge/contracts';
import { AppError, notFound } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import type { UserAvatarDoc } from '../database/documents.js';
import { MediaScreener } from '../safety/media/media-screener.service.js';
import { SafetyService } from '../safety/safety.service.js';

type Kept = UserAvatarDoc & { _id: string; kept: NonNullable<UserAvatarDoc['kept']> };

export const pictureBytes = (a: Pick<UserAvatarDoc, 'data'>): Buffer =>
  Buffer.isBuffer(a.data)
    ? a.data
    : Buffer.from((a.data as unknown as { buffer: ArrayBuffer }).buffer);

/**
 * Sets profile photos and covers and keeps the ones they replace (docs/avatar-cover-studio.md).
 * The new picture is stored before the account points to it, and the old one is only put away
 * after that, so a failure on the way leaves the profile as it was.
 */
@Injectable()
export class LookService {
  constructor(
    private readonly db: TenantDb,
    private readonly screener: MediaScreener,
    private readonly safety: SafetyService,
  ) {}

  /** Refuses pictures with forbidden words in them and copies of blocked pictures. */
  async check(ctx: TenantContext, mimeType: string, data: Buffer) {
    try {
      await this.screener.refuseBad(
        ctx.tenantId,
        `picture.${mimeType.slice(mimeType.indexOf('/') + 1)}`,
        mimeType,
        data,
      );
    } catch (e) {
      if (e instanceof AppError && e.code === 'VALIDATION_FAILED')
        throw new AppError(
          'VALIDATION_FAILED',
          'This picture can’t be used: something in it may go against SampConnect’s rules.',
          { reason: 'screen' },
        );
      throw e;
    }
  }

  async setPhoto(
    ctx: TenantContext,
    image: { mimeType: UserAvatarDoc['mimeType']; data: Buffer },
    look: PhotoLook | null,
  ) {
    const t = this.db.for(ctx.tenantId);
    const key = await this.store(ctx, image);
    const [prev, studio] = await Promise.all([
      t.users.findOneAndUpdate(
        { _id: ctx.userId },
        { $set: { avatarKey: key, photoLook: look } },
        { returnDocument: 'before', projection: { avatarKey: 1, photoLook: 1 } },
      ),
      t.avatar_studios.findOne({ userId: ctx.userId }, { projection: { usedAsPhoto: 1 } }),
    ]);
    if (prev?.avatarKey) {
      // A picture of the 3D avatar is in that studio's own history already.
      if (studio?.usedAsPhoto) await t.user_avatars.deleteMany({ _id: prev.avatarKey });
      else await this.keep(ctx, prev.avatarKey, 'photo', { photo: prev.photoLook ?? null });
    }
    // A new photo is no longer the Avatar Studio one until the studio says so again, so saving
    // an avatar never replaces a photo you uploaded later (docs/avatar-studio.md).
    await t.avatar_studios.updateOne({ userId: ctx.userId }, { $set: { usedAsPhoto: false } });
    if (look) await this.used(ctx, look.design);
  }

  async setCover(
    ctx: TenantContext,
    image: { mimeType: UserAvatarDoc['mimeType']; data: Buffer },
    size: { width: number; height: number } | null,
    framing: CoverFraming | null,
    look: CoverLook | null,
  ) {
    if (look?.text) await this.safety.check(ctx, { surface: 'profile', texts: [look.text] });
    const t = this.db.for(ctx.tenantId);
    const key = await this.store(ctx, image);
    const prev = await t.users.findOneAndUpdate(
      { _id: ctx.userId },
      {
        $set: {
          bannerKey: key,
          bannerFraming: framing ?? DEFAULT_COVER_FRAMING,
          bannerSize: size,
          coverLook: look,
        },
      },
      {
        returnDocument: 'before',
        projection: { bannerKey: 1, bannerFraming: 1, bannerSize: 1, coverLook: 1 },
      },
    );
    if (prev?.bannerKey)
      await this.keep(ctx, prev.bannerKey, 'cover', {
        cover: prev.coverLook ?? null,
        framing: prev.bannerFraming ?? null,
        dimensions: prev.bannerSize ?? null,
      });
    if (look) await this.used(ctx, look.design);
  }

  async state(ctx: TenantContext): Promise<LookState> {
    const t = this.db.for(ctx.tenantId);
    const [user, rows] = await Promise.all([
      t.users.findOne(
        { _id: ctx.userId },
        { projection: { avatarKey: 1, bannerKey: 1, photoLook: 1, coverLook: 1, lookPrefs: 1 } },
      ),
      t.user_avatars
        .find(
          { userId: ctx.userId, 'kept.at': { $exists: true } },
          { projection: { data: 0 }, sort: { 'kept.at': -1 } },
        )
        .toArray() as unknown as Promise<Kept[]>,
    ]);
    if (!user) throw notFound('Person');
    return {
      photo: user.avatarKey ? (user.photoLook ?? null) : null,
      cover: user.bannerKey ? (user.coverLook ?? null) : null,
      wardrobe: rows.map((r) => ({
        id: r._id,
        kind: r.kept.kind,
        name: r.kept.name,
        pinned: r.kept.pinned,
        photo: r.kept.photo,
        cover: r.kept.cover,
        framing: r.kept.framing,
        savedAt: r.kept.at.toISOString(),
      })),
      favourites: user.lookPrefs?.favourites ?? [],
      recent: user.lookPrefs?.recent ?? [],
    };
  }

  async favourite(ctx: TenantContext, design: string, on: boolean) {
    const users = this.db.for(ctx.tenantId).users;
    await users.updateOne({ _id: ctx.userId }, { $pull: { 'lookPrefs.favourites': design } });
    if (on)
      await users.updateOne(
        { _id: ctx.userId },
        {
          $push: {
            'lookPrefs.favourites': { $each: [design], $position: 0, $slice: LOOK_FAVOURITES_MAX },
          },
        },
      );
  }

  /** One of your own kept pictures; anybody else's does not exist. */
  async item(ctx: TenantContext, id: string): Promise<Kept> {
    if (!/^[a-f0-9]{32}$/.test(id)) throw notFound('Picture');
    const row = await this.db
      .for(ctx.tenantId)
      .user_avatars.findOne({ _id: id, userId: ctx.userId, 'kept.at': { $exists: true } });
    if (!row?.kept) throw notFound('Picture');
    return row as Kept;
  }

  /** Puts a kept picture back on the profile; the one it replaces is kept in its place. */
  async wear(ctx: TenantContext, id: string): Promise<WardrobeKind> {
    const row = await this.item(ctx, id);
    const image = { mimeType: row.mimeType, data: pictureBytes(row) };
    // The rules, or the list of blocked pictures, may have changed since it was last worn.
    await this.check(ctx, image.mimeType, image.data);
    const k = row.kept;
    if (k.kind === 'photo') await this.setPhoto(ctx, image, k.photo);
    else await this.setCover(ctx, image, k.dimensions, k.framing, k.cover);
    await this.db.for(ctx.tenantId).user_avatars.deleteMany({ _id: id, userId: ctx.userId });
    return k.kind;
  }

  async update(ctx: TenantContext, id: string, set: { name?: string | null; pinned?: boolean }) {
    await this.item(ctx, id);
    const $set = Object.fromEntries(
      Object.entries(set)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [`kept.${k}`, v === '' ? null : v]),
    );
    if (Object.keys($set).length)
      await this.db
        .for(ctx.tenantId)
        .user_avatars.updateOne({ _id: id, userId: ctx.userId }, { $set });
  }

  async remove(ctx: TenantContext, id: string) {
    await this.item(ctx, id);
    await this.db.for(ctx.tenantId).user_avatars.deleteMany({ _id: id, userId: ctx.userId });
  }

  private async store(
    ctx: TenantContext,
    image: { mimeType: UserAvatarDoc['mimeType']; data: Buffer },
  ): Promise<string> {
    const key = randomBytes(16).toString('hex');
    await this.db.for(ctx.tenantId).user_avatars.insertOne({
      _id: key,
      userId: ctx.userId,
      mimeType: image.mimeType,
      data: image.data,
      size: image.data.length,
      createdAt: new Date(),
    });
    return key;
  }

  private async keep(
    ctx: TenantContext,
    key: string,
    kind: WardrobeKind,
    about: Partial<NonNullable<UserAvatarDoc['kept']>>,
  ) {
    const rows = this.db.for(ctx.tenantId).user_avatars;
    await rows.updateOne(
      { _id: key, userId: ctx.userId },
      {
        $set: {
          kept: {
            kind,
            at: new Date(),
            name: null,
            pinned: false,
            photo: null,
            cover: null,
            framing: null,
            dimensions: null,
            ...about,
          },
        },
      },
    );
    const all = (await rows
      .find(
        { userId: ctx.userId, 'kept.kind': kind, 'kept.at': { $exists: true } },
        { projection: { _id: 1, 'kept.pinned': 1 }, sort: { 'kept.at': -1 } },
      )
      .toArray()) as unknown as Kept[];
    const over = all.length - WARDROBE_LIMITS[kind];
    if (over <= 0) return;
    // Pinned ones go last, and only when everything is pinned.
    const oldest = all.reverse();
    const out = [
      ...oldest.filter((r) => !r.kept.pinned && r._id !== key),
      ...oldest.filter((r) => r.kept.pinned),
    ].slice(0, over);
    await rows.deleteMany({ _id: { $in: out.map((r) => r._id) }, userId: ctx.userId });
  }

  private async used(ctx: TenantContext, design: string) {
    if (design === 'upload') return;
    const users = this.db.for(ctx.tenantId).users;
    await users.updateOne({ _id: ctx.userId }, { $pull: { 'lookPrefs.recent': design } });
    await users.updateOne(
      { _id: ctx.userId },
      {
        $push: {
          'lookPrefs.recent': { $each: [design], $position: 0, $slice: LOOK_RECENT_MAX },
        },
      },
    );
  }
}
