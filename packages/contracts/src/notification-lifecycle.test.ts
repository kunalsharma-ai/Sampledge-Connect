import { describe, expect, it } from 'vitest';
import { isActiveNotification, notificationLifecycle } from './notifications.js';
import { HOME_HIDDEN_MAX, HomePrefsSchema, homeItemKey, withHidden } from './home.js';

const at = (h: number) => new Date(Date.UTC(2026, 11, 16, h)).toISOString();
const NOW = Date.parse(at(12));

describe('notification lifecycle', () => {
  it('keeps things that ask you to act until they are done', () => {
    expect(notificationLifecycle('approval')).toBe('action');
    expect(notificationLifecycle('birthday_today')).toBe('action');
    expect(notificationLifecycle('mention')).toBe('info');
    const read = { kind: 'approval' as const, createdAt: at(10), readAt: at(11) };
    expect(isActiveNotification(read, NOW)).toBe(true);
    expect(isActiveNotification({ ...read, doneAt: at(11) }, NOW)).toBe(false);
  });

  it('lets updates go once read', () => {
    const n = { kind: 'mention' as const, createdAt: at(10), readAt: null };
    expect(isActiveNotification(n, NOW)).toBe(true);
    expect(isActiveNotification({ ...n, readAt: at(11) }, NOW)).toBe(false);
  });

  it('drops a birthday once the day is over, wished or not', () => {
    const n = { kind: 'birthday_today' as const, createdAt: at(0), readAt: null };
    expect(isActiveNotification(n, NOW)).toBe(true);
    expect(isActiveNotification(n, NOW + 2 * 86_400_000)).toBe(false);
  });

  it('treats an unknown kind as an update', () => {
    expect(notificationLifecycle('something_new')).toBe('info');
  });
});

describe('cleared Home items', () => {
  it('remembers each once, newest last, and caps the list', () => {
    const k = homeItemKey('birthday', 'u1', 2026);
    expect(k).toBe('birthday:u1:2026');
    expect(withHidden(['a', k], k)).toEqual(['a', k]);
    const many = Array.from({ length: HOME_HIDDEN_MAX }, (_, i) => `k${i}`);
    const next = withHidden(many, 'new');
    expect(next).toHaveLength(HOME_HIDDEN_MAX);
    expect(next.at(-1)).toBe('new');
    expect(next[0]).toBe('k1');
  });

  it('is accepted in the synced dashboard settings', () => {
    const prefs = { clock: '12h', theme: 'mood', autoNight: false, hidden: ['birthday:u1:2026'] };
    expect(HomePrefsSchema.parse(prefs)).toEqual(prefs);
  });
});
