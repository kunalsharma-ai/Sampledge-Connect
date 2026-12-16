import type { RichProfile } from './profile.js';

/** Edit profile tabs (web and phone use the same eight). */
export type ProfileEditTab =
  | 'basics'
  | 'photos'
  | 'modes'
  | 'contact'
  | 'social'
  | 'work'
  | 'career'
  | 'education'
  | 'more'
  | 'privacy';

const CHECKS: {
  label: string;
  tab: ProfileEditTab;
  weight: number;
  ok: (p: RichProfile) => boolean;
}[] = [
  { label: 'Add a profile photo', tab: 'photos', weight: 15, ok: (p) => !!p.avatarUrl },
  { label: 'Add a cover photo', tab: 'photos', weight: 10, ok: (p) => !!p.bannerUrl },
  { label: 'Write a headline', tab: 'basics', weight: 10, ok: (p) => !!p.headline },
  { label: 'Write a bio', tab: 'basics', weight: 10, ok: (p) => !!p.bio },
  { label: 'Add your location', tab: 'contact', weight: 5, ok: (p) => !!p.location },
  {
    label: 'Link your social accounts',
    tab: 'social',
    weight: 10,
    ok: (p) => p.socials.length > 0,
  },
  {
    label: 'Add your experience',
    tab: 'work',
    weight: 15,
    ok: (p) => !!p.sections?.experience.length,
  },
  {
    label: 'Add your education',
    tab: 'education',
    weight: 10,
    ok: (p) => !!p.sections?.education.length,
  },
  {
    label: 'Add 3 skills',
    tab: 'more',
    weight: 10,
    ok: (p) => (p.sections?.skills.length ?? 0) >= 3,
  },
  { label: 'Add a language', tab: 'more', weight: 5, ok: (p) => !!p.sections?.languages.length },
];

/** How complete your profile is (0-100) and what to add next, most valuable first. */
export function profileStrength(p: RichProfile): {
  score: number;
  missing: { label: string; tab: ProfileEditTab }[];
} {
  let score = 0;
  const missing: { label: string; tab: ProfileEditTab; weight: number }[] = [];
  for (const c of CHECKS) {
    if (c.ok(p)) score += c.weight;
    else missing.push(c);
  }
  missing.sort((a, b) => b.weight - a.weight);
  return { score, missing: missing.map(({ label, tab }) => ({ label, tab })) };
}

/** Lists behind a profile's counts (GET /v1/profiles/:userId/people?kind=&q=). */
export const PROFILE_PEOPLE_KINDS = ['followers', 'following', 'connections'] as const;
export type ProfilePeopleKind = (typeof PROFILE_PEOPLE_KINDS)[number];

export interface ProfilePeopleItem {
  person: import('./network.js').NetworkPerson;
  /** The viewer's relationship with this person. */
  relationship: import('./network.js').Relationship;
  /** When they followed / were followed / connected. */
  since: string;
  /** The viewer also knows them (connected or follows them). */
  mutual: boolean;
  isSelf: boolean;
}

export interface ProfilePeopleList {
  kind: ProfilePeopleKind;
  total: number;
  items: ProfilePeopleItem[];
}
