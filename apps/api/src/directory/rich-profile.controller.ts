import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import {
  PROFILE_PEOPLE_KINDS,
  type ProfilePeopleKind,
  type ProfilePeopleList,
  COVER_UPLOAD_MAX_BYTES,
  ChangeEmailRequestSchema,
  DEFAULT_COVER_FRAMING,
  LEGACY_COVER_SIZE,
  imageDimensions,
  parseCoverFraming,
  type CoverInfo,
  DEFAULT_PROFILE_VISIBILITY,
  EMPTY_PROFILE_SECTIONS,
  MAX_BANNER_BYTES,
  PROFILE_FIELDS,
  SECTION_FIELD,
  SetBannerRequestSchema,
  UpdateRichProfileSchema,
  sortExperience,
  tenantCan,
  profilePrivacyOf,
  toE164,
  type Experience,
  type MyRichProfile,
  type ProfileAudience,
  type ProfileField,
  type ProfileSections,
  type ProfileVisibility,
  type RichProfile,
  type SocialAccount,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantDb } from '../database/tenant-db.js';
import type { NetworkProfileDoc, UserAvatarDoc, UserDoc } from '../database/documents.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NetworkService } from '../network/network.service.js';
import { DiscoveryIndexer } from '../network/discovery-index.js';

/** Recognise the image from its bytes, not from what the client claims. */
export function sniffImage(b: Buffer): UserAvatarDoc['mimeType'] | null {
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length > 12 &&
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP'
  )
    return 'image/webp';
  return null;
}

/** The cover's framing and size for a user with a cover (null without one). */
export function coverInfo(
  user: Pick<UserDoc, 'bannerKey' | 'bannerFraming' | 'bannerSize'>,
): CoverInfo | null {
  if (!user.bannerKey) return null;
  return {
    ...DEFAULT_COVER_FRAMING,
    ...(user.bannerFraming ?? {}),
    ...(user.bannerSize ?? LEGACY_COVER_SIZE),
  };
}

/** Whether a viewer in the given relation may see a part with this audience. */
export function audienceAllows(
  audience: ProfileAudience,
  rel: { self: boolean; connection: boolean },
): boolean {
  if (rel.self) return true;
  if (audience === 'everyone') return true;
  if (audience === 'connections') return rel.connection;
  return false;
}

/**
 * Whether a viewer sees only the basics of a profile (name, and the photo if its audience
 * allows): blocked, a private account they don't follow, hidden from them, or outside the
 * profile's audience. Contacts uses the same rule for phone numbers.
 */
export function profileLimited(
  vis: ProfileVisibility,
  viewerId: string,
  rel: { self: boolean; connection: boolean; blocked?: boolean; privateLocked?: boolean },
): boolean {
  if (rel.self) return false;
  if (rel.blocked || rel.privateLocked || vis.hiddenFromUserIds.includes(viewerId)) return true;
  if (vis.audience === 'connections') return !rel.connection;
  if (vis.audience === 'selected') return !vis.selectedUserIds.includes(viewerId);
  return false;
}

/**
 * Rich profiles: cover photo, headline, bio, mood, pronouns, birthday, location, contact,
 * social accounts and who sees each part. Works in an organization workspace and in
 * SampConnect Network (where name, headline, bio and phone also live on the network profile,
 * so search and cards stay in step). Every change emits `directory:updated` (and
 * `network:changed` in the Network) so every device of everyone who can see it refreshes.
 */
@Controller('v1')
@UseGuards(AuthGuard)
export class RichProfileController {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly networkTenant: NetworkTenant,
    private readonly network: NetworkService,
    private readonly indexer: DiscoveryIndexer,
  ) {}

  private async inNetwork(ctx: TenantContext) {
    return this.networkTenant.isNetwork(ctx.tenantId);
  }

  /** Viewer → owner relation: connection in the Network, full member in a workspace. */
  private async relation(ctx: TenantContext, ownerId: string, network: boolean) {
    const self = ownerId === ctx.userId;
    if (self) return { self, connection: true, blocked: false, blockedByMe: false };
    const t = this.db.for(ctx.tenantId);
    if (network) {
      const [conn, blocks] = await Promise.all([
        t.network_connections.findOne({ userId: ownerId, otherUserId: ctx.userId }),
        t.network_blocks
          .find({
            $or: [
              { userId: ownerId, blockedUserId: ctx.userId },
              { userId: ctx.userId, blockedUserId: ownerId },
            ],
          })
          .toArray(),
      ]);
      return {
        self,
        connection: !!conn,
        blocked: blocks.length > 0,
        blockedByMe: blocks.some((b) => b.userId === ctx.userId),
        blockedMe: blocks.some((b) => b.userId === ownerId),
      };
    }
    const m = await t.memberships.findOne({ userId: ctx.userId }, { projection: { role: 1 } });
    return { self, connection: !!m && m.role !== 'guest', blocked: false, blockedByMe: false };
  }

  private async build(
    ctx: TenantContext,
    user: UserDoc,
    net: NetworkProfileDoc | null,
    rel: {
      self: boolean;
      connection: boolean;
      blocked: boolean;
      blockedByMe?: boolean;
      /** A private account the viewer doesn't follow and isn't connected to. */
      privateLocked?: boolean;
    },
  ): Promise<RichProfile> {
    const privacy = profilePrivacyOf(user.profilePrivacy);
    const vis = { ...DEFAULT_PROFILE_VISIBILITY, ...(user.profileVisibility ?? {}) };
    const limited = profileLimited(vis, ctx.userId, rel);
    const can = (f: ProfileField) => !limited && audienceAllows(privacy[f], rel);
    // A limited profile still shows the photo when its own audience allows (like a private account).
    const canPhoto = (!rel.blocked || !!rel.blockedByMe) && audienceAllows(privacy.photo, rel);
    const hidden = PROFILE_FIELDS.filter((f) => !(f === 'photo' ? canPhoto : can(f)));
    const tenant = net
      ? null
      : await this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { name: 1 } });
    const avatarUrl = user.avatarKey
      ? `/v1/avatars/${user.tenantId}/${user.avatarKey}`
      : ((user as UserDoc & { linkedAvatarUrl?: string | null }).linkedAvatarUrl ??
        (net as (NetworkProfileDoc & { avatarUrl?: string | null }) | null)?.avatarUrl ??
        null);
    const headline = net ? net.headline || null : (user.headline ?? null);
    const bio = net ? net.bio || null : (user.bio ?? null);
    const phone = net ? net.phone : (user.phone ?? null);
    const email = net ? net.email : user.email;
    const b = user.birthday ?? null;
    const showOrg = net ? net.privacy.showOrganization : true;
    return {
      userId: user._id,
      displayName: net?.displayName ?? user.displayName,
      handle: net?.handle ?? null,
      avatarUrl: canPhoto ? avatarUrl : null,
      bannerUrl:
        can('banner') && user.bannerKey ? `/v1/avatars/${user.tenantId}/${user.bannerKey}` : null,
      bannerFraming: can('banner') ? coverInfo(user) : null,
      headline: can('about') ? headline : null,
      bio: can('about') ? bio : null,
      mood: rel.blocked ? null : (user.mood ?? null),
      pronouns: limited ? null : (user.pronouns ?? null),
      birthday:
        can('birthday') && b ? { ...b, year: b.showYear || rel.self ? b.year : null } : null,
      location: can('location') ? (user.location ?? null) : null,
      email: can('contact') ? email : null,
      phone: can('phone') ? phone : null,
      socials: can('socials') ? ((user.socials ?? []) as SocialAccount[]) : [],
      sections: this.sections(user, can),
      title: net || limited ? null : user.title,
      department: net || limited ? null : (user.department ?? null),
      organizationName: net
        ? showOrg && !limited
          ? net.organizationName
          : null
        : (tenant?.name ?? null),
      timeZone: limited ? null : (user.timeZone ?? null),
      joinedAt: limited ? null : (user.createdAt?.toISOString?.() ?? null),
      limited,
      hidden,
      isSelf: rel.self,
      isConnection: rel.connection,
      blockedByMe: !!rel.blockedByMe,
      privateAccount: !!net?.privacy.privateAccount,
    };
  }

  /** Posts, followers, following and connections (SampConnect Network profiles). */
  private async stats(ctx: TenantContext, userId: string) {
    const [counts, posts] = await Promise.all([
      this.network.counts(userId),
      this.db
        .for(ctx.tenantId)
        .posts.countDocuments({ authorId: userId, status: 'published' })
        .catch(() => 0),
    ]);
    return { ...counts, posts };
  }

  /** Profile sections, each withheld (empty) when its privacy part is hidden from the viewer. */
  private sections(user: UserDoc, can: (f: ProfileField) => boolean): ProfileSections {
    const out = { ...EMPTY_PROFILE_SECTIONS } as Record<keyof ProfileSections, unknown>;
    const stored = (user.profileSections ?? {}) as Partial<ProfileSections>;
    for (const k of Object.keys(EMPTY_PROFILE_SECTIONS) as (keyof ProfileSections)[]) {
      const v = stored[k];
      if (v === undefined || !can(SECTION_FIELD[k])) continue;
      out[k] = k === 'experience' ? sortExperience(v as Experience[]) : v;
    }
    return out as unknown as ProfileSections;
  }

  private async load(ctx: TenantContext, userId: string) {
    const network = await this.inNetwork(ctx);
    const t = this.db.for(ctx.tenantId);
    const [user, net] = await Promise.all([
      t.users.findOne({ _id: userId }),
      network ? t.network_profiles.findOne({ userId }) : Promise.resolve(null),
    ]);
    if (!user || user.status !== 'active') throw notFound('Person');
    if (network && (!net || net.suspendedAt)) throw notFound('Person');
    if (!network && !(await t.memberships.findOne({ userId }, { projection: { _id: 1 } })))
      throw notFound('Person');
    return { network, user, net };
  }

  /** Anyone's profile, with the parts the viewer may not see withheld. */
  @Get('profiles/:id')
  async get(@Ctx() ctx: TenantContext, @Param('id') id: string): Promise<RichProfile> {
    if (!/^[a-f0-9]{24}$/.test(id)) throw notFound('Person');
    const { network, user, net } = await this.load(ctx, id);
    if (!network && id !== ctx.userId && !tenantCan(ctx, 'directory.read')) throw forbidden();
    const rel = await this.relation(ctx, id, network);
    // Blocked by them: the profile doesn't exist for you (like Instagram). Blocked by you: only
    // the name and photo show, with Unblock, so you can undo it.
    if ('blockedMe' in rel && rel.blockedMe) throw notFound('Person');
    // Private account (Instagram style): only followers and connections see the full profile.
    const privateLocked =
      !!net?.privacy.privateAccount &&
      !rel.self &&
      !rel.connection &&
      !(await this.db.for(ctx.tenantId).network_follows.findOne({
        followerId: ctx.userId,
        targetType: 'user',
        targetId: id,
      }));
    const profile = await this.build(ctx, user, net, { ...rel, privateLocked });
    if (!network) return profile;
    const stats = profile.limited && !profile.privateAccount ? null : await this.stats(ctx, id);
    if (rel.self) return { ...profile, stats };
    const d = (await this.network.degrees(ctx.userId, [id])).get(id);
    return { ...profile, stats, degree: d?.degree ?? null, mutualConnections: d?.mutual ?? 0 };
  }

  /** Followers, following or connections of someone whose profile you may see. */
  @Get('profiles/:id/people')
  async people(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Query('kind') kind: string,
    @Query('q') q = '',
  ): Promise<ProfilePeopleList> {
    if (!(PROFILE_PEOPLE_KINDS as readonly string[]).includes(kind))
      throw new AppError('VALIDATION_FAILED', 'kind must be followers, following or connections');
    const k = kind as ProfilePeopleKind;
    // Work accounts have no followers here: an empty list (the Network has them).
    if (!(await this.inNetwork(ctx))) return { kind: k, total: 0, items: [] };
    const ownerId = id === 'me' ? ctx.userId : id;
    if (ownerId !== ctx.userId) {
      const p = await this.get(ctx, ownerId);
      if (p.limited) throw forbidden('This list is private');
    }
    return this.network.peopleOf(ctx, ownerId, k, String(q).slice(0, 80));
  }

  @Get('me/profile/full')
  async mine(@Ctx() ctx: TenantContext): Promise<MyRichProfile> {
    const { user, net } = await this.load(ctx, ctx.userId);
    const profile = await this.build(ctx, user, net, {
      self: true,
      connection: true,
      blocked: false,
    });
    return {
      ...profile,
      stats: net ? await this.stats(ctx, ctx.userId) : null,
      privacy: profilePrivacyOf(user.profilePrivacy),
      visibility: { ...DEFAULT_PROFILE_VISIBILITY, ...(user.profileVisibility ?? {}) },
    };
  }

  @Patch('me/profile/full')
  async update(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<MyRichProfile> {
    const req = parse(UpdateRichProfileSchema, body);
    const { network, user, net } = await this.load(ctx, ctx.userId);
    const t = this.db.for(ctx.tenantId);
    const $set: Record<string, unknown> = {};
    const netSet: Record<string, unknown> = {};
    if (req.displayName !== undefined) {
      $set.displayName = req.displayName;
      if (network) netSet.displayName = req.displayName;
    }
    for (const k of ['mood', 'pronouns', 'birthday', 'location', 'socials'] as const)
      if (req[k] !== undefined) $set[k] = req[k];
    if (req.headline !== undefined) {
      if (network) netSet.headline = req.headline ?? '';
      else $set.headline = req.headline;
    }
    if (req.bio !== undefined) {
      if (network) netSet.bio = req.bio ?? '';
      else $set.bio = req.bio;
    }
    if (req.phone !== undefined) {
      // Stored in E.164 so Contacts and phone search compare like with like (docs/contacts.md).
      const e164 = req.phone ? toE164(req.phone, user.country ?? null) : null;
      if (req.phone && !e164)
        throw new AppError('VALIDATION_FAILED', 'Use a phone number with country code');
      if (network) netSet.phone = e164;
      else $set.phone = e164;
    }
    for (const k of Object.keys(EMPTY_PROFILE_SECTIONS) as (keyof ProfileSections)[])
      if (req[k] !== undefined) $set[`profileSections.${k}`] = req[k];
    if (req.bannerFraming !== undefined) {
      if (!user.bannerKey)
        throw new AppError('VALIDATION_FAILED', 'Add a cover photo before framing it');
      $set.bannerFraming = req.bannerFraming;
    }
    if (req.privacy)
      $set.profilePrivacy = { ...profilePrivacyOf(user.profilePrivacy), ...req.privacy };
    if (req.visibility) {
      const v = {
        ...DEFAULT_PROFILE_VISIBILITY,
        ...(user.profileVisibility ?? {}),
        ...req.visibility,
      };
      v.selectedUserIds = [...new Set(v.selectedUserIds)].filter((id) => id !== ctx.userId);
      v.hiddenFromUserIds = [...new Set(v.hiddenFromUserIds)].filter((id) => id !== ctx.userId);
      $set.profileVisibility = v;
    }
    const fields = [...Object.keys($set), ...Object.keys(netSet)];
    if (Object.keys($set).length) await t.users.updateOne({ _id: ctx.userId }, { $set });
    if (net && Object.keys(netSet).length)
      await t.network_profiles.updateOne(
        { userId: ctx.userId },
        { $set: { ...netSet, updatedAt: new Date() } },
      );
    if (fields.length) await this.changed(ctx, network, fields);
    return this.mine(ctx);
  }

  /** Older form: a cover photo as a PNG, JPEG or WebP data URL in JSON (small pictures). */
  @Put('me/banner')
  async setBanner(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<MyRichProfile> {
    const { image } = parse(SetBannerRequestSchema, body);
    const data = Buffer.from(image.slice(image.indexOf(',') + 1), 'base64');
    if (data.length > MAX_BANNER_BYTES)
      throw new AppError('VALIDATION_FAILED', 'The cover photo must be 600 KB or smaller');
    return this.storeBanner(ctx, data, null);
  }

  /**
   * The whole cover picture as the raw body (image/png, image/jpeg or image/webp, up to 2.5 MB;
   * apps shrink it to 2400 px first), with its framing in the query (x, y, zoom, fit). Nothing is
   * cropped away: people can reframe it later or show the whole picture.
   */
  @Put('me/banner/image')
  async uploadBanner(
    @Ctx() ctx: TenantContext,
    @Req() req: Request,
    @Query() query: Record<string, unknown>,
  ): Promise<MyRichProfile> {
    const data = await readRawBody(req, COVER_UPLOAD_MAX_BYTES);
    return this.storeBanner(ctx, data, parseCoverFraming(query));
  }

  private async storeBanner(
    ctx: TenantContext,
    data: Buffer,
    framing: import('@sampledge/contracts').CoverFraming | null,
  ): Promise<MyRichProfile> {
    const mimeType = sniffImage(data);
    if (!mimeType) throw new AppError('VALIDATION_FAILED', 'Use a PNG, JPEG or WebP image');
    const size = imageDimensions(data);
    if (size && (size.width < 200 || size.height < 60))
      throw new AppError('VALIDATION_FAILED', 'That picture is too small for a cover photo');
    const t = this.db.for(ctx.tenantId);
    const key = randomBytes(16).toString('hex');
    await t.user_avatars.insertOne({
      _id: key,
      userId: ctx.userId,
      mimeType,
      data,
      size: data.length,
      createdAt: new Date(),
    });
    const prev = await t.users.findOne({ _id: ctx.userId }, { projection: { bannerKey: 1 } });
    await t.users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          bannerKey: key,
          bannerFraming: framing ?? DEFAULT_COVER_FRAMING,
          bannerSize: size,
        },
      },
    );
    if (prev?.bannerKey) await t.user_avatars.deleteMany({ _id: prev.bannerKey });
    await this.changed(ctx, await this.inNetwork(ctx), ['banner']);
    return this.mine(ctx);
  }

  @Delete('me/banner')
  async removeBanner(@Ctx() ctx: TenantContext): Promise<MyRichProfile> {
    const t = this.db.for(ctx.tenantId);
    const prev = await t.users.findOne({ _id: ctx.userId }, { projection: { bannerKey: 1 } });
    if (prev?.bannerKey) {
      await t.users.updateOne(
        { _id: ctx.userId },
        { $set: { bannerKey: null, bannerFraming: null, bannerSize: null } },
      );
      await t.user_avatars.deleteMany({ _id: prev.bannerKey });
      await this.changed(ctx, await this.inNetwork(ctx), ['banner']);
    }
    return this.mine(ctx);
  }

  /** Change the sign-in email (password required). */
  @Put('me/email')
  async changeEmail(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<MyRichProfile> {
    const req = parse(ChangeEmailRequestSchema, body);
    const { network, user, net } = await this.load(ctx, ctx.userId);
    if (net?.homeTenantId)
      throw new AppError(
        'VALIDATION_FAILED',
        'This Network identity uses your organization email. Change it in your organization profile.',
      );
    if (!(await argon2.verify(user.passwordHash, req.currentPassword)))
      throw new AppError('VALIDATION_FAILED', 'Your current password is not right');
    if (req.email === user.email) return this.mine(ctx);
    const t = this.db.for(ctx.tenantId);
    if (await t.users.findOne({ email: req.email }, { projection: { _id: 1 } }))
      throw new AppError('CONFLICT', 'Another account already uses that email');
    await t.users.updateOne({ _id: ctx.userId }, { $set: { email: req.email } });
    if (network && net)
      await t.network_profiles.updateOne(
        { userId: ctx.userId },
        {
          $set: {
            email: req.email,
            emailDomain: req.email.split('@')[1] ?? null,
            updatedAt: new Date(),
          },
        },
      );
    void this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'profile.email_changed',
      target: { type: 'user', id: ctx.userId },
      metadata: { from: user.email, to: req.email },
    });
    await this.changed(ctx, network, ['email']);
    return this.mine(ctx);
  }

  private async changed(ctx: TenantContext, network: boolean, fields: string[]) {
    // People search reads what this person shares (docs/discovery.md).
    if (network) await this.indexer.reindex(ctx.userId);
    else void this.indexer.reindexHome(ctx.tenantId, ctx.userId);
    if (network) {
      const t = this.db.for(ctx.tenantId);
      // Connections and followers: both may see parts of the profile (and its number in Contacts).
      const [conns, followers] = await Promise.all([
        t.network_connections
          .find({ userId: ctx.userId }, { projection: { otherUserId: 1 } })
          .toArray(),
        t.network_follows
          .find({ targetType: 'user', targetId: ctx.userId }, { projection: { followerId: 1 } })
          .toArray(),
      ]);
      const ids = [
        ...new Set([
          ctx.userId,
          ...conns.map((c) => c.otherUserId),
          ...followers.map((f) => f.followerId),
        ]),
      ];
      for (const id of ids)
        this.realtime.toUser(ctx.tenantId, id, 'directory:updated', { userId: ctx.userId });
      await this.network.changed(ids, { scope: 'profile' });
    } else {
      this.realtime.toTenant(ctx.tenantId, 'directory:updated', { userId: ctx.userId });
    }
    void this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'profile.updated',
      target: { type: 'user', id: ctx.userId },
      metadata: { fields },
    });
  }
}
