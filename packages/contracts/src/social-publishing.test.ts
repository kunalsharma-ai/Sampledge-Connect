import { describe, expect, it } from 'vitest';
import {
  SOCIAL_PLATFORMS,
  checkSocialTarget,
  cropToRatio,
  fitRatioFor,
  mergeSocialVariant,
  socialFullText,
  socialLength,
  type SocialCheckInput,
} from './social-publishing.js';

const img = (w: number, h: number, mime = 'image/jpeg', size = 200_000) => ({
  attachmentId: 'a1',
  mimeType: mime,
  sizeBytes: size,
  width: w,
  height: h,
  durationMs: null,
});
const vid = (sec: number, w = 1080, h = 1920, size = 20_000_000) => ({
  attachmentId: 'v1',
  mimeType: 'video/mp4',
  sizeBytes: size,
  width: w,
  height: h,
  durationMs: sec * 1000,
});
const base = (o: Partial<SocialCheckInput>): SocialCheckInput => ({
  format: 'image',
  caption: 'Hello',
  hashtags: [],
  title: '',
  link: null,
  media: [],
  ...o,
});
const errors = (p: Parameters<typeof checkSocialTarget>[0], i: SocialCheckInput) =>
  checkSocialTarget(p, i)
    .filter((x) => x.level === 'error')
    .map((x) => x.message);

describe('social publishing registry', () => {
  it('every platform is honest: a support level, notes, and no password-based sign-in', () => {
    expect(SOCIAL_PLATFORMS).toHaveLength(18);
    for (const p of SOCIAL_PLATFORMS) {
      expect(p.notes.length).toBeGreaterThan(0);
      expect([
        'oauth',
        'instance_oauth',
        'app_password',
        'bot_token',
        'webhook',
        'manual',
      ]).toContain(p.auth);
      expect(Object.keys(p.formats).length).toBeGreaterThan(0);
    }
    const wa = SOCIAL_PLATFORMS.find((p) => p.id === 'whatsapp_channel')!;
    expect(wa.support).toBe('assisted');
    expect(SOCIAL_PLATFORMS.find((p) => p.id === 'snapchat')!.support).toBe('partner');
    expect(SOCIAL_PLATFORMS.find((p) => p.id === 'twitch')!.formats).toEqual({
      live: expect.any(String),
    });
  });

  it('text: hashtags and links are counted the way each platform counts them', () => {
    const t = socialFullText(
      { caption: 'Big news', hashtags: ['launch', '#ai tools'], link: 'https://a.co/x' },
      'x',
    );
    expect(t).toBe('Big news\n\n#launch #aitools\n\nhttps://a.co/x');
    // X counts a link as 23 characters.
    expect(socialLength('see https://example.com/a/very/long/path/that/goes/on', 'x')).toBe(4 + 23);
    // LinkedIn shows links as a card, so the link isn't repeated in the text.
    expect(
      socialFullText({ caption: 'Read this', hashtags: [], link: 'https://a.co' }, 'linkedin'),
    ).toBe('Read this');
  });

  it('refuses what a platform cannot take, with the reason', () => {
    expect(errors('instagram', base({ format: 'text', media: [] }))[0]).toMatch(
      /Instagram can’t take a text/,
    );
    expect(errors('x', base({ caption: 'a'.repeat(281), format: 'text' }))[0]).toMatch(
      /allows 280/,
    );
    expect(errors('instagram', base({ media: [img(1080, 1080, 'image/png')] }))[0]).toMatch(/PNG/);
    expect(errors('instagram', base({ media: [img(1080, 3000)] }))[0]).toMatch(/Fit for Instagram/);
    expect(
      errors('youtube', base({ format: 'short_video', media: [vid(200)], title: 'Hi' }))[0],
    ).toMatch(/up to 3 minutes/);
    expect(
      errors('youtube', base({ format: 'long_video', media: [vid(60, 1920, 1080)] }))[0],
    ).toMatch(/needs: Title/);
    expect(errors('tiktok', base({ format: 'short_video', media: [vid(30)] }))[0]).toMatch(
      /Who can view/,
    );
    expect(errors('reddit', base({ format: 'text', title: '' }))).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Community/),
        expect.stringMatching(/Post title/),
      ]),
    );
    expect(
      errors(
        'pinterest',
        base({
          format: 'carousel',
          media: [
            img(1000, 1500),
            img(1000, 1500),
            img(1000, 1500),
            img(1000, 1500),
            img(1000, 1500),
            img(1000, 1500),
          ],
          options: { board: 'b' },
        }),
      ),
    ).toEqual(expect.arrayContaining([expect.stringMatching(/2 to 5/)]));
    expect(
      errors(
        'telegram',
        base({ format: 'image', caption: 'c'.repeat(1100), media: [img(800, 800)] }),
      )[0],
    ).toMatch(/1,024/);
  });

  it('accepts a good Reel and only warns about the ratio', () => {
    expect(errors('instagram', base({ format: 'short_video', media: [vid(30)] }))).toEqual([]);
    const issues = checkSocialTarget(
      'instagram',
      base({ format: 'short_video', media: [vid(30, 1920, 1080)] }),
    );
    expect(issues.find((i) => i.level === 'warning')?.message).toMatch(/9:16/);
  });

  it('per-platform changes override the main version', () => {
    const m = mergeSocialVariant(base({ caption: 'Main', hashtags: ['a'] }), {
      caption: 'For X',
      options: { replySettings: 'following' },
    });
    expect(m.caption).toBe('For X');
    expect(m.hashtags).toEqual(['a']);
    expect(m.options).toEqual({ replySettings: 'following' });
  });

  it('“Fit for” crops the centre at the platform ratio', () => {
    expect(fitRatioFor('instagram', 'story')).toBeCloseTo(9 / 16);
    expect(cropToRatio(1920, 1080, 9 / 16)).toEqual({ x: 656, y: 0, width: 608, height: 1080 });
    expect(cropToRatio(1080, 1920, 1)).toEqual({ x: 0, y: 420, width: 1080, height: 1080 });
  });
});
