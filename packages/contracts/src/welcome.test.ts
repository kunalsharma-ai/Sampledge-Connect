import { describe, expect, it } from 'vitest';
import { greetingFor, partOfDay, welcomeLine } from './welcome.js';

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
