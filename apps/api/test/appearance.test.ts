import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppearanceState, Session } from '@sampledge/contracts';
import {
  api,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
});
afterAll(() => h.close());

const get = async (s: Session) =>
  (await api<AppearanceState>(h, 'GET', '/v1/me/appearance', { token: s.accessToken })).body;

describe('appearance', () => {
  it('is empty until chosen, then syncs to every device of that person only', async () => {
    expect(await get(ravi)).toEqual({ appearance: null });
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'appearance:changed', (e) => e.appearance?.palette === 'rose');
    const r = await api<AppearanceState>(h, 'PUT', '/v1/me/appearance', {
      token: ravi.accessToken,
      body: { palette: 'rose', mode: 'light' },
    });
    expect(r.status).toBe(200);
    await live;
    expect(await get(ravi)).toEqual({ appearance: { palette: 'rose', mode: 'light' } });
    expect(await get(owner)).toEqual({ appearance: null });
    sock.close();
  });

  it('refuses unknown palettes, modes and extra fields', async () => {
    for (const body of [
      { palette: 'neon', mode: 'dark' },
      { palette: 'ocean', mode: 'dim' },
      { palette: 'ocean', mode: 'dark', extra: 1 },
    ]) {
      const r = await api(h, 'PUT', '/v1/me/appearance', { token: ravi.accessToken, body });
      expect(r.status).toBe(400);
    }
  });
});
