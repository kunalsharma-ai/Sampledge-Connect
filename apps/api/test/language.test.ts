import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LanguageState, Session } from '@sampledge/contracts';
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
  (await api<LanguageState>(h, 'GET', '/v1/me/language', { token: s.accessToken })).body;

describe('language', () => {
  it('is empty until chosen, then syncs to every device of that person only', async () => {
    expect(await get(ravi)).toEqual({ language: null });
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'language:changed', (e) => e.language === 'hi');
    const r = await api<LanguageState>(h, 'PUT', '/v1/me/language', {
      token: ravi.accessToken,
      body: { language: 'hi' },
    });
    expect(r.status).toBe(200);
    await live;
    expect(await get(ravi)).toEqual({ language: 'hi' });
    expect(await get(owner)).toEqual({ language: null });
    sock.close();
  });

  it('goes back to the device language with null', async () => {
    await api(h, 'PUT', '/v1/me/language', { token: ravi.accessToken, body: { language: 'ar' } });
    await api(h, 'PUT', '/v1/me/language', { token: ravi.accessToken, body: { language: null } });
    expect(await get(ravi)).toEqual({ language: null });
  });

  it('refuses unknown languages and extra fields', async () => {
    for (const body of [{ language: 'xx' }, { language: 'en', extra: 1 }, {}]) {
      const r = await api(h, 'PUT', '/v1/me/language', { token: ravi.accessToken, body });
      expect(r.status).toBe(400);
    }
  });
});
