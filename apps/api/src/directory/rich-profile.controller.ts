import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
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
  audienceSees,
  shortName,
  onItsPlatform,
  socialLink,
  type UpdateRichProfile,
  type ProfilePeopleKind,
  type ProfilePeopleList,
  COVER_UPLOAD_MAX_BYTES,
  ChangeEmailRequestSchema,
  DEFAULT_COVER_FRAMING,
  LEGACY_COVER_SIZE,
  imageDimensions,
  parseCoverFraming,
  type CoverInfo,
  DEFAULT_PROFILE_MODES,
  DEFAULT_PROFILE_VISIBILITY,
  EMPTY_PROFILE_SECTIONS,
  EndorseSkillSchema,
  PROFILE_MODES,
  ProfileUploadSchema,
  landingMode,
  type ProfileMode,
  type ProfileModes,
  type SkillEndorsement,
  MAX_BANNER_BYTES,
  MAX_COMPLETE_IDS,
  PROFILE_FIELDS,
  SECTION_FIELD,
  SetBannerRequestSchema,
  ProfileDraftSchema,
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
import { NetworkSettingsService } from '../network/network-settings.service.js';
import { NetworkService } from '../network/network.service.js';
import { DiscoveryIndexer, photoAudience, toPerson, withPick } from '../network/discovery-index.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { ProfileCompletionService } from './profile-completion.service.js';
import { TextGuard } from '../safety/text-guard.service.js';
import { ProfileIdentityService, shownAttributes, shownBadge } from './profile-identity.service.js';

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

/** Lines of a profile that are choices, dates and ids, or have their own place and audience. */
const NOT_WORDS =
  /^(phone|socials|privacy|visibility|bannerFraming|birthday|look|photo|defaultMode|media|color|network|from|to|start|end|date|issued|expires|year|month|code)$|(Id|At|Date|Year|Month)$/;
/** Everything on a profile that others read as words or open as a link. */
function profileWords(req: UpdateRichProfile): string[] {
  const out = (req.socials ?? []).flatMap((s) => [
    s.label ?? '',
    s.description ?? '',
    onItsPlatform(s) ? '' : (socialLink(s.network, s.value) ?? s.value),
  ]);
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) if (!NOT_WORDS.test(k)) walk(x);
  };
  walk(req);
  return out;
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

/** Your CareerSpace / SocialSphere settings with defaults filled in. */
export function modesOf(user: Pick<UserDoc, 'profileModes'>): ProfileModes {
  const m = user.profileModes;
  return {
    defaultMode: m?.defaultMode ?? DEFAULT_PROFILE_MODES.defaultMode,
    photo: { ...DEFAULT_PROFILE_MODES.photo, ...(m?.photo ?? {}) },
    banner: { ...DEFAULT_PROFILE_MODES.banner, ...(m?.banner ?? {}) },
    link: { ...DEFAULT_PROFILE_MODES.link, ...(m?.link ?? {}) },
    look: { ...DEFAULT_PROFILE_MODES.look, ...(m?.look ?? {}) },
  };
}

function modeParam(mode: string): ProfileMode {
  if (!(PROFILE_MODES as readonly string[]).includes(mode)) throw notFound('Profile mode');
  return mode as ProfileMode;
}

/** Whether a viewer in the given relation may see a part with this audience. */
export function audienceAllows(
  audience: ProfileAudience,
  rel: Parameters<typeof audienceSees>[1],
): boolean {
  return audienceSees(audience, rel);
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
const CONTACT_FIELDS: ProfileField[] = ['contact', 'phone', 'websites', 'socials'];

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
    private readonly attachments: AttachmentsService,
    private readonly console: NetworkSettingsService,
    private readonly completion: ProfileCompletionService,
    private readonly identity: ProfileIdentityService,
    private readonly guard: TextGuard,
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
      const [conn, follow, blocks] = await Promise.all([
        t.network_connections.findOne({ userId: ownerId, otherUserId: ctx.userId }),
        t.network_follows.findOne({
          followerId: ctx.userId,
          targetType: 'user',
          targetId: ownerId,
        }),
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
        following: !!follow,
        blocked: blocks.length > 0,
        blockedByMe: blocks.some((b) => b.userId === ctx.userId),
        blockedMe: blocks.some((b) => b.userId === ownerId),
      };
    }
    // At work a blocked colleague still sees the profile, so a block can't be read off it.
    const [m, mine] = await Promise.all([
      t.memberships.findOne({ userId: ctx.userId }, { projection: { role: 1 } }),
      t.network_blocks.findOne({ userId: ctx.userId, blockedUserId: ownerId }),
    ]);
    return {
      self,
      connection: !!m && m.role !== 'guest',
      blocked: false,
      blockedByMe: !!mine,
    };
  }

  private async build(
    ctx: TenantContext,
    user: UserDoc,
    net: NetworkProfileDoc | null,
    rel: {
      self: boolean;
      connection: boolean;
      following?: boolean;
      /** A connection this person picked. */
      selected?: boolean;
      blocked: boolean;
      blockedByMe?: boolean;
      /** A private account the viewer doesn't follow and isn't connected to. */
      privateLocked?: boolean;
      /** false: how somebody without an account sees it. */
      signedIn?: boolean;
    },
  ): Promise<RichProfile> {
    const privacy = await this.privacyOf(user, net);
    const vis = { ...DEFAULT_PROFILE_VISIBILITY, ...(user.profileVisibility ?? {}) };
    rel = { selected: vis.selectedUserIds.includes(ctx.userId), ...rel };
    const limited = profileLimited(vis, ctx.userId, rel);
    // Nobody sees contact details of members of MADP's panels (docs/panel-network.md).
    const can = (f: ProfileField) =>
      !limited && !(net?.panel && CONTACT_FIELDS.includes(f)) && audienceAllows(privacy[f], rel);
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
    const options = await this.identity.options();
    const showOrg = net ? net.privacy.showOrganization && can('work') && can('company') : true;
    return {
      userId: user._id,
      displayName:
        net && !audienceSees(net.privacy.fullName ?? 'everyone', rel)
          ? shortName(net.displayName)
          : (net?.displayName ?? user.displayName),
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
      // Each handle has its own audience too (docs/identity.md → External accounts).
      socials: can('socials')
        ? ((user.socials ?? []) as SocialAccount[]).filter(
            (a) =>
              rel.self ||
              !a.audience ||
              (a.audience !== 'only_me' && audienceSees(a.audience, rel)),
          )
        : [],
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
      identity: {
        landing: landingMode(modesOf(user).defaultMode, {
          self: rel.self,
          connection: rel.connection,
          workspace: !net,
        }),
        photos: this.modePhotos(user, canPhoto),
        banners: this.modeBanners(user, can('banner')),
        links: can('websites') ? modesOf(user).link : { career: null, social: null },
        looks: modesOf(user).look,
      },
      endorsements: can('skills') && !limited ? await this.endorsements(ctx, user, !!net) : [],
      media: limited ? {} : await this.mediaLinks(user, can),
      attributes: can('attributes')
        ? shownAttributes(user.profileIdentity, new Map(options.attributes.map((a) => [a.id, a])))
        : [],
      badge: limited ? null : shownBadge(user.profileIdentity?.badge, options, rel),
      basics: limited ? [] : this.identity.openBasics(user, rel),
    };
  }

  /**
   * The privacy that applies: in the Network a photo that comes from work keeps the audience it
   * has there until the person chooses one here.
   */
  private async privacyOf(user: UserDoc, net: NetworkProfileDoc | null) {
    const own = profilePrivacyOf(user.profilePrivacy);
    if (!net?.homeTenantId || !net.homeUserId || user.profilePrivacy?.photo) return own;
    const home = await this.db
      .for(net.homeTenantId)
      .users.findOne({ _id: net.homeUserId }, { projection: { profilePrivacy: 1 } });
    return { ...own, photo: photoAudience(user, home) };
  }

  /** Each mode's own photo, when it has one and the photo's audience allows it. */
  private modePhotos(user: UserDoc, canPhoto: boolean): Record<ProfileMode, string | null> {
    const modes = modesOf(user);
    const out = { career: null, social: null } as Record<ProfileMode, string | null>;
    for (const m of PROFILE_MODES) {
      const key = user.modePhotoKeys?.[m];
      if (canPhoto && modes.photo[m] === 'own' && key)
        out[m] = `/v1/avatars/${user.tenantId}/${key}`;
    }
    return out;
  }

  /** Each mode's own cover, when it has one and covers are visible to the viewer. */
  private modeBanners(user: UserDoc, canBanner: boolean) {
    const modes = modesOf(user);
    const out = { career: null, social: null } as NonNullable<
      NonNullable<RichProfile['identity']>['banners']
    >;
    for (const m of PROFILE_MODES) {
      const b = user.modeBanners?.[m];
      if (canBanner && modes.banner[m] === 'own' && b)
        out[m] = {
          url: `/v1/avatars/${user.tenantId}/${b.key}`,
          framing: { ...DEFAULT_COVER_FRAMING, ...b.framing, ...(b.size ?? LEGACY_COVER_SIZE) },
        };
    }
    return out;
  }

  /** Signed links for the profile files in sections the viewer may see. */
  private async mediaLinks(user: UserDoc, can: (f: ProfileField) => boolean) {
    const s = (user.profileSections ?? {}) as Partial<ProfileSections>;
    const ids = [
      ...(can('projects')
        ? (s.projects ?? []).flatMap((p) => p.media.map((m) => m.attachmentId))
        : []),
      ...(can('work') && can('company')
        ? (s.experience ?? []).map((e) => e.logoId).filter((x): x is string => !!x)
        : []),
    ];
    if (!ids.length) return {};
    const urls = await this.attachments.stableSignedUrls(user.tenantId, ids);
    const out: Record<string, { url: string; mimeType: string }> = {};
    for (const [id, u] of urls) out[id] = { url: u.url, mimeType: u.mimeType };
    return out;
  }

  /** Endorsements per skill the owner still lists, most endorsed first. */
  private async endorsements(
    ctx: TenantContext,
    user: UserDoc,
    network: boolean,
  ): Promise<SkillEndorsement[]> {
    const skills = ((user.profileSections ?? {}) as Partial<ProfileSections>).skills ?? [];
    if (!skills.length) return [];
    const t = this.db.for(user.tenantId);
    const rows = await t.profile_endorsements
      .find({ ownerId: user._id }, { sort: { createdAt: -1 }, limit: 2000 })
      .toArray();
    const byKey = new Map<string, typeof rows>();
    for (const r of rows) byKey.set(r.skill, [...(byKey.get(r.skill) ?? []), r]);
    const sample = [
      ...new Set([...byKey.values()].flatMap((l) => l.slice(0, 3).map((r) => r.endorserId))),
    ];
    const cards = await this.personCards(user.tenantId, sample, network);
    return skills
      .map((skill) => {
        const list = byKey.get(skill.toLowerCase()) ?? [];
        return {
          skill,
          count: list.length,
          byMe: list.some((r) => r.endorserId === ctx.userId),
          people: list
            .slice(0, 3)
            .map((r) => cards.get(r.endorserId))
            .filter((c): c is NonNullable<typeof c> => !!c),
        };
      })
      .sort((a, b) => b.count - a.count);
  }

  private async personCards(tenantId: string, ids: string[], network: boolean) {
    const out = new Map<
      string,
      { userId: string; displayName: string; avatarUrl: string | null }
    >();
    if (!ids.length) return out;
    const t = this.db.for(tenantId);
    if (network) {
      const rows = await t.network_profiles.find({ userId: { $in: ids } }).toArray();
      for (const r of rows) {
        const p = toPerson(r);
        out.set(r.userId, {
          userId: p.userId,
          displayName: p.displayName,
          avatarUrl: p.avatarUrl ?? null,
        });
      }
      return out;
    }
    const rows = await t.users
      .find({ _id: { $in: ids } }, { projection: { displayName: 1, avatarKey: 1 } })
      .toArray();
    for (const r of rows)
      out.set(r._id, {
        userId: r._id,
        displayName: r.displayName,
        avatarUrl: r.avatarKey ? `/v1/avatars/${tenantId}/${r.avatarKey}` : null,
      });
    return out;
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
      out[k] =
        k !== 'experience'
          ? v
          : sortExperience(v as Experience[]).map((e) =>
              // What they do without where: no name, no website and no logo that gives it away.
              can('company') ? e : { ...e, company: '', companyUrl: null, logoId: null },
            );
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

  /** Who among these people has the blue tick: a complete profile, not a checked identity. */
  @Get('profiles/complete')
  async complete(
    @Ctx() ctx: TenantContext,
    @Query('ids') ids = '',
  ): Promise<{ userIds: string[] }> {
    const list = [...new Set(String(ids).split(','))]
      .filter((id) => /^[a-f0-9]{24}$/.test(id))
      .slice(0, MAX_COMPLETE_IDS);
    return { userIds: await this.completion.among(ctx, list) };
  }

  /** Your Work, Social and Spare time parts: what is done and what is missing. */
  @Get('me/profile/completion')
  myCompletion(@Ctx() ctx: TenantContext) {
    return this.completion.mine(ctx);
  }

  @Post('me/profile/completion/celebrated')
  @HttpCode(204)
  async celebrated(@Ctx() ctx: TenantContext): Promise<void> {
    await this.completion.celebrated(ctx);
  }

  /** What you filled in and have not published yet. Nobody else ever gets it. */
  @Get('me/profile/draft')
  async draft(@Ctx() ctx: TenantContext) {
    return { draft: await this.completion.draft(ctx) };
  }

  @Put('me/profile/draft')
  @HttpCode(204)
  async saveDraft(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<void> {
    await this.completion.saveDraft(ctx, parse(ProfileDraftSchema, body));
  }

  @Delete('me/profile/draft')
  @HttpCode(204)
  async dropDraft(@Ctx() ctx: TenantContext): Promise<void> {
    await this.completion.saveDraft(ctx, null);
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
      !!net?.privacy.privateAccount && !rel.self && !rel.connection && !rel.following;
    const profile = await this.build(ctx, user, net, { ...rel, privateLocked });
    if (!network) return profile;
    const all = profile.limited && !profile.privateAccount ? null : await this.stats(ctx, id);
    const seen = withPick(net?.discovery, { ...rel, following: !!rel.following }, ctx.userId);
    const stats = all && net ? this.network.shownCounts(net, all, seen) : all;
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
      if (p.limited || p.stats?.[k] === null) throw forbidden('This list is private');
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
      privacy: await this.privacyOf(user, net),
      visibility: { ...DEFAULT_PROFILE_VISIBILITY, ...(user.profileVisibility ?? {}) },
      modes: modesOf(user),
    };
  }

  /**
   * Your own profile the way somebody else gets it, built by the same code: as anyone without an
   * account (`public`), a SampConnect user (`member`), a follower, a connection, or a
   * connection that was picked (`selected`).
   */
  @Get('me/profile/preview')
  async preview(@Ctx() ctx: TenantContext, @Query('as') as = 'member'): Promise<RichProfile> {
    if (!['public', 'member', 'follower', 'connection', 'selected'].includes(as))
      throw new AppError(
        'VALIDATION_FAILED',
        'as must be public, member, follower, connection or selected',
      );
    const { user, net } = await this.load(ctx, ctx.userId);
    const connection = as === 'connection' || as === 'selected';
    const following = as === 'follower';
    const profile = await this.build(ctx, user, net, {
      self: false,
      connection,
      following,
      selected: as === 'selected',
      blocked: false,
      signedIn: as !== 'public',
      privateLocked: !!net?.privacy.privateAccount && !connection && !following,
    });
    if (!net) return profile;
    const all = profile.limited && !profile.privateAccount ? null : await this.stats(ctx, user._id);
    const seen = {
      self: false,
      connection,
      following,
      selected: as === 'selected',
      signedIn: as !== 'public',
    };
    return { ...profile, stats: all && this.network.shownCounts(net, all, seen) };
  }

  @Patch('me/profile/full')
  async update(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<MyRichProfile> {
    const req = parse(UpdateRichProfileSchema, body);
    const { network, user, net } = await this.load(ctx, ctx.userId);
    if (
      net?.panel &&
      (req.phone ||
        req.socials?.length ||
        req.websites?.length ||
        [
          ...(req.featured ?? []),
          ...(req.publications ?? []),
          ...(req.awards ?? []),
          ...(req.certifications ?? []),
        ].some((x) => x.url) ||
        req.projects?.some((x) => x.links.length || x.media.length) ||
        Object.values(req.modes?.link ?? {}).some(Boolean))
    )
      throw forbidden('Contact details can’t be added to a profile here');
    if (await this.inNetwork(ctx))
      await this.guard.check(ctx, { surface: 'profile', texts: profileWords(req) });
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
    // Project files and company logos must be your own finished profile uploads.
    const stored = (user.profileSections ?? {}) as Partial<ProfileSections>;
    const filesOf = (x: Partial<ProfileSections>) => [
      ...(x.projects ?? []).flatMap((p) => p.media.map((m) => m.attachmentId)),
      ...(x.experience ?? []).map((e) => e.logoId).filter((v): v is string => !!v),
    ];
    let dropped: string[] = [];
    if (req.projects !== undefined || req.experience !== undefined) {
      const next = {
        projects: req.projects ?? stored.projects ?? [],
        experience: req.experience ?? stored.experience ?? [],
      } as Partial<ProfileSections>;
      const before = new Set(filesOf(stored));
      const after = [...new Set(filesOf(next))];
      const added = after.filter((id) => !before.has(id));
      if (added.length) {
        const ok = await t.attachments.countDocuments({
          _id: { $in: added },
          uploaderId: ctx.userId,
          conversationId: `profile:${ctx.userId}`,
          status: 'ready',
          deletedAt: null,
        });
        if (ok !== added.length)
          throw new AppError('VALIDATION_FAILED', 'A project file is missing. Upload it again.');
      }
      const keep = new Set(after);
      dropped = [...before].filter((id) => !keep.has(id));
    }
    if (req.modes) {
      const cur = modesOf(user);
      $set.profileModes = {
        defaultMode: req.modes.defaultMode ?? cur.defaultMode,
        photo: { ...cur.photo, ...(req.modes.photo ?? {}) },
        banner: cur.banner,
        link: { ...cur.link, ...(req.modes.link ?? {}) },
        look: { ...cur.look, ...(req.modes.look ?? {}) },
      } satisfies ProfileModes;
    }
    if (req.bannerFraming !== undefined) {
      if (!user.bannerKey)
        throw new AppError('VALIDATION_FAILED', 'Add a cover photo before framing it');
      $set.bannerFraming = req.bannerFraming;
    }
    if (req.privacy) {
      const before = await this.privacyOf(user, net);
      if (net) await this.console.assertAudiences(before, req.privacy);
      $set.profilePrivacy = { ...before, ...req.privacy };
    }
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
    await this.identity.afterProfile(ctx, req, fields);
    if (fields.length) await this.identity.changed(ctx, network, fields);
    // Files no longer on the profile are deleted (and stop counting toward storage).
    if (dropped.length) {
      const rows = await t.attachments
        .find({ _id: { $in: dropped }, conversationId: `profile:${ctx.userId}` })
        .toArray();
      for (const a of rows) await this.attachments.erase(ctx.tenantId, a, ctx.userId);
    }
    return this.mine(ctx);
  }

  /**
   * Upload ticket for a CareerSpace file (project picture, video or document, company logo).
   * Then PUT the bytes to `uploadUrl`, POST /v1/uploads/:id/complete, and add the id to a
   * project's `media` or an experience's `logoId`. Counts toward your storage.
   */
  @Post('me/profile/uploads')
  @HttpCode(201)
  async profileUpload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    const req = parse(ProfileUploadSchema, body);
    return this.attachments.createScopedUpload(ctx, `profile:${ctx.userId}`, req);
  }

  /** A photo just for CareerSpace or SocialSphere (raw PNG, JPEG or WebP, up to 2.5 MB). */
  @Put('me/mode-photo/:mode')
  async setModePhoto(
    @Ctx() ctx: TenantContext,
    @Param('mode') mode: string,
    @Req() req: Request,
  ): Promise<MyRichProfile> {
    const m = modeParam(mode);
    const data = await readRawBody(req, COVER_UPLOAD_MAX_BYTES);
    const mimeType = sniffImage(data);
    if (!mimeType) throw new AppError('VALIDATION_FAILED', 'Use a PNG, JPEG or WebP image');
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
    const user = await t.users.findOne({ _id: ctx.userId });
    if (!user) throw notFound('Person');
    const prev = user.modePhotoKeys?.[m];
    const modes = modesOf(user);
    await t.users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          [`modePhotoKeys.${m}`]: key,
          profileModes: { ...modes, photo: { ...modes.photo, [m]: 'own' } },
        },
      },
    );
    if (prev) await t.user_avatars.deleteMany({ _id: prev });
    await this.identity.changed(ctx, await this.inNetwork(ctx), [`photo.${m}`]);
    return this.mine(ctx);
  }

  /** Back to the main profile photo for that mode. */
  @Delete('me/mode-photo/:mode')
  async removeModePhoto(
    @Ctx() ctx: TenantContext,
    @Param('mode') mode: string,
  ): Promise<MyRichProfile> {
    const m = modeParam(mode);
    const t = this.db.for(ctx.tenantId);
    const user = await t.users.findOne({ _id: ctx.userId });
    if (!user) throw notFound('Person');
    const prev = user.modePhotoKeys?.[m];
    const modes = modesOf(user);
    await t.users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          [`modePhotoKeys.${m}`]: null,
          profileModes: { ...modes, photo: { ...modes.photo, [m]: 'main' } },
        },
      },
    );
    if (prev) await t.user_avatars.deleteMany({ _id: prev });
    await this.identity.changed(ctx, await this.inNetwork(ctx), [`photo.${m}`]);
    return this.mine(ctx);
  }

  /**
   * A cover just for CareerSpace or SocialSphere: the whole picture as the raw body (PNG, JPEG
   * or WebP, up to 2.5 MB) with its framing in the query (x, y, zoom, fit), like the main cover.
   */
  @Put('me/mode-banner/:mode')
  async setModeBanner(
    @Ctx() ctx: TenantContext,
    @Param('mode') mode: string,
    @Req() req: Request,
    @Query() query: Record<string, unknown>,
  ): Promise<MyRichProfile> {
    const m = modeParam(mode);
    const data = await readRawBody(req, COVER_UPLOAD_MAX_BYTES);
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
    const user = await t.users.findOne({ _id: ctx.userId });
    if (!user) throw notFound('Person');
    const prev = user.modeBanners?.[m]?.key;
    const modes = modesOf(user);
    await t.users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          [`modeBanners.${m}`]: {
            key,
            framing: parseCoverFraming(query),
            size,
          },
          profileModes: { ...modes, banner: { ...modes.banner, [m]: 'own' } },
        },
      },
    );
    if (prev) await t.user_avatars.deleteMany({ _id: prev });
    await this.identity.changed(ctx, await this.inNetwork(ctx), [`banner.${m}`]);
    return this.mine(ctx);
  }

  /** Back to the main cover for that mode. */
  @Delete('me/mode-banner/:mode')
  async removeModeBanner(
    @Ctx() ctx: TenantContext,
    @Param('mode') mode: string,
  ): Promise<MyRichProfile> {
    const m = modeParam(mode);
    const t = this.db.for(ctx.tenantId);
    const user = await t.users.findOne({ _id: ctx.userId });
    if (!user) throw notFound('Person');
    const prev = user.modeBanners?.[m]?.key;
    const modes = modesOf(user);
    await t.users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          [`modeBanners.${m}`]: null,
          profileModes: { ...modes, banner: { ...modes.banner, [m]: 'main' } },
        },
      },
    );
    if (prev) await t.user_avatars.deleteMany({ _id: prev });
    await this.identity.changed(ctx, await this.inNetwork(ctx), [`banner.${m}`]);
    return this.mine(ctx);
  }

  /**
   * Endorse one of someone's skills (CareerSpace). Only their connections (colleagues in a
   * workspace) can, once per skill, and only skills they list and let you see.
   */
  @Put('me/endorsements/:userId')
  async endorse(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ): Promise<SkillEndorsement[]> {
    const { skill } = parse(EndorseSkillSchema, body);
    if (userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You can’t endorse yourself');
    const p = await this.get(ctx, userId);
    if (p.limited || !p.isConnection) throw forbidden('Connect with them to endorse their skills');
    const listed = p.sections.skills.find((s) => s.toLowerCase() === skill.toLowerCase());
    if (!listed) throw notFound('Skill');
    await this.db
      .for(ctx.tenantId)
      .profile_endorsements.updateOne(
        { ownerId: userId, skill: listed.toLowerCase(), endorserId: ctx.userId },
        { $setOnInsert: { createdAt: new Date() } },
        { upsert: true },
      );
    return this.endorsedNow(ctx, userId);
  }

  @Delete('me/endorsements/:userId/:skill')
  async unendorse(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Param('skill') skill: string,
  ): Promise<SkillEndorsement[]> {
    const { skill: s } = parse(EndorseSkillSchema, { skill });
    await this.db.for(ctx.tenantId).profile_endorsements.deleteMany({
      ownerId: userId,
      skill: s.toLowerCase(),
      endorserId: ctx.userId,
    });
    return this.endorsedNow(ctx, userId);
  }

  private async endorsedNow(ctx: TenantContext, userId: string) {
    const network = await this.inNetwork(ctx);
    const user = await this.db.for(ctx.tenantId).users.findOne({ _id: userId });
    if (!user) throw notFound('Person');
    // The owner's devices refresh their counts.
    this.realtime.toUser(ctx.tenantId, userId, 'directory:updated', { userId });
    return this.endorsements(ctx, user, network);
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
    await this.identity.changed(ctx, await this.inNetwork(ctx), ['banner']);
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
      await this.identity.changed(ctx, await this.inNetwork(ctx), ['banner']);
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
    await this.identity.changed(ctx, network, ['email']);
    return this.mine(ctx);
  }
}
