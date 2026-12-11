import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_MOOD,
  DASHBOARD_MOODS,
  HomePrefsSchema,
  changePct,
  clockParts,
  dashboardLook,
  dashboardMoodFor,
  homeDayPart,
  homeGreeting,
  profileMoodFor,
} from './home.js';
import { AppearanceSchema } from './appearance.js';
import { MOOD_SUGGESTIONS } from './profile.js';

const at = (h: number, m = 0) => new Date(2026, 11, 10, h, m, 0);

describe('home dashboard', () => {
  it('splits the day the way Kunal asked', () => {
    expect(homeDayPart(at(4, 59))).toBe('night');
    expect(homeDayPart(at(5))).toBe('morning');
    expect(homeDayPart(at(11, 59))).toBe('morning');
    expect(homeDayPart(at(12))).toBe('afternoon');
    expect(homeDayPart(at(16, 59))).toBe('afternoon');
    expect(homeDayPart(at(17))).toBe('evening');
    expect(homeDayPart(at(20, 59))).toBe('evening');
    expect(homeDayPart(at(21))).toBe('night');
  });

  it('greets by first name, time and mood', () => {
    const g = homeGreeting('Kunal Sharma', DASHBOARD_MOOD.motivated, at(9));
    expect(g.title).toBe('Good Morning, Kunal!');
    expect(g.emoji).toBe('🚀');
    expect(g.lines[0]).toBe('Ready to achieve something new? 🚀');
    expect(homeGreeting('Kunal', DASHBOARD_MOOD.focused, at(18)).lines[0]).toBe(
      'Focus Mode Activated. 🎯',
    );
    expect(homeGreeting('Kunal', DASHBOARD_MOOD.night_owl, at(23)).title).toBe(
      'Late Night Explorer, Kunal!',
    );
    expect(homeGreeting('Kunal', DASHBOARD_MOOD.default, at(23)).title).toBe('Good Night, Kunal!');
    const lines = homeGreeting('Ava', DASHBOARD_MOOD.happy, at(14)).lines;
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('reads the profile mood emoji, aliases and words', () => {
    expect(dashboardMoodFor({ emoji: '🎯', text: null }).id).toBe('focused');
    expect(dashboardMoodFor({ emoji: '❤', text: null }).id).toBe('romantic');
    expect(dashboardMoodFor({ emoji: '🧠', text: 'Thinking' }).id).toBe('focused');
    expect(dashboardMoodFor({ emoji: '🐼', text: 'party time' }).id).toBe('social');
    expect(dashboardMoodFor({ emoji: '🐼', text: null }).id).toBe('default');
    expect(dashboardMoodFor(null).id).toBe('default');
    for (const m of DASHBOARD_MOODS) expect(dashboardMoodFor(profileMoodFor(m.id)).id).toBe(m.id);
  });

  it('offers every dashboard mood in the profile mood picker', () => {
    for (const m of DASHBOARD_MOODS.filter((x) => x.id !== 'default'))
      expect(MOOD_SUGGESTIONS.some((s) => s.emoji === m.emoji)).toBe(true);
  });

  it('picks the look from preferences, mood and the night', () => {
    const mood = { emoji: '😊', text: 'Happy' };
    expect(dashboardLook(null, mood, at(10)).id).toBe('happy');
    expect(dashboardLook({ clock: '12h', theme: 'creative', autoNight: false }, mood).id).toBe(
      'creative',
    );
    expect(dashboardLook({ clock: '12h', theme: 'mood', autoNight: true }, mood, at(23)).id).toBe(
      'night_owl',
    );
  });

  it('formats the clock in 12 and 24 hours', () => {
    expect(clockParts(at(0, 5), '12h')).toEqual({
      hours: '12',
      minutes: '05',
      seconds: '00',
      meridiem: 'AM',
    });
    expect(clockParts(at(15, 30), '12h').hours).toBe('03');
    expect(clockParts(at(15, 30), '24h')).toMatchObject({ hours: '15', meridiem: null });
  });

  it('syncs home preferences inside appearance', () => {
    const home = { clock: '24h', theme: 'mood', autoNight: true } as const;
    expect(HomePrefsSchema.parse(home)).toEqual(home);
    expect(AppearanceSchema.parse({ palette: 'sapphire', mode: 'dark', home }).home).toEqual(home);
    expect(() => HomePrefsSchema.parse({ ...home, theme: 'grumpy' })).toThrow();
  });

  it('never invents a percentage', () => {
    expect(changePct(5, 0)).toBeNull();
    expect(changePct(15, 10)).toBe(50);
  });
});
