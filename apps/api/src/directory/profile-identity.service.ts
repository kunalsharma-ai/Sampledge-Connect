import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Collection, Db, Filter } from 'mongodb';
import {
  AskVerificationSchema,
  BASIC_FIELDS,
  BASIC_FIELD_IDS,
  DEFAULT_ATTRIBUTES,
  DEFAULT_BADGES,
  DecideVerificationSchema,
  ProfileOptionsSchema,
  SetBadgeSchema,
  UpdateAttributesSchema,
  UpdateBasicsSchema,
  UpdateProfileOptionsSchema,
  basicProblem,
  cleanBasic,
  countryByCode,
  headlineFrom,
  isSensitiveGroup,
  profilePrivacyOf,
  searchAttributes,
  toE164,
  type Attribute,
  type BadgeColor,
  type BasicAudience,
  type BasicChange,
  type BasicFieldId,
  type MyAttributes,
  type MyBadge,
  type MyBasic,
  type MyBasics,
  type MyProfileIdentity,
  type PanelBasic,
  type Place,
  type ProfileAudience,
  type ProfileOptions,
  type ProfileSections,
  type ShownAttribute,
  type ShownBadge,
  type ShownBasic,
  type VerificationRequest,
  PEOPLE_FILTERS,
  PEOPLE_SEGMENTS,
} from '@sampledge/contracts';
import { TextGuard } from '../safety/text-guard.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { MONGO_DB } from '../database/database.module.js';
import type { NetworkProfileDoc, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { decryptSecret, encryptSecret } from '../integration-settings/cipher.js';
import { DiscoveryIndexer } from '../network/discovery-index.js';
import { NetworkService } from '../network/network.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';

/** What `profileBasics.sealed` holds. */
interface Sealed {
  /** The panel's answers, as MADP sent them last. */
  panel: Partial<Record<BasicFieldId, PanelBasic>>;
  /** What the person wrote themselves; `v: null` means they emptied the line. */
  own: Partial<Record<BasicFieldId, { v: string | null; at: string }>>;
  /** Newest first. */
  log: BasicChange[];
}
const LOG_MAX = 60;
const OPTIONS_TTL_MS = 30_000;
const DAY_MS = 86_400_000;
type OptionsDoc = { _id: 'options' } & Partial<ProfileOptions>;

const open = (b: UserDoc['profileBasics']): Sealed => {
  const empty: Sealed = { panel: {}, own: {}, log: [] };
  return b?.sealed ? { ...empty, ...(JSON.parse(decryptSecret(b.sealed)) as Sealed) } : empty;
};
const sectionsOf = (u: UserDoc) => (u.profileSections ?? {}) as Partial<ProfileSections>;
const simple = (a: ProfileAudience): BasicAudience =>
  a === 'everyone' || a === 'members'
    ? 'everyone'
    : a === 'nobody' || a === 'hidden'
      ? 'nobody'
      : 'connections';
const two = (n: number) => String(n).padStart(2, '0');
const sees = (a: BasicAudience, rel: { self: boolean; connection: boolean }) =>
  rel.self || a === 'everyone' || (a === 'connections' && rel.connection);

/** The badge somebody else may see now; null when it is off, over or not for them. */
export function shownBadge(
  b: NonNullable<UserDoc['profileIdentity']>['badge'],
  options: Pick<ProfileOptions, 'badges' | 'badgesOn' | 'customBadges'>,
  rel: { self: boolean; connection: boolean },
  now = Date.now(),
): ShownBadge | null {
  if (!b?.on || !options.badgesOn || (b.expiresAt && b.expiresAt.getTime() <= now)) return null;
  if (!sees(b.audience, rel)) return null;
  const o = options.badges.find((x) => x.id === b.kind && x.active);
  if (b.kind === 'custom' ? !options.customBadges || !b.text : !o) return null;
  return {
    text: b.kind === 'custom' ? b.text! : o!.label,
    style: b.style,
    color: b.color as BadgeColor,
    meanings: b.kind === 'custom' ? [] : o!.meanings,
  };
}

/** Somebody's attributes from the list as it is now, the main one first. */
export function shownAttributes(
  identity: UserDoc['profileIdentity'],
  list: ReadonlyMap<string, Attribute>,
): ShownAttribute[] {
  return [identity?.primary, ...(identity?.secondary ?? [])].flatMap((id) => {
    const a = id ? list.get(id) : undefined;
    if (!a?.active || (isSensitiveGroup(a.group) && !identity?.sensitiveOkAt)) return [];
    return [
      {
        id: a.id,
        label: a.label,
        group: a.group,
        credential: !a.credential
          ? null
          : identity?.verification?.[a.id]?.state === 'verified'
            ? ('verified' as const)
            : ('self_declared' as const),
      },
    ];
  });
}

/**
 * Basic information, attributes and the status badge of a profile (docs/profiles.md). The same in
 * SampConnect and inside the panels.
 */
@Injectable()
export class ProfileIdentityService {
  private readonly log = new Logger('ProfileIdentity');
  private readonly config: Collection<OptionsDoc>;
  private cached: { at: number; value: ProfileOptions } | null = null;

  constructor(
    @Inject(MONGO_DB) mongo: Db,
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly tenant: NetworkTenant,
    private readonly network: NetworkService,
    private readonly indexer: DiscoveryIndexer,
    private readonly safety: SafetyService,
    private readonly guard: TextGuard,
    private readonly limits: RateLimitService,
  ) {
    this.config = mongo.collection('profile_options');
    indexer.identityOf = async (user) => {
      const o = await this.options();
      return {
        attributes: shownAttributes(
          user.profileIdentity,
          new Map(o.attributes.map((a) => [a.id, a])),
        ),
        badge: shownBadge(user.profileIdentity?.badge, o, { self: true, connection: true }),
        badgeAudience: user.profileIdentity?.badge?.audience ?? 'everyone',
        badgeUntil: user.profileIdentity?.badge?.expiresAt ?? null,
        basics: this.openBasics(user, { self: false, connection: false }),
        words: [user.profileIdentity?.primary, ...(user.profileIdentity?.secondary ?? [])].flatMap(
          (id) => o.attributes.find((a) => a.id === id && a.active)?.words ?? [],
        ),
      };
    };
  }

  // ─── what MADP decides ──────────────────────────────────────────────────────

  async options(): Promise<ProfileOptions> {
    if (this.cached && Date.now() - this.cached.at < OPTIONS_TTL_MS) return this.cached.value;
    const doc = await this.config.findOne({ _id: 'options' });
    const value = ProfileOptionsSchema.parse({
      attributes: doc?.attributes ?? DEFAULT_ATTRIBUTES,
      badges: doc?.badges ?? DEFAULT_BADGES,
      badgesOn: doc?.badgesOn ?? true,
      customBadges: doc?.customBadges ?? true,
      verificationOn: doc?.verificationOn ?? true,
      segments: doc?.segments ?? [...PEOPLE_SEGMENTS],
      peopleFilters: doc?.peopleFilters ?? [...PEOPLE_FILTERS],
    });
    this.cached = { at: Date.now(), value };
    return value;
  }

  async saveOptions(body: unknown, by: string): Promise<ProfileOptions> {
    const patch = parse(UpdateProfileOptionsSchema, body);
    const before = await this.options();
    if (Object.keys(patch).length)
      await this.config.updateOne({ _id: 'options' }, { $set: patch }, { upsert: true });
    this.cached = null;
    const now = await this.options();
    await this.audit.record({
      tenantId: await this.tenant.id(),
      actorId: null,
      action: 'profile_options.updated',
      target: { type: 'settings', id: 'profile_options' },
      metadata: { by, fields: Object.keys(patch) },
    });
    // Cards and search follow at once: a renamed or closed attribute stands on many profiles.
    const changed = [
      ...before.attributes.filter(
        (a) => JSON.stringify(a) !== JSON.stringify(now.attributes.find((b) => b.id === a.id)),
      ),
    ].map((a) => a.id);
    const where: Filter<UserDoc>[] = [];
    if (changed.length)
      where.push(
        { 'profileIdentity.primary': { $in: changed } },
        { 'profileIdentity.secondary': { $in: changed } },
      );
    if (patch.badges || patch.badgesOn !== undefined || patch.customBadges !== undefined)
      where.push({ 'profileIdentity.badge.on': true } as Filter<UserDoc>);
    if (where.length)
      void this.reindexAll({ $or: where } as Filter<UserDoc>).catch((e) =>
        this.log.warn(`reindex after options: ${String(e)}`),
      );
    return now;
  }

  private async reindexAll(where: Filter<UserDoc>) {
    const net = await this.tenant.scoped();
    for await (const u of net.users.find(where, { projection: { _id: 1 } }))
      await this.indexer.reindex(u._id);
  }

  // ─── basic information ──────────────────────────────────────────────────────

  private async load(ctx: Pick<TenantContext, 'tenantId' | 'userId'>) {
    const t = this.db.for(ctx.tenantId);
    const network = await this.tenant.isNetwork(ctx.tenantId);
    const [user, net] = await Promise.all([
      t.users.findOne({ _id: ctx.userId }),
      network ? t.network_profiles.findOne({ userId: ctx.userId }) : null,
    ]);
    if (!user || (network && !net)) throw notFound('Person');
    return { t, network, user, net };
  }

  /**
   * Lines that already have a place on the profile are read from there: the city and country, and for
   * somebody without a panel the e-mail address and phone number of the account.
   */
  private onProfile(
    user: UserDoc,
    net: NetworkProfileDoc | null,
  ): Partial<Record<BasicFieldId, { v: string | null; audience: BasicAudience; fixed?: boolean }>> {
    const s = sectionsOf(user);
    const privacy = profilePrivacyOf(user.profilePrivacy);
    const place = simple(privacy.location);
    return {
      country: { v: s.place?.country ?? null, audience: place },
      city: { v: s.place?.city ?? null, audience: place },
      ...(net?.panel
        ? {}
        : {
            email: {
              v: net ? net.email : user.email,
              audience: simple(privacy.contact),
              fixed: true,
            },
            mobile: { v: (net ? net.phone : user.phone) ?? null, audience: simple(privacy.phone) },
          }),
    };
  }

  private lines(user: UserDoc, net: NetworkProfileDoc | null): MyBasic[] {
    const sealed = open(user.profileBasics);
    const profile = this.onProfile(user, net);
    const s = sectionsOf(user);
    const b = user.birthday;
    // Filled in on the profile before there was a basic information.
    const older: Partial<Record<BasicFieldId, string | null>> = {
      gender: s.gender ?? null,
      maritalStatus: s.relationship ?? null,
      dateOfBirth: b?.year ? `${b.year}-${two(b.month)}-${two(b.day)}` : null,
      state: s.place?.region ?? null,
    };
    const privacy = profilePrivacyOf(user.profilePrivacy);
    const olderAudience: Partial<Record<BasicFieldId, ProfileAudience>> = {
      gender: privacy.personal,
      maritalStatus: privacy.personal,
      dateOfBirth: privacy.birthday,
      state: privacy.location,
    };
    return BASIC_FIELD_IDS.map((id) => {
      const panel = sealed.panel[id];
      const own = sealed.own[id];
      const here = profile[id];
      const chosen = user.profileBasics?.audiences[id];
      if (here) {
        const fromPanel = !!panel && panel.value === here.v;
        return {
          id,
          value: here.v,
          source: here.v ? (fromPanel ? 'panel' : 'you') : null,
          verified: fromPanel && panel.verified,
          at: fromPanel ? panel.at : (own?.at ?? null),
          audience: here.audience,
          panelValue: panel && !fromPanel ? panel.value : null,
          ...(here.fixed ? { fixed: true } : {}),
        };
      }
      const old = own || panel ? null : (older[id] ?? null);
      const value = own ? own.v : (panel?.value ?? old);
      const source = own || old ? (value === null ? null : 'you') : panel ? 'panel' : null;
      const widest = BASIC_FIELDS[id].widest;
      let audience = chosen ?? (old ? simple(olderAudience[id]!) : 'nobody');
      if (audience === 'everyone' && widest === 'connections') audience = 'connections';
      return {
        id,
        value,
        source,
        verified: source === 'panel' && !!panel?.verified,
        at: own?.at ?? panel?.at ?? null,
        audience,
        panelValue: own && panel && own.v !== panel.value ? panel.value : null,
      };
    });
  }

  private answer(user: UserDoc, net: NetworkProfileDoc | null): MyBasics {
    return {
      fromPanel: !!net?.panel,
      syncedAt: user.profileBasics?.panelAt?.toISOString() ?? null,
      fields: this.lines(user, net),
    };
  }

  async basics(ctx: TenantContext): Promise<MyBasics> {
    const { user, net } = await this.load(ctx);
    return this.answer(user, net);
  }

  async basicHistory(ctx: TenantContext): Promise<{ changes: BasicChange[] }> {
    const { user } = await this.load(ctx);
    return { changes: open(user.profileBasics).log };
  }

  /**
   * Lines the viewer may see, without the ones the profile shows in a place of its own (city and
   * country, birthday, e-mail address and phone number).
   */
  openBasics(user: UserDoc, rel: { self: boolean; connection: boolean }): ShownBasic[] {
    if (!user.profileBasics?.sealed) return [];
    const audiences = user.profileBasics.audiences;
    if (!rel.self && !Object.values(audiences).some((a) => a && a !== 'nobody')) return [];
    const sealed = open(user.profileBasics);
    return BASIC_FIELD_IDS.flatMap((id) => {
      if (id === 'country' || id === 'city' || id === 'dateOfBirth') return [];
      let a: BasicAudience = audiences[id] ?? 'nobody';
      if (a === 'everyone' && BASIC_FIELDS[id].widest === 'connections') a = 'connections';
      const value = sealed.own[id] ? sealed.own[id].v : sealed.panel[id]?.value;
      return value && sees(a, rel) ? [{ id, value }] : [];
    });
  }

  async updateBasics(ctx: TenantContext, body: unknown): Promise<MyBasics> {
    const req = parse(UpdateBasicsSchema, body);
    // Phone and e-mail have their own lines there, with their own audience.
    await this.guard.check(ctx, {
      surface: 'profile',
      texts: Object.entries(req.values ?? {}).flatMap(([k, v]) =>
        ['text', 'long'].includes(BASIC_FIELDS[k as BasicFieldId].kind) &&
        !['postalCode', 'address'].includes(k)
          ? [v]
          : [],
      ),
    });
    const { t, network, user, net } = await this.load(ctx);
    const sealed = open(user.profileBasics);
    const before = new Map(this.lines(user, net).map((l) => [l.id, l]));
    const audiences = { ...(user.profileBasics?.audiences ?? {}) };
    const at = new Date().toISOString();
    const $set: Record<string, unknown> = {};
    const netSet: Record<string, unknown> = {};
    const privacy: Partial<Record<'location' | 'phone' | 'contact' | 'birthday', BasicAudience>> =
      {};
    const place: Place = {
      country: null,
      region: null,
      city: null,
      ...(sectionsOf(user).place ?? {}),
    };
    const placeBefore = JSON.stringify(place);
    const touched = new Set<BasicFieldId>();

    const values = new Map<BasicFieldId, string | null>();
    for (const [k, raw] of Object.entries(req.values ?? {})) {
      const id = k as BasicFieldId;
      if (raw === undefined) continue;
      if (before.get(id)!.fixed)
        throw new AppError('VALIDATION_FAILED', `${BASIC_FIELDS[id].label} is changed in Account`);
      const v = raw === null || !raw.trim() ? null : cleanBasic(id, raw);
      if (raw?.trim() && v === null) throw new AppError('VALIDATION_FAILED', basicProblem(id));
      values.set(id, v);
    }
    for (const id of req.usePanel ?? []) if (sealed.panel[id]) values.delete(id);

    const write = (id: BasicFieldId, v: string | null) => {
      const was = before.get(id)!.value;
      if (id === 'country' || id === 'city') place[id] = v;
      else if (id === 'mobile' && !net?.panel) {
        const e164 = v ? toE164(v, user.country ?? place.country ?? null) : null;
        if (v && !e164)
          throw new AppError('VALIDATION_FAILED', 'Use a phone number with country code');
        v = e164;
        (network ? netSet : $set).phone = v;
      }
      if (was !== v) {
        touched.add(id);
        sealed.log.unshift({ id, from: was, to: v, by: 'you', at });
      }
      return v;
    };
    for (const [id, v] of values) {
      const kept = write(id, v);
      if (touched.has(id)) sealed.own[id] = { v: kept, at };
    }
    for (const id of req.usePanel ?? []) {
      const p = sealed.panel[id];
      if (!p) continue;
      write(id, p.value);
      delete sealed.own[id];
      touched.add(id);
    }
    for (const [k, a] of Object.entries(req.audiences ?? {})) {
      const id = k as BasicFieldId;
      if (!a || a === before.get(id)!.audience) continue;
      if (a === 'everyone' && BASIC_FIELDS[id].widest === 'connections')
        throw new AppError(
          'VALIDATION_FAILED',
          `${BASIC_FIELDS[id].label} can be shown to your connections at most`,
        );
      if (id === 'country' || id === 'city') privacy.location = a;
      else if (id === 'mobile' && !net?.panel) privacy.phone = a;
      else if (id === 'email' && !net?.panel) privacy.contact = a;
      else audiences[id] = a;
      touched.add(id);
    }
    if (!touched.size) return this.answer(user, net);

    // The birthday other people see (celebrations too) and the state follow their line here.
    const now = this.lines(
      {
        ...user,
        profileBasics: { sealed: encryptSecret(JSON.stringify(sealed)), audiences, panelAt: null },
      },
      net,
    );
    const line = (id: BasicFieldId) => now.find((l) => l.id === id)!;
    if (touched.has('dateOfBirth')) {
      const d = line('dateOfBirth');
      const [year, month, day] = (d.value ?? '').split('-').map(Number);
      $set.birthday =
        d.value && d.audience !== 'nobody'
          ? { day, month, year, showYear: user.birthday?.showYear ?? false }
          : null;
      privacy.birthday = d.audience;
    }
    if (touched.has('state')) {
      const d = line('state');
      place.region = d.audience === 'nobody' ? null : d.value;
      if (d.audience === 'connections' && simple(this.locationOf(user)) === 'everyone')
        // The place has one audience: the state is then only a line of its own.
        place.region = null;
    }
    // The old lines of the profile are taken over by this one.
    for (const [id, key] of [
      ['gender', 'gender'],
      ['maritalStatus', 'relationship'],
    ] as const)
      if (touched.has(id) && sectionsOf(user)[key]) {
        const d = line(id);
        if (!sealed.own[id] && !sealed.panel[id] && d.value) sealed.own[id] = { v: d.value, at };
        $set[`profileSections.${key}`] = null;
      }
    if (JSON.stringify(place) !== placeBefore)
      $set['profileSections.place'] = place.country || place.region || place.city ? place : null;
    if (Object.keys(privacy).length)
      $set.profilePrivacy = { ...profilePrivacyOf(user.profilePrivacy), ...privacy };
    sealed.log = sealed.log.slice(0, LOG_MAX);
    $set.profileBasics = {
      sealed: encryptSecret(JSON.stringify(sealed)),
      audiences,
      panelAt: user.profileBasics?.panelAt ?? null,
    };
    await t.users.updateOne({ _id: ctx.userId }, { $set });
    if (Object.keys(netSet).length)
      await t.network_profiles.updateOne(
        { userId: ctx.userId },
        { $set: { ...netSet, updatedAt: new Date() } },
      );
    await this.followHeadline(ctx);
    await this.changed(
      ctx,
      network,
      [...touched].map((x) => `basics.${x}`),
    );
    return this.basics(ctx);
  }

  private locationOf(user: UserDoc): ProfileAudience {
    return profilePrivacyOf(user.profilePrivacy).location;
  }

  /**
   * MADP sent somebody's panel answers. A verified answer is not replaced by one that is not
   * verified unless that one is newer; what the person wrote here is not touched.
   */
  async takePanel(
    userId: string,
    fields: Record<string, PanelBasic>,
  ): Promise<'saved' | 'unchanged'> {
    const net = await this.tenant.scoped();
    const user = await net.users.findOne({ _id: userId });
    if (!user) return 'unchanged';
    const sealed = open(user.profileBasics);
    const next: Sealed['panel'] = {};
    const at = new Date();
    for (const id of BASIC_FIELD_IDS) {
      const got = fields[id];
      const v = got ? cleanBasic(id, got.value) : null;
      const old = sealed.panel[id];
      if (!got || v === null) continue;
      const stale =
        !!old?.verified &&
        !got.verified &&
        old.value !== v &&
        !(got.at && old.at && Date.parse(got.at) > Date.parse(old.at));
      next[id] = stale ? old : { value: v, verified: got.verified, at: got.at ?? old?.at ?? null };
      // Only when the answer is another one: the date alone is not news.
      if (next[id].value !== old?.value && !next[id].at) next[id].at = at.toISOString();
    }
    const plain = (p: Sealed['panel']) =>
      JSON.stringify(BASIC_FIELD_IDS.map((id) => [p[id]?.value, p[id]?.verified]));
    const same = plain(next) === plain(sealed.panel);
    if (same && user.profileBasics?.panelAt) {
      await net.users.updateOne({ _id: userId }, { $set: { 'profileBasics.panelAt': at } });
      return 'unchanged';
    }
    // The first time fills the profile; that is no change of anything.
    if (user.profileBasics?.panelAt)
      for (const id of BASIC_FIELD_IDS)
        if (next[id]?.value !== sealed.panel[id]?.value)
          sealed.log.unshift({
            id,
            from: sealed.panel[id]?.value ?? null,
            to: next[id]?.value ?? null,
            by: 'panel',
            at: at.toISOString(),
          });
    sealed.panel = next;
    sealed.log = sealed.log.slice(0, LOG_MAX);
    await net.users.updateOne(
      { _id: userId },
      {
        $set: {
          profileBasics: {
            sealed: encryptSecret(JSON.stringify(sealed)),
            audiences: user.profileBasics?.audiences ?? {},
            panelAt: at,
          },
        },
      },
    );
    await this.indexer.reindex(userId);
    this.realtime.toUser(await this.tenant.id(), userId, 'directory:updated', { userId });
    return 'saved';
  }

  // ─── attributes ─────────────────────────────────────────────────────────────

  async mine(ctx: TenantContext): Promise<MyProfileIdentity> {
    const { user, net } = await this.load(ctx);
    const o = await this.options();
    const id = user.profileIdentity ?? {};
    const attributes = o.attributes.filter((a) => a.active);
    const verification: MyAttributes['verification'] = {};
    for (const [k, v] of Object.entries(id.verification ?? {}))
      verification[k] = {
        state: v.state,
        at: (v.decidedAt ?? v.askedAt).toISOString(),
        note: v.answer,
      };
    const b = id.badge;
    const known = new Set(attributes.map((a) => a.id));
    return {
      attributes: {
        primary: id.primary && known.has(id.primary) ? id.primary : null,
        secondary: (id.secondary ?? []).filter((x) => known.has(x)),
        autoHeadline: id.autoHeadline ?? !(net ? net.headline : user.headline)?.trim(),
        suggested: this.suggest(user, net, attributes),
        verification,
      },
      badge: b ? this.myBadge(b, o) : null,
      options: {
        attributes,
        badges: o.badges.filter((x) => x.active),
        badgesOn: o.badgesOn,
        customBadges: o.customBadges,
        verificationOn: o.verificationOn,
      },
    };
  }

  private myBadge(
    b: NonNullable<NonNullable<UserDoc['profileIdentity']>['badge']>,
    o: ProfileOptions,
  ): MyBadge | null {
    const option = o.badges.find((x) => x.id === b.kind && x.active);
    if (b.kind !== 'custom' && !option) return null;
    return {
      kind: b.kind,
      text: b.kind === 'custom' ? (b.text ?? '') : option!.label,
      meanings: b.kind === 'custom' ? [] : option!.meanings,
      style: b.style,
      color: b.color as BadgeColor,
      audience: b.audience,
      on: b.on && !(b.expiresAt && b.expiresAt.getTime() <= Date.now()),
      expiresAt: b.expiresAt?.toISOString() ?? null,
    };
  }

  /** From their work and hobbies. Nothing about health or caring for somebody is ever proposed. */
  private suggest(user: UserDoc, net: NetworkProfileDoc | null, list: Attribute[]): string[] {
    const taken = new Set([
      user.profileIdentity?.primary,
      ...(user.profileIdentity?.secondary ?? []),
    ]);
    const lines = new Map(this.lines(user, net).map((l) => [l.id, l.value]));
    const s = sectionsOf(user);
    const job = s.experience?.find((e) => !e.end) ?? s.experience?.[0];
    const texts = [
      job?.title,
      lines.get('occupation'),
      lines.get('specialisation'),
      lines.get('department'),
      ...(lines.get('hobbies') ?? '').split(/[,;/]/),
      ...(s.interests ?? []),
      lines.get('employmentStatus'),
      lines.get('industry'),
    ].filter((x): x is string => !!x && x.trim().length > 2);
    const usable = list.filter((a) => !isSensitiveGroup(a.group) && !taken.has(a.id));
    const out: string[] = [];
    for (const text of texts)
      for (const a of searchAttributes(usable, text.replace(/[^\p{L}\p{N} ]/gu, ' ')).slice(0, 2))
        if (!out.includes(a.id)) out.push(a.id);
    return out.slice(0, 8);
  }

  async setAttributes(ctx: TenantContext, body: unknown): Promise<MyProfileIdentity> {
    const req = parse(UpdateAttributesSchema, body);
    const { t, network, user, net } = await this.load(ctx);
    const o = await this.options();
    const list = new Map(o.attributes.filter((a) => a.active).map((a) => [a.id, a]));
    const chosen = [req.primary, ...req.secondary].filter((x): x is string => !!x);
    if (chosen.some((x) => !list.has(x)))
      throw new AppError(
        'VALIDATION_FAILED',
        'One of these attributes is not on the list any more',
      );
    const sensitive = chosen.some((x) => isSensitiveGroup(list.get(x)!.group));
    const okAt = user.profileIdentity?.sensitiveOkAt ?? null;
    if (sensitive && !okAt && !req.sensitiveOk)
      throw new AppError(
        'VALIDATION_FAILED',
        'Say yes first: this attribute tells other people something about health or care',
        { reason: 'sensitive_ok' },
      );
    const auto =
      req.autoHeadline ??
      user.profileIdentity?.autoHeadline ??
      !(net ? net.headline : user.headline)?.trim();
    await t.users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          'profileIdentity.primary': req.primary,
          'profileIdentity.secondary': req.secondary,
          'profileIdentity.autoHeadline': auto,
          // Taking the last one away takes the yes back.
          'profileIdentity.sensitiveOkAt': sensitive ? (okAt ?? new Date()) : null,
        } as never,
      },
    );
    await this.followHeadline(ctx);
    await this.changed(ctx, network, ['attributes']);
    return this.mine(ctx);
  }

  /** The headline made of the attributes and the country, unless the person writes their own. */
  private async followHeadline(ctx: TenantContext) {
    const { t, network, user, net } = await this.load(ctx);
    if (!user.profileIdentity?.autoHeadline) return;
    const o = await this.options();
    const privacy = profilePrivacyOf(user.profilePrivacy);
    // The headline is on every card: only what everybody may know goes in.
    const labels = shownAttributes(
      user.profileIdentity,
      new Map(o.attributes.map((a) => [a.id, a])),
    )
      .filter(() => privacy.attributes === 'everyone')
      .map((a) => a.label);
    const country =
      simple(privacy.location) === 'everyone'
        ? (countryByCode(sectionsOf(user).place?.country)?.name ?? null)
        : null;
    const headline = headlineFrom(labels, country);
    if ((net ? net.headline : (user.headline ?? '')) === (headline ?? '')) return;
    if (network)
      await t.network_profiles.updateOne(
        { userId: ctx.userId },
        { $set: { headline: headline ?? '', updatedAt: new Date() } },
      );
    else await t.users.updateOne({ _id: ctx.userId }, { $set: { headline } });
  }

  /** After a change of the whole profile: a headline of their own ends the automatic one. */
  async afterProfile(ctx: TenantContext, req: { headline?: string | null }, fields: string[]) {
    if (req.headline !== undefined)
      await this.db
        .for(ctx.tenantId)
        .users.updateOne(
          { _id: ctx.userId },
          { $set: { 'profileIdentity.autoHeadline': !req.headline } as never },
        );
    if (req.headline === null || fields.some((f) => /place|profilePrivacy/.test(f)))
      await this.followHeadline(ctx);
  }

  // ─── is a title real? ───────────────────────────────────────────────────────

  async askVerification(ctx: TenantContext, id: string, body: unknown): Promise<MyProfileIdentity> {
    const { note } = parse(AskVerificationSchema, body);
    await this.limits.consume('verification_ask', `${ctx.tenantId}:${ctx.userId}`);
    const o = await this.options();
    const { t, network, user } = await this.load(ctx);
    const a = o.attributes.find((x) => x.id === id && x.active);
    const mine = [user.profileIdentity?.primary, ...(user.profileIdentity?.secondary ?? [])];
    if (!o.verificationOn || !network) throw forbidden('Titles are not checked at the moment');
    if (!a?.credential || !mine.includes(id)) throw notFound('Attribute');
    const now = user.profileIdentity?.verification?.[id];
    if (now && now.state !== 'refused')
      throw new AppError('CONFLICT', 'You asked for this already');
    await t.users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          [`profileIdentity.verification.${id}`]: {
            state: 'waiting',
            note,
            askedAt: new Date(),
            decidedAt: null,
            decidedBy: null,
            answer: null,
          },
        } as never,
      },
    );
    return this.mine(ctx);
  }

  /** MADP's list: who waits, and the last hundred that were decided. */
  async verifications(): Promise<{ items: VerificationRequest[] }> {
    const net = await this.tenant.scoped();
    const o = await this.options();
    const label = new Map(o.attributes.map((a) => [a.id, a.label]));
    const users = await net.users
      .find({ 'profileIdentity.verification': { $exists: true }, status: 'active' } as never, {
        projection: { displayName: 1, 'profileIdentity.verification': 1 },
        limit: 1000,
      })
      .toArray();
    const items = users
      .flatMap((u) =>
        Object.entries(u.profileIdentity?.verification ?? {}).map(
          ([attributeId, v]): VerificationRequest => ({
            id: `${u._id}:${attributeId}`,
            userId: u._id,
            displayName: u.displayName,
            attributeId,
            label: label.get(attributeId) ?? attributeId,
            note: v.note,
            askedAt: v.askedAt.toISOString(),
            state: v.state,
            decidedAt: v.decidedAt?.toISOString() ?? null,
            decidedBy: v.decidedBy,
            answer: v.answer,
          }),
        ),
      )
      .sort(
        (a, b) =>
          Number(b.state === 'waiting') - Number(a.state === 'waiting') ||
          (b.decidedAt ?? b.askedAt).localeCompare(a.decidedAt ?? a.askedAt),
      );
    const waiting = items.filter((x) => x.state === 'waiting');
    return { items: [...waiting, ...items.slice(waiting.length, waiting.length + 100)] };
  }

  async decideVerification(id: string, body: unknown, by: string): Promise<{ ok: true }> {
    const req = parse(DecideVerificationSchema, body);
    const [userId = '', attributeId = ''] = id.split(':');
    if (!/^[a-f0-9]{24}$/.test(userId) || !/^[a-z0-9-]{2,60}$/.test(attributeId))
      throw notFound('Request');
    const net = await this.tenant.scoped();
    const at = `profileIdentity.verification.${attributeId}`;
    const r = await net.users.updateOne(
      { _id: userId, [`${at}.state`]: { $exists: true } } as never,
      {
        $set: {
          [`${at}.state`]: req.verified ? 'verified' : 'refused',
          [`${at}.decidedAt`]: new Date(),
          [`${at}.decidedBy`]: by,
          [`${at}.answer`]: req.note ?? null,
        } as never,
      },
    );
    if (!r.matchedCount) throw notFound('Request');
    await this.audit.record({
      tenantId: await this.tenant.id(),
      actorId: null,
      action: req.verified ? 'profile.title_verified' : 'profile.title_refused',
      target: { type: 'user', id: userId },
      metadata: { by, attributeId },
    });
    await this.indexer.reindex(userId);
    this.realtime.toUser(await this.tenant.id(), userId, 'directory:updated', { userId });
    return { ok: true };
  }

  // ─── status badge ───────────────────────────────────────────────────────────

  async setBadge(ctx: TenantContext, body: unknown): Promise<MyProfileIdentity> {
    const req = parse(SetBadgeSchema, body);
    const o = await this.options();
    const { t, network } = await this.load(ctx);
    if (!o.badgesOn) throw forbidden('Status badges are switched off');
    if (req.kind === 'custom') {
      if (!o.customBadges)
        throw forbidden('Your own words are switched off. Pick one of the list.');
      await this.safety.check(ctx, { surface: 'profile', texts: [req.text!] });
    } else if (!o.badges.some((b) => b.id === req.kind && b.active))
      throw new AppError('VALIDATION_FAILED', 'This badge is not on the list any more');
    await t.users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          'profileIdentity.badge': {
            kind: req.kind,
            text: req.kind === 'custom' ? req.text! : null,
            style: req.style,
            color: req.color,
            audience: req.audience,
            on: req.on,
            expiresAt: req.days ? new Date(Date.now() + req.days * DAY_MS) : null,
          },
        } as never,
      },
    );
    await this.changed(ctx, network, ['badge']);
    return this.mine(ctx);
  }

  async dropBadge(ctx: TenantContext): Promise<MyProfileIdentity> {
    const { t, network } = await this.load(ctx);
    await t.users.updateOne(
      { _id: ctx.userId },
      { $set: { 'profileIdentity.badge': null } as never },
    );
    await this.changed(ctx, network, ['badge']);
    return this.mine(ctx);
  }

  // ─── telling everybody ──────────────────────────────────────────────────────

  /** Search, cards and open screens follow a change of somebody's own profile. */
  async changed(ctx: TenantContext, network: boolean, fields: string[]) {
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
