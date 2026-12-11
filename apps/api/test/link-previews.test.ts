import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LinkPreview, Session } from '@sampledge/contracts';
import { api, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;

beforeAll(async () => {
  h = await startHarness();
  owner = (await registerTenant(h)).session;
});
afterAll(async () => h?.close());

describe('link previews', () => {
  it('needs a signed-in person', async () => {
    const r = await api(h, 'GET', '/v1/link-preview?url=https%3A%2F%2Fexample.com');
    expect(r.status).toBe(401);
  });
  it('rejects things that are not http(s) links', async () => {
    const r = await api(h, 'GET', '/v1/link-preview?url=javascript%3Aalert(1)', {
      token: owner.accessToken,
    });
    expect(r.status).toBe(400);
  });
  it('never fetches private addresses (SSRF): no preview, cached as none', async () => {
    for (const u of ['http://127.0.0.1:4000/', 'http://localhost/', 'http://169.254.169.254/']) {
      const r = await api<{ preview: LinkPreview | null }>(
        h,
        'GET',
        `/v1/link-preview?url=${encodeURIComponent(u)}`,
        { token: owner.accessToken },
      );
      expect(r.status, u).toBe(200);
      expect(r.body.preview, u).toBeNull();
    }
  });
  it('serves only stored pictures', async () => {
    const r = await api(h, 'GET', `/v1/link-preview/images/${'a'.repeat(48)}`);
    expect(r.status).toBe(404);
    const bad = await api(h, 'GET', '/v1/link-preview/images/..%2F..%2Fetc');
    expect(bad.status).toBe(404);
  });
});
