import { z } from 'zod';
import {
  nameWithoutInternalRole,
  titleWithoutInternalRole,
  withoutInternalRole,
} from './internal-roles.js';
import { CoverFramingSchema, type CoverInfo } from './profile-cover.js';
import type { ShownAttribute } from './profile-attributes.js';
import type { ShownBadge } from './profile-badge.js';
import type { ShownBasic } from './profile-basics.js';

/**
 * Rich profiles (banner, mood, birthday, socials, per-field privacy). The same shape works in an
 * organization workspace and in SampConnect Network; only "connections" means something different:
 * in the Network it is your accepted connections, in a workspace it is full members of your
 * organization (guests are not connections). docs/profiles.md.
 */

/**
 * Who can see a part of your profile, widest first. 'everyone' includes public pages, 'members'
 * is anyone signed in to SampConnect, 'followers' are the people who follow you and your
 * connections, 'selected' are the connections you picked (`ProfileVisibility.selectedUserIds`),
 * 'nobody' = only you. 'hidden' is only you as well, and
 * SampConnect doesn't use it for search or suggestions either.
 */
export const PROFILE_AUDIENCES = [
  'everyone',
  'members',
  'followers',
  'connections',
  'selected',
  'nobody',
  'hidden',
] as const;
export const ProfileAudienceSchema = z.enum(PROFILE_AUDIENCES);
export type ProfileAudience = z.infer<typeof ProfileAudienceSchema>;

export const PROFILE_AUDIENCE_LABELS: Record<ProfileAudience, { label: string; hint: string }> = {
  everyone: { label: 'Everyone', hint: 'Also people without an account, on pages you share' },
  members: { label: 'SampConnect users', hint: 'Anyone who is signed in' },
  followers: { label: 'Followers', hint: 'People who follow you, and your connections' },
  connections: { label: 'Connections only', hint: 'People you are connected with' },
  selected: { label: 'Selected people', hint: 'Only the connections you pick' },
  nobody: { label: 'Only me', hint: 'You see it on your own profile' },
  hidden: { label: 'Hidden', hint: 'Nobody sees it, and it is not used for suggestions' },
};

/** The one place that decides whether somebody may see a part with this audience. */
export function audienceSees(
  a: ProfileAudience,
  viewer: {
    self?: boolean;
    connection?: boolean;
    /** They follow this person. */
    following?: boolean;
    /** They are on this person's list of selected people. */
    selected?: boolean;
    signedIn?: boolean;
  },
): boolean {
  if (viewer.self) return true;
  if (a === 'everyone') return true;
  if (a === 'members') return viewer.signedIn !== false;
  if (a === 'followers') return !!viewer.following || !!viewer.connection;
  if (a === 'connections') return !!viewer.connection;
  return a === 'selected' && !!viewer.selected && !!viewer.connection;
}

/** The narrowest of several audiences. */
export const strictestAudience = (...list: ProfileAudience[]): ProfileAudience =>
  list.reduce<ProfileAudience>(
    (a, b) => (PROFILE_AUDIENCES.indexOf(b) > PROFILE_AUDIENCES.indexOf(a) ? b : a),
    'everyone',
  );

/** Parts of a profile with their own audience. Your name is always visible. */
export const PROFILE_FIELDS = [
  'photo',
  'banner',
  'about',
  'contact',
  'phone',
  'birthday',
  'location',
  'socials',
  'websites',
  'work',
  'company',
  'education',
  'skills',
  'languages',
  'personal',
  'interests',
  'projects',
  'awards',
  'attributes',
  'publications',
  'volunteer',
  'availability',
] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];

export const PROFILE_FIELD_LABELS: Record<ProfileField, { label: string; hint: string }> = {
  photo: { label: 'Profile photo', hint: 'Your DP' },
  banner: { label: 'Cover photo', hint: 'The banner at the top of your profile' },
  about: {
    label: 'Headline and bio',
    hint: 'What you say about yourself (your mood emoji shows beside your name for everyone)',
  },
  contact: { label: 'Email', hint: 'Your email address' },
  phone: {
    label: 'Phone number',
    hint: 'Shown on your profile and in other people’s Contacts',
  },
  birthday: { label: 'Birthday', hint: 'Day and month (the year only if you choose)' },
  location: { label: 'Location', hint: 'City or country' },
  socials: { label: 'Social accounts', hint: 'Instagram, LinkedIn, GitHub and more' },
  websites: { label: 'Websites', hint: 'Your links' },
  work: {
    label: 'Profession',
    hint: 'Your role, experience, certifications and open to work',
  },
  company: { label: 'Company', hint: 'Where you work, when your profession is shown' },
  education: { label: 'Education', hint: 'Schools, colleges and courses' },
  skills: { label: 'Skills', hint: 'What you are good at' },
  languages: { label: 'Languages', hint: 'Languages you speak' },
  personal: { label: 'Personal details', hint: 'Gender, relationship and hometown' },
  interests: { label: 'Interests', hint: 'Hobbies and things you love' },
  projects: { label: 'Projects and portfolio', hint: 'Your CareerSpace portfolio' },
  awards: { label: 'Awards and achievements', hint: 'Awards, training and recognition' },
  attributes: { label: 'Attributes', hint: 'The words that say who you are, and their tags' },
  publications: { label: 'Publications', hint: 'Articles, papers and books you wrote' },
  volunteer: { label: 'Volunteer experience', hint: 'What you do for others' },
  availability: {
    label: 'Availability',
    hint: 'What work you look for, freelance and networking preferences',
  },
};

export const ProfilePrivacySchema = z.object({
  photo: ProfileAudienceSchema,
  banner: ProfileAudienceSchema,
  about: ProfileAudienceSchema,
  contact: ProfileAudienceSchema,
  phone: ProfileAudienceSchema,
  birthday: ProfileAudienceSchema,
  location: ProfileAudienceSchema,
  socials: ProfileAudienceSchema,
  websites: ProfileAudienceSchema,
  work: ProfileAudienceSchema,
  company: ProfileAudienceSchema,
  education: ProfileAudienceSchema,
  skills: ProfileAudienceSchema,
  languages: ProfileAudienceSchema,
  personal: ProfileAudienceSchema,
  interests: ProfileAudienceSchema,
  projects: ProfileAudienceSchema,
  awards: ProfileAudienceSchema,
  attributes: ProfileAudienceSchema,
  publications: ProfileAudienceSchema,
  volunteer: ProfileAudienceSchema,
  availability: ProfileAudienceSchema,
});
export type ProfilePrivacy = z.infer<typeof ProfilePrivacySchema>;

export const DEFAULT_PROFILE_PRIVACY: ProfilePrivacy = {
  photo: 'everyone',
  banner: 'everyone',
  about: 'everyone',
  contact: 'connections',
  phone: 'connections',
  birthday: 'connections',
  location: 'everyone',
  socials: 'everyone',
  websites: 'everyone',
  work: 'everyone',
  company: 'everyone',
  education: 'everyone',
  skills: 'everyone',
  languages: 'everyone',
  personal: 'connections',
  interests: 'everyone',
  projects: 'everyone',
  awards: 'everyone',
  attributes: 'everyone',
  publications: 'everyone',
  volunteer: 'everyone',
  availability: 'connections',
};

/**
 * Your privacy with defaults filled in. Profiles saved before the phone number had its own
 * audience keep the one they chose for "Email and phone".
 */
export function profilePrivacyOf(
  stored: Partial<ProfilePrivacy> | null | undefined,
): ProfilePrivacy {
  const s = stored ?? {};
  return {
    ...DEFAULT_PROFILE_PRIVACY,
    ...s,
    phone: s.phone ?? s.contact ?? DEFAULT_PROFILE_PRIVACY.phone,
  };
}

/**
 * Who can open your full profile at all. Anyone else sees only your name, and your photo when
 * its own audience allows. 'selected' = only the people in `selectedUserIds`.
 */
export const PROFILE_VISIBILITIES = ['everyone', 'connections', 'selected'] as const;
export const ProfileVisibilitySchema = z.object({
  audience: z.enum(PROFILE_VISIBILITIES),
  selectedUserIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(500),
  /** Always limited for these people, whatever the audience says. */
  hiddenFromUserIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(500),
});
export type ProfileVisibility = z.infer<typeof ProfileVisibilitySchema>;
export const DEFAULT_PROFILE_VISIBILITY: ProfileVisibility = {
  audience: 'everyone',
  selectedUserIds: [],
  hiddenFromUserIds: [],
};

export const SOCIAL_NETWORKS = [
  'instagram',
  'facebook',
  'linkedin',
  'x',
  'whatsapp',
  'github',
  'youtube',
  'tiktok',
  'telegram',
  'snapchat',
  'behance',
  'dribbble',
  'medium',
  'website',
  'threads',
  'pinterest',
  'reddit',
  'discord',
  'twitch',
  'bereal',
  'tumblr',
  'researchgate',
  'orcid',
  'portfolio',
  'company',
  'custom',
] as const;
export const SocialNetworkSchema = z.enum(SOCIAL_NETWORKS);
export type SocialNetwork = z.infer<typeof SocialNetworkSchema>;

export const SOCIAL_LABELS: Record<SocialNetwork, { label: string; placeholder: string }> = {
  instagram: { label: 'Instagram', placeholder: '@username' },
  facebook: { label: 'Facebook', placeholder: 'profile name or link' },
  linkedin: { label: 'LinkedIn', placeholder: 'linkedin.com/in/you' },
  x: { label: 'X (Twitter)', placeholder: '@username' },
  whatsapp: { label: 'WhatsApp', placeholder: '+44 7700 900123' },
  github: { label: 'GitHub', placeholder: 'username' },
  youtube: { label: 'YouTube', placeholder: '@channel' },
  tiktok: { label: 'TikTok', placeholder: '@username' },
  telegram: { label: 'Telegram', placeholder: '@username' },
  snapchat: { label: 'Snapchat', placeholder: 'username' },
  behance: { label: 'Behance', placeholder: 'username' },
  dribbble: { label: 'Dribbble', placeholder: 'username' },
  medium: { label: 'Medium', placeholder: '@username' },
  website: { label: 'Website', placeholder: 'https://your-site.com' },
  threads: { label: 'Threads', placeholder: '@username' },
  pinterest: { label: 'Pinterest', placeholder: 'username' },
  reddit: { label: 'Reddit', placeholder: 'u/username' },
  discord: { label: 'Discord', placeholder: 'username or invite link' },
  twitch: { label: 'Twitch', placeholder: 'channel' },
  bereal: { label: 'BeReal', placeholder: 'username' },
  tumblr: { label: 'Tumblr', placeholder: 'blog name' },
  researchgate: { label: 'ResearchGate', placeholder: 'Your_Name' },
  orcid: { label: 'ORCID', placeholder: '0000-0002-1825-0097' },
  portfolio: { label: 'Portfolio website', placeholder: 'https://your-portfolio.com' },
  company: { label: 'Company website', placeholder: 'https://company.com' },
  custom: { label: 'Other link', placeholder: 'https://…' },
};

/**
 * Which side an account shows on (docs/identity.md → External accounts): career platforms on
 * CareerSpace, social ones on SocialSphere. 'either' platforms (X, a website, a custom link) ask
 * the person; an account can always be moved to the other side.
 */
export const SOCIAL_NETWORK_SIDE: Record<SocialNetwork, 'career' | 'social' | 'either'> = {
  linkedin: 'career',
  github: 'career',
  behance: 'career',
  dribbble: 'career',
  medium: 'career',
  researchgate: 'career',
  orcid: 'career',
  portfolio: 'career',
  company: 'career',
  instagram: 'social',
  snapchat: 'social',
  whatsapp: 'social',
  facebook: 'social',
  tiktok: 'social',
  youtube: 'social',
  threads: 'social',
  pinterest: 'social',
  reddit: 'social',
  discord: 'social',
  telegram: 'social',
  twitch: 'social',
  bereal: 'social',
  tumblr: 'social',
  x: 'either',
  website: 'either',
  custom: 'either',
};
/** The side an account is on: its own choice, else the platform's usual side (either → social). */
export function socialSide(a: { network: SocialNetwork; side?: 'career' | 'social' | null }) {
  if (a.side) return a.side;
  const d = SOCIAL_NETWORK_SIDE[a.network];
  return d === 'career' ? 'career' : 'social';
}
/** Platforms that need a full link (no handle → link rule). */
const LINK_ONLY: SocialNetwork[] = ['website', 'portfolio', 'company', 'custom', 'discord'];

const stripAt = (v: string) => v.replace(/^@+/, '');
const BASES: Partial<Record<SocialNetwork, string>> = {
  instagram: 'https://instagram.com/',
  facebook: 'https://facebook.com/',
  linkedin: 'https://www.linkedin.com/in/',
  x: 'https://x.com/',
  github: 'https://github.com/',
  youtube: 'https://youtube.com/@',
  tiktok: 'https://www.tiktok.com/@',
  telegram: 'https://t.me/',
  snapchat: 'https://www.snapchat.com/add/',
  behance: 'https://www.behance.net/',
  dribbble: 'https://dribbble.com/',
  medium: 'https://medium.com/@',
  threads: 'https://www.threads.net/@',
  pinterest: 'https://www.pinterest.com/',
  reddit: 'https://www.reddit.com/user/',
  twitch: 'https://www.twitch.tv/',
  bereal: 'https://bere.al/',
  tumblr: 'https://www.tumblr.com/',
  researchgate: 'https://www.researchgate.net/profile/',
  orcid: 'https://orcid.org/',
};

/**
 * Link for a social account as people type it: a full https link is kept, a handle becomes the
 * network's profile link, a WhatsApp number becomes a wa.me link. null when it can't be a link.
 */
export function socialLink(network: SocialNetwork, value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^https:\/\/[^\s]+$/i.test(v)) return v;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+\/?\S*$/i.test(v) && LINK_ONLY.includes(network))
    return `https://${v.replace(/^\/+/, '')}`;
  if (network === 'whatsapp') {
    const digits = v.replace(/[^\d]/g, '');
    return digits.length >= 7 ? `https://wa.me/${digits}` : null;
  }
  if (LINK_ONLY.includes(network)) return null;
  // A pasted link without https: "instagram.com/you" → keep the path, add https.
  if (/^(www\.)?[a-z0-9-]+\.[a-z]{2,}\//i.test(v)) return `https://${v}`;
  const handle = encodeURIComponent(stripAt(v).replace(/^u\//i, '').replace(/\/+$/, ''));
  return handle && BASES[network] ? `${BASES[network]}${handle}` : null;
}

/** An account on the platform it says it is on, not a link to some other website. */
export function onItsPlatform(a: { network: SocialNetwork; value: string }): boolean {
  const home = a.network === 'whatsapp' ? 'https://wa.me/' : BASES[a.network];
  const link = socialLink(a.network, a.value);
  if (!home || !link) return false;
  try {
    const bare = (u: string) => new URL(u).hostname.replace(/^www\./, '');
    const host = bare(link);
    return host === bare(home) || host.endsWith(`.${bare(home)}`);
  } catch {
    return false;
  }
}

export const SOCIAL_ACCOUNT_AUDIENCES = ['everyone', 'connections', 'only_me'] as const;
export const SocialAccountSchema = z.object({
  network: SocialNetworkSchema,
  value: z.string().trim().min(1).max(200),
  /** CareerSpace or SocialSphere (absent on older accounts: the platform's usual side). */
  side: z.enum(['career', 'social']).nullable().optional(),
  /** Who sees this handle (absent: everyone who may see social accounts). */
  audience: z.enum(SOCIAL_ACCOUNT_AUDIENCES).nullable().optional(),
  /** Name for a custom platform. */
  label: z.string().trim().max(40).nullable().optional(),
  /** Optional short note, e.g. "Travel photos". */
  description: z.string().trim().max(120).nullable().optional(),
});
export type SocialAccount = z.infer<typeof SocialAccountSchema>;

/** Birthday: day and month, the year optional (and shown only when `showYear`). */
export const BirthdaySchema = z
  .object({
    day: z.number().int().min(1).max(31),
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(1900).max(2100).nullable(),
    showYear: z.boolean(),
  })
  .refine((b) => {
    const d = new Date(Date.UTC(b.year ?? 2000, b.month - 1, b.day));
    return d.getUTCMonth() === b.month - 1;
  }, 'Not a real date');
export type Birthday = z.infer<typeof BirthdaySchema>;

/** Mood: one emoji (sequences such as flags and skin tones allowed) and an optional word or two. */
export const MoodSchema = z.object({
  emoji: z
    .string()
    .min(1)
    .max(16)
    .refine((v) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(v), 'Pick an emoji'),
  text: z.string().trim().max(40).nullable(),
});
export type Mood = z.infer<typeof MoodSchema>;

// ------------------------------------------------------------ profile sections (part 2)

/** Categories shown under the name (Instagram-style), plus anything you type. */
export const PROFILE_CATEGORIES = [
  'Personal',
  'Creator',
  'Artist',
  'Musician',
  'Photographer',
  'Writer',
  'Entrepreneur',
  'Business',
  'Freelancer',
  'Student',
  'Educator',
  'Public figure',
  'Software engineer',
  'Designer',
  'Consultant',
  'Healthcare',
  'Non-profit',
] as const;

export const GENDER_OPTIONS = ['Woman', 'Man', 'Non-binary', 'Prefer not to say'] as const;

export const RELATIONSHIP_STATUSES = [
  'single',
  'in_relationship',
  'engaged',
  'married',
  'civil_union',
  'domestic_partnership',
  'open_relationship',
  'complicated',
  'separated',
  'divorced',
  'widowed',
] as const;
export type RelationshipStatus = (typeof RELATIONSHIP_STATUSES)[number];
export const RELATIONSHIP_LABELS: Record<RelationshipStatus, string> = {
  single: 'Single',
  in_relationship: 'In a relationship',
  engaged: 'Engaged',
  married: 'Married',
  civil_union: 'In a civil union',
  domestic_partnership: 'In a domestic partnership',
  open_relationship: 'In an open relationship',
  complicated: 'It’s complicated',
  separated: 'Separated',
  divorced: 'Divorced',
  widowed: 'Widowed',
};

export const EMPLOYMENT_TYPES = [
  'full_time',
  'part_time',
  'self_employed',
  'freelance',
  'contract',
  'internship',
  'apprenticeship',
  'seasonal',
  'volunteer',
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export const EMPLOYMENT_LABELS: Record<EmploymentType, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  self_employed: 'Self-employed',
  freelance: 'Freelance',
  contract: 'Contract',
  internship: 'Internship',
  apprenticeship: 'Apprenticeship',
  seasonal: 'Seasonal',
  volunteer: 'Volunteer',
};

export const LANGUAGE_PROFICIENCIES = [
  'elementary',
  'limited_working',
  'professional_working',
  'full_professional',
  'native',
] as const;
export type LanguageProficiency = (typeof LANGUAGE_PROFICIENCIES)[number];
export const PROFICIENCY_LABELS: Record<LanguageProficiency, string> = {
  elementary: 'Elementary',
  limited_working: 'Limited working',
  professional_working: 'Professional working',
  full_professional: 'Full professional',
  native: 'Native or bilingual',
};

export const WORKPLACE_TYPES = ['on_site', 'hybrid', 'remote'] as const;

/** A web link as people type it: "example.com" becomes https://example.com; only https kept. */
export function normalizeUrl(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const withScheme = /^https?:\/\//i.test(v) ? v.replace(/^http:/i, 'https:') : `https://${v}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'https:' || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

const UrlSchema = z
  .string()
  .trim()
  .max(300)
  .transform((v, c) => {
    const u = normalizeUrl(v);
    if (!u) {
      c.addIssue({ code: 'custom', message: 'Use a web address such as example.com' });
      return z.NEVER;
    }
    return u;
  });
const req = (max: number) => z.string().trim().min(1).max(max);
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable();
const ItemId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
export const MonthYearSchema = z.object({
  month: z.number().int().min(1).max(12).nullable(),
  year: z.number().int().min(1900).max(2100),
});
export type MonthYear = z.infer<typeof MonthYearSchema>;
const before = (a: MonthYear, b: MonthYear) =>
  a.year < b.year || (a.year === b.year && (a.month ?? 1) <= (b.month ?? 12));

export const WebsiteSchema = z.object({ url: UrlSchema, label: opt(40) });
export type Website = z.infer<typeof WebsiteSchema>;

export const ExperienceSchema = z
  .object({
    id: ItemId,
    title: req(100)
      .transform(withoutInternalRole)
      .pipe(z.string().min(1, 'Write your job title, for example “Research lead”')),
    company: req(100),
    employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
    location: opt(100),
    /** Team or department, e.g. "Marketing" (people search filters by it). */
    department: opt(100).optional(),
    workplace: z.enum(WORKPLACE_TYPES).nullable(),
    start: MonthYearSchema,
    /** null: you work here now. */
    end: MonthYearSchema.nullable(),
    description: opt(2000),
    /** CareerSpace: key contributions and achievements in this role. */
    achievements: opt(1500).optional(),
    /** CareerSpace: skills used in this role. */
    skills: z.array(req(60)).max(10).optional(),
    /** The company's website. */
    companyUrl: UrlSchema.nullable().optional(),
    /** Company logo: an image uploaded with POST /v1/me/profile/uploads. */
    logoId: z
      .string()
      .regex(/^[a-f0-9]{24}$/)
      .nullable()
      .optional(),
  })
  .refine((e) => !e.end || before(e.start, e.end), 'The end date is before the start date');
export type Experience = z.infer<typeof ExperienceSchema>;

export const EducationSchema = z
  .object({
    id: ItemId,
    school: req(120),
    degree: opt(120),
    field: opt(120),
    startYear: z.number().int().min(1900).max(2100).nullable(),
    endYear: z.number().int().min(1900).max(2100).nullable(),
    grade: opt(40),
    activities: opt(500),
    description: opt(1000),
    /** CareerSpace: academic achievements and recognition. */
    achievements: opt(1000).optional(),
  })
  .refine(
    (e) => e.startYear === null || e.endYear === null || e.startYear <= e.endYear,
    'The end year is before the start year',
  );
export type Education = z.infer<typeof EducationSchema>;

export const CertificationSchema = z.object({
  id: ItemId,
  name: req(120),
  issuer: opt(120),
  issued: MonthYearSchema.nullable(),
  expires: MonthYearSchema.nullable(),
  credentialId: opt(80),
  url: UrlSchema.nullable(),
});
export type Certification = z.infer<typeof CertificationSchema>;

export const LanguageSchema = z.object({
  name: req(40),
  proficiency: z.enum(LANGUAGE_PROFICIENCIES),
});
export type Language = z.infer<typeof LanguageSchema>;

export const FeaturedSchema = z.object({
  id: ItemId,
  title: req(100),
  /** null: it points at a part of the profile (`ref`), not at a page. */
  url: UrlSchema.nullable(),
  description: opt(200),
  /** An item of this profile. It shows only to people who may see that part. */
  ref: z
    .object({
      type: z.enum(['project', 'award', 'certification', 'publication', 'experience']),
      id: ItemId,
    })
    .nullable()
    .optional(),
});
export type Featured = z.infer<typeof FeaturedSchema>;

export const OpenToWorkSchema = z.object({
  enabled: z.boolean(),
  roles: z.array(req(60)).max(5),
  workplaces: z.array(z.enum(WORKPLACE_TYPES)).max(3),
});
export type OpenToWork = z.infer<typeof OpenToWorkSchema>;

// ─── CareerSpace (docs/identity.md) ─────────────────────────────────────────

/** Skill groups on CareerSpace. */
export const SKILL_CATEGORIES = [
  'technical',
  'business',
  'communication',
  'leadership',
  'industry',
  'software',
  'creative',
  'other',
] as const;
export type SkillCategory = (typeof SKILL_CATEGORIES)[number];
export const SKILL_CATEGORY_LABELS: Record<SkillCategory, string> = {
  technical: 'Technical',
  business: 'Business',
  communication: 'Communication',
  leadership: 'Leadership',
  industry: 'Industry expertise',
  software: 'Software',
  creative: 'Creative',
  other: 'Other',
};
export const SkillCategoriesSchema = z
  .record(z.string().trim().min(1).max(60), z.enum(SKILL_CATEGORIES))
  .refine((r) => Object.keys(r).length <= 50, 'Up to 50 skills');

export const PROJECT_KINDS = [
  'project',
  'case_study',
  'research',
  'business',
  'personal',
  'freelance',
  'published',
] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];
export const PROJECT_KIND_LABELS: Record<ProjectKind, string> = {
  project: 'Project',
  case_study: 'Case study',
  research: 'Research',
  business: 'Business initiative',
  personal: 'Personal project',
  freelance: 'Freelance',
  published: 'Published work',
};
export const PROJECT_LINK_TYPES = ['link', 'video', 'document'] as const;
export const ProjectLinkSchema = z.object({
  url: UrlSchema,
  label: opt(60),
  type: z.enum(PROJECT_LINK_TYPES),
});
export type ProjectLink = z.infer<typeof ProjectLinkSchema>;
/** A file uploaded for a project (POST /v1/me/profile/uploads), shown through a signed link. */
export const ProjectMediaSchema = z.object({
  attachmentId: z.string().regex(/^[a-f0-9]{24}$/),
  kind: z.enum(['image', 'video', 'document']),
  name: opt(120),
});
export type ProjectMedia = z.infer<typeof ProjectMediaSchema>;
export const PortfolioProjectSchema = z
  .object({
    id: ItemId,
    title: req(120),
    kind: z.enum(PROJECT_KINDS),
    status: z.enum(['completed', 'ongoing']),
    start: MonthYearSchema.nullable(),
    end: MonthYearSchema.nullable(),
    description: opt(3000),
    /** What you did yourself. */
    role: opt(600),
    /** Results: numbers, impact, what changed. */
    outcomes: opt(1500),
    skills: z.array(req(60)).max(15),
    links: z.array(ProjectLinkSchema).max(6),
    media: z.array(ProjectMediaSchema).max(10),
    /** Shown at the top of CareerSpace (up to 3). */
    featured: z.boolean(),
    /** The experience entry this project belongs to. */
    experienceId: ItemId.nullable(),
  })
  .refine(
    (p) => !p.start || !p.end || before(p.start, p.end),
    'The end date is before the start date',
  );
export type PortfolioProject = z.infer<typeof PortfolioProjectSchema>;

export const AWARD_KINDS = [
  'award',
  'competition',
  'academic',
  'training',
  'workshop',
  'milestone',
  'recognition',
] as const;
export type AwardKind = (typeof AWARD_KINDS)[number];
export const AWARD_KIND_LABELS: Record<AwardKind, string> = {
  award: 'Award',
  competition: 'Competition',
  academic: 'Academic recognition',
  training: 'Training programme',
  workshop: 'Workshop',
  milestone: 'Professional milestone',
  recognition: 'Industry recognition',
};
export const AwardSchema = z.object({
  id: ItemId,
  title: req(120),
  kind: z.enum(AWARD_KINDS),
  issuer: opt(120),
  date: MonthYearSchema.nullable(),
  description: opt(1000),
  url: UrlSchema.nullable(),
});
export type Award = z.infer<typeof AwardSchema>;

export const PublicationSchema = z.object({
  id: ItemId,
  title: req(200),
  publisher: opt(120),
  date: MonthYearSchema.nullable(),
  /** Other people who wrote it, as text. */
  authors: opt(300),
  description: opt(1000),
  url: UrlSchema.nullable(),
});
export type Publication = z.infer<typeof PublicationSchema>;

export const VolunteerSchema = z
  .object({
    id: ItemId,
    role: req(100)
      .transform(withoutInternalRole)
      .pipe(z.string().min(1, 'Write what you do there, for example “Teacher”')),
    organization: req(120),
    cause: opt(60),
    start: MonthYearSchema.nullable(),
    /** null: still doing it. */
    end: MonthYearSchema.nullable(),
    description: opt(1000),
  })
  .refine(
    (v) => !v.start || !v.end || before(v.start, v.end),
    'The end date is before the start date',
  );
export type Volunteer = z.infer<typeof VolunteerSchema>;

export const IndustryExperienceSchema = z.object({
  industry: req(80),
  years: z.number().int().min(0).max(70),
});
export type IndustryExperience = z.infer<typeof IndustryExperienceSchema>;

export const JOB_SEARCH_STATES = ['active', 'open', 'closed'] as const;
export const JOB_SEARCH_LABELS: Record<(typeof JOB_SEARCH_STATES)[number], string> = {
  active: 'Looking for a job now',
  open: 'Open to a good offer',
  closed: 'Not looking',
};
export const FREELANCE_STATES = ['available', 'limited', 'no'] as const;
export const FREELANCE_LABELS: Record<(typeof FREELANCE_STATES)[number], string> = {
  available: 'Available for freelance work',
  limited: 'A few hours a week',
  no: 'Not available',
};
export const START_CHOICES = ['now', '2_weeks', '1_month', '2_months', '3_months'] as const;
export const START_LABELS: Record<(typeof START_CHOICES)[number], string> = {
  now: 'Right away',
  '2_weeks': 'In 2 weeks',
  '1_month': 'In 1 month',
  '2_months': 'In 2 months',
  '3_months': 'In 3 months or later',
};
export const NETWORKING_CHOICES = [
  'networking',
  'collaboration',
  'partnerships',
  'mentoring',
  'finding_mentor',
  'consulting',
  'speaking',
  'research',
] as const;
export const NETWORKING_LABELS: Record<(typeof NETWORKING_CHOICES)[number], string> = {
  networking: 'Meeting new people',
  collaboration: 'Working together on projects',
  partnerships: 'Business partnerships',
  mentoring: 'Mentoring others',
  finding_mentor: 'Finding a mentor',
  consulting: 'Consulting',
  speaking: 'Speaking at events',
  research: 'Research',
};
export const WORKPLACE_LABELS: Record<(typeof WORKPLACE_TYPES)[number], string> = {
  on_site: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
};
/** Career preferences, job and freelance availability, networking preferences. */
export const CareerAvailabilitySchema = z.object({
  jobSearch: z.enum(JOB_SEARCH_STATES),
  roles: z.array(req(60)).max(5),
  employmentTypes: z.array(z.enum(EMPLOYMENT_TYPES)).max(EMPLOYMENT_TYPES.length),
  workplaces: z.array(z.enum(WORKPLACE_TYPES)).max(3),
  locations: z.array(req(80)).max(5),
  start: z.enum(START_CHOICES).nullable(),
  freelance: z.enum(FREELANCE_STATES),
  freelanceNote: opt(200),
  networking: z.array(z.enum(NETWORKING_CHOICES)).max(NETWORKING_CHOICES.length),
});
export type CareerAvailability = z.infer<typeof CareerAvailabilitySchema>;
export const EMPTY_AVAILABILITY: CareerAvailability = {
  jobSearch: 'closed',
  roles: [],
  employmentTypes: [],
  workplaces: [],
  locations: [],
  start: null,
  freelance: 'no',
  freelanceNote: null,
  networking: [],
};

// ─── Profile modes: CareerSpace + SocialSphere ──────────────────────────────

export const PROFILE_MODES = ['career', 'social'] as const;
export type ProfileMode = (typeof PROFILE_MODES)[number];
export const PROFILE_MODE_INFO: Record<
  ProfileMode,
  { name: string; tagline: string; short: string }
> = {
  career: {
    name: 'CareerSpace',
    tagline: 'Build Your Professional Identity',
    short: 'Professional profile and career identity',
  },
  social: {
    name: 'SocialSphere',
    tagline: 'Express Your Social Identity',
    short: 'Social profile and personal identity',
  },
};
/**
 * Which mode opens for visitors. 'auto': colleagues and connections land on CareerSpace,
 * everyone else on SocialSphere.
 */
export const DEFAULT_MODE_CHOICES = ['auto', 'career', 'social'] as const;
export type DefaultModeChoice = (typeof DEFAULT_MODE_CHOICES)[number];
/** Where a mode's picture comes from: your main profile photo, or its own photo. */
export const MODE_PHOTO_SOURCES = ['main', 'own'] as const;
export type ModePhotoSource = (typeof MODE_PHOTO_SOURCES)[number];
/**
 * Each side's own look: a colour palette (or your own accent), card style, corner shape and a
 * background pattern. Web and phone draw it from these ids (MODE_PALETTES).
 */
export const MODE_PALETTE_IDS = [
  'midnight',
  'ocean',
  'slate',
  'forest',
  'royal',
  'burgundy',
  'sunset',
  'neon',
  'pastel',
  'aurora',
  'candy',
  'mono',
] as const;
export type ModePaletteId = (typeof MODE_PALETTE_IDS)[number];
export const MODE_PALETTES: Record<
  ModePaletteId,
  { name: string; colors: [string, string, string]; accent: string; ink: string }
> = {
  midnight: {
    name: 'Midnight',
    colors: ['#0f172a', '#312e81', '#075985'],
    accent: '#4f46e5',
    ink: '#ffffff',
  },
  ocean: {
    name: 'Ocean',
    colors: ['#0c4a6e', '#0369a1', '#14b8a6'],
    accent: '#0284c7',
    ink: '#ffffff',
  },
  slate: {
    name: 'Slate',
    colors: ['#1e293b', '#475569', '#94a3b8'],
    accent: '#475569',
    ink: '#ffffff',
  },
  forest: {
    name: 'Forest',
    colors: ['#052e16', '#166534', '#65a30d'],
    accent: '#15803d',
    ink: '#ffffff',
  },
  royal: {
    name: 'Royal gold',
    colors: ['#1c1917', '#78350f', '#d97706'],
    accent: '#b45309',
    ink: '#ffffff',
  },
  burgundy: {
    name: 'Burgundy',
    colors: ['#3f0d12', '#881337', '#be123c'],
    accent: '#be123c',
    ink: '#ffffff',
  },
  sunset: {
    name: 'Sunset',
    colors: ['#d946ef', '#ec4899', '#f59e0b'],
    accent: '#db2777',
    ink: '#ffffff',
  },
  neon: {
    name: 'Neon night',
    colors: ['#020617', '#7c3aed', '#22d3ee'],
    accent: '#8b5cf6',
    ink: '#ffffff',
  },
  pastel: {
    name: 'Pastel',
    colors: ['#fbcfe8', '#ddd6fe', '#bae6fd'],
    accent: '#a855f7',
    ink: '#1e1b4b',
  },
  aurora: {
    name: 'Aurora',
    colors: ['#064e3b', '#0d9488', '#a78bfa'],
    accent: '#0d9488',
    ink: '#ffffff',
  },
  candy: {
    name: 'Candy',
    colors: ['#f43f5e', '#fb923c', '#facc15'],
    accent: '#f43f5e',
    ink: '#ffffff',
  },
  mono: {
    name: 'Monochrome',
    colors: ['#000000', '#262626', '#525252'],
    accent: '#171717',
    ink: '#ffffff',
  },
};
export const MODE_CARD_STYLES = ['soft', 'glass', 'outline', 'bold'] as const;
export const MODE_SHAPES = ['rounded', 'sharp', 'pill'] as const;
export const MODE_PATTERNS = ['none', 'dots', 'grid', 'waves', 'sparkle'] as const;
export const MODE_CARD_LABELS: Record<(typeof MODE_CARD_STYLES)[number], string> = {
  soft: 'Soft',
  glass: 'Glass',
  outline: 'Outline',
  bold: 'Bold colour',
};
export const MODE_SHAPE_LABELS: Record<(typeof MODE_SHAPES)[number], string> = {
  rounded: 'Rounded',
  sharp: 'Sharp',
  pill: 'Extra round',
};
export const MODE_PATTERN_LABELS: Record<(typeof MODE_PATTERNS)[number], string> = {
  none: 'None',
  dots: 'Dots',
  grid: 'Grid',
  waves: 'Waves',
  sparkle: 'Sparkle',
};
const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #4f46e5');
export const ModeLookSchema = z.object({
  palette: z.enum(MODE_PALETTE_IDS),
  /** Your own accent colour instead of the palette's (null = palette accent). */
  accent: HexColor.nullable(),
  cards: z.enum(MODE_CARD_STYLES),
  shape: z.enum(MODE_SHAPES),
  pattern: z.enum(MODE_PATTERNS),
});
export type ModeLook = z.infer<typeof ModeLookSchema>;
/** Ready-made looks (one tap sets the whole vibe of a side). */
export const MODE_LOOK_PRESETS: { id: string; name: string; for: ProfileMode; look: ModeLook }[] = [
  {
    id: 'executive',
    name: 'Executive',
    for: 'career',
    look: { palette: 'midnight', accent: null, cards: 'soft', shape: 'rounded', pattern: 'none' },
  },
  {
    id: 'consultant',
    name: 'Consultant',
    for: 'career',
    look: { palette: 'slate', accent: null, cards: 'outline', shape: 'sharp', pattern: 'grid' },
  },
  {
    id: 'founder',
    name: 'Founder',
    for: 'career',
    look: { palette: 'royal', accent: null, cards: 'bold', shape: 'rounded', pattern: 'none' },
  },
  {
    id: 'techie',
    name: 'Tech',
    for: 'career',
    look: { palette: 'neon', accent: null, cards: 'glass', shape: 'rounded', pattern: 'grid' },
  },
  {
    id: 'green',
    name: 'Sustainable',
    for: 'career',
    look: { palette: 'forest', accent: null, cards: 'soft', shape: 'rounded', pattern: 'waves' },
  },
  {
    id: 'vibrant',
    name: 'Vibrant',
    for: 'social',
    look: { palette: 'sunset', accent: null, cards: 'glass', shape: 'pill', pattern: 'sparkle' },
  },
  {
    id: 'dreamy',
    name: 'Dreamy',
    for: 'social',
    look: { palette: 'pastel', accent: null, cards: 'soft', shape: 'pill', pattern: 'dots' },
  },
  {
    id: 'night',
    name: 'Night out',
    for: 'social',
    look: { palette: 'neon', accent: null, cards: 'bold', shape: 'rounded', pattern: 'sparkle' },
  },
  {
    id: 'chill',
    name: 'Chill',
    for: 'social',
    look: { palette: 'aurora', accent: null, cards: 'glass', shape: 'pill', pattern: 'waves' },
  },
  {
    id: 'pop',
    name: 'Pop',
    for: 'social',
    look: { palette: 'candy', accent: null, cards: 'bold', shape: 'pill', pattern: 'dots' },
  },
  {
    id: 'minimal',
    name: 'Minimal',
    for: 'social',
    look: { palette: 'mono', accent: null, cards: 'outline', shape: 'sharp', pattern: 'none' },
  },
];
export const DEFAULT_MODE_LOOKS: Record<ProfileMode, ModeLook> = {
  career: MODE_LOOK_PRESETS[0]!.look,
  social: MODE_LOOK_PRESETS[5]!.look,
};
/** The colours a side is drawn with. */
export function modeColors(look: ModeLook): {
  colors: [string, string, string];
  accent: string;
  ink: string;
} {
  const p = MODE_PALETTES[look.palette] ?? MODE_PALETTES.midnight;
  return { colors: p.colors, accent: look.accent ?? p.accent, ink: p.ink };
}
/** A link shown under your name on one side (portfolio site, Linktree, Instagram…). */
export const ModeLinkSchema = z.object({ url: UrlSchema, label: opt(40) });
export type ModeLink = z.infer<typeof ModeLinkSchema>;

const perMode = <T extends z.ZodTypeAny>(t: T) => z.object({ career: t, social: t });
export const ProfileModesSchema = z.object({
  defaultMode: z.enum(DEFAULT_MODE_CHOICES),
  photo: perMode(z.enum(MODE_PHOTO_SOURCES)),
  /** Cover photo per side: the main cover, or its own. */
  banner: perMode(z.enum(MODE_PHOTO_SOURCES)),
  link: perMode(ModeLinkSchema.nullable()),
  look: perMode(ModeLookSchema),
});
export type ProfileModes = z.infer<typeof ProfileModesSchema>;
export const DEFAULT_PROFILE_MODES: ProfileModes = {
  defaultMode: 'auto',
  photo: { career: 'main', social: 'main' },
  banner: { career: 'main', social: 'main' },
  link: { career: null, social: null },
  look: DEFAULT_MODE_LOOKS,
};
export const ProfileModesPatchSchema = z
  .object({
    defaultMode: z.enum(DEFAULT_MODE_CHOICES),
    photo: perMode(z.enum(MODE_PHOTO_SOURCES)).partial(),
    link: perMode(ModeLinkSchema.nullable()).partial(),
    look: perMode(ModeLookSchema).partial(),
  })
  .partial();

const uniqueText = (max: number, n: number) =>
  z
    .array(req(max))
    .max(n)
    .transform((a) => [...new Map(a.map((x) => [x.toLowerCase(), x])).values()]);

/**
 * Industries people pick from (LinkedIn style), used by people search and "People you may
 * know". Anything else can be typed in.
 */
export const INDUSTRIES = [
  'Accounting',
  'Advertising and Marketing',
  'Agriculture',
  'Architecture and Planning',
  'Automotive',
  'Aviation and Aerospace',
  'Banking',
  'Biotechnology',
  'Chemicals',
  'Construction',
  'Consulting',
  'Consumer Goods',
  'Design',
  'E-commerce',
  'Education',
  'Energy and Utilities',
  'Entertainment and Media',
  'Financial Services',
  'Fintech',
  'Food and Beverages',
  'Government',
  'Healthcare',
  'Hospitality and Travel',
  'Human Resources',
  'Information Technology',
  'Insurance',
  'Legal',
  'Logistics and Supply Chain',
  'Manufacturing',
  'Market Research',
  'Mining and Metals',
  'Non-profit',
  'Pharmaceuticals',
  'Real Estate',
  'Retail',
  'Software',
  'Sports and Fitness',
  'Telecommunications',
  'Textiles and Apparel',
] as const;

/** Where you are, structured so people can filter by country, state and city. */
export const PlaceSchema = z.object({
  /** ISO 3166-1 alpha-2, e.g. "IN". */
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'Pick a country')
    .nullable(),
  /** State, province or region. */
  region: opt(80),
  city: opt(80),
});
export type Place = z.infer<typeof PlaceSchema>;

/** Everything beyond the basics: Instagram, LinkedIn and Facebook style sections. */
export interface ProfileSections {
  category: string | null;
  websites: Website[];
  gender: string | null;
  relationship: RelationshipStatus | null;
  hometown: string | null;
  interests: string[];
  skills: string[];
  languages: Language[];
  experience: Experience[];
  education: Education[];
  certifications: Certification[];
  featured: Featured[];
  openToWork: OpenToWork | null;
  /** Country, state and city (privacy: location). */
  place: Place | null;
  /** Your industry, from INDUSTRIES or typed (privacy: work). */
  industry: string | null;
  /** CareerSpace About: your professional summary (privacy: about). */
  careerSummary: string | null;
  /** Up to 5 pinned skills shown first (privacy: skills). */
  topSkills: string[];
  /** Skill → its group, e.g. { "React": "technical" } (privacy: skills). */
  skillCategories: Record<string, SkillCategory>;
  /** Projects and portfolio (privacy: projects). */
  projects: PortfolioProject[];
  /** Awards, training, competitions and recognition (privacy: awards). */
  awards: Award[];
  /** Articles, papers, books (privacy: publications). */
  publications: Publication[];
  /** (privacy: volunteer) */
  volunteer: Volunteer[];
  /** Industries worked in, with the years (privacy: work). */
  industryExperience: IndustryExperience[];
  /** What they are specialised in (privacy: work). */
  specialisations: string[];
  /** Career, freelance and networking preferences (privacy: availability). */
  availability: CareerAvailability | null;
}

export const EMPTY_PROFILE_SECTIONS: ProfileSections = {
  category: null,
  websites: [],
  gender: null,
  relationship: null,
  hometown: null,
  interests: [],
  skills: [],
  languages: [],
  experience: [],
  education: [],
  certifications: [],
  featured: [],
  openToWork: null,
  place: null,
  industry: null,
  careerSummary: null,
  topSkills: [],
  skillCategories: {},
  projects: [],
  awards: [],
  publications: [],
  volunteer: [],
  industryExperience: [],
  specialisations: [],
  availability: null,
};

/** Which privacy part each section belongs to. */
export const SECTION_FIELD: Record<keyof ProfileSections, ProfileField> = {
  category: 'about',
  websites: 'websites',
  gender: 'personal',
  relationship: 'personal',
  hometown: 'personal',
  interests: 'interests',
  skills: 'skills',
  languages: 'languages',
  experience: 'work',
  education: 'education',
  certifications: 'work',
  featured: 'work',
  openToWork: 'work',
  place: 'location',
  industry: 'work',
  careerSummary: 'about',
  topSkills: 'skills',
  skillCategories: 'skills',
  projects: 'projects',
  awards: 'awards',
  publications: 'publications',
  volunteer: 'volunteer',
  industryExperience: 'work',
  specialisations: 'work',
  availability: 'availability',
};

/** Experience newest first: current roles, then by end and start date. */
export function sortExperience(list: Experience[]): Experience[] {
  const key = (m: MonthYear | null) => (m ? m.year * 12 + (m.month ?? 12) : Infinity);
  return [...list].sort((a, b) => key(b.end) - key(a.end) || key(b.start) - key(a.start));
}

/** "Mar 2021 – Present · 3 yrs 9 mos" for an experience entry. */
export function experienceSpan(e: Pick<Experience, 'start' | 'end'>, today = new Date()): string {
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmt = (m: MonthYear) => (m.month ? `${M[m.month - 1]} ${m.year}` : `${m.year}`);
  const end = e.end ?? { year: today.getFullYear(), month: today.getMonth() + 1 };
  const months = Math.max(
    1,
    (end.year - e.start.year) * 12 + ((end.month ?? 12) - (e.start.month ?? 1)) + 1,
  );
  const y = Math.floor(months / 12);
  const m = months % 12;
  const len = [y ? `${y} yr${y > 1 ? 's' : ''}` : '', m ? `${m} mo${m > 1 ? 's' : ''}` : '']
    .filter(Boolean)
    .join(' ');
  return `${fmt(e.start)} – ${e.end ? fmt(e.end) : 'Present'} · ${len}`;
}

/**
 * GET /v1/profiles/:userId. Fields the viewer may not see are null (and listed in `hidden`), so
 * an app can say "Only visible to connections" instead of showing an empty space.
 */
export interface RichProfile {
  userId: string;
  displayName: string;
  /** Connect ID in SampConnect Network; null in a workspace. */
  handle: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  /** How to frame the cover (and its size), so every app shows the same 3:1 view. */
  bannerFraming: CoverInfo | null;
  headline: string | null;
  bio: string | null;
  mood: Mood | null;
  pronouns: string | null;
  birthday: Birthday | null;
  location: string | null;
  email: string | null;
  phone: string | null;
  socials: SocialAccount[];
  /** Instagram, LinkedIn and Facebook style sections; withheld ones are empty or null. */
  sections: ProfileSections;
  /** Workspace details (null in the Network). */
  title: string | null;
  department: string | null;
  organizationName: string | null;
  timeZone: string | null;
  joinedAt: string | null;
  /** The viewer can only see the basics (the profile is private to them). */
  limited: boolean;
  /** Parts withheld from this viewer. */
  hidden: ProfileField[];
  isSelf: boolean;
  /** The viewer is a connection (Network) or a full member of the same organization. */
  isConnection: boolean;
  /** You blocked this person (SampConnect Network): only the name and photo show, with Unblock. */
  blockedByMe?: boolean;
  /** A private account (SampConnect Network): follow requests need approval. */
  privateAccount?: boolean;
  /** SampConnect Network: LinkedIn-style distance from the viewer (1st, 2nd, 3rd) or null. */
  degree?: 1 | 2 | 3 | null;
  /** SampConnect Network: connections you share (2nd degree). */
  mutualConnections?: number;
  /** Instagram-style counts (SampConnect Network); null in a workspace or when limited. */
  stats?: ProfileStats | null;
  /** CareerSpace + SocialSphere: which mode opens for this viewer and each mode's photo. */
  identity?: ProfileIdentity;
  /** Skill endorsements (CareerSpace), when skills are visible to the viewer. */
  endorsements?: SkillEndorsement[];
  /** Signed links for profile files (project media, company logos) the viewer may see, by id. */
  media?: Record<string, { url: string; mimeType: string }>;
  /** Attributes the viewer may see, the main one first (docs/profiles.md → Attributes). */
  attributes?: ShownAttribute[];
  /** The status badge under the photo, when it is on and the viewer may see it. */
  badge?: ShownBadge | null;
  /** Lines of the basic information this person opened to the viewer. */
  basics?: ShownBasic[];
}

export interface ProfileIdentity {
  /** The mode this viewer lands on (the owner's choice, or the 'auto' rule). */
  landing: ProfileMode;
  /** Photo for each mode; null = use avatarUrl. */
  photos: Record<ProfileMode, string | null>;
  /** Cover for each mode with its framing; null = use bannerUrl. */
  banners?: Record<ProfileMode, { url: string; framing: CoverInfo } | null>;
  /** Link shown under the name on each side (when websites are visible). */
  links?: Record<ProfileMode, ModeLink | null>;
  /** Each side's look. */
  looks?: Record<ProfileMode, ModeLook>;
}

/** A skill's endorsements: count, whether you endorsed it, and a few who did. */
export interface SkillEndorsement {
  skill: string;
  count: number;
  byMe: boolean;
  people: { userId: string; displayName: string; avatarUrl: string | null }[];
}

/** Counts shown under a Network profile's name. */
/** null: this person keeps that list private. */
export interface ProfileStats {
  posts: number;
  followers: number | null;
  following: number | null;
  connections: number | null;
}

/** GET /v1/me/profile/full: your own profile with everything, plus its privacy settings. */
export interface MyRichProfile extends RichProfile {
  privacy: ProfilePrivacy;
  visibility: ProfileVisibility;
  /** Your CareerSpace / SocialSphere settings. */
  modes: ProfileModes;
}

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

/** PATCH /v1/me/profile/full. Omitted fields stay; empty text or null clears. */
export const UpdateRichProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(80).transform(nameWithoutInternalRole).optional(),
    headline: text(160).transform(titleWithoutInternalRole),
    bio: text(1000),
    mood: MoodSchema.nullable().optional(),
    pronouns: text(30),
    birthday: BirthdaySchema.nullable().optional(),
    location: text(100),
    phone: z
      .string()
      .trim()
      .max(32)
      .regex(/^[+()\d\s.-]*$/, 'Use digits, spaces and + ( ) - . only')
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
    socials: z
      .array(SocialAccountSchema)
      .max(40)
      .refine(
        (a) =>
          new Set(
            a.map((s) => `${s.network}:${socialSide(s)}:${s.network === 'custom' ? s.value : ''}`),
          ).size === a.length,
        'Add each platform once per side',
      )
      .optional(),
    category: opt(60).optional(),
    websites: z.array(WebsiteSchema).max(5).optional(),
    gender: opt(40).optional(),
    relationship: z.enum(RELATIONSHIP_STATUSES).nullable().optional(),
    hometown: opt(100).optional(),
    interests: uniqueText(40, 30).optional(),
    skills: uniqueText(60, 50).optional(),
    languages: z
      .array(LanguageSchema)
      .max(20)
      .refine(
        (a) => new Set(a.map((l) => l.name.toLowerCase())).size === a.length,
        'Each language once',
      )
      .optional(),
    experience: z.array(ExperienceSchema).max(30).optional(),
    education: z.array(EducationSchema).max(15).optional(),
    certifications: z.array(CertificationSchema).max(30).optional(),
    featured: z.array(FeaturedSchema).max(6).optional(),
    openToWork: OpenToWorkSchema.nullable().optional(),
    /** Reframe the current cover photo (point in view, zoom, fill or whole picture). */
    bannerFraming: CoverFramingSchema.optional(),
    place: PlaceSchema.nullable().optional(),
    industry: opt(80).optional(),
    careerSummary: opt(3000).optional(),
    topSkills: uniqueText(60, 5).optional(),
    skillCategories: SkillCategoriesSchema.optional(),
    projects: z
      .array(PortfolioProjectSchema)
      .max(30)
      .refine((a) => a.filter((p) => p.featured).length <= 3, 'Feature up to 3 projects')
      .optional(),
    awards: z.array(AwardSchema).max(30).optional(),
    publications: z.array(PublicationSchema).max(30).optional(),
    volunteer: z.array(VolunteerSchema).max(20).optional(),
    industryExperience: z
      .array(IndustryExperienceSchema)
      .max(10)
      .refine(
        (a) => new Set(a.map((x) => x.industry.toLowerCase())).size === a.length,
        'Each industry once',
      )
      .optional(),
    specialisations: uniqueText(80, 15).optional(),
    availability: CareerAvailabilitySchema.nullable().optional(),
    /** CareerSpace / SocialSphere settings (default mode, photo per mode). */
    modes: ProfileModesPatchSchema.optional(),
    privacy: ProfilePrivacySchema.partial().optional(),
    visibility: ProfileVisibilitySchema.partial().optional(),
  })
  .strict();
export type UpdateRichProfile = z.input<typeof UpdateRichProfileSchema>;

/** Largest cover photo (bytes after base64 decoding). Clients resize to 1500×500 and compress. */
export const MAX_BANNER_BYTES = 600 * 1024;
export const BANNER_WIDTH = 1500;
export const BANNER_HEIGHT = 500;
/** PUT /v1/me/banner: a PNG, JPEG or WebP data URL. */
export const SetBannerRequestSchema = z.object({
  image: z
    .string()
    .max(Math.ceil((MAX_BANNER_BYTES * 4) / 3) + 64)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Use a PNG, JPEG or WebP image'),
});

/** PUT /v1/me/email: changing the sign-in email needs your password. */
export const ChangeEmailRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  currentPassword: z.string().min(1).max(256),
});
export type ChangeEmailRequest = z.input<typeof ChangeEmailRequestSchema>;

/** Next birthday as days from `today` (0 = today), for "Birthday today" badges. */
export function daysUntilBirthday(b: Pick<Birthday, 'day' | 'month'>, today = new Date()): number {
  const y = today.getFullYear();
  const start = new Date(y, today.getMonth(), today.getDate());
  let next = new Date(y, b.month - 1, b.day);
  if (next < start) next = new Date(y + 1, b.month - 1, b.day);
  return Math.round((next.getTime() - start.getTime()) / 86_400_000);
}

/** Mood emoji picks shown first in the mood picker. */
export const MOOD_SUGGESTIONS: { emoji: string; text: string }[] = [
  // The 12 dashboard moods first: each one gives Home its own look (home.ts).
  { emoji: '😊', text: 'Happy' },
  { emoji: '🎯', text: 'Focused' },
  { emoji: '🚀', text: 'Motivated' },
  { emoji: '🎨', text: 'Creative' },
  { emoji: '🌿', text: 'Relaxed' },
  { emoji: '😎', text: 'Confident' },
  { emoji: '💼', text: 'Busy' },
  { emoji: '🥳', text: 'Social' },
  { emoji: '🌙', text: 'Night Owl' },
  { emoji: '❤️', text: 'Romantic' },
  { emoji: '⚡', text: 'Productive' },
  { emoji: '🤩', text: 'Excited' },
  { emoji: '🧠', text: 'Thinking' },
  { emoji: '☕', text: 'Coffee time' },
  { emoji: '🎉', text: 'Celebrating' },
  { emoji: '💪', text: 'Determined' },
  { emoji: '🙏', text: 'Grateful' },
  { emoji: '😴', text: 'Sleepy' },
  { emoji: '🤒', text: 'Unwell' },
  { emoji: '✈️', text: 'Travelling' },
  { emoji: '🏖️', text: 'On holiday' },
  { emoji: '📚', text: 'Learning' },
  { emoji: '🎧', text: 'In the zone' },
  { emoji: '😢', text: 'Sad' },
];

/** Only the sections that changed, cleaned up for the PATCH body. */
export function sectionsPatch(
  saved: ProfileSections,
  draft: ProfileSections,
): Partial<ProfileSections> {
  const out: Partial<ProfileSections> = {};
  const clean: { [K in keyof ProfileSections]?: (v: ProfileSections[K]) => ProfileSections[K] } = {
    websites: (v) => v.filter((w) => w.url.trim()),
    languages: (v) => v.filter((l) => l.name.trim()),
    experience: (v) => v.filter((e) => e.title.trim() || e.company.trim()),
    education: (v) => v.filter((e) => e.school.trim()),
    certifications: (v) => v.filter((c) => c.name.trim()),
    featured: (v) => v.filter((f) => f.title.trim() || f.url?.trim()),
    projects: (v) => v.filter((p) => p.title.trim()),
    awards: (v) => v.filter((a) => a.title.trim()),
    publications: (v) => v.filter((a) => a.title.trim()),
    volunteer: (v) => v.filter((a) => a.role.trim() || a.organization.trim()),
    industryExperience: (v) => v.filter((a) => a.industry.trim()),
    openToWork: (v) => (v && (v.enabled || v.roles.length) ? v : null),
    place: (v) => (v && (v.country || v.region?.trim() || v.city?.trim()) ? v : null),
  };
  for (const k of Object.keys(draft) as (keyof ProfileSections)[]) {
    if (JSON.stringify(draft[k]) === JSON.stringify(saved[k])) continue;
    const fn = clean[k] as ((v: unknown) => unknown) | undefined;
    (out as Record<string, unknown>)[k] = fn ? fn(draft[k]) : draft[k];
  }
  return out;
}

const SECTION_NAMES: Record<string, string> = {
  experience: 'Experience',
  education: 'Education',
  certifications: 'Certifications',
  featured: 'Featured',
  websites: 'Websites',
  languages: 'Languages',
  skills: 'Skills',
  interests: 'Interests',
  openToWork: 'Open to work',
  place: 'Location',
  industry: 'Industry',
  careerSummary: 'About',
  topSkills: 'Top skills',
  skillCategories: 'Skills',
  projects: 'Projects',
  awards: 'Awards',
  publications: 'Publications',
  volunteer: 'Volunteer experience',
  industryExperience: 'Industry experience',
  specialisations: 'Specialisations',
  availability: 'Availability',
};

/** Why a sections patch would be refused, in words, or null when it is fine. */
export function sectionsProblem(patch: Partial<ProfileSections>): string | null {
  const r = UpdateRichProfileSchema.safeParse(patch);
  if (r.success) return null;
  const issue = r.error.issues[0];
  if (!issue) return null;
  const [key, index, field] = issue.path;
  const where = SECTION_NAMES[String(key)] ?? String(key);
  const n = typeof index === 'number' ? ` ${index + 1}` : '';
  const what = typeof field === 'string' ? field.replace(/([A-Z])/g, ' $1').toLowerCase() : null;
  if (what && (issue.code === 'too_small' || issue.code === 'invalid_type'))
    return `${where}${n}: fill in the ${what}.`;
  if (what && issue.code === 'too_big') return `${where}${n}: the ${what} is out of range.`;
  return `${where}${n}: ${issue.message}`;
}
