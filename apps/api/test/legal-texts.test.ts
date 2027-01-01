import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  DEFAULT_LEGAL_TEXTS,
  type LegalAdmin,
  type LegalLive,
  type LegalTexts,
  type Session,
} from '@sampledge/contracts';
import { MongoClient } from 'mongodb';
import { api, device, startHarness, type Harness } from './harness.js';

/** Terms, Network offers, privacy and consent words, written in MADP (docs/legal-texts.md). */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
let h: Harness;
const admin = <T = LegalAdmin & { error?: { message: string } }>(
  method: string,
  path = '',
  body?: unknown,
) => api<T>(h, method, `/v1/panel-network/admin/legal${path}`, { token: MADP, body });
const live = async () => (await api<LegalLive>(h, 'GET', '/v1/legal')).body;
const wording = (title: string): LegalTexts => {
  const t = structuredClone(DEFAULT_LEGAL_TEXTS);
  t.en.terms.title = title;
  return t;
};

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
}, 90_000);
afterAll(() => h?.close());

it('everybody reads the text that came with SampConnect first', async () => {
  expect(await live()).toEqual({ version: 1, publishedAt: null, texts: DEFAULT_LEGAL_TEXTS });
});

it('only MADP writes it', async () => {
  const r = await api(h, 'PUT', '/v1/panel-network/admin/legal/draft', {
    token: 'somebody-else-with-a-long-enough-key-000',
    body: { rev: 0, texts: wording('Mine') },
  });
  expect(r.status).toBeGreaterThanOrEqual(401);
  expect(r.status).toBeLessThan(404);
});

it('a draft changes nothing until it is published, and an older one is refused', async () => {
  const saved = await admin('PUT', '/draft', { rev: 0, texts: wording('House rules') });
  expect(saved.body.draft?.rev).toBe(1);
  expect((await live()).version).toBe(1);
  expect((await admin('PUT', '/draft', { rev: 0, texts: wording('Other') })).status).toBe(409);
  expect((await admin('POST', '/publish', { rev: 9, note: 'too old' })).status).toBe(409);

  const broken = wording('House rules');
  broken.en.consent.signup = 'I agree.';
  expect((await admin('PUT', '/draft', { rev: 1, texts: broken })).status).toBe(400);

  const out = await admin('POST', '/publish', { rev: 1, note: 'New title' });
  expect(out.body.draft).toBeNull();
  expect(out.body.versions.map((v) => v.version)).toEqual([2, 1]);
  const now = await live();
  expect([now.version, now.texts.en.terms.title]).toEqual([2, 'House rules']);
});

it('the same text is not published twice, and old versions stay readable', async () => {
  await admin('PUT', '/draft', { rev: 0, texts: wording('House rules') });
  expect((await admin('POST', '/publish', { rev: 1, note: 'Nothing new' })).status).toBe(400);
  expect((await admin('DELETE', '/draft')).body.draft).toBeNull();
  expect((await admin<LegalLive>('GET', '/versions/1')).body.texts).toEqual(DEFAULT_LEGAL_TEXTS);
  expect((await admin('GET', '/versions/7')).status).toBe(404);
});

it('keeps which version somebody agreed to when they signed up', async () => {
  const r = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: {
      displayName: 'Demo Person',
      email: 'legal@example.test',
      password: 'correct horse battery',
      legalVersion: 2,
      device: device(),
    },
  });
  expect(r.status).toBeLessThan(300);
  const mongo = await MongoClient.connect(h.mongoUrl);
  try {
    const user = await mongo
      .db(h.dbName)
      .collection('users')
      .findOne({ email: 'legal@example.test' });
    expect(user?.legal).toMatchObject({ version: 2, at: expect.any(Date) });
  } finally {
    await mongo.close();
  }
});
