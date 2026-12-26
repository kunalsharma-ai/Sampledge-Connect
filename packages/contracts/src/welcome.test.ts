import { describe, expect, it } from 'vitest';
import { readNotificationPrefs, welcomeSound } from './notification-prefs.js';
import {
  canSplitLetters,
  greetingFor,
  partOfDay,
  proudMoment,
  WELCOME_CALM_MS,
  WELCOME_TIMELINES,
  welcomeHello,
  welcomeLine,
  welcomePlan,
  welcomeStage,
} from './welcome.js';

describe('welcome greeting', () => {
  it('greets by time of day in the person’s time zone', () => {
    const at = new Date('2026-12-10T03:00:00Z'); // 08:30 in India, 22:00 in New York
    expect(partOfDay('Asia/Kolkata', at)).toBe('morning');
    expect(partOfDay('America/New_York', at)).toBe('night');
    expect(greetingFor('Kunal Sharma', 'Asia/Kolkata', at).text).toBe('Good morning, Kunal!');
    expect(greetingFor('Kunal Sharma', 'America/New_York', at).text).toBe('Welcome back, Kunal!');
    expect(greetingFor('Ava', 'Europe/London', new Date('2026-12-10T14:00:00Z')).text).toBe(
      'Good afternoon, Ava!',
    );
    expect(partOfDay('Not/AZone', at)).toMatch(/morning|afternoon|evening|night/);
  });
  it('has a short line for every part of the day', () => {
    for (const p of ['morning', 'afternoon', 'evening', 'night'] as const)
      expect(welcomeLine(p, 7).length).toBeGreaterThan(10);
  });
});

describe('welcome animation', () => {
  const morning = new Date('2026-12-26T04:00:00Z'); // 09:30 in India
  const facts = { name: 'Kunal Sharma', timeZone: 'Asia/Kolkata', turn: 0 };
  const award = { id: 'a', title: '7 day streak', emoji: '🔥' };
  const diwali = { hello: 'Happy Diwali', note: 'Light up the day.', emoji: '🪔' };

  it('takes 6 to 9 seconds the first time and 3 to 5 after that', () => {
    const { first, ...short } = WELCOME_TIMELINES;
    expect(first.end).toBeGreaterThanOrEqual(6000);
    expect(first.end).toBeLessThanOrEqual(9000);
    for (const t of Object.values(short)) {
      expect(t.end).toBeGreaterThanOrEqual(3000);
      expect(t.end).toBeLessThanOrEqual(5000);
    }
    for (const t of Object.values(WELCOME_TIMELINES)) {
      // The last part has landed before everything is drawn back into the logo.
      expect(t.nodes + t.nodeGap * 9 + 500).toBeLessThan(t.exit);
      expect(t.exit).toBeLessThan(t.end);
    }
    expect(WELCOME_CALM_MS).toBeLessThan(3000);
  });

  it('chooses the most special welcome first', () => {
    const all = { ...facts, first: true, birthday: true, achievement: award, occasion: diwali };
    expect(welcomePlan(all, morning)).toMatchObject({
      variant: 'first',
      hello: 'Good morning, {name}!',
      first: 'Kunal',
    });
    expect(welcomePlan({ ...all, first: false }, morning).variant).toBe('birthday');
    const festival = welcomePlan({ ...facts, achievement: award, occasion: diwali }, morning);
    expect(festival.variant).toBe('occasion');
    expect(welcomeHello(festival, (k) => (k === 'Happy Diwali' ? 'शुभ दीपावली' : k))).toBe(
      'शुभ दीपावली, {name}!',
    );
    expect(welcomePlan({ ...facts, achievement: award }, morning)).toMatchObject({
      variant: 'achievement',
      chip: { text: '7 day streak' },
    });
    expect(welcomePlan(facts, morning).variant).toBe('returning');
  });

  it('never says "welcome back" to someone new, even at night', () => {
    const night = new Date('2026-12-26T19:00:00Z'); // 00:30 in India
    expect(welcomePlan({ ...facts, first: true }, night).hello).toBe('Good evening, {name}!');
    expect(welcomePlan(facts, night).hello).toBe('Welcome back, {name}!');
  });

  it('changes the words with every welcome, at any time of day', () => {
    for (const hour of [2, 8, 14, 19]) {
      const at = new Date(Date.UTC(2026, 11, 26, hour));
      let last = '';
      for (let turn = 0; turn < 12; turn++) {
        const p = welcomePlan({ ...facts, timeZone: 'UTC', turn }, at);
        expect(p.hello + p.line).not.toBe(last);
        last = p.hello + p.line;
      }
    }
    expect(welcomePlan({ ...facts, daysAway: 20 }, morning).line).toMatch(/It has been a while/);
  });

  it('keeps everything on the screen and apart, on every size', () => {
    const sizes = [
      [320, 568],
      [360, 640],
      [390, 844],
      [430, 932],
      [667, 375],
      [844, 390],
      [768, 1024],
      [1024, 768],
      [1366, 768],
      [1920, 1080],
      [3440, 1440],
    ] as const;
    for (const [w, h] of sizes) {
      const s = welcomeStage(w, h);
      const size = `${w}x${h}`;
      expect(s.width, size).toBeLessThanOrEqual(w);
      expect(s.height + s.words, size).toBeLessThanOrEqual(h);
      const all = [
        ...s.nodes.map((p) => ({ ...p, r: s.node / 2 })),
        { ...s.you, r: s.photo / 2 },
        { ...s.center, r: s.logo / 2 },
      ];
      all.forEach((a, i) => {
        expect(a.x - Math.max(a.r, i < 9 ? s.label / 2 : 0), size).toBeGreaterThanOrEqual(0);
        expect(a.x + Math.max(a.r, i < 9 ? s.label / 2 : 0), size).toBeLessThanOrEqual(s.width);
        expect(a.y - a.r, size).toBeGreaterThanOrEqual(0);
        expect(a.y + a.r, size).toBeLessThanOrEqual(s.height);
        for (const b of all.slice(i + 1))
          expect(Math.hypot(a.x - b.x, a.y - b.y), `${size} #${i}`).toBeGreaterThan(a.r + b.r);
      });
    }
  });

  it('congratulates for fresh news once, years on SampConnect first', () => {
    const now = Date.parse('2026-12-26T10:00:00Z');
    const at = '2026-12-25T10:00:00Z';
    const level = { id: 'l', kind: 'level', title: 'Level 4', emoji: '⭐', at };
    const rank = { id: 'r', kind: 'rank', title: 'Gold', emoji: '🥇', at };
    const year = {
      id: 'y',
      kind: 'milestone',
      ruleId: 'anniversary-1',
      title: 'One year',
      emoji: '🎉',
      createdAt: at,
    };
    expect(proudMoment([level, rank], [], [], now)?.id).toBe('r');
    expect(proudMoment([level, rank], [year], [], now)?.id).toBe('y');
    expect(proudMoment([level, rank], [], ['r'], now)?.id).toBe('l');
    expect(proudMoment([{ ...level, at: '2026-12-01T10:00:00Z' }], [], [], now)).toBeNull();
    expect(proudMoment([{ ...level, kind: 'reminder' }], [], [], now)).toBeNull();
  });

  it('is silent unless someone turned the sound on, and when sounds are off', () => {
    const prefs = readNotificationPrefs({});
    expect(welcomeSound(undefined, prefs)).toBeNull();
    expect(welcomeSound(false, prefs)).toBeNull();
    expect(welcomeSound(true, prefs)?.id).toBe('welcome');
    expect(welcomeSound(true, { ...prefs, sounds: false })).toBeNull();
  });

  it('only splits names whose letters stand apart', () => {
    expect(canSplitLetters('Good morning, Kunal'.replace(',', ''))).toBe(true);
    expect(canSplitLetters('Zoë')).toBe(true);
    expect(canSplitLetters('कुणाल')).toBe(false);
    expect(canSplitLetters('محمد')).toBe(false);
  });
});
