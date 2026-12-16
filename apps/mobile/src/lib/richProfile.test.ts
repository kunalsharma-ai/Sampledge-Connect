import { describe, expect, it } from 'vitest';
import {
  EMPTY_PROFILE_SECTIONS,
  DEFAULT_PROFILE_PRIVACY,
  DEFAULT_PROFILE_MODES,
  DEFAULT_PROFILE_VISIBILITY,
  type MyRichProfile,
} from '@sampledge/contracts';
import { bannerCrop } from './profile';
import { applyRichPatch, draftOf, richChanges } from './richProfile';

const base: MyRichProfile = {
  userId: 'u1',
  displayName: 'Ava Patel',
  handle: 'ava',
  avatarUrl: null,
  bannerUrl: null,
  bannerFraming: null,
  headline: 'Designer',
  bio: null,
  mood: null,
  pronouns: null,
  birthday: null,
  location: null,
  email: 'ava@example.com',
  phone: null,
  socials: [{ network: 'github', value: 'ava' }],
  sections: EMPTY_PROFILE_SECTIONS,
  title: null,
  department: null,
  organizationName: null,
  timeZone: null,
  joinedAt: null,
  limited: false,
  hidden: [],
  isSelf: true,
  isConnection: true,
  privacy: DEFAULT_PROFILE_PRIVACY,
  visibility: DEFAULT_PROFILE_VISIBILITY,
  modes: DEFAULT_PROFILE_MODES,
};

describe('rich profile edits', () => {
  it('sends only what changed', () => {
    const d = draftOf(base);
    expect(richChanges(base, d)).toEqual({});
    d.headline = 'Lead designer';
    d.moodEmoji = '🚀';
    d.moodText = 'Productive';
    d.socials.unshift({ network: 'instagram', value: '@ava' });
    expect(richChanges(base, d)).toEqual({
      headline: 'Lead designer',
      mood: { emoji: '🚀', text: 'Productive' },
      socials: [
        {
          network: 'instagram',
          value: '@ava',
          side: 'social',
          audience: 'everyone',
          label: null,
          description: null,
        },
        {
          network: 'github',
          value: 'ava',
          side: 'career',
          audience: 'everyone',
          label: null,
          description: null,
        },
      ],
    });
  });
  it('keeps the order you set for social accounts and drops empty ones', () => {
    const d = draftOf({
      ...base,
      socials: [
        { network: 'github', value: 'ava' },
        { network: 'x', value: '@ava' },
      ],
    });
    d.socials.reverse();
    d.socials.push({ network: 'tiktok', value: '  ' });
    expect(
      richChanges(
        {
          ...base,
          socials: [
            { network: 'github', value: 'ava' },
            { network: 'x', value: '@ava' },
          ],
        },
        d,
      ),
    ).toEqual({
      socials: [
        {
          network: 'x',
          value: '@ava',
          side: 'social',
          audience: 'everyone',
          label: null,
          description: null,
        },
        {
          network: 'github',
          value: 'ava',
          side: 'career',
          audience: 'everyone',
          label: null,
          description: null,
        },
      ],
    });
  });
  it('checks the birthday before queueing it', () => {
    const d = draftOf(base);
    d.bDay = '31';
    d.bMonth = '2';
    expect(richChanges(base, d)).toMatch(/not a real date/);
    d.bDay = '14';
    d.bMonth = '3';
    d.bYear = '1994';
    d.showYear = true;
    expect(richChanges(base, d)).toEqual({
      birthday: { day: 14, month: 3, year: 1994, showYear: true },
    });
  });
  it('shows queued edits on top of the cached profile', () => {
    const p = applyRichPatch(base, {
      headline: '',
      mood: { emoji: '☕', text: null },
      privacy: { socials: 'nobody' },
    });
    expect(p.headline).toBeNull();
    expect(p.mood?.emoji).toBe('☕');
    expect(p.privacy.socials).toBe('nobody');
    expect(p.privacy.photo).toBe('everyone');
  });
  it('sends work, skills and languages, and explains what is missing', () => {
    const d = draftOf(base);
    d.sections = {
      ...d.sections,
      skills: ['Research', 'research', 'SQL'],
      languages: [
        { name: 'Hindi', proficiency: 'native' },
        { name: '', proficiency: 'elementary' },
      ],
      experience: [
        {
          id: 'x1',
          title: 'Lead',
          company: 'Acme',
          employmentType: 'full_time',
          location: null,
          workplace: 'remote',
          start: { month: 3, year: 2021 },
          end: null,
          description: null,
        },
      ],
    };
    const body = richChanges(base, d);
    expect(body).toEqual({
      skills: ['Research', 'research', 'SQL'],
      languages: [{ name: 'Hindi', proficiency: 'native' }],
      experience: d.sections.experience,
    });
    d.sections.experience = [{ ...d.sections.experience[0]!, company: '' }];
    expect(richChanges(base, d)).toBe('Experience 1: fill in the company.');
    const shown = applyRichPatch(base, body as object);
    expect(shown.sections.skills).toEqual(['Research', 'research', 'SQL']);
    expect(shown.sections.experience[0]?.title).toBe('Lead');
  });

  it('crops a cover photo to 3:1 from the middle', () => {
    expect(bannerCrop(3000, 3000)).toEqual({
      originX: 0,
      originY: 1000,
      width: 3000,
      height: 1000,
    });
    expect(bannerCrop(4000, 1000)).toEqual({ originX: 500, originY: 0, width: 3000, height: 1000 });
  });
});
