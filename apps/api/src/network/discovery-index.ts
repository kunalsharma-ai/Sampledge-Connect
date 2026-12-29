import { Injectable, Logger } from '@nestjs/common';
import {
  DEFAULT_PROFILE_PRIVACY,
  DEFAULT_PROFILE_VISIBILITY,
  formatPlace,
  sortExperience,
  type DiscoverCard,
  type Education,
  type Experience,
  type OpenToWork,
  type Place,
  type ProfileAudience,
  type ProfilePrivacy,
  type ProfileVisibility,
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
  v: 1;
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
  schools: string[];
  openToWork: boolean;
  d: Omit<DiscoverCard, 'location'>;
  aud: {
    location: ProfileAudience;
    work: ProfileAudience;
    education: ProfileAudience;
    skills: ProfileAudience;
  };
  vis: ProfileVisibility['audience'];
  selected: string[];
  hiddenFrom: string[];
}

const low = (s: string | null | undefined) => (s && s.trim() ? s.trim().toLowerCase() : null);

/** The role someone has now: the current job, else the most recent one. */
function currentJob(list: Experience[] | undefined): Experience | null {
  if (!list?.length) return null;
  const sorted = sortExperience(list);
  return sorted.find((e) => !e.end) ?? sorted[0] ?? null;
}

/**
 * Builds the index from a network user (rich profile) and its network profile. Work identities
 * fall back to their organization's title and department, and to the organization name when
 * they show it, so members listed by their organization are findable without filling anything.
 */
export function buildDiscovery(
  user: Pick<UserDoc, 'displayName' | 'title'> & {
    profileSections?: Record<string, unknown>;
    profilePrivacy?: Partial<ProfilePrivacy> | null;
    profileVisibility?: Partial<ProfileVisibility> | null;
  },
  net: Pick<
    NetworkProfileDoc,
    'displayName' | 'headline' | 'organizationName' | 'privacy' | 'kind'
  >,
  home: {
    title?: string | null;
    department?: string | null;
    profileSections?: Record<string, unknown>;
    profilePrivacy?: Partial<ProfilePrivacy> | null;
  } | null = null,
): DiscoveryDoc {
  type Sections = {
    experience?: Experience[];
    education?: Education[];
    skills?: string[];
    openToWork?: OpenToWork | null;
    place?: Place | null;
    industry?: string | null;
  };
  const own = (user.profileSections ?? {}) as Sections;
  const org = (home?.profileSections ?? {}) as Sections;
  const ownPrivacy = { ...DEFAULT_PROFILE_PRIVACY, ...(user.profilePrivacy ?? {}) };
  const orgPrivacy = { ...DEFAULT_PROFILE_PRIVACY, ...(home?.profilePrivacy ?? {}) };
  // A work identity that hasn't filled its Network profile is found by what its organization
  // profile shares, with that profile's privacy: each part comes whole from one side.
  const has = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v != null && v !== '');
  const pick = <K extends keyof Sections>(k: K, field: keyof ProfilePrivacy) =>
    has(own[k]) || !has(org[k])
      ? { v: own[k], aud: ownPrivacy[field] }
      : { v: org[k], aud: orgPrivacy[field] };
  const exp = pick('experience', 'work');
  const ind = pick('industry', 'work');
  const otw = pick('openToWork', 'work');
  const edu = pick('education', 'education');
  const skl = pick('skills', 'skills');
  const plc = pick('place', 'location');
  const s: Sections = {
    experience: exp.v as Experience[] | undefined,
    industry: ind.v as string | null | undefined,
    openToWork: otw.v as OpenToWork | null | undefined,
    education: edu.v as Education[] | undefined,
    skills: skl.v as string[] | undefined,
    place: plc.v as Place | null | undefined,
  };
  const strictest = (...a: ProfileAudience[]): ProfileAudience =>
    a.includes('nobody') ? 'nobody' : a.includes('connections') ? 'connections' : 'everyone';
  const privacy = {
    work: strictest(exp.aud, ind.aud, otw.aud),
    education: edu.aud,
    skills: skl.aud,
    location: plc.aud,
  };
  const vis = { ...DEFAULT_PROFILE_VISIBILITY, ...(user.profileVisibility ?? {}) };
  const job = currentJob(s.experience);
  const showOrg = net.privacy.showOrganization !== false;
  const title = job?.title ?? home?.title ?? user.title ?? null;
  const company = job?.company ?? (showOrg && net.kind === 'work' ? net.organizationName : null);
  const department =
    (job as (Experience & { department?: string | null }) | null)?.department ??
    home?.department ??
    null;
  const schools = (s.education ?? []).map((e) => e.school).filter(Boolean);
  const skills = (s.skills ?? []).slice(0, 50);
  const place = s.place ?? null;
  return {
    v: 1,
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
    schools: schools.map((x) => x.toLowerCase()),
    openToWork: !!s.openToWork?.enabled,
    d: {
      title: title?.trim() || null,
      company: company?.trim() || null,
      department: department?.trim() || null,
      industry: s.industry?.trim() || null,
      country: place?.country ?? null,
      region: place?.region?.trim() || null,
      city: place?.city?.trim() || null,
      skills: skills.slice(0, 5),
      school: schools[0] ?? null,
      openToWork: !!s.openToWork?.enabled,
    },
    aud: {
      location: privacy.location,
      work: privacy.work,
      education: privacy.education,
      skills: privacy.skills,
    },
    vis: vis.audience,
    selected: vis.selectedUserIds,
    hiddenFrom: vis.hiddenFromUserIds,
  };
}

/** "José Núñez" and "jose nunez" are the same to somebody who searches. */
export const plainWords = (s: string): string[] =>
  s
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/**
 * What the directory of everyone finds somebody by: only words everyone may see, so a search can never
 * give away what the profile hides. `t:`, `c:`, `i:` and `p:` are designation, company, interest
 * and city, for the filters.
 */
export function directoryWords(
  p: Pick<NetworkProfileDoc, 'displayName' | 'handle' | 'privacy'>,
  x: DiscoveryDoc,
): { sort: string; words: string[] } {
  const words = new Set<string>();
  if (p.privacy.discoverableByName !== false) {
    for (const w of [...plainWords(p.displayName), ...plainWords(p.handle)]) words.add(w);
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
  if (open && x.aud.work === 'everyone') {
    add('t', [x.title]);
    add('c', [x.company, x.department]);
  }
  if (open && x.aud.skills === 'everyone') add('i', x.skills);
  if (open && x.aud.location === 'everyone') add('p', [x.city]);
  return { sort: plainWords(p.displayName).join(' '), words: [...words].slice(0, 200) };
}

export interface ViewerRelation {
  self: boolean;
  connection: boolean;
  following: boolean;
}

const allows = (a: ProfileAudience, r: ViewerRelation) =>
  r.self || a === 'everyone' || (a === 'connections' && r.connection);

/** The card a viewer may see: hidden parts are null. Mirrors RichProfileController.build. */
export function visibleCard(
  p: Pick<NetworkProfileDoc, 'userId' | 'privacy'> & { discovery?: DiscoveryDoc | null },
  viewerId: string,
  r: ViewerRelation,
): DiscoverCard {
  const x = p.discovery;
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
    school: null,
    openToWork: false,
  };
  if (!x) return empty;
  let limited = false;
  if (!r.self) {
    if (x.hiddenFrom.includes(viewerId)) limited = true;
    else if (p.privacy.privateAccount && !r.connection && !r.following) limited = true;
    else if (x.vis === 'connections') limited = !r.connection;
    else if (x.vis === 'selected') limited = !x.selected.includes(viewerId);
  }
  if (limited) return empty;
  const work = allows(x.aud.work, r);
  const loc = allows(x.aud.location, r);
  const card: DiscoverCard = {
    title: work ? x.d.title : null,
    company: work ? x.d.company : null,
    department: work ? x.d.department : null,
    industry: work ? x.d.industry : null,
    city: loc ? x.d.city : null,
    region: loc ? x.d.region : null,
    country: loc ? x.d.country : null,
    location: null,
    skills: allows(x.aud.skills, r) ? x.d.skills : [],
    school: allows(x.aud.education, r) ? x.d.school : null,
    openToWork: work ? x.d.openToWork : false,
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
                projection: {
                  title: 1,
                  department: 1,
                  profileSections: 1,
                  profilePrivacy: 1,
                },
              },
            )
          : null;
      const discovery = buildDiscovery(user, profile, home);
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
          directory: { $exists: false },
          $expr: { $ne: ['$handle', { $concat: ['del.', '$userId'] }] },
        } as never,
        { projection: { userId: 1 }, limit },
      )
      .toArray();
    for (const r of rows) await this.reindex(r.userId);
    return rows.length;
  }
}
