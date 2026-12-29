import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SAM_TERMS_VERSION } from '@sampledge/contracts';
import type {
  AdminSupportPage,
  AdminSupportThread,
  PanelLaunchTicket,
  PanelNews,
  PanelPersonInput,
  Session,
  SupportChat,
  SupportFile,
  SupportMessage,
  SupportThread,
} from '@sampledge/contracts';
import { api, device, startHarness, type Harness } from './harness.js';

/**
 * The chat every panel member has with their panel's team (docs/panel-network.md → Support chat):
 * asked in SampConnect, answered in MADP, under the team's name.
 */
const AGREED = { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' };
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const DAY = 86_400_000;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
let h: Harness;
const keys: Record<string, string> = {};
let ana: Session, ben: Session, tia: Session;

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T = { error?: { message: string } }>(
  s: Session,
  method: string,
  path: string,
  body?: unknown,
) => api<T>(h, method, path, { token: s.accessToken, body });
const person = (id: string, over: Partial<PanelPersonInput> = {}): PanelPersonInput => ({
  personId: `demo-${id}`,
  displayName: `Demo ${id}`,
  audience: 'adult',
  accounts: [{ panel: 't2o', externalUserId: `demo-t2o-${id}` }],
  noticeAt: new Date(Date.now() - 20 * DAY).toISOString(),
  ...over,
});
const open = async (panel: string, externalUserId: string): Promise<Session> => {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: keys[panel],
    body: { externalUserId, terms: AGREED },
  });
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device('Browser') },
  });
  expect(s.status, JSON.stringify(s.body)).toBe(200);
  return s.body;
};
const write = (s: Session, panel: string, text: string, fileId?: string, clientId = randomUUID()) =>
  as<SupportMessage>(s, 'POST', `/v1/connect/support/${panel}`, { clientId, text, fileId });
const read = (s: Session, panel: string) =>
  as<SupportThread>(s, 'GET', `/v1/connect/support/${panel}`);
const add = async (s: Session, name: string, bytes: Buffer) => {
  const r = await fetch(`${h.url}/v1/connect/support/t2o/files?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: new Uint8Array(bytes),
  });
  return { status: r.status, body: (await r.json()) as SupportFile };
};
const news = async (panel: string, externalUserId: string) =>
  (
    await api<PanelNews>(h, 'POST', '/v1/panel-network/news', {
      token: keys[panel],
      body: { externalUserId, terms: AGREED },
    })
  ).body.items;

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  expect((await admin('PATCH', 'settings', { enabled: true })).status).toBe(200);
  for (const [id, listing] of [
    ['t2o', 'notice'],
    ['mfr', 'notice'],
    ['mho', 'join'],
  ] as const) {
    const p = await admin('PUT', `panels/${id}`, {
      name: id.toUpperCase(),
      origins: [`https://${id}.example.invalid`],
      enabled: true,
      listing,
    });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    keys[id] = (await admin<{ key: string }>('POST', `panels/${id}/key`)).body.key;
  }
  const r = await admin('POST', 'people', {
    people: [
      person('ana', {
        accounts: [
          { panel: 't2o', externalUserId: 'demo-t2o-ana' },
          { panel: 'mho', externalUserId: 'demo-mho-ana' },
        ],
      }),
      person('ben'),
      person('tia'),
    ],
  });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  ana = await open('t2o', 'demo-t2o-ana');
  ben = await open('t2o', 'demo-t2o-ben');
  tia = await open('t2o', 'demo-t2o-tia');
}, 60_000);
afterAll(() => h?.close());

describe('the member', () => {
  it('has a chat with the team of each of their panels, before writing and without a connection', async () => {
    const chats = (await as<SupportChat[]>(ana, 'GET', '/v1/connect/support')).body;
    expect(chats.map((c) => c.name)).toEqual(['MHO Support Team', 'T2O Support Team']);
    const mine = (await as<SupportChat[]>(ben, 'GET', '/v1/connect/support')).body;
    expect(mine.map((c) => c.panel)).toEqual(['t2o']);
    expect((await read(ben, 'mho')).status).toBe(404);
    expect((await write(ben, 'mho', 'Hello')).status).toBe(404);
  });

  it('needs no connection', async () => {
    expect((await write(tia, 't2o', 'How do games count?')).status).toBe(200);
    expect((await read(tia, 't2o')).body.messages).toHaveLength(1);
  });

  it('asks, gets an answer from the team and never sees who wrote it', async () => {
    const id = randomUUID();
    expect((await write(ana, 't2o', 'Where are my points?', undefined, id)).status).toBe(200);
    // Pressed twice: once in the chat.
    expect((await write(ana, 't2o', 'Where are my points?', undefined, id)).status).toBe(200);
    expect((await write(ana, 't2o', '   ')).status).toBe(400);

    const list = await admin<AdminSupportPage>('GET', 'support?panels=t2o');
    const c = list.body.items.find((x) => x.externalUserId === 'demo-t2o-ana')!;
    expect(c).toMatchObject({ waiting: true, unread: 1, displayName: 'Demo ana' });
    const path = `support/${encodeURIComponent(c.chatId)}`;
    expect((await admin<AdminSupportThread>('GET', path)).body.messages).toHaveLength(1);
    const answer = await admin('POST', `${path}/messages`, {
      clientId: randomUUID(),
      text: 'They arrive today.',
    });
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);

    expect(await news('t2o', 'demo-t2o-ana')).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'support', count: 1 })]),
    );
    // The bell of the other panel says nothing about it.
    expect((await news('mho', 'demo-mho-ana')).some((n) => n.kind === 'support')).toBe(false);

    const thread = await read(ana, 't2o');
    expect(thread.body.messages.map((m) => [m.from, m.text])).toEqual([
      ['member', 'Where are my points?'],
      ['team', 'They arrive today.'],
    ]);
    expect(thread.body.seenAt).not.toBeNull();
    expect(JSON.stringify(thread.body)).not.toContain('"by"');
    expect((await news('t2o', 'demo-t2o-ana')).some((n) => n.kind === 'support')).toBe(false);
    expect((await read(ben, 't2o')).body.messages).toHaveLength(0);
  });

  it('can add one small file of a safe kind, that only they and the team can open', async () => {
    const f = await add(ben, 'my screen.png', PNG);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await write(ana, 't2o', '', f.body.fileId)).status).toBe(404);
    expect((await write(ben, 't2o', '', f.body.fileId)).status).toBe(200);
    const get = (s: Session) =>
      fetch(`${h.url}/v1/connect/support/t2o/files/${f.body.fileId}`, {
        headers: { authorization: `Bearer ${s.accessToken}` },
      });
    const mine = await get(ben);
    expect(mine.status).toBe(200);
    expect(Buffer.from(await mine.arrayBuffer()).equals(PNG)).toBe(true);
    expect((await get(ana)).status).toBe(404);
    const team = await fetch(
      `${h.url}/v1/panel-network/admin/support/${encodeURIComponent('t2o:demo-t2o-ben')}/files/${f.body.fileId}`,
      { headers: { authorization: `Bearer ${MADP}` } },
    );
    expect(team.status).toBe(200);
    expect(team.headers.get('content-type')).toBe('image/png');
  });

  it('cannot add more than 1 MB, a program, or a file that is not what it says', async () => {
    expect((await add(ben, 'big.png', Buffer.concat([PNG, Buffer.alloc(1_048_576)]))).status).toBe(
      413,
    );
    expect((await add(ben, 'run.exe', Buffer.from('MZ'))).status).toBe(422);
    expect((await add(ben, 'page.png', Buffer.from('<html></html>'))).status).toBe(422);
  });
});

describe('the team', () => {
  it('closes a chat; the next message of the member opens it again', async () => {
    const path = `support/${encodeURIComponent('t2o:demo-t2o-tia')}`;
    expect((await admin('PATCH', path, { state: 'closed' })).status).toBe(200);
    expect((await read(tia, 't2o')).body.state).toBe('closed');
    const closed = await admin<AdminSupportPage>('GET', 'support?state=closed');
    expect(closed.body.items.map((x) => x.externalUserId)).toEqual(['demo-t2o-tia']);
    await write(tia, 't2o', 'One more thing');
    expect((await admin<AdminSupportPage>('GET', 'support?q=tia')).body.items).toHaveLength(1);
    expect((await read(tia, 't2o')).body.state).toBe('open');
  });

  it('no longer sees the chat of somebody who is a teen, and the teen can not open it', async () => {
    const teen = { audience: 'teen' as const, guardianConsentAt: new Date().toISOString() };
    await admin('POST', 'people', { people: [person('tia', teen)] });
    expect((await admin<AdminSupportPage>('GET', 'support?q=tia')).body.items).toEqual([]);
    const all = await admin<AdminSupportPage>('GET', 'support?state=all');
    expect(all.body.items.map((x) => x.externalUserId)).not.toContain('demo-t2o-tia');
    const path = `support/${encodeURIComponent('t2o:demo-t2o-tia')}`;
    expect((await admin('GET', path)).status).toBe(404);
    expect((await read(tia, 't2o')).status).toBeGreaterThanOrEqual(401);
  });

  it('is reached with the MADP key only, and sees only the panels asked for', async () => {
    const r = await api(h, 'GET', '/v1/panel-network/admin/support', { token: ana.accessToken });
    expect(r.status).toBeGreaterThanOrEqual(401);
    const none = await admin<AdminSupportPage>('GET', 'support?state=all&panels=mfr');
    expect(none.body).toMatchObject({ total: 0, items: [] });
  });
});
