import { describe, expect, it } from 'vitest';
import {
  CallSoundPrefsSchema,
  DEFAULT_CALL_SOUND_PREFS,
  RINGTONE_IDS,
  ringtoneFor,
} from './call-sounds.js';
import { explainCallConnectFailure } from './calls.js';

describe('ringtones', () => {
  const prefs = DEFAULT_CALL_SOUND_PREFS;

  it('picks the ringtone for each kind of call', () => {
    expect(ringtoneFor(prefs, { media: 'audio', group: false, kind: 'personal' })).toBe(
      'signature',
    );
    expect(ringtoneFor(prefs, { media: 'video', group: false, kind: 'personal' })).toBe('aurora');
    expect(ringtoneFor(prefs, { media: 'audio', group: true, kind: 'personal' })).toBe('ensemble');
    expect(ringtoneFor(prefs, { media: 'video', group: true, kind: 'personal' })).toBe(
      'constellation',
    );
  });

  it('uses a business ringtone for work calls only when one is chosen', () => {
    expect(ringtoneFor(prefs, { media: 'audio', group: false, kind: 'business' })).toBe(
      'signature',
    );
    const own = { ...prefs, business: 'boardroom' as const };
    expect(ringtoneFor(own, { media: 'video', group: true, kind: 'business' })).toBe('boardroom');
    expect(ringtoneFor(own, { media: 'video', group: true, kind: 'personal' })).toBe(
      'constellation',
    );
  });

  it('fills in defaults and keeps volume in range', () => {
    const parsed = CallSoundPrefsSchema.parse({ voice: 'lumen' });
    expect(parsed).toMatchObject({ ...DEFAULT_CALL_SOUND_PREFS, voice: 'lumen' });
    expect(CallSoundPrefsSchema.safeParse({ volume: 150 }).success).toBe(false);
    expect(CallSoundPrefsSchema.safeParse({ voice: 'not-a-tone' }).success).toBe(false);
    expect(RINGTONE_IDS).toContain('signature');
  });
});

describe('call connection failures', () => {
  const test = 'Settings → Test calls';

  it('blames closed ports when media cannot get through', () => {
    const m = explainCallConnectFailure('could not establish pc connection', 'wss://x', true, test);
    expect(m).toMatch(/UDP 7882/);
    expect(m).toContain(test);
  });

  it('blames insecure addresses on secure pages', () => {
    expect(explainCallConnectFailure('anything', 'ws://x', true, test)).toMatch(/wss:\/\//);
  });

  it('blames key mismatches and proxies', () => {
    expect(explainCallConnectFailure('401 unauthorized', 'wss://x', true, test)).toMatch(/key/);
    expect(
      explainCallConnectFailure('could not establish signal connection', 'wss://x', true, test),
    ).toMatch(/Websockets Support/);
  });
});
