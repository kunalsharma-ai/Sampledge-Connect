import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_SHORTCUT_PREFS as DEFAULTS,
  type Session,
  type ShortcutPrefsState,
} from '@sampledge/contracts';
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
  (await api<ShortcutPrefsState>(h, 'GET', '/v1/me/shortcuts', { token: s.accessToken })).body;
const put = (s: Session, body: unknown) =>
  api<ShortcutPrefsState>(h, 'PUT', '/v1/me/shortcuts', { token: s.accessToken, body });

describe('keyboard shortcuts', () => {
  it('starts on the defaults, then syncs your keys to your devices only', async () => {
    expect(await get(ravi)).toEqual({ prefs: DEFAULTS });
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(
      sock,
      'shortcuts:changed',
      (e) => e.prefs.bindings['app.games'] === 'Alt+Shift+G',
    );
    const r = await put(ravi, {
      bindings: { 'app.games': 'alt+shift+g', 'game.hint': null },
      profiles: { brain: { 'game.pause': 'Space' } },
    });
    expect(r.status).toBe(200);
    await live;
    expect(await get(ravi)).toEqual({
      prefs: {
        ...DEFAULTS,
        bindings: { 'app.games': 'Alt+Shift+G', 'game.hint': null },
        profiles: { brain: { 'game.pause': 'Space' } },
      },
    });
    expect((await get(owner)).prefs.bindings).toEqual({});
    sock.close();
  });

  it('restores the defaults by saving no changes', async () => {
    await put(ravi, {
      enabled: false,
      off: ['app.games'],
      toasts: false,
      bindings: {},
      profiles: {},
    });
    expect(await get(ravi)).toEqual({
      prefs: { ...DEFAULTS, enabled: false, off: ['app.games'], toasts: false },
    });
  });

  it('refuses browser keys, unknown actions and extra fields', async () => {
    for (const body of [
      { bindings: { 'app.chat': 'Mod+W' } },
      { bindings: { 'app.chat': 'F5' } },
      { bindings: { 'app.unknown': 'P' } },
      { profiles: { brain: { 'app.chat': 'P' } } },
      { bindings: {}, extra: 1 },
      { off: ['text.copy'] },
      { bindings: { 'text.paste': 'P' } },
    ]) {
      const r = await put(ravi, body);
      expect(r.status, JSON.stringify(body)).toBe(400);
    }
  });
});
