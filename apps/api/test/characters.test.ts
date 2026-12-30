import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SavedCharacters, Session } from '@sampledge/contracts';
import { CHARACTERS_MAX, DEFAULT_CHARACTER } from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
const call = (s: Session, method: string, path = '', body?: unknown) =>
  api<SavedCharacters>(h, method, `/v1/me/characters${path}`, { token: s.accessToken, body });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Character Co');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
});
afterAll(() => h?.close());

describe('2D characters', () => {
  it('saves, changes and removes versions, each for its owner only', async () => {
    const look = { ...DEFAULT_CHARACTER, hair: 'afro', pose: 'dance' };
    const made = await call(owner, 'POST', '', { name: 'My Gaming Avatar', look });
    expect(made.status).toBe(201);
    expect(made.body.items).toMatchObject([{ name: 'My Gaming Avatar', look }]);
    const { id } = made.body.items[0]!;

    // A copy is changed; the first one stays as it was.
    const two = await call(owner, 'POST', '', { name: 'Work', look: { ...look, top: 'shirt' } });
    const copy = two.body.items[0]!.id;
    await call(owner, 'PATCH', `/${copy}`, { look: { ...look, top: 'kurta' } });
    const items = (await call(owner, 'GET')).body.items;
    expect(items.find((i) => i.id === copy)?.look.top).toBe('kurta');
    expect(items.find((i) => i.id === id)?.look).toEqual(look);

    expect((await call(ravi, 'GET')).body.items).toEqual([]);
    expect((await call(ravi, 'PATCH', `/${id}`, { name: 'x' })).status).toBe(404);
    expect((await call(ravi, 'DELETE', `/${id}`)).status).toBe(404);
    expect((await call(owner, 'DELETE', `/${id}`)).body.items.map((i) => i.id)).toEqual([copy]);
  });

  it('takes only known parts and plain colours', async () => {
    for (const bad of [{ skin: 'red"/><script>' }, { hair: 'nope' }, { build: 900 }])
      expect(
        (await call(owner, 'POST', '', { name: 'x', look: { ...DEFAULT_CHARACTER, ...bad } }))
          .status,
      ).toBe(400);
  });

  it('stops at the limit', async () => {
    for (let i = 0; i < CHARACTERS_MAX; i++)
      await call(ravi, 'POST', '', { name: `v${i}`, look: DEFAULT_CHARACTER });
    const over = await call(ravi, 'POST', '', { name: 'more', look: DEFAULT_CHARACTER });
    expect(over.status).toBe(400);
    expect((await call(ravi, 'GET')).body.items).toHaveLength(CHARACTERS_MAX);
  });
});
