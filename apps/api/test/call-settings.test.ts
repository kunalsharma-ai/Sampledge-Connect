import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_CALL_SOUND_PREFS,
  DEFAULT_VOICE_EFFECT_PREFS,
  NORMAL_VOICE,
  type VoiceEffectPrefs,
  type CallServerDiagnostics,
  type CallSoundPrefs,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let raviSocket: ClientSocket;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  raviSocket = await connect(h, ravi.accessToken);
});
afterAll(async () => {
  raviSocket?.disconnect();
  await h?.close();
});

describe('ringtone settings', () => {
  it('starts with the SampConnect defaults', async () => {
    const r = await api<CallSoundPrefs>(h, 'GET', '/v1/me/call-sounds', {
      token: ravi.accessToken,
    });
    expect(r.status).toBe(200);
    expect(r.body).toEqual(DEFAULT_CALL_SOUND_PREFS);
  });

  it('saves a choice, tells the person’s other devices and keeps it per person', async () => {
    const changed = nextEvent(raviSocket, 'meetings:changed');
    const r = await api<CallSoundPrefs>(h, 'PUT', '/v1/me/call-sounds', {
      token: ravi.accessToken,
      body: { ...DEFAULT_CALL_SOUND_PREFS, voice: 'lumen', volume: 40, vibrate: false },
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ voice: 'lumen', volume: 40, vibrate: false });
    expect(await changed).toMatchObject({ area: 'call_sounds' });

    const again = await api<CallSoundPrefs>(h, 'GET', '/v1/me/call-sounds', {
      token: ravi.accessToken,
    });
    expect(again.body.voice).toBe('lumen');
    const other = await api<CallSoundPrefs>(h, 'GET', '/v1/me/call-sounds', {
      token: owner.accessToken,
    });
    expect(other.body.voice).toBe(DEFAULT_CALL_SOUND_PREFS.voice);
  });

  it('refuses unknown ringtones', async () => {
    const r = await api(h, 'PUT', '/v1/me/call-sounds', {
      token: ravi.accessToken,
      body: { voice: 'made-up' },
    });
    expect(r.status).toBe(400);
  });
});

describe('voice changer presets', () => {
  it('starts empty and saves own presets, favourites and recents per person', async () => {
    const empty = await api<VoiceEffectPrefs>(h, 'GET', '/v1/me/voice-effects', {
      token: ravi.accessToken,
    });
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual(DEFAULT_VOICE_EFFECT_PREFS);

    const changed = nextEvent(raviSocket, 'meetings:changed');
    const r = await api<VoiceEffectPrefs>(h, 'PUT', '/v1/me/voice-effects', {
      token: ravi.accessToken,
      body: {
        custom: [
          {
            id: 'my-podcast1',
            name: 'Podcast',
            settings: { ...NORMAL_VOICE, pitch: -2, reverb: 20, intensity: 80 },
          },
        ],
        favourites: ['robot', 'my-podcast1', 'my-deleted'],
        recents: ['my-podcast1', 'cave'],
        noise: 'strong',
      },
    });
    expect(r.status).toBe(200);
    expect(r.body.favourites).toEqual(['robot', 'my-podcast1']);
    expect(await changed).toMatchObject({ area: 'voice_effects' });

    const again = await api<VoiceEffectPrefs>(h, 'GET', '/v1/me/voice-effects', {
      token: ravi.accessToken,
    });
    expect(again.body.custom[0]).toMatchObject({ id: 'my-podcast1', name: 'Podcast' });
    expect(again.body.recents).toEqual(['my-podcast1', 'cave']);
    // Noise cancellation level is saved with them (Standard for everyone else).
    expect(again.body.noise).toBe('strong');
    const other = await api<VoiceEffectPrefs>(h, 'GET', '/v1/me/voice-effects', {
      token: owner.accessToken,
    });
    expect(other.body).toEqual(DEFAULT_VOICE_EFFECT_PREFS);
    // Ringtones saved in the same place are untouched.
    const sounds = await api<CallSoundPrefs>(h, 'GET', '/v1/me/call-sounds', {
      token: ravi.accessToken,
    });
    expect(sounds.body.voice).toBe('lumen');
  });

  it('refuses bad presets', async () => {
    const r = await api(h, 'PUT', '/v1/me/voice-effects', {
      token: ravi.accessToken,
      body: { custom: [{ id: 'robot', name: '', settings: {} }] },
    });
    expect(r.status).toBe(400);
  });
});

describe('call diagnostics', () => {
  it('reports each check, with fixes only for admins', async () => {
    const admin = await api<CallServerDiagnostics>(h, 'GET', '/v1/me/call-diagnostics', {
      token: owner.accessToken,
    });
    expect(admin.status).toBe(200);
    expect(admin.body.checks.length).toBeGreaterThan(0);
    expect(admin.body.checks.map((c) => c.id)).toContain('server');

    const member = await api<CallServerDiagnostics>(h, 'GET', '/v1/me/call-diagnostics', {
      token: ravi.accessToken,
    });
    expect(member.status).toBe(200);
    expect(member.body.checks.every((c) => !c.fix)).toBe(true);
  });
});
