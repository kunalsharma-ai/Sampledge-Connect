import { describe, expect, it } from 'vitest';
import {
  CreateVoiceSchema,
  DEFAULT_VOICE_SETTINGS,
  VOICE_SECTIONS,
  voiceCategories,
  voiceFileRefusal,
  voicePublicText,
  voiceSectionOf,
  voiceTemplate,
} from './voice.js';

describe('Your Voice (docs/your-voice.md)', () => {
  const file = (fileName: string, mimeType: string, sizeBytes = 1000) => ({
    fileName,
    mimeType,
    sizeBytes,
  });
  const rules = DEFAULT_VOICE_SETTINGS.files;

  it('takes pictures, videos and documents whose name matches their type', () => {
    expect(voiceFileRefusal(file('a.png', 'image/png'), rules)).toBeNull();
    expect(voiceFileRefusal(file('clip.webm', 'video/webm;codecs=vp9'), rules)).toBeNull();
    expect(voiceFileRefusal(file('a.exe', 'image/png'), rules)).toMatch(/can be added/);
    expect(voiceFileRefusal(file('a.html', 'text/html'), rules)).toMatch(/can be added/);
    expect(voiceFileRefusal(file('a.svg', 'image/svg+xml'), rules)).toMatch(/can be added/);
  });

  it('follows the team’s size and type rules', () => {
    expect(voiceFileRefusal(file('a.mp4', 'video/mp4'), { ...rules, video: false })).toMatch(
      /Videos/,
    );
    expect(voiceFileRefusal(file('a.png', 'image/png', 26 * 1024 * 1024), rules)).toMatch(/25 MB/);
  });

  it('never lets an email address or phone number go public', () => {
    const t = voicePublicText('Write to asha.m@acme.co.in or call +91 98765 43210. 24 rows, 2026.');
    expect(t).not.toMatch(/acme|98765/);
    expect(t).toContain('24 rows, 2026');
  });

  it('knows the section of a screen, and says so when there is none', () => {
    expect(voiceSectionOf('settings-appearance')).toBe('appearance');
    expect(voiceSectionOf('settings-anything')).toBe('settings');
    expect(voiceSectionOf('tasks')).toBe('tasks');
    expect(voiceSectionOf('voice')).toBeNull();
    expect(new Set(VOICE_SECTIONS.map((s) => s.id)).size).toBe(VOICE_SECTIONS.length);
  });

  it('is private unless the author says otherwise', () => {
    expect(
      CreateVoiceSchema.parse({ clientId: '12345678', categoryId: 'idea', title: 'An idea' }).share,
    ).toBe('private');
  });

  it('offers own categories and leaves out hidden ones', () => {
    const list = voiceCategories({
      hiddenCategories: ['bug'],
      customCategories: [{ id: 'c-canteen', label: 'Canteen', kind: 'feedback' }],
    }).map((c) => c.id);
    expect(list).toContain('c-canteen');
    expect(list).not.toContain('bug');
  });

  it('fills templates without running what people typed', () => {
    expect(
      voiceTemplate('{name}: {title} {other}', {
        name: 'A',
        ref: 'R',
        title: '{ref}',
        status: 's',
      }),
    ).toBe('A: {ref} {other}');
  });
});
