import { z } from 'zod';
import {
  ATTRIBUTE_GROUPS,
  AttributeSchema,
  type Attribute,
  type MyAttributes,
} from './profile-attributes.js';
import { titleWithoutInternalRole } from './internal-roles.js';

/**
 * The status badge below a profile photo ("Hiring", "Open to work", or somebody's own words).
 * It stands under the picture, never on it (docs/profiles.md → Status badge).
 */
export const BADGE_COLORS = {
  green: { label: 'Green', from: '#047857', to: '#0f766e' },
  blue: { label: 'Blue', from: '#1d4ed8', to: '#0369a1' },
  violet: { label: 'Violet', from: '#6d28d9', to: '#7c3aed' },
  pink: { label: 'Pink', from: '#be185d', to: '#9d174d' },
  orange: { label: 'Orange', from: '#c2410c', to: '#b45309' },
  red: { label: 'Red', from: '#b91c1c', to: '#be123c' },
  slate: { label: 'Grey', from: '#334155', to: '#475569' },
  gold: { label: 'Gold', from: '#92400e', to: '#a16207' },
} as const;
export type BadgeColor = keyof typeof BADGE_COLORS;
export const BADGE_COLOR_IDS = Object.keys(BADGE_COLORS) as [BadgeColor, ...BadgeColor[]];

/** `ring`: a coloured ring around the photo and the label under it. */
export const BADGE_STYLES = ['pill', 'ring', 'ribbon', 'outline'] as const;
export type BadgeStyle = (typeof BADGE_STYLES)[number];
export const BADGE_STYLE_LABELS: Record<BadgeStyle, string> = {
  pill: 'Label',
  ring: 'Ring and label',
  ribbon: 'Ribbon',
  outline: 'Light outline',
};

/** What people search for with it: the Hiring and Open to work chips. */
export const BADGE_MEANINGS = [
  'open_to_work',
  'freelance',
  'part_time',
  'full_time',
  'consulting',
  'hiring',
  'collaboration',
  'partnership',
  'networking',
  'internship',
  'offering_internship',
  'none',
] as const;
export type BadgeMeaning = (typeof BADGE_MEANINGS)[number];

export const BadgeOptionSchema = z.object({
  id: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use small letters, digits and -'),
  label: z.string().trim().min(2).max(40),
  meanings: z.array(z.enum(BADGE_MEANINGS)).max(4),
  color: z.enum(BADGE_COLOR_IDS),
  active: z.boolean(),
});
export type BadgeOption = z.infer<typeof BadgeOptionSchema>;
const b = (label: string, color: BadgeColor, ...meanings: BadgeMeaning[]): BadgeOption => ({
  id: label.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  label,
  color,
  meanings,
  active: true,
});
export const DEFAULT_BADGES: BadgeOption[] = [
  b('Looking for a Job', 'green', 'open_to_work'),
  b('Open to Work', 'green', 'open_to_work'),
  b('Looking for Freelance Projects', 'blue', 'freelance'),
  b('Available for Part-Time Work', 'blue', 'open_to_work', 'part_time'),
  b('Available for Full-Time Work', 'green', 'open_to_work', 'full_time'),
  b('Open to Consulting', 'violet', 'consulting'),
  b('Hiring', 'violet', 'hiring'),
  b('Recruiting', 'violet', 'hiring'),
  b('Available for Collaboration', 'pink', 'collaboration'),
  b('Looking for Business Partnerships', 'orange', 'partnership'),
  b('Open to Networking', 'blue', 'networking'),
  b('Available for Projects', 'blue', 'freelance', 'collaboration'),
  b('Seeking Internship', 'green', 'open_to_work', 'internship'),
  b('Offering Internship', 'violet', 'hiring', 'offering_internship'),
  b('Entrepreneur', 'gold', 'none'),
  b('Freelancer', 'blue', 'freelance'),
  b('Consultant', 'slate', 'consulting'),
];

export const BADGE_TEXT_MAX = 40;
/** Days a badge can last; null = until it is taken away. */
export const BADGE_DAYS = [7, 14, 30, 90, null] as const;

/** Own words on a badge: no address, no number to reach somebody, no internal role. */
export const badgeTextProblem = (text: string): string | null =>
  /@|https?:|www\.|\.(com|in|net|org|io)\b|(?:\d[\s().-]*){7,}/i.test(text)
    ? 'Leave out e-mail addresses, links and phone numbers.'
    : null;

export const SetBadgeSchema = z
  .object({
    /** A badge from the list, or `custom` with your own `text`. */
    kind: z.string().min(2).max(40),
    text: z
      .string()
      .trim()
      .max(BADGE_TEXT_MAX)
      .transform((v) => titleWithoutInternalRole(v) ?? '')
      .optional(),
    style: z.enum(BADGE_STYLES),
    color: z.enum(BADGE_COLOR_IDS),
    audience: z.enum(['everyone', 'connections']),
    /** false: kept, but not shown. */
    on: z.boolean(),
    days: z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(90)]).nullable(),
  })
  .strict()
  .superRefine((v, c) => {
    if (v.kind !== 'custom') return;
    if (!v.text || v.text.length < 2)
      return c.addIssue({ code: 'custom', path: ['text'], message: 'Write your own status.' });
    const wrong = badgeTextProblem(v.text);
    if (wrong) c.addIssue({ code: 'custom', path: ['text'], message: wrong });
  });
export type SetBadge = z.input<typeof SetBadgeSchema>;

/** A badge as others see it. */
export interface ShownBadge {
  text: string;
  style: BadgeStyle;
  color: BadgeColor;
  meanings: BadgeMeaning[];
}
export interface MyBadge extends ShownBadge {
  kind: string;
  audience: 'everyone' | 'connections';
  on: boolean;
  expiresAt: string | null;
}

/** Everything MADP decides about profiles (`/v1/panel-network/admin/profile-options`). */
export const ProfileOptionsSchema = z.object({
  attributes: z
    .array(AttributeSchema)
    .max(1000)
    .refine((a) => new Set(a.map((x) => x.id)).size === a.length, 'Each id once'),
  badges: z
    .array(BadgeOptionSchema)
    .max(60)
    .refine((a) => new Set(a.map((x) => x.id)).size === a.length, 'Each id once'),
  badgesOn: z.boolean(),
  customBadges: z.boolean(),
  /** People may ask to have a title checked. */
  verificationOn: z.boolean(),
  /** The tabs and filters of the Network (people-search.ts). */
  segments: z.array(z.enum(ATTRIBUTE_GROUPS)).max(ATTRIBUTE_GROUPS.length),
  peopleFilters: z.array(z.string().max(40)).max(40),
});
export type ProfileOptions = z.infer<typeof ProfileOptionsSchema>;
export const UpdateProfileOptionsSchema = ProfileOptionsSchema.partial().strict();

/** GET /v1/me/profile/identity */
export interface MyProfileIdentity {
  attributes: MyAttributes;
  badge: MyBadge | null;
  options: {
    attributes: Attribute[];
    badges: BadgeOption[];
    badgesOn: boolean;
    customBadges: boolean;
    verificationOn: boolean;
  };
}
