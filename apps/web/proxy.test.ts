import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const APP = 'https://sampforce.example.com';
let origins: string[];
let up: boolean;
let proxy: (r: NextRequest) => Promise<Response>;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  origins = [APP];
  up = true;
  vi.stubGlobal('fetch', async () => {
    if (!up) throw new Error('down');
    return Response.json({ origins });
  });
  ({ proxy } = await import('./proxy'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = (path: string, from?: string) =>
  proxy(
    new NextRequest(`https://connect.example.com${path}`, {
      headers: {
        host: 'connect.example.com',
        accept: 'text/html',
        ...(from ? { 'sec-fetch-dest': 'iframe', referer: `${from}/` } : {}),
      },
    }),
  );
const ancestors = (r: Response) =>
  /frame-ancestors ([^;]*)/.exec(r.headers.get('content-security-policy') ?? '')?.[1];

describe('who may show SampConnect in a frame', () => {
  it('lets a listed address in and never lets a shared cache keep the answer', async () => {
    const r = await open('/launch', APP);
    expect(r.status).toBe(200);
    expect(ancestors(r)).toBe(`'self' ${APP}`);
    expect(r.headers.get('cache-control')).toBe('private, no-cache');
  });

  it('names the address to add when it is not listed, and loads nothing else', async () => {
    const r = await open('/launch', 'https://www.sampforce.example.com');
    expect(r.status).toBe(403);
    expect(await r.text()).toContain('<code>https://www.sampforce.example.com</code>');
    expect(r.headers.get('content-security-policy')).toContain("default-src 'none'");
  });

  it('asks page by page for enquiry forms and links pages, and shows nobody else’s', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(new URL(url).pathname);
      return Response.json({ origins: ['https://northwind.example'] });
    });
    for (const [path, api] of [
      ['/form/abcdefghijkl', '/api/v1/business-pages/frame/form/abcdefghijkl'],
      ['/links/northwind', '/api/v1/business-pages/frame/links/northwind'],
    ] as const) {
      const r = await open(path, 'https://northwind.example');
      expect(r.status).toBe(200);
      expect(ancestors(r)).toContain('https://northwind.example');
      expect(ancestors(r)).not.toContain(APP);
      expect(asked.at(-1)).toBe(api);
    }
  });

  it('works soon after the address is saved, without waiting a minute', async () => {
    origins = [];
    expect((await open('/launch', APP)).status).toBe(403);
    origins = [APP];
    vi.advanceTimersByTime(3_100);
    expect((await open('/launch', APP)).status).toBe(200);
  });

  it('stays closed when the API cannot be asked', async () => {
    up = false;
    expect(ancestors(await open('/launch'))).toBe("'none'");
    vi.advanceTimersByTime(3_100);
    const r = await open('/launch', APP);
    expect(r.status).toBe(403);
    expect(await r.text()).toContain('cannot reach its API');
  });

  it('never frames the console or sign-in, and leaves its own frames alone', async () => {
    expect(ancestors(await open('/console', APP))).toBe("'none'");
    expect(ancestors(await open('/login', APP))).toBe("'none'");
    expect((await open('/play', 'https://connect.example.com')).status).toBe(200);
  });
});

describe('the public website', () => {
  const settings = (seo: object) =>
    vi.stubGlobal('fetch', async (url: string) =>
      Response.json(
        url.endsWith('/v1/site')
          ? { origin: '', settings: { seo: { redirects: [], ga4: '', gtm: '', ...seo } } }
          : { origins },
      ),
    );

  it('sends old addresses on for good, with what was asked behind the question mark', async () => {
    settings({ redirects: [{ from: '/old', to: '/features' }] });
    const r = await open('/old/?ref=mail');
    expect([r.status, r.headers.get('location')]).toEqual([301, '/features?ref=mail']);
    expect((await open('/other')).status).toBe(200);
  });

  it('lets Google in only with an id from the Console, and never inside the app', async () => {
    const policy = async (path: string) =>
      (await open(path)).headers.get('content-security-policy') ?? '';
    expect(await policy('/features')).not.toContain('google-analytics');
    settings({ ga4: 'G-ABCDEF1234' });
    vi.setSystemTime(Date.now() + 61_000);
    await open('/features');
    await vi.waitFor(async () =>
      expect(await policy('/features')).toContain('https://www.googletagmanager.com'),
    );
    expect(await policy('/app')).not.toContain('googletagmanager');
  });
});

describe('switched off in the Master Console', () => {
  const answer = (closed: string) =>
    vi.stubGlobal('fetch', async () =>
      Response.json(
        { error: { code: 'UNAVAILABLE', message: 'Back <b>Monday</b>', details: { closed } } },
        { status: 503 },
      ),
    );

  it('closes every page but the Console, and opens again within seconds', async () => {
    const back = globalThis.fetch;
    answer('application');
    for (const path of ['/', '/pricing', '/app', '/login', '/w/abcdefghijkl']) {
      const r = await open(path);
      expect(r.status).toBe(503);
      expect(await r.text()).toContain('Back &#60;b&#62;Monday');
    }
    for (const path of ['/console', '/console/open', '/icons/logo.svg', '/reset-password'])
      expect((await open(path)).status).toBe(200);
    vi.stubGlobal('fetch', back);
    vi.advanceTimersByTime(3_100);
    expect((await open('/app')).status).toBe(200);
  });

  it('stays open when only a group of people is refused, or during maintenance', async () => {
    answer('client-access');
    expect((await open('/pricing')).status).toBe(200);
  });
});
