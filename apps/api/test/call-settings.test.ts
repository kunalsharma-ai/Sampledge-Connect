import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_CALL_SOUND_PREFS,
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
