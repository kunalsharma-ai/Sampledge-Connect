import { describe, expect, it } from 'vitest';
import {
  sectionsProblem,
  BirthdaySchema,
  MoodSchema,
  UpdateRichProfileSchema,
  daysUntilBirthday,
  experienceSpan,
  normalizeUrl,
  sortExperience,
  socialLink,
} from './profile.js';

describe('socialLink', () => {
  it('turns handles, bare links and numbers into profile links', () => {
    expect(socialLink('instagram', '@ava.designs')).toBe('https://instagram.com/ava.designs');
    expect(socialLink('linkedin', 'linkedin.com/in/ava')).toBe('https://linkedin.com/in/ava');
    expect(socialLink('github', 'https://github.com/ava')).toBe('https://github.com/ava');
    expect(socialLink('whatsapp', '+91 98200 12345')).toBe('https://wa.me/919820012345');
    expect(socialLink('website', 'ava.design')).toBe('https://ava.design');
    expect(socialLink('x', '')).toBeNull();
  });
  it('never makes a javascript: or http: link', () => {
    expect(socialLink('website', 'javascript:alert(1)')).toBeNull();
    expect(socialLink('website', 'http://plain.example')).toBeNull();
  });
});

describe('profile schemas', () => {
  it('accepts real birthdays only', () => {
    expect(
      BirthdaySchema.safeParse({ day: 29, month: 2, year: 2024, showYear: true }).success,
    ).toBe(true);
    expect(
      BirthdaySchema.safeParse({ day: 29, month: 2, year: 2023, showYear: true }).success,
    ).toBe(false);
    expect(
      BirthdaySchema.safeParse({ day: 29, month: 2, year: null, showYear: false }).success,
    ).toBe(true);
  });
  it('wants an emoji for a mood', () => {
    expect(MoodSchema.safeParse({ emoji: '🇮🇳', text: null }).success).toBe(true);
    expect(MoodSchema.safeParse({ emoji: '👍🏽', text: 'Good' }).success).toBe(true);
    expect(MoodSchema.safeParse({ emoji: 'ok', text: null }).success).toBe(false);
  });
  it('clears text fields with an empty string', () => {
    expect(UpdateRichProfileSchema.parse({ headline: '' }).headline).toBeNull();
  });
  it('counts days to the next birthday', () => {
    const today = new Date(2026, 11, 10);
    expect(daysUntilBirthday({ day: 10, month: 12 }, today)).toBe(0);
    expect(daysUntilBirthday({ day: 12, month: 12 }, today)).toBe(2);
    expect(daysUntilBirthday({ day: 9, month: 12 }, today)).toBe(364);
  });
});

describe('profile sections (part 2)', () => {
  it('normalizes links and refuses non-web ones', () => {
    expect(normalizeUrl('example.com/me')).toBe('https://example.com/me');
    expect(normalizeUrl('http://example.com')).toBe('https://example.com/');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('not a link')).toBeNull();
    const r = UpdateRichProfileSchema.safeParse({ websites: [{ url: 'ftp://x', label: '' }] });
    expect(r.success).toBe(false);
  });

  it('validates experience dates and keeps current roles first', () => {
    const bad = UpdateRichProfileSchema.safeParse({
      experience: [
        {
          id: 'a',
          title: 'Designer',
          company: 'Acme',
          employmentType: 'full_time',
          location: '',
          workplace: null,
          start: { month: 5, year: 2022 },
          end: { month: 1, year: 2021 },
          description: '',
        },
      ],
    });
    expect(bad.success).toBe(false);
    const list = sortExperience([
      {
        id: 'old',
        title: 'A',
        company: 'X',
        employmentType: null,
        location: null,
        workplace: null,
        start: { month: 1, year: 2015 },
        end: { month: 6, year: 2018 },
        description: null,
      },
      {
        id: 'now',
        title: 'B',
        company: 'Y',
        employmentType: null,
        location: null,
        workplace: null,
        start: { month: 3, year: 2021 },
        end: null,
        description: null,
      },
    ]);
    expect(list.map((e) => e.id)).toEqual(['now', 'old']);
    expect(
      experienceSpan({ start: { month: 3, year: 2021 }, end: null }, new Date(2024, 11, 10)),
    ).toBe('Mar 2021 – Present · 3 yrs 10 mos');
  });

  it('dedupes skills and interests case-insensitively', () => {
    const r = UpdateRichProfileSchema.parse({ skills: ['Figma', 'figma', 'UX'] });
    expect(r.skills).toEqual(['figma', 'UX']);
  });
});

describe('sectionsProblem', () => {
  it('names the entry and the missing part', () => {
    expect(sectionsProblem({ skills: ['TypeScript'] })).toBeNull();
    const bad = sectionsProblem({
      experience: [
        {
          id: 'a1',
          title: 'Lead',
          company: '',
          employmentType: null,
          location: null,
          workplace: null,
          start: { month: 1, year: 2020 },
          end: null,
          description: null,
        },
      ],
    });
    expect(bad).toBe('Experience 1: fill in the company.');
    expect(sectionsProblem({ websites: [{ url: 'not a site', label: null }] })).toMatch(
      /^Websites 1: /,
    );
  });
});
