import { describe, expect, it } from 'vitest';
import type { SocialCheckInput, SocialMediaMeta } from './social-publishing.js';
import { mergeSocialVariant, socialFullText, socialLength } from './social-publishing.js';
import {
  adaptSocialPost,
  shortenSocialText,
  socialEngagement,
  socialFitTable,
  socialMoveTo,
  socialTags,
} from './social-studio.js';

const photo = (width: number, height: number): SocialMediaMeta =>
  ({
    attachmentId: '6b32bcb3ddc6952ab349d47f',
    mimeType: 'image/jpeg',
    sizeBytes: 1000,
    width,
    height,
    durationMs: null,
  }) as SocialMediaMeta;
const post = (o: Partial<SocialCheckInput> = {}): SocialCheckInput => ({
  format: 'image',
  caption: 'Hello',
  hashtags: [],
  title: '',
  link: null,
  media: [photo(1600, 900)],
  ...o,
});

describe('adapting a post', () => {
  it('shortens at a sentence or a word, never inside a link', () => {
    expect(shortenSocialText('One two. Three four five.', 100)).toBe('One two. Three four five.');
    expect(shortenSocialText('This is the first one. And more words', 28)).toBe(
      'This is the first one.',
    );
    expect(shortenSocialText('alpha beta gamma delta', 14)).toBe('alpha beta…');
    expect(shortenSocialText('Read it all here https://example.com/a/long/path', 30)).not.toContain(
      'https',
    );
  });

  it('makes long words with hashtags fit X and leaves a fitting post alone', () => {
    const long = post({ caption: 'Words and words. '.repeat(40), hashtags: ['one', 'two'] });
    const r = adaptSocialPost('x', long);
    const full = socialFullText(mergeSocialVariant(long, r.variant), 'x');
    expect(socialLength(full, 'x')).toBeLessThanOrEqual(280);
    expect(full).toContain('#one');
    expect(r.changes.join()).toContain('Shortened the words');
    expect(adaptSocialPost('x', post())).toEqual({ variant: {}, changes: [], crop: null });
  });

  it('asks for a crop only where the shape does not suit the platform', () => {
    expect(adaptSocialPost('tiktok', post()).crop).toBeCloseTo(9 / 16);
    expect(adaptSocialPost('instagram', post({ media: [photo(1080, 1350)] })).crop).toBeNull();
  });

  it('says honestly who publishes, who needs a hand and who refuses', () => {
    const rows = new Map(socialFitTable(post()).map((r) => [r.platform, r]));
    expect(rows.get('linkedin')?.fit).toBe('direct');
    expect(rows.get('snapchat')?.fit).toBe('assisted');
    expect(rows.get('youtube')).toMatchObject({ fit: 'no', as: null });
    expect(rows.has('webhook')).toBe(false);
  });
});

describe('the calendar and the numbers', () => {
  it('keeps the time of day, and moves on when that has passed today', () => {
    const now = new Date(2026, 11, 28, 15, 2);
    const nine = new Date(2026, 11, 20, 9, 30).toISOString();
    expect(socialMoveTo(nine, new Date(2026, 11, 30), now)).toEqual(new Date(2026, 11, 30, 9, 30));
    expect(socialMoveTo(nine, now, now)).toEqual(new Date(2026, 11, 28, 15, 20));
    expect(socialMoveTo(null, new Date(2026, 11, 30), now).getHours()).toBe(10);
  });

  it('never turns a missing number into a zero', () => {
    expect(socialEngagement(null)).toBeNull();
    expect(socialEngagement({ views: 10, likes: null })).toBeNull();
    expect(socialEngagement({ likes: 0, comments: 2 })).toBe(2);
    expect(socialTags(['#One', ' One ', 'two words', '#'])).toEqual(['One', 'twowords']);
  });
});
