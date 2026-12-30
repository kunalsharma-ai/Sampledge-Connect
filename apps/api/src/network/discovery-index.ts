import { Injectable, Logger } from '@nestjs/common';
import {
  DEFAULT_COVER_FRAMING,
  DEFAULT_PROFILE_PRIVACY,
  DEFAULT_PROFILE_VISIBILITY,
  LEGACY_COVER_SIZE,
  audienceSees,
  formatPlace,
  shortName,
  sortExperience,
  type BasicFieldId,
  type CareerAvailability,
  type DiscoverCard,
  type Education,
  type Experience,
  type NetworkPerson,
  type OpenToWork,
  readSearch,
  type PeopleSegment,
  type Place,
  type ProfileAudience,
  type ProfilePrivacy,
  type ProfileVisibility,
  type ShownAttribute,
  type ShownBadge,
  type ShownBasic,
} from '@sampledge/contracts';
import type { NetworkProfileDoc, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkTenant } from './network-tenant.js';

/**
 * What people search reads about one person (docs/discovery.md), kept on their network profile
 * as `discovery`. Lowercased copies are for matching, `d` is for display. Each part keeps the
 * audience it was shared with, so every search shows (and matches on) only what the viewer may
 * see: per-field privacy, the profile audience, people it's hidden from, private accounts.
 */
export interface DiscoveryDoc {
  v: 7;
  updatedAt: Date;
  name: string;
  title: string | null;
  company: string | null;
  department: string | null;
  industry: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  skills: string[];
  interests: string[];
  schools: string[];
  openToWork: boolean;
  /** Attributes, the main one first, and the status badge (docs/profiles.md). */
  attributes: ShownAttribute[];
  /** Other words people look for these attributes with. */
  attributeWords: string[];
  badge: (ShownBadge & { until: Date | null }) | null;
  /** Lines of the basic information open to everyone. */
  basics: Partial<Record<BasicFieldId, string>>;
  /** What everyone may know of their work, as it is written: from their jobs, else the basic information. */
  career: { title: string | null; department: string | null; industry: string | null };
  d: Omit<DiscoverCard, 'location'>;
  aud: {
    location: ProfileAudience;
    work: ProfileAudience;
    company: ProfileAudience;
    education: ProfileAudience;
    skills: ProfileAudience;
    interests: ProfileAudience;
    /** Headline and bio. */
    about: ProfileAudience;
    banner: ProfileAudience;
    photo: ProfileAudience;
    attributes: ProfileAudience;
    badge: 'everyone' | 'connections';
  };
  vis: ProfileVisibility['audience'];
  selected: string[];
  hiddenFrom: string[];
}

/** What {@link ProfileIdentityService} adds to somebody's index. */
export interface IndexedIdentity {
  attributes: ShownAttribute[];
  badge: ShownBadge | null;
  badgeAudience: 'everyone' | 'connections';
  badgeUntil: Date | null;
  basics: ShownBasic[];
  words: string[];
}

const low = (s: string | null | undefined) => (s && s.trim() ? s.trim().toLowerCase() : null);

/** The role someone has now: the current job, else the most recent one. */
function currentJob(list: Experience[] | undefined): Experience | null {
  if (!list?.length) return null;
  const sorted = sortExperience(list);
  return sorted.find((e) => !e.end) ?? sorted[0] ?? null;
}

/**
 * Builds the index from a network user (rich profile) and its network profile. Only what the
 * person put in this profile counts: nothing comes from their organization (its name, their job
 * title there, their work profile), so being listed never tells anybody where somebody works.
 * The one thing they share is the photo, with the privacy it has at work until they choose here.
 */
export function buildDiscovery(
  user: Pick<UserDoc, 'displayName'> & {
    profileSections?: Record<string, unknown>;
    profilePrivacy?: Partial<ProfilePrivacy> | null;
    profileVisibility?: Partial<ProfileVisibility> | null;
    tenantId?: string;
    bannerKey?: string | null;
    bannerFraming?: UserDoc['bannerFraming'];
    bannerSize?: UserDoc['bannerSize'];
  },
  net: Pick<
    NetworkProfileDoc,
    'displayName' | 'headline' | 'organizationName' | 'privacy' | 'kind'
  >,
  home: { profilePrivacy?: Partial<ProfilePrivacy> | null } | null = null,
  identity: IndexedIdentity | null = null,
): DiscoveryDoc {
  const s = (user.profileSections ?? {}) as {
    experience?: Experience[];
    education?: Education[];
    skills?: string[];
    interests?: string[];
    openToWork?: OpenToWork | null;
    place?: Place | null;
    industry?: string | null;
    availability?: CareerAvailability | null;
  };
  const privacy = { ...DEFAULT_PROFILE_PRIVACY, ...(user.profilePrivacy ?? {}) };
  const vis = { ...DEFAULT_PROFILE_VISIBILITY, ...(user.profileVisibility ?? {}) };
  const job = currentJob(s.experience);
  const title = job?.title ?? null;
  // The organization's name only when the person switched it on in their privacy settings.
  const company =
    job?.company ??
    (net.privacy.showOrganization && net.kind === 'work' ? net.organizationName : null);
  const department =
    (job as (Experience & { department?: string | null }) | null)?.department ?? null;
  const schools = (s.education ?? []).map((e) => e.school).filter(Boolean);
  const skills = (s.skills ?? []).slice(0, 50);
  const interests = (s.interests ?? []).slice(0, 40);
  const place = s.place ?? null;
  const basics: DiscoveryDoc['basics'] = Object.fromEntries(
    (identity?.basics ?? []).map((b) => [b.id, b.value]),
  );
  const works = signedIn(privacy.work);
  // Career preferences count once they are open to every member; "Open to work" always did.
  const lookingForWork =
    !!s.openToWork?.enabled ||
    (!!s.availability &&
      s.availability.jobSearch !== 'closed' &&
      ['everyone', 'members'].includes(privacy.availability));
  return {
    v: 7,
    updatedAt: new Date(),
    name: net.displayName.toLowerCase(),
    title: low(title),
    company: low(company),
    department: low(department),
    industry: low(s.industry),
    country: place?.country ?? null,
    region: low(place?.region),
    city: low(place?.city),
    skills: skills.map((x) => x.toLowerCase()),
    interests: interests.map((x) => x.toLowerCase()),
    schools: schools.map((x) => x.toLowerCase()),
    openToWork: lookingForWork,
    attributes: identity?.attributes ?? [],
    attributeWords: identity?.words ?? [],
    badge: identity?.badge ? { ...identity.badge, until: identity.badgeUntil } : null,
    basics,
    career: {
      title: (works ? title?.trim() : null) || basics.occupation || null,
      department: (works ? department?.trim() : null) || basics.department || null,
      industry: (works ? s.industry?.trim() : null) || basics.industry || null,
    },
    d: {
      // A job title of the basic information open to everyone stands in for a job they did not add.
      title: title?.trim() || basics.occupation || null,
      company: company?.trim() || null,
      department: department?.trim() || null,
      industry: s.industry?.trim() || null,
      country: place?.country ?? null,
      region: place?.region?.trim() || null,
      city: place?.city?.trim() || null,
      skills: skills.slice(0, 5),
      interests: interests.slice(0, 5),
      school: schools[0] ?? null,
      openToWork: lookingForWork,
      coverUrl:
        user.bannerKey && user.tenantId ? `/v1/avatars/${user.tenantId}/${user.bannerKey}` : null,
      coverFraming: user.bannerKey
        ? {
            ...DEFAULT_COVER_FRAMING,
            ...(user.bannerFraming ?? {}),
            ...(user.bannerSize ?? LEGACY_COVER_SIZE),
          }
        : null,
    },
    aud: {
      location: privacy.location,
      work: privacy.work,
      company: privacy.company,
      education: privacy.education,
      skills: privacy.skills,
      interests: privacy.interests,
      about: privacy.about,
      banner: privacy.banner,
      photo: photoAudience(user, home),
      attributes: privacy.attributes,
      badge: identity?.badgeAudience ?? 'everyone',
    },
    vis: vis.audience,
    selected: vis.selectedUserIds,
    hiddenFrom: vis.hiddenFromUserIds,
  };
}

/** Who sees the photo: the choice made here, else the one that goes with the work photo. */
export const photoAudience = (
  user: { profilePrivacy?: Partial<ProfilePrivacy> | null },
  home: { profilePrivacy?: Partial<ProfilePrivacy> | null } | null,
): ProfileAudience => user.profilePrivacy?.photo ?? home?.profilePrivacy?.photo ?? 'everyone';

/** "José Núñez" and "jose nunez" are the same to somebody who searches. */
export const plainWords = (s: string): string[] =>
  s
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const signedIn = (a: ProfileAudience | undefined) =>
  audienceSees(a ?? 'everyone', { signedIn: true });

/**
 * What the directory of everyone finds somebody by: only words everyone may see, so a search can never
 * give away what the profile hides. `t:`, `c:`, `i:` and `p:` are designation, company, interest
 * and city, for the filters.
 */
export function directoryWords(
  p: Pick<NetworkProfileDoc, 'displayName' | 'handle' | 'privacy' | 'headline'>,
  x: DiscoveryDoc,
): { sort: string; words: string[] } {
  const words = new Set<string>();
  // A surname only some people see can't be searched or given away by the order of the list.
  const name = signedIn(p.privacy.fullName ?? 'everyone')
    ? p.displayName
    : shortName(p.displayName);
  if (p.privacy.discoverableByName !== false) {
    for (const w of [...plainWords(name), ...plainWords(p.handle)]) words.add(w);
    words.add(p.handle.toLowerCase());
  }
  const open =
    p.privacy.discoverableInSearch !== false &&
    !p.privacy.privateAccount &&
    x.vis === 'everyone' &&
    !x.hiddenFrom.length;
  const add = (tag: string, texts: (string | null)[]) => {
    for (const w of texts.flatMap((t) => plainWords(t ?? ''))) words.add(w).add(`${tag}:${w}`);
  };
  if (open && signedIn(x.aud.work)) {
    add('t', [x.title]);
    add('c', [signedIn(x.aud.company) ? x.company : null, x.department]);
  }
  // The headline is on every card, so what it says finds the card too.
  if (open && signedIn(x.aud.about)) for (const w of plainWords(p.headline)) words.add(w);
  const who = open && signedIn(x.aud.attributes) ? x.attributes : [];
  if (who.length) add('t', [...who.map((a) => a.label), ...x.attributeWords]);
  // What they opened of their basic information (docs/profiles.md): the work and the language.
  if (open) {
    for (const id of [
      'occupation',
      'profession',
      'jobLevel',
      'specialisation',
      'department',
      'sector',
    ] as const)
      if (x.basics[id]) add('t', [x.basics[id]]);
    if (x.basics.company) add('c', [x.basics.company]);
  }
  if (open && signedIn(x.aud.skills)) add('i', x.skills);
  if (open && signedIn(x.aud.interests)) add('i', x.interests);
  if (open && signedIn(x.aud.location)) add('p', [x.city, x.region]);
  // Marks for the filters and sections of Discover. They start with a colon, so nothing somebody
  // types can match one. Somebody who stays out of a section gets no mark for it.
  const marks: string[] = [];
  const away = new Set(p.privacy.hiddenFrom ?? []);
  if (open) {
    if (signedIn(x.aud.work) && (x.title || x.industry) && !away.has('professionals'))
      marks.push(':work');
    if (signedIn(x.aud.work) && x.industry)
      marks.push(...plainWords(x.industry).map((w) => `:d:${w}`));
    if (signedIn(x.aud.education) && x.schools.length) {
      marks.push(':edu');
      for (const w of x.schools.flatMap((t) => plainWords(t))) marks.push(`:s:${w}`);
    }
    if (signedIn(x.aud.location) && x.country) marks.push(`:n:${x.country.toLowerCase()}`);
    if (signedIn(x.aud.interests) && !away.has('interests'))
      marks.push(...x.interests.map((t) => `:i:${t}`));
  }
  if (open) {
    marks.push(...segmentsOf(p, x, who).map((g) => `:g:${g}`));
    marks.push(...who.map((a) => `:a:${a.id}`));
    if (who.some((a) => a.credential === 'verified')) marks.push(':verified');
    // When a badge ends is looked at by the search itself.
    if (x.badge && x.aud.badge === 'everyone')
      marks.push(
        ...[
          ...x.badge.meanings.filter((m) => m !== 'none'),
          // Own words can say the same: "Hiring sales people".
          ...(x.badge.meanings.length
            ? []
            : readSearch(x.badge.text).terms.flatMap((t) => t.status ?? [])),
        ].map((m) => `:b:${m}`),
      );
    if (x.openToWork && signedIn(x.aud.work)) marks.push(':w:open_to_work');
    if (signedIn(x.aud.location) && x.country) {
      const c = x.country.toLowerCase();
      if (x.region) marks.push(`:r:${c}:${x.region}`);
      if (x.city) marks.push(`:c:${c}:${x.city}`);
    }
    for (const [mark, v] of [
      ['ind', x.career.industry],
      ['jt', x.career.title],
      ['dep', x.career.department],
      ['sec', x.basics.sector],
      ['prof', x.basics.profession],
      ['spec', x.basics.specialisation],
    ])
      if (v) marks.push(`:${mark}:${v.toLowerCase()}`);
    if (x.basics.experience) marks.push(`:e:${x.basics.experience.toLowerCase()}`);
    if (x.basics.preferredLanguage)
      marks.push(
        ...x.basics.preferredLanguage.split(',').map((l) => `:l:${l.trim().toLowerCase()}`),
      );
    if (signedIn(x.aud.skills)) marks.push(...x.skills.slice(0, 25).map((k) => `:k:${k}`));
    if (signedIn(x.aud.interests)) marks.push(...x.interests.slice(0, 25).map((k) => `:k:${k}`));
  }
  const near = nearMark(p, x);
  if (near && p.privacy.discoverableInSearch !== false && !p.privacy.privateAccount)
    marks.push(near);
  return {
    sort: plainWords(name).join(' '),
    words: [...[...new Set(marks)].slice(0, 160), ...[...words].slice(0, 200)],
  };
}

/**
 * The tabs of the Network somebody stands in, from what everybody may see on their profile. Being a
 * caregiver or a patient is only ever their own word, given with a clear yes (docs/profiles.md →
 * Attributes); the panel somebody comes from never says anything here.
 */
export function segmentsOf(
  p: Pick<NetworkProfileDoc, 'privacy'>,
  x: Pick<DiscoveryDoc, 'title' | 'industry' | 'aud' | 'basics'>,
  shown: ShownAttribute[],
): PeopleSegment[] {
  const groups = new Set<PeopleSegment>(shown.map((a) => a.group));
  // Their career, once everybody may see it, says it too: a profession in healthcare first.
  if (x.basics.profession) groups.add('healthcare');
  const works = ['occupation', 'company', 'department', 'industry', 'sector'] as const;
  if (
    ((signedIn(x.aud.work) && (x.title || x.industry)) || works.some((id) => x.basics[id])) &&
    !groups.has('healthcare')
  )
    groups.add('professional');
  if (p.privacy.hiddenFrom?.includes('professionals')) {
    groups.delete('professional');
    if (!shown.some((a) => a.group === 'healthcare')) groups.delete('healthcare');
  }
  // Everybody else is simply a consumer, also somebody who would rather not say.
  if (!groups.has('professional') && !groups.has('healthcare')) groups.add('consumer');
  return [...groups];
}

/**
 * People near you: one mark per city, only for who switched Nearby on. Switching it on is saying
 * yes to being shown to others of the same city who did the same, whoever else sees the city.
 */
export function nearMark(
  p: Pick<NetworkProfileDoc, 'privacy'>,
  x: DiscoveryDoc | null | undefined,
): string | null {
  return p.privacy.nearby && x?.city ? `:near:${(x.country ?? '').toLowerCase()}:${x.city}` : null;
}

export interface ViewerRelation {
  self: boolean;
  connection: boolean;
  following: boolean;
  /** On this person's list of selected people. */
  selected?: boolean;
  /** false: no account, on a public page. */
  signedIn?: boolean;
}

/** Somebody signed in who isn't connected: what anyone in the Network may see. */
export const STRANGER: ViewerRelation = { self: false, connection: false, following: false };
/** Somebody without an account, on a public page. */
export const OUTSIDER: ViewerRelation = { ...STRANGER, signedIn: false };
const allows = (a: ProfileAudience | undefined, r: ViewerRelation) =>
  audienceSees(a ?? 'everyone', r);

/** With whether they were picked by this person, for the parts only selected people see. */
export const withPick = (
  x: DiscoveryDoc | null | undefined,
  r: ViewerRelation,
  viewerId: string | null,
): ViewerRelation =>
  r.selected === undefined && viewerId && x?.selected.includes(viewerId)
    ? { ...r, selected: true }
    : r;

/** The viewer gets only the name (and the photo, when that is open to them). */
function limitedFor(
  p: Pick<NetworkProfileDoc, 'privacy'> & { discovery?: DiscoveryDoc | null },
  r: ViewerRelation,
  viewerId: string | null,
): boolean {
  if (r.self) return false;
  if (p.privacy.privateAccount && !r.connection && !r.following) return true;
  const x = p.discovery;
  if (!x) return false;
  // Without knowing who is looking, somebody who hides from a few people is limited for all.
  if (viewerId ? x.hiddenFrom.includes(viewerId) : x.hiddenFrom.length > 0) return true;
  if (x.vis === 'connections') return !r.connection;
  return x.vis === 'selected' && !(viewerId && x.selected.includes(viewerId));
}

/**
 * Somebody's name, photo and headline as this viewer may see them. Every list, card, post,
 * notification and preview gets its people from here, so what a person hides is hidden
 * everywhere. Without a relation it answers for somebody who isn't connected.
 */
export function toPerson(
  p: NetworkProfileDoc,
  rel: ViewerRelation = STRANGER,
  viewerId: string | null = null,
): NetworkPerson {
  const x = p.discovery;
  const r = withPick(x, rel, viewerId);
  const limited = limitedFor(p, r, viewerId);
  return {
    userId: p.userId,
    handle: p.handle,
    displayName: allows(p.privacy.fullName, r) ? p.displayName : shortName(p.displayName),
    headline: !limited && allows(x?.aud.about, r) ? p.headline : '',
    // Which kind of account somebody has is nobody else's business.
    kind: r.self ? p.kind : 'personal',
    organizationName:
      p.privacy.showOrganization && !limited && allows(x?.aud.work, r) && allows(x?.aud.company, r)
        ? p.organizationName
        : null,
    avatarColor: p.avatarColor,
    avatarUrl: allows(x?.aud.photo, r) ? (p.avatarUrl ?? null) : null,
  };
}

/** {@link toPerson} for a list that already knows who its viewer is connected with and follows. */
export function seenBy(
  v: { userId: string | null; connected: Set<string>; following: Set<string> },
  p: NetworkProfileDoc,
): NetworkPerson {
  return toPerson(
    p,
    {
      self: p.userId === v.userId,
      connection: v.connected.has(p.userId),
      following: v.following.has(p.userId),
      signedIn: !!v.userId,
    },
    v.userId,
  );
}

/** The status badge as this viewer sees it, gone once its time is over. */
export function badgeNow(
  x: Pick<DiscoveryDoc, 'badge' | 'aud'>,
  r: ViewerRelation,
): ShownBadge | null {
  if (!x.badge || (x.badge.until && x.badge.until.getTime() <= Date.now())) return null;
  if (!allows(x.aud.badge, r)) return null;
  const { text, style, color, meanings } = x.badge;
  return { text, style, color, meanings };
}

/** The card a viewer may see: hidden parts are null. Mirrors RichProfileController.build. */
export function visibleCard(
  p: Pick<NetworkProfileDoc, 'userId' | 'privacy'> & { discovery?: DiscoveryDoc | null },
  viewerId: string,
  rel: ViewerRelation,
): DiscoverCard {
  const x = p.discovery;
  const r = withPick(x, rel, viewerId);
  const empty: DiscoverCard = {
    title: null,
    company: null,
    department: null,
    industry: null,
    city: null,
    region: null,
    country: null,
    location: null,
    skills: [],
    interests: [],
    school: null,
    openToWork: false,
    coverUrl: null,
    coverFraming: null,
    attributes: [],
    badge: null,
  };
  if (!x) return empty;
  if (limitedFor(p, r, viewerId)) return empty;
  const work = allows(x.aud.work, r);
  const loc = allows(x.aud.location, r);
  const card: DiscoverCard = {
    title: work ? x.d.title : null,
    company: work && allows(x.aud.company, r) ? x.d.company : null,
    department: work ? x.d.department : null,
    industry: work ? x.d.industry : null,
    city: loc ? x.d.city : null,
    region: loc ? x.d.region : null,
    country: loc ? x.d.country : null,
    location: null,
    skills: allows(x.aud.skills, r) ? x.d.skills : [],
    school: allows(x.aud.education, r) ? x.d.school : null,
    openToWork: work ? x.d.openToWork : false,
    interests: allows(x.aud.interests, r) ? (x.d.interests ?? []) : [],
    coverUrl: allows(x.aud.banner, r) ? (x.d.coverUrl ?? null) : null,
    coverFraming: allows(x.aud.banner, r) ? (x.d.coverFraming ?? null) : null,
    attributes: allows(x.aud.attributes, r) ? (x.attributes ?? []) : [],
    badge: badgeNow(x, r),
  };
  card.location = formatPlace(card);
  return card;
}

/** The handle an erased account is left with (SocialAccountsService.erase). */
export const erasedHandle = (userId: string) => `del.${userId}`;

/** Keeps `network_profiles.discovery` in step with profiles (docs/discovery.md). */
@Injectable()
export class DiscoveryIndexer {
  private readonly log = new Logger('DiscoveryIndexer');
  /** Set by ProfileIdentityService: attributes, badge and opened basic information. */
  identityOf: ((user: UserDoc) => Promise<IndexedIdentity>) | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
  ) {}

  /** Rebuilds one person's index. Never throws: search falls back to the last index. */
  async reindex(userId: string): Promise<void> {
    try {
      const net = await this.network.scoped();
      const [user, profile] = await Promise.all([
        net.users.findOne({ _id: userId }),
        net.network_profiles.findOne({ userId }),
      ]);
      // An erased person stays as an empty "Deleted user", in no search and no list.
      if (!user || !profile || profile.handle === erasedHandle(userId)) return;
      const home =
        profile.homeTenantId && profile.homeUserId
          ? await this.db.for(profile.homeTenantId).users.findOne(
              { _id: profile.homeUserId },
              {
                projection: { profilePrivacy: 1 },
              },
            )
          : null;
      const discovery = buildDiscovery(
        user,
        profile,
        home,
        this.identityOf ? await this.identityOf(user) : null,
      );
      await net.network_profiles.updateOne(
        // Not if they were erased while this was being built.
        { userId, handle: { $ne: erasedHandle(userId) } },
        {
          $set: {
            discovery,
            directory: {
              ...directoryWords(profile, discovery),
              // When they came: for a member of a panel, when they were first listed.
              since: profile.panel?.listedAt ?? profile.createdAt,
            },
          } as never,
        },
      );
      const shown = {
        ...(signedIn(discovery.aud.photo) ? {} : { photo: discovery.aud.photo }),
        ...(signedIn(profile.privacy.fullName) ? {} : { fullName: profile.privacy.fullName }),
      };
      await net.users.updateOne(
        { _id: userId },
        Object.keys(shown).length ? { $set: { shown } } : { $unset: { shown: '' } },
      );
    } catch (e) {
      this.log.warn(`reindex ${userId}: ${String(e)}`);
    }
  }

  /** A work account changed its organization profile: reindex its Network identity, if any. */
  async reindexHome(homeTenantId: string, homeUserId: string): Promise<void> {
    const net = await this.network.scoped();
    const p = await net.network_profiles.findOne(
      { homeTenantId, homeUserId },
      { projection: { userId: 1 } },
    );
    if (p) await this.reindex(p.userId);
  }

  /** Indexes profiles that have no index, or none for the directory, yet (first start after upgrading). */
  async backfill(limit = 2000): Promise<number> {
    const net = await this.network.scoped();
    const rows = await net.network_profiles
      .find(
        {
          $or: [{ directory: { $exists: false } }, { 'discovery.v': { $ne: 7 } }],
          $expr: { $ne: ['$handle', { $concat: ['del.', '$userId'] }] },
        } as never,
        { projection: { userId: 1 }, limit },
      )
      .toArray();
    for (const r of rows) await this.reindex(r.userId);
    return rows.length;
  }
}
