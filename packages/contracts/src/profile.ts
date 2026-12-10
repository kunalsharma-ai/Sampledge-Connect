import { z } from 'zod';

/**
 * Rich profiles (banner, mood, birthday, socials, per-field privacy). The same shape works in an
 * organization workspace and in SampConnect Network; only "connections" means something different:
 * in the Network it is your accepted connections, in a workspace it is full members of your
 * organization (guests are not connections). docs/profiles.md.
 */

/** Who can see a part of your profile. 'nobody' = only you. */
export const PROFILE_AUDIENCES = ['everyone', 'connections', 'nobody'] as const;
export const ProfileAudienceSchema = z.enum(PROFILE_AUDIENCES);
export type ProfileAudience = z.infer<typeof ProfileAudienceSchema>;

/** Parts of a profile with their own audience. Your name is always visible. */
export const PROFILE_FIELDS = [
  'photo',
  'banner',
  'about',
  'contact',
  'birthday',
  'location',
  'socials',
] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];

export const PROFILE_FIELD_LABELS: Record<ProfileField, { label: string; hint: string }> = {
  photo: { label: 'Profile photo', hint: 'Your DP' },
  banner: { label: 'Cover photo', hint: 'The banner at the top of your profile' },
  about: {
    label: 'Headline and bio',
    hint: 'What you say about yourself (your mood emoji shows beside your name for everyone)',
  },
  contact: { label: 'Email and phone', hint: 'How people can reach you' },
  birthday: { label: 'Birthday', hint: 'Day and month (the year only if you choose)' },
  location: { label: 'Location', hint: 'City or country' },
  socials: { label: 'Social accounts', hint: 'Instagram, LinkedIn, GitHub and more' },
};

export const ProfilePrivacySchema = z.object({
  photo: ProfileAudienceSchema,
  banner: ProfileAudienceSchema,
  about: ProfileAudienceSchema,
  contact: ProfileAudienceSchema,
  birthday: ProfileAudienceSchema,
  location: ProfileAudienceSchema,
  socials: ProfileAudienceSchema,
});
export type ProfilePrivacy = z.infer<typeof ProfilePrivacySchema>;

export const DEFAULT_PROFILE_PRIVACY: ProfilePrivacy = {
  photo: 'everyone',
  banner: 'everyone',
  about: 'everyone',
  contact: 'connections',
  birthday: 'connections',
  location: 'everyone',
  socials: 'everyone',
};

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
};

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
};

/**
 * Link for a social account as people type it: a full https link is kept, a handle becomes the
 * network's profile link, a WhatsApp number becomes a wa.me link. null when it can't be a link.
 */
export function socialLink(network: SocialNetwork, value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^https:\/\/[^\s]+$/i.test(v)) return v;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+\/?\S*$/i.test(v) && network === 'website')
    return `https://${v.replace(/^\/+/, '')}`;
  if (network === 'whatsapp') {
    const digits = v.replace(/[^\d]/g, '');
    return digits.length >= 7 ? `https://wa.me/${digits}` : null;
  }
  if (network === 'website') return null;
  // A pasted link without https: "instagram.com/you" → keep the path, add https.
  if (/^(www\.)?[a-z0-9-]+\.[a-z]{2,}\//i.test(v)) return `https://${v}`;
  const handle = encodeURIComponent(stripAt(v).replace(/\/+$/, ''));
  return handle ? `${BASES[network]}${handle}` : null;
}

export const SocialAccountSchema = z.object({
  network: SocialNetworkSchema,
  value: z.string().trim().min(1).max(200),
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
  headline: string | null;
  bio: string | null;
  mood: Mood | null;
  pronouns: string | null;
  birthday: Birthday | null;
  location: string | null;
  email: string | null;
  phone: string | null;
  socials: SocialAccount[];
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
}

/** GET /v1/me/profile/full: your own profile with everything, plus its privacy settings. */
export interface MyRichProfile extends RichProfile {
  privacy: ProfilePrivacy;
  visibility: ProfileVisibility;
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
    displayName: z.string().trim().min(1).max(80).optional(),
    headline: text(160),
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
      .max(SOCIAL_NETWORKS.length)
      .refine((a) => new Set(a.map((s) => s.network)).size === a.length, 'One account per network')
      .optional(),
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
  { emoji: '😊', text: 'Happy' },
  { emoji: '🚀', text: 'Productive' },
  { emoji: '😎', text: 'Chilling' },
  { emoji: '🤩', text: 'Excited' },
  { emoji: '🧠', text: 'Focused' },
  { emoji: '☕', text: 'Coffee time' },
  { emoji: '🎉', text: 'Celebrating' },
  { emoji: '💪', text: 'Motivated' },
  { emoji: '🙏', text: 'Grateful' },
  { emoji: '🥳', text: 'Partying' },
  { emoji: '😴', text: 'Sleepy' },
  { emoji: '🤒', text: 'Unwell' },
  { emoji: '✈️', text: 'Travelling' },
  { emoji: '🏖️', text: 'On holiday' },
  { emoji: '📚', text: 'Learning' },
  { emoji: '🎧', text: 'In the zone' },
  { emoji: '❤️', text: 'In love' },
  { emoji: '😤', text: 'Determined' },
  { emoji: '🤔', text: 'Thinking' },
  { emoji: '😢', text: 'Sad' },
];
