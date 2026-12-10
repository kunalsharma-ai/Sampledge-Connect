import { describe, expect, it } from 'vitest';
import {
  BirthdaySchema,
  MoodSchema,
  UpdateRichProfileSchema,
  daysUntilBirthday,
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
