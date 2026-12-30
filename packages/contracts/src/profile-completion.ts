import { z } from 'zod';
import type { ProfileEditTab } from './profile-strength.js';

// ─── Blue tick: a complete profile (docs/profiles.md → Blue tick) ─────────────
//
// Three parts: work, social and spare time. Whoever has finished all three gets a blue tick next
// to their name. It says "this profile is complete" and nothing about who somebody is: it is not
// an identity check, and no text may call it "verified".

export const PROFILE_PART_IDS = ['work', 'social', 'spare'] as const;
export type ProfilePartId = (typeof PROFILE_PART_IDS)[number];

/** What counts, already read from the profile. */
export interface CompletionFacts {
  headline: boolean;
  /** Jobs and schools: either is enough, not everybody has both. */
  experience: number;
  education: number;
  skills: number;
  photo: boolean;
  bio: boolean;
  place: boolean;
  interests: number;
  languages: number;
  /** null: this person can't use the Avatar Studio, so it is not asked for. */
  avatar: boolean | null;
}

export interface ProfilePart {
  id: ProfilePartId;
  name: string;
  done: number;
  total: number;
  /** What is still to add, and the tab of the editor it is on ('avatar' is the Avatar Studio). */
  missing: { label: string; tab: ProfileEditTab | 'avatar' }[];
}

/** GET /v1/me/profile/completion */
export interface ProfileCompletion {
  complete: boolean;
  parts: ProfilePart[];
  /** Complete for the first time and not celebrated yet. */
  celebrate: boolean;
  /** Whether they ever chose who sees what. It is suggested, and never counted. */
  privacyChosen: boolean;
}

/** How much of a profile is done, 0 to 100. */
export function completionPercent(parts: readonly ProfilePart[]): number {
  const total = parts.reduce((n, p) => n + p.total, 0);
  return total ? Math.round((parts.reduce((n, p) => n + p.done, 0) / total) * 100) : 0;
}

// ─── "Complete my profile": steps, and a draft that waits (docs/profiles.md) ───

export const PROFILE_STEPS = [
  'intro',
  'photos',
  'identity',
  'basic',
  'skills',
  'experience',
  'availability',
  'interests',
  'links',
  'privacy',
  'review',
] as const;
export type ProfileStep = (typeof PROFILE_STEPS)[number];

/** Which step has the fields of an older editor tab. */
export const STEP_OF_TAB: Record<ProfileEditTab, ProfileStep> = {
  basics: 'intro',
  photos: 'photos',
  modes: 'photos',
  contact: 'basic',
  social: 'links',
  work: 'experience',
  career: 'skills',
  education: 'experience',
  more: 'interests',
  privacy: 'privacy',
};

export const PROFILE_DRAFT_MAX = 100_000;
/**
 * PUT /v1/me/profile/draft: what somebody filled in and has not published. Only they get it back;
 * it is checked like any other change when they publish it.
 */
export const ProfileDraftSchema = z.object({
  step: z.enum(PROFILE_STEPS),
  data: z
    .record(z.string().max(40), z.unknown())
    .refine((d) => JSON.stringify(d).length <= PROFILE_DRAFT_MAX, 'This draft is too long'),
});
export type ProfileDraft = z.infer<typeof ProfileDraftSchema>;
/** GET /v1/me/profile/draft */
export type SavedProfileDraft = (ProfileDraft & { savedAt: string }) | null;

/** Things to pick on the interests step. Anything else can be typed in. */
export const INTEREST_GROUPS: { title: string; hint: string; items: readonly string[] }[] = [
  {
    title: 'Hobbies',
    hint: 'What you do when nobody asks anything of you',
    items: ['Photography', 'Cooking', 'Reading', 'Gardening', 'Drawing', 'Music', 'Gaming', 'DIY'],
  },
  {
    title: 'Favourite activities',
    hint: 'What gets you moving',
    items: ['Cricket', 'Football', 'Running', 'Yoga', 'Cycling', 'Swimming', 'Dancing', 'Hiking'],
  },
  {
    title: 'Favourite topics',
    hint: 'What you can talk about for hours',
    items: ['Movies', 'Technology', 'Science', 'History', 'Books', 'Business', 'Nature', 'Art'],
  },
  {
    title: 'Lifestyle',
    hint: 'What your days look like',
    items: [
      'Travel',
      'Food',
      'Fitness',
      'Fashion',
      'Pets',
      'Family',
      'Volunteering',
      'Mindfulness',
    ],
  },
];

export const COMPLETE_SKILLS = 3;
export const COMPLETE_INTERESTS = 3;
/** People asked about at once: GET /v1/profiles/complete?ids= */
export const MAX_COMPLETE_IDS = 100;

export function profileParts(f: CompletionFacts): ProfilePart[] {
  type Check = [ok: boolean, label: string, tab: ProfileEditTab | 'avatar'];
  const part = (id: ProfilePartId, name: string, checks: Check[]): ProfilePart => {
    const missing = checks.filter(([ok]) => !ok).map(([, label, tab]) => ({ label, tab }));
    return { id, name, done: checks.length - missing.length, total: checks.length, missing };
  };
  return [
    part('work', 'Work', [
      [f.headline, 'Write a headline', 'basics'],
      [f.experience + f.education > 0, 'Add a job or a school', 'work'],
      [f.skills >= COMPLETE_SKILLS, `Add ${COMPLETE_SKILLS} skills`, 'more'],
    ]),
    part('social', 'Social', [
      [f.photo, 'Add a profile photo', 'photos'],
      [f.bio, 'Write a few words about you', 'basics'],
      [f.place, 'Add your city or country', 'contact'],
    ]),
    part('spare', 'Spare time', [
      [f.interests >= COMPLETE_INTERESTS, `Add ${COMPLETE_INTERESTS} interests`, 'more'],
      [f.languages > 0, 'Add a language you speak', 'more'],
      ...(f.avatar === null
        ? []
        : ([[f.avatar, 'Create your avatar', 'avatar']] satisfies Check[])),
    ]),
  ];
}

export const partsComplete = (parts: readonly ProfilePart[]) =>
  parts.every((p) => p.missing.length === 0);
