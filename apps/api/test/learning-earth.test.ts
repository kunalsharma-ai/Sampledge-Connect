import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EARTH_FEEDS, earthDays, type EarthNow, type Session } from '@sampledge/contracts';
import { LearnEarthService } from '../src/learning/earth.service.js';
import { api, registerTenant, startHarness, type Harness } from './harness.js';

/** Earth Explorer's reports and pictures (docs/learning-hub.md → Earth Explorer). The services are made up here. */
let h: Harness;
let mia: Session;
let earth: LearnEarthService;
let asked: string[] = [];
let answer: (url: string) => Buffer;
const png = (n = 90_000) =>
  Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(n)]);
const quakes = (mag = 5.1) =>
  Buffer.from(JSON.stringify({ features: [{ id: 'x1', properties: { mag, place: 'Made-up place', time: Date.now() - 60_000, url: 'https://earthquake.usgs.gov/earthquakes/eventpage/x1', type: 'earthquake' }, geometry: { coordinates: [10, 20, 7] } }] })); // prettier-ignore
const events = () =>
  Buffer.from(JSON.stringify({ events: [{ id: 'E1', title: 'Made-up storm', closed: null, categories: [{ id: 'severeStorms' }], sources: [], geometry: [{ type: 'Point', date: new Date().toISOString(), coordinates: [130, 15] }] }] })); // prettier-ignore
const now = async () => {
  const r = await api<EarthNow>(h, 'GET', '/v1/learning/earth', { token: mia.accessToken });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
const picture = (layer: string, w = '2048') => fetch(`${h.url}/v1/learning/earth/pictures/${layer}?w=${w}`); // prettier-ignore

beforeAll(async () => {
  h = await startHarness();
  mia = (await registerTenant(h)).session;
  earth = h.app.get(LearnEarthService);
}, 120_000);
afterAll(async () => h?.close());
beforeEach(() => {
  vi.useRealTimers();
  asked = [];
  answer = (url) => (url === EARTH_FEEDS.usgs.url ? quakes() : url === EARTH_FEEDS.eonet.url ? events() : png()); // prettier-ignore
  earth.onApplicationShutdown();
  (earth as unknown as { failed: Map<string, number> }).failed.clear();
  earth.fetch = async (url) => {
    asked.push(url);
    return answer(url);
  };
});

describe('reports', () => {
  it('needs a sign-in', async () => {
    expect((await api(h, 'GET', '/v1/learning/earth')).status).toBe(401);
    expect(asked).toEqual([]);
  });
  it('asks each service once for everybody and says when it answered', async () => {
    const [a] = await Promise.all([now(), now(), now()]);
    expect(a!.events.map((e) => e.name)).toEqual(['Made-up place', 'Made-up storm']);
    expect(a!.feeds.usgs).toMatchObject({ ok: true, at: expect.any(String) });
    expect(asked).toHaveLength(2);
  });
  it('shows one service when the other is down, and does not hammer it', async () => {
    answer = (url) => {
      if (url === EARTH_FEEDS.usgs.url) return Buffer.from('<html>busy</html>');
      return events();
    };
    const a = await now();
    expect(a.feeds.usgs).toEqual({ ok: false, at: null });
    expect(a.events.map((e) => e.kind)).toEqual(['storm']);
    await now();
    expect(asked.filter((u) => u === EARTH_FEEDS.usgs.url)).toHaveLength(1);
  });
});

describe('pictures', () => {
  it('gives the newest whole day, with its date, and keeps it', async () => {
    const r = await picture('rain');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(r.headers.get('x-picture-day')).toBe(earthDays(Date.now())[0]);
    await picture('rain');
    expect(asked).toHaveLength(1);
  });
  it('goes a day back when a day is empty or an error in disguise', async () => {
    const days = earthDays(Date.now());
    answer = (url) => (url.includes(days[0]!) ? png(100) : url.includes(days[1]!) ? Buffer.from('<ServiceException/>') : png()); // prettier-ignore
    expect((await picture('sea')).headers.get('x-picture-day')).toBe(days[2]);
  });
  it('knows an empty day at the large size too, where nothing weighs more', async () => {
    const days = earthDays(Date.now());
    answer = (url) => png(url.includes(days[0]!) ? 49_000 : 90_000);
    expect((await picture('rain', '4096')).headers.get('x-picture-day')).toBe(days[1]);
  });
  it('asks for nothing but its own layers and sizes', async () => {
    for (const [l, w] of [
      ['constructor'],
      ['nope'],
      ['rain', '99999'],
      ['rain', '2048&w=1'],
    ] as const)
      expect((await picture(l, w)).status, l).toBe(404);
    expect(asked).toEqual([]);
  });
  it('says so when the service is down', async () => {
    answer = () => {
      throw new Error('down');
    };
    expect((await picture('snow')).status).toBe(404);
    expect((await picture('snow')).status).toBe(404);
    expect(asked).toHaveLength(1);
  });
});
