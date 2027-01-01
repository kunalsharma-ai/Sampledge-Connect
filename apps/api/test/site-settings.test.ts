import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  DEFAULT_SITE_SETTINGS,
  EMPTY_PAGE_SEO,
  type Session,
  type SiteAdmin,
  type SiteLive,
  type SiteSettings,
  type WebchatHome,
} from '@sampledge/contracts';
import {
  api,
  enableBusiness,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Console → Website: contact, support chat, product addresses and search (docs/public-site.md). */
let h: Harness;
let boss: Session;
let helper: Session; // support role: reads, never changes the website
let owner: Session;
const as = <T = SiteAdmin & { error?: { message: string } }>(
  s: Session,
  method: string,
  path: string,
  body?: unknown,
) => api<T>(h, method, path, { token: s.accessToken, body });
const live = async () => (await api<SiteLive>(h, 'GET', '/v1/site')).body;
const change = (edit: (s: SiteSettings) => void) => {
  const s = structuredClone(DEFAULT_SITE_SETTINGS);
  edit(s);
  return s;
};
const save = (rev: number, settings: SiteSettings) =>
  as(boss, 'PUT', '/v1/platform/site', { rev, settings });

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://sc.example.test' });
  const hq = await registerTenant(h, 'Console Team');
  boss = hq.session;
  helper = await inviteAndLogin(h, boss, hq.slug, 'Hana Helper');
  await grantPlatformRole(h, boss, 'owner');
  await grantPlatformRole(h, helper, 'support');
  owner = (await registerTenant(h, 'Help Desk')).session;
  await enableBusiness(h, owner.tenant.tenantId);
}, 120_000);
afterAll(() => h?.close());

it('starts empty, so the website promises nothing nobody set', async () => {
  expect(await live()).toEqual({
    settings: DEFAULT_SITE_SETTINGS,
    origin: 'https://sc.example.test',
  });
});

it('only Console Admins with the right to change integrations see or save it', async () => {
  for (const s of [owner, helper]) {
    expect((await as(s, 'GET', '/v1/platform/site')).status).toBe(403);
    const r = await as(s, 'PUT', '/v1/platform/site', { rev: 0, settings: DEFAULT_SITE_SETTINGS });
    expect(r.status).toBe(403);
  }
  expect((await api(h, 'GET', '/v1/platform/site')).status).toBe(401);
});

it('goes live when saved, and never overwrites somebody else', async () => {
  const one = await save(
    0,
    change((s) => {
      s.contact.email = 'hello@example.com';
      s.products = { SampMail: 'https://mail.example.com' };
      s.seo.pages['/features'] = { ...EMPTY_PAGE_SEO, title: 'All features' };
      s.seo.redirects = [{ from: '/old-page', to: '/features' }];
    }),
  );
  expect(one.status, JSON.stringify(one.body)).toBe(200);
  expect([one.body.rev, one.body.savedBy]).toEqual([1, boss.user.displayName]);
  const now = (await live()).settings;
  expect(now.contact.email).toBe('hello@example.com');
  expect(now.seo.pages['/features']?.title).toBe('All features');
  expect((await save(0, DEFAULT_SITE_SETTINGS)).status).toBe(409);
  const log = await as<{ items: { action: string; changes: { label: string }[] }[] }>(
    boss,
    'GET',
    '/v1/platform/audit',
  );
  const entry = log.body.items.find((i) => i.action === 'platform.site_settings_changed');
  expect(entry?.changes.map((c) => c.label)).toContain('contact.email');
});

it('refuses what would break the website or mislead a search engine', async () => {
  const bad: [string, (s: SiteSettings) => void][] = [
    ['no https', (s) => (s.products = { SampMail: 'http://mail.example.com' })],
    ['a script as address', (s) => (s.products = { SampMail: 'javascript:alert(1)' })],
    ['a measuring id that is code', (s) => (s.seo.ga4 = "G-1');alert(1)//")],
    ['a redirect over the app', (s) => (s.seo.redirects = [{ from: '/login', to: '/' }])],
    ['a redirect to another host in disguise', (s) => (s.seo.redirects = [{ from: '/a', to: '//evil.example' }])], // prettier-ignore
    ['a chain', (s) => (s.seo.redirects = [{ from: '/a', to: '/b' }, { from: '/b', to: '/features' }])], // prettier-ignore
    ['data that is not JSON', (s) => (s.seo.pages['/'] = { ...EMPTY_PAGE_SEO, jsonLd: '{oops' })],
    ['invented ratings', (s) => (s.seo.pages['/'] = { ...EMPTY_PAGE_SEO, jsonLd: '{"@type":"Product","aggregateRating":{"ratingValue":5}}' })], // prettier-ignore
  ];
  for (const [name, edit] of bad) expect((await save(1, change(edit))).status, name).toBe(400);
  expect((await live()).settings.contact.email).toBe('hello@example.com');
});

it('says whether the chosen chat answers', async () => {
  const none = await save(1, change((s) => (s.support.chatKey = 'nobody-has-this-key'))); // prettier-ignore
  expect(none.body.chat).toEqual({ ok: false, name: null });
  const made = await as<WebchatHome>(owner, 'POST', '/v1/business/webchat', { name: 'Website' });
  const key = made.body.widgets[0]!.key;
  const r = await save(2, change((s) => (s.support.chatKey = key))); // prettier-ignore
  expect(r.body.chat).toEqual({ ok: true, name: 'Help Desk' });
});
