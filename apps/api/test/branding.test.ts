import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BrandingView, PublicBranding, Session, TotpSetup } from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let slug: string;
// 1×1 transparent PNG
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const svg = (body: string) =>
  `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>`).toString('base64')}`;
const put = (s: Session, body: unknown) =>
  api<BrandingView>(h, 'PUT', '/v1/branding', { token: s.accessToken, body });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Northwind Research');
  owner = t.session;
  slug = t.slug;
  ravi = await inviteAndLogin(h, owner, slug, 'Ravi Kumar');
});
afterAll(async () => {
  await h?.close();
});

describe('white-label branding', () => {
  it('starts with the product name and default colors', async () => {
    const r = await api<BrandingView>(h, 'GET', '/v1/branding', { token: owner.accessToken });
    expect(r.body).toMatchObject({
      displayName: 'SampConnect',
      appName: null,
      logo: null,
      organizationName: 'Northwind Research',
      enforceTheme: false,
      canManage: true,
      updatedAt: null,
    });
    expect(
      (await api<BrandingView>(h, 'GET', '/v1/branding', { token: ravi.accessToken })).body
        .canManage,
    ).toBe(false);
  });

  it('only the owner can change it, and inputs are checked', async () => {
    expect((await put(ravi, { appName: 'Hijack' })).status).toBe(403);
    expect((await put(owner, { primary: 'red' })).status).toBe(400);
    expect((await put(owner, { logo: 'https://example.com/logo.png' })).status).toBe(400);
    expect((await put(owner, { logo: svg('<script>alert(1)</script>') })).status).toBe(400);
    expect((await put(owner, { logo: svg('<rect onload="x()"/>') })).status).toBe(400);
    const big = `data:image/png;base64,${Buffer.alloc(300 * 1024, 1).toString('base64')}`;
    expect((await put(owner, { logo: big })).status).toBe(413); // over the 256 KB body limit;
  });

  it('saves the brand and everyone in the organization gets it', async () => {
    const r = await put(owner, {
      appName: 'Northwind Connect',
      logo: PNG,
      primary: '#0F766E',
      secondary: '#F59E0B',
      mode: 'light',
      useBrandTheme: true,
      enforceTheme: true,
      loginMessage: 'Use your Northwind email.',
      supportEmail: 'IT@northwind.example',
      hidePoweredBy: true,
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      displayName: 'Northwind Connect',
      supportEmail: 'it@northwind.example',
      enforceTheme: true,
    });
    const member = await api<BrandingView>(h, 'GET', '/v1/branding', { token: ravi.accessToken });
    expect(member.body).toMatchObject({
      displayName: 'Northwind Connect',
      logo: PNG,
      mode: 'light',
    });
  });

  it('shows only safe fields on the sign-in page', async () => {
    const r = await api<PublicBranding>(h, 'GET', `/v1/branding/public/${slug}`);
    expect(r.body).toEqual({
      organizationName: 'Northwind Research',
      displayName: 'Northwind Connect',
      logo: PNG,
      logoVersion: expect.any(String),
      primary: '#0F766E',
      secondary: '#F59E0B',
      mode: 'light',
      loginMessage: 'Use your Northwind email.',
      hidePoweredBy: true,
    });
    expect((await api(h, 'GET', '/v1/branding/public/no-such-workspace')).status).toBe(404);
  });

  it('names authenticator entries after the brand', async () => {
    const s = await api<TotpSetup>(h, 'POST', '/v1/auth/mfa/totp/setup', {
      token: ravi.accessToken,
    });
    expect(decodeURIComponent(s.body.otpauthUrl)).toContain(
      'otpauth://totp/Northwind Connect (Northwind Research):',
    );
  });

  it('records the change in the audit log', async () => {
    const r = await api<{ action: string; metadata: { changed: string[] } }[]>(
      h,
      'GET',
      '/v1/audit-logs?limit=20',
      { token: owner.accessToken },
    );
    const e = r.body.find((x) => x.action === 'tenant.branding_updated');
    expect(e?.metadata.changed).toEqual(expect.arrayContaining(['appName', 'logo', 'primary']));
  });

  it('serves the logo as a versioned image for emails and other apps', async () => {
    const view = (await api<BrandingView>(h, 'GET', '/v1/branding', { token: ravi.accessToken }))
      .body;
    expect(view.logoVersion).toMatch(/^[\w-]{16}$/);
    const url = `${h.url}/v1/branding/logo/${owner.tenant.tenantId}?v=${view.logoVersion}`;
    const r = await fetch(url);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(r.headers.get('cache-control')).toContain('immutable');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Buffer.from(await r.arrayBuffer())).toEqual(
      Buffer.from(PNG.slice(PNG.indexOf(',') + 1), 'base64'),
    );
    // An old version is never cached for long: the next fetch sees the new logo.
    const stale = await fetch(`${h.url}/v1/branding/logo/${owner.tenant.tenantId}?v=old`);
    expect(stale.headers.get('cache-control')).toBe('public, no-cache');
    expect((await fetch(`${h.url}/v1/branding/logo/nope`)).status).toBe(404);
  });

  it('the owner renames the company and every member sees it live', async () => {
    // Ravi's SampConnect Network identity carries the company's name for search.
    const link = await api<Session>(h, 'POST', '/v1/network/link', {
      token: ravi.accessToken,
      body: { device: device() },
    });
    expect(link.status).toBe(200);
    const sock = await connect(h, ravi.accessToken);
    try {
      const live = nextEvent(sock, 'tenant:updated', (e) => e.area === 'branding');
      const before = (
        await api<BrandingView>(h, 'GET', '/v1/branding', { token: owner.accessToken })
      ).body;
      const {
        organizationName: _o,
        displayName: _d,
        logoVersion: _l,
        updatedAt: _u,
        canManage: _c,
        ...rest
      } = before;
      expect((await put(ravi, { ...rest, organizationName: 'Hijack Ltd' })).status).toBe(403);
      expect((await put(owner, { ...rest, organizationName: 'x' })).status).toBe(400);
      const r = await put(owner, { ...rest, organizationName: '  Northwind Global  ' });
      expect(r.status).toBe(200);
      expect(r.body.organizationName).toBe('Northwind Global');
      // The rest of the brand is unchanged.
      expect(r.body.logoVersion).toBe(before.logoVersion);
      await live;
      const member = await api<BrandingView>(h, 'GET', '/v1/branding', { token: ravi.accessToken });
      expect(member.body.organizationName).toBe('Northwind Global');
      const pub = await api<PublicBranding>(h, 'GET', `/v1/branding/public/${slug}`);
      expect(pub.body.organizationName).toBe('Northwind Global');
      // A fresh session (token refresh, sign-in elsewhere) carries the new name too.
      const refreshed = await api<Session>(h, 'POST', '/v1/auth/refresh', {
        body: { refreshToken: ravi.refreshToken },
      });
      expect(refreshed.body.tenant.name).toBe('Northwind Global');
      // …and so does his Network identity (people outside the company see the new name).
      await expect
        .poll(
          async () =>
            (
              await api<{ organizationName: string | null }>(h, 'GET', '/v1/network/me', {
                token: link.body.accessToken,
              })
            ).body.organizationName,
        )
        .toBe('Northwind Global');
    } finally {
      sock.disconnect();
    }
  });

  it('a new logo gets a new version so no cache keeps the old one', async () => {
    const before = (await api<BrandingView>(h, 'GET', '/v1/branding', { token: owner.accessToken }))
      .body;
    const {
      organizationName: _o,
      displayName: _d,
      logoVersion: _l,
      updatedAt: _u,
      canManage: _c,
      ...rest
    } = before;
    const r = await put(owner, { ...rest, logo: svg('<rect width="4" height="4"/>') });
    expect(r.body.logoVersion).not.toBe(before.logoVersion);
    const img = await fetch(
      `${h.url}/v1/branding/logo/${owner.tenant.tenantId}?v=${r.body.logoVersion}`,
    );
    expect(img.headers.get('content-type')).toBe('image/svg+xml');
    expect(img.headers.get('content-security-policy')).toContain("default-src 'none'");
    const cleared = await put(owner, { ...rest, logo: null });
    expect(cleared.body.logoVersion).toBeNull();
    expect((await fetch(`${h.url}/v1/branding/logo/${owner.tenant.tenantId}`)).status).toBe(404);
  });
});
