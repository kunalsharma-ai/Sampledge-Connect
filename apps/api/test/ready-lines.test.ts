import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  READY_LINES,
  SAM_TERMS_VERSION,
  uuidv7,
  type Connection,
  type ConnectionRequest,
  type Conversation,
  type Message,
  type PanelLaunchTicket,
  type PanelPersonInput,
  type ProvisionResult,
  type ReadyLibrary,
  type ReadyLineAdmin,
  type ReadyLinesAdmin,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Ready-made messages (docs/ready-messages.md): the library MADP runs, and what goes with a
 * connection request to and from members of a panel.
 */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const DAY = 86_400_000;
let h: Harness;
let key: string;
let wade: Session, wendy: Session; // people of SampConnect
let mia: Session, max: Session, mona: Session; // members of a panel

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T = { error?: { message: string } }>(
  s: Session,
  method: string,
  path: string,
  body?: unknown,
) => api<T>(h, method, path, { token: s.accessToken, body });
const person = (id: string, name: string, over: Partial<PanelPersonInput> = {}) => ({
  personId: `demo-${id}`,
  displayName: name,
  audience: 'adult',
  accounts: [{ panel: 'mho', externalUserId: `demo-${id}` }],
  noticeAt: new Date(Date.now() - 20 * DAY).toISOString(),
  ...over,
});
const provision = async (...people: unknown[]) => {
  const r = await admin<ProvisionResult>('POST', 'people', { people });
  expect(r.body.outcomes.map((o) => o.error)).toEqual(people.map(() => null));
};
async function open(id: string): Promise<Session> {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: {
      externalUserId: `demo-${id}`,
      terms: { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' },
    },
  });
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  expect(t.body.url).toMatch(/^https:\/\/connect\.example\.invalid\/launch#/);
  return (
    await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device('Browser') },
    })
  ).body;
}
const ask = (from: Session, to: Session, message = '') =>
  as<ConnectionRequest>(from, 'POST', '/v1/network/requests', {
    toUserId: to.user.userId,
    circle: 'business',
    message,
    clientActionId: randomUUID(),
  });
const accept = (by: Session, requestId: string) =>
  as<Connection>(by, 'POST', `/v1/network/requests/${requestId}/respond`, {
    accept: true,
    circle: 'business',
    clientActionId: randomUUID(),
  });
const dm = (from: Session, to: Session) =>
  as<Conversation>(from, 'POST', '/v1/conversations', {
    kind: 'dm',
    memberIds: [to.user.userId],
  });
const link = async (s: Session) =>
  (await as<Session>(s, 'POST', '/v1/network/link', { device: device() })).body;
/** What stands in the chat of these two, oldest first. */
const chatOf = async (a: Session, b: Session) => {
  const c = await dm(a, b);
  expect(c.status, JSON.stringify(c.body)).toBeLessThan(300);
  const r = await as<Message[]>(a, 'GET', `/v1/conversations/${c.body.conversationId}/messages`);
  return r.body.filter((m) => m.messageType === 'text').map((m) => [m.senderId, m.content.text]);
};
const incoming = async (s: Session) =>
  (await as<{ incoming: ConnectionRequest[] }>(s, 'GET', '/v1/network/requests')).body.incoming.map(
    (r) => r.message,
  );
const lines = async (s: Session) =>
  (await as<ReadyLibrary>(s, 'GET', '/v1/me/ready-lines')).body.lines;
const friendly = READY_LINES.find((l) => l.id === 'req-friendly-1')!;
const business = READY_LINES.find((l) => l.id === 'req-business-1')!;

beforeAll(async () => {
  h = await startHarness({
    PANEL_NETWORK: 'true',
    PANEL_NETWORK_KEY: MADP,
    PUBLIC_WEB_URL: 'https://connect.example.invalid',
  });
  await admin('PUT', 'panels/mho', {
    name: 'MHO',
    origins: ['https://mho.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/mho/key')).body.key;
  await admin('PATCH', 'settings', { enabled: true });
  await provision(person('mia', 'Mia Member'), person('max', 'Max Member'), person('mona', 'Mona Member')); // prettier-ignore
  [mia, max, mona] = [await open('mia'), await open('max'), await open('mona')];
  const [one, two] = [await registerTenant(h, 'Globex'), await registerTenant(h, 'Initech')];
  wade = await link(await inviteAndLogin(h, one.session, one.slug, 'Wade Work'));
  wendy = await link(await inviteAndLogin(h, two.session, two.slug, 'Wendy Work'));
}, 90_000);
afterAll(() => h?.close());

describe('the library', () => {
  it('gives everybody the lines, and members of a panel no work talk', async () => {
    expect(await lines(wade)).toHaveLength(READY_LINES.length);
    const member = await lines(mia);
    expect(member.length).toBeGreaterThan(100);
    expect(member.filter((l) => /professional|business|networking/.test(l.group))).toEqual([]);
  });

  it('is run from MADP only: add, change, switch off, take back', async () => {
    expect((await as(wade, 'GET', '/v1/panel-network/admin/ready-lines')).status).toBe(401);
    const add = (body: unknown) => admin<ReadyLineAdmin>('POST', 'ready-lines', body);
    const mine = { group: 'general', en: 'A line of our own', hi: 'हमारी अपनी पंक्ति' };
    const r = await add(mine);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ ...mine, on: true, builtIn: false });
    expect((await add(mine)).status).toBe(400);
    for (const en of ['Call me on 98765 43210', 'See www.example.com', ''])
      expect((await add({ ...mine, en })).status, en).toBe(400);
    expect((await add({ ...mine, group: 'nope' })).status).toBe(400);
    expect((await lines(mia)).some((l) => l.id === r.body.id)).toBe(true);

    const edit = await admin<ReadyLineAdmin>('PUT', 'ready-lines/general-1', {
      group: 'general',
      en: 'Hello, how are you?',
      hi: 'नमस्ते, आप कैसे हैं?',
    });
    expect(edit.body).toMatchObject({ builtIn: true, changed: true });
    await admin('PATCH', 'ready-lines/general-2', { on: false });
    let now = await lines(wade);
    expect(now.find((l) => l.id === 'general-1')!.en).toBe('Hello, how are you?');
    expect(now.some((l) => l.id === 'general-2')).toBe(false);
    for (const id of ['general-1', 'general-2', r.body.id])
      expect((await admin('DELETE', `ready-lines/${id}`)).status).toBe(200);
    expect((await admin('DELETE', 'ready-lines/general-1')).status).toBe(404);
    now = await lines(wade);
    expect(now).toEqual(READY_LINES);
    const all = (await admin<ReadyLinesAdmin>('GET', 'ready-lines')).body;
    expect(all.lines.every((l) => l.on && l.builtIn && !l.changed)).toBe(true);
  });
});

describe('a greeting with a request', () => {
  it('a member of a panel sends an unchanged line; it is read before and stands in the chat after', async () => {
    const r = await ask(mia, max, friendly.hi);
    expect(r.body.message).toBe(friendly.hi);
    expect(await incoming(max)).toEqual([friendly.hi]);
    expect((await dm(mia, max)).status).toBe(403);
    expect((await accept(max, r.body.requestId)).status).toBe(200);
    // Accepting twice sends nothing twice.
    await accept(max, r.body.requestId);
    expect(await chatOf(max, mia)).toEqual([[mia.user.userId, friendly.hi]]);
  });

  it('own words of a member, and work talk, never go along', async () => {
    for (const words of [`${friendly.en} Call me`, business.en]) {
      const r = await ask(mia, wade, words);
      expect(r.status).toBeLessThan(300);
      expect(r.body.message).toBe('');
      expect(await incoming(wade)).toEqual(['']);
      await as(mia, 'DELETE', `/v1/network/requests/${r.body.requestId}`);
    }
  });

  it('own words to a member wait for the yes, and the sender can’t tell', async () => {
    const words = 'We met at the fair, I sold you the blue lamp';
    const [to, other] = [await ask(wade, mona, words), await ask(wade, wendy, words)];
    expect(to.body.message).toBe(words);
    expect(other.body.message).toBe(words);
    expect(await incoming(mona)).toEqual(['']);
    expect(await incoming(wendy)).toEqual([words]);
    const mine = await as<{ outgoing: ConnectionRequest[] }>(wade, 'GET', '/v1/network/requests');
    expect(mine.body.outgoing.map((x) => x.message)).toEqual([words, words]);
    expect(JSON.stringify([to.body, other.body, mine.body])).not.toMatch(/held/);
    for (const [who, r] of [
      [mona, to],
      [wendy, other],
    ] as const) {
      // prettier-ignore
      expect((await accept(who, r.body.requestId)).status).toBe(200);
      expect(await chatOf(wade, who)).toEqual([[wade.user.userId, words]]);
    }
  });

  it('a request without words leaves the chat empty; asking back brings both greetings', async () => {
    const plain = await ask(max, mona);
    await accept(mona, plain.body.requestId);
    expect(await chatOf(max, mona)).toEqual([]);
    await ask(mia, mona, friendly.en);
    const back = await ask(mona, mia, friendly.hi);
    expect(back.status, JSON.stringify(back.body)).toBeLessThan(300);
    expect(await chatOf(mia, mona)).toEqual([
      [mia.user.userId, friendly.en],
      [mona.user.userId, friendly.hi],
    ]);
  });

  it('the same ready line may go to many people, the same own words may not', async () => {
    const people = await Promise.all(
      Array.from({ length: 7 }, (_, i) => i).map(async (i) => {
        await provision(person(`p${i}`, `Person ${i}`));
        return open(`p${i}`);
      }),
    );
    for (const p of people.slice(0, 6)) {
      const r = await ask(wendy, p, friendly.en);
      expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    }
    const own = 'Hello, buy my wonderful lamps today';
    const codes: number[] = [];
    for (const p of people.slice(0, 6)) codes.push((await ask(max, p, friendly.en)).status);
    expect(codes.every((c) => c < 300)).toBe(true);
    const third = await registerTenant(h, 'Umbrella');
    const zed = await link(await inviteAndLogin(h, third.session, third.slug, 'Zed Work'));
    const own6: number[] = [];
    for (const p of people.slice(0, 6)) own6.push((await ask(zed, p, own)).status);
    expect(own6.map((c) => c < 300)).toEqual([true, true, true, true, true, false]);
  });
});
