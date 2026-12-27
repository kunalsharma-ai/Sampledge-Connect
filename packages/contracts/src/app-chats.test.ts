import { afterEach, describe, expect, it } from 'vitest';
import {
  appChatSides,
  chatSideColors,
  chatSideName,
  chatSideSound,
  hiddenInApp,
  pickSideChat,
} from './app-chats.js';
import { NotificationPrefsSchema, switchSound } from './notification-prefs.js';
import {
  BUILT_IN_PARTNER_APPS,
  appColors,
  isPartnerAppKey,
  partnerApps,
  setPartnerApps,
  subscribePartnerApps,
  whiteContrast,
  type PartnerAppInfo,
} from './partner-apps.js';

describe('a separate chat for each app', () => {
  it('shows inside an app only its own chats', () => {
    expect(hiddenInApp('sampforce', { kind: 'dm', app: 'sampforce' })).toBe(false);
    expect(hiddenInApp('sampforce', { kind: 'dm', app: 'sampbidx' })).toBe(true);
    expect(hiddenInApp('sampforce', { kind: 'dm', sharedApps: ['sampforce'] })).toBe(true);
  });

  it('keeps the only chat of colleagues who share no app, and groups, in every app', () => {
    expect(hiddenInApp('sampforce', { kind: 'dm', sharedApps: [] })).toBe(false);
    expect(hiddenInApp('sampforce', { kind: 'group' })).toBe(false);
  });

  it('offers SampConnect first, then shared apps, and apps with an old chat', () => {
    expect(appChatSides(['samptrek', 'sampforce'], ['sampbidx', null])).toEqual([
      'sc',
      'sampforce',
      'sampbidx',
      'samptrek',
    ]);
    expect(appChatSides([], [undefined])).toEqual(['sc']);
  });

  it('opens unread first, then the side it was left on, then the newest', () => {
    const force = { app: 'sampforce' as const, unread: 0, lastMessageAt: '2026-12-02' };
    const bidx = { app: 'sampbidx' as const, unread: 0, lastMessageAt: '2026-12-03' };
    const sc = { unread: 0, lastMessageAt: null };
    expect(pickSideChat([sc, force, bidx], null)).toBe(bidx);
    expect(pickSideChat([sc, force, bidx], 'sc')).toBe(sc);
    const waiting = { ...force, unread: 2 };
    expect(pickSideChat([sc, waiting, bidx], 'sc')).toBe(waiting);
    expect(pickSideChat([], 'sc')).toBeNull();
  });

  it('keeps white text readable on every colour (AA)', () => {
    const sides = ['sc', 'social', ...partnerApps().map((a) => a.key), 'notyetknown'];
    for (const color of sides.flatMap((x) => chatSideColors(x)))
      expect(whiteContrast(color), color).toBeGreaterThanOrEqual(4.5);
    // Whatever colour the Console picks, even white.
    for (const picked of ['#ffffff', '#facc15', '#7dd3fc', '#0b7a5a', '#000000'])
      for (const c of appColors(picked)) expect(whiteContrast(c), c).toBeGreaterThanOrEqual(4.5);
    expect(appColors('#0b7a5a')[0]).toBe('#0b7a5a');
  });
});

describe('an app added in the Console', () => {
  afterEach(() => setPartnerApps(BUILT_IN_PARTNER_APPS));
  const desk: PartnerAppInfo = {
    key: 'sampdesk',
    name: 'SampDesk',
    colors: appColors('#0ea5e9'),
    sound: 'app-wave',
    logo: '/v1/public/samp-apps/sampdesk/logo?v=1',
  };

  it('joins the switch with its own name, colours and sound', () => {
    let told = 0;
    const off = subscribePartnerApps(() => told++);
    setPartnerApps([...BUILT_IN_PARTNER_APPS, desk]);
    setPartnerApps([...BUILT_IN_PARTNER_APPS, { ...desk }]);
    off();
    expect(told).toBe(1);
    expect(appChatSides(['sampdesk', 'sampforce'], [])).toEqual(['sc', 'sampforce', 'sampdesk']);
    expect(chatSideName('sampdesk')).toBe('SampDesk');
    expect(chatSideColors('sampdesk')).toEqual(desk.colors);
    expect(chatSideSound('sampdesk')).toBe('app-wave');
    expect(hiddenInApp('sampforce', { kind: 'dm', app: 'sampdesk' })).toBe(true);
  });

  it('still works on a device that has not heard of it', () => {
    expect(appChatSides(['sampdesk', 'samptrek'], [])).toEqual(['sc', 'samptrek', 'sampdesk']);
    expect(chatSideName('sampdesk')).toBe('Sampdesk');
    expect(chatSideSound('sampdesk')).toBe('app-glow');
  });

  it('takes ids no side has yet', () => {
    expect(['sampdesk', 'crm2'].every(isPartnerAppKey)).toBe(true);
    expect(['sc', 'social', 'SampDesk', 'a', '2desk', 'samp-desk'].some(isPartnerAppKey)).toBe(
      false,
    );
  });

  it('gives every app its own sound, which the sound settings can silence', () => {
    const sounds = ['sc', 'social', ...partnerApps().map((a) => a.key)].map(chatSideSound);
    expect(new Set(sounds).size).toBe(sounds.length);
    const on = NotificationPrefsSchema.parse({});
    expect(switchSound(chatSideSound('sampforce'), on)).toEqual({ id: 'app-bolt', volume: 80 });
    expect(switchSound('app-bolt', { ...on, switchSounds: false })).toBeNull();
    expect(switchSound('app-bolt', { ...on, sounds: false })).toBeNull();
    const muted = { ...on, mutedUntil: '2999-01-01T00:00:00.000Z' };
    expect(switchSound('app-bolt', muted)).toBeNull();
    expect(switchSound('app-bolt', on, muted)).toBeNull();
  });
});
