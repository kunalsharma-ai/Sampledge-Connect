import { describe, expect, it } from 'vitest';
import {
  EMPTY_PROFILE_SECTIONS,
  DEFAULT_PROFILE_PRIVACY,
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
};

describe('rich profile edits', () => {
  it('sends only what changed', () => {
    const d = draftOf(base);
    expect(richChanges(base, d)).toEqual({});
    d.headline = 'Lead designer';
    d.moodEmoji = '🚀';
    d.moodText = 'Productive';
    d.socials.instagram = '@ava';
    expect(richChanges(base, d)).toEqual({
      headline: 'Lead designer',
      mood: { emoji: '🚀', text: 'Productive' },
      socials: [
        { network: 'instagram', value: '@ava' },
        { network: 'github', value: 'ava' },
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
