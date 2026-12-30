import { describe, expect, it } from 'vitest';
import {
  CP_COLORS,
  CP_FIRST,
  SaveCommunitySchema,
  SaveCpPostSchema,
  cpMediaType,
} from './community-posts.js';

const post = (over: object) =>
  SaveCpPostSchema.safeParse({ everyone: true, text: 'Hello', when: 'now', ...over });
const id = 'a'.repeat(24);

describe('community posts', () => {
  it('start with five communities, and the ones about health have no groups', () => {
    expect(CP_FIRST).toHaveLength(5);
    for (const c of CP_FIRST) expect(SaveCommunitySchema.safeParse(c).success).toBe(true);
    expect(CP_FIRST.filter((c) => c.careful).map((c) => c.name)).toEqual(['Caregiver', 'Patient']);
    const c = { ...CP_FIRST[4]!, groups: ['g1'] };
    expect(SaveCommunitySchema.safeParse(c).success).toBe(false);
  });
  it('need something to show and somewhere to show it, but a draft may be empty', () => {
    expect(post({}).success).toBe(true);
    expect(post({ text: '' }).success).toBe(false);
    expect(post({ everyone: false }).success).toBe(false);
    expect(post({ text: '', everyone: false, when: 'draft' }).success).toBe(true);
    expect(post({ format: 'reel' }).success).toBe(false);
    expect(post({ media: [{ mediaId: id }, { mediaId: id }] }).success).toBe(false);
  });
  it('take web addresses only', () => {
    const link = (url: string) => post({ links: [{ url }] });
    expect(link('example.com/a').data?.links[0]!.url).toBe('https://example.com/a');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'https://a:b@example.com', 'x'])
      expect(link(bad).success, bad).toBe(false);
  });
  it('know a file by its bytes', () => {
    const b = (s: string) => new TextEncoder().encode(s);
    expect(cpMediaType(b('....ftypisom'))).toBe('video/mp4');
    expect(cpMediaType(b('RIFF....WEBPVP8 '))).toBe('image/webp');
    expect(cpMediaType(b('<svg onload=1>'))).toBeNull();
    expect(cpMediaType(b('MZ'))).toBeNull();
  });
  it('white words are readable on every colour', () => {
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
        number,
        number,
        number,
      ];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const [name, pair] of Object.entries(CP_COLORS))
      for (const c of pair) expect(1.05 / (lum(c) + 0.05), `${name} ${c}`).toBeGreaterThan(4.5);
  });
});
