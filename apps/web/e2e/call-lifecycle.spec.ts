/**
 * A one-to-one call from dial to hang-up, seen from both sides (docs/calls.md → Call lifecycle):
 * accept, decline, cancel, a double click, a reload while ringing and in the call, and a dial
 * the network holds up. Needs a media server (LiveKit) configured for the API; skipped otherwise.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'call lifecycle 2026';
const device = () => ({ deviceId: randomUUID(), name: 'e2e', platform: 'web' });

async function api<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  expect(res.ok, `${method} ${path}: ${res.status} ${text}`).toBe(true);
  return activateInvited(API, path, body, (text ? JSON.parse(text) : null) as T);
}

interface Session {
  accessToken: string;
  user: { userId: string };
}

let slug = '';
let callsOn = false;
let chat = '';
const emails = { owner: '', member: '' };

test.beforeAll(async () => {
  const id = Date.now().toString(36);
  slug = `life-${id}`;
  emails.owner = `ola@${slug}.test`;
  emails.member = `max@${slug}.test`;
  const o = await api<Session>('POST', '/v1/auth/register', {
    organizationName: slug,
    tenantSlug: slug,
    ownerName: 'Ola Berg',
    ownerEmail: emails.owner,
    password: PASSWORD,
    device: device(),
  });
  const m = await api<{ userId?: string; user?: { userId: string } }>(
    'POST',
    '/v1/users',
    { email: emails.member, displayName: 'Max Lund', role: 'member', password: PASSWORD },
    o.accessToken,
  );
  chat = (
    await api<{ conversationId: string }>(
      'POST',
      '/v1/conversations',
      { kind: 'dm', memberIds: [m.userId ?? m.user!.userId] },
      o.accessToken,
    )
  ).conversationId;
  callsOn = (await api<{ enabled: boolean }>('GET', '/v1/calls/config', undefined, o.accessToken))
    .enabled;
});

async function signIn(browser: Browser, email: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1330, height: 870 } });
  await ctx.grantPermissions(['microphone', 'camera']);
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.fill('#workspace', slug);
  await page.fill('#email', email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await page.goto(`/app?c=${chat}`);
  await expect(dialButton(page, 'voice')).toBeVisible({ timeout: 20_000 });
  return page;
}
const dialButton = (p: Page, kind: 'voice' | 'video') =>
  p.getByRole('button', { name: `Start a ${kind} call` }).first();
const stage = (p: Page) =>
  p.locator('[data-testid="voice-call-stage"], [data-testid="call-stage"]');
const ring = (p: Page) => p.getByTestId('incoming-call');
const hangUp = (p: Page) => p.locator('[data-shortcut="call.leave"]').first();

test.describe('one-to-one calls', () => {
  let ola: Page;
  let max: Page;
  test.beforeAll(async ({ browser }, info) => {
    if (!callsOn || info.project.name !== 'desktop') return;
    [ola, max] = await Promise.all([signIn(browser, emails.owner), signIn(browser, emails.member)]);
  });
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'desktop', 'Two people in one run; the wide layout is enough');
    test.skip(!callsOn, 'No media server configured for this API');
  });
  test.afterAll(async () => {
    await ola?.context().close();
    await max?.context().close();
  });
  const idle = async () => {
    for (const p of [ola, max]) {
      await expect(stage(p)).toHaveCount(0, { timeout: 10_000 });
      await expect(ring(p)).toHaveCount(0);
      await p.goto(`/app?c=${chat}`);
      await expect(dialButton(p, 'voice')).toBeVisible({ timeout: 20_000 });
    }
  };

  for (const kind of ['voice', 'video'] as const) {
    test(`${kind}: accept connects both, a reload keeps the call, one hang-up ends it for both`, async () => {
      await dialButton(ola, kind).click();
      await expect(ring(max)).toContainText('Ola Berg', { timeout: 10_000 });
      await expect(ring(max)).toContainText(new RegExp(`incoming ${kind} call`, 'i'));
      // A reload while it rings: it rings again.
      await max.reload();
      await expect(ring(max)).toBeVisible({ timeout: 15_000 });
      await max.locator('[data-shortcut="call.accept"]').first().click();
      await expect(stage(max)).toBeVisible({ timeout: 15_000 });
      await expect(ola.getByTestId('call-status').first()).toHaveText(/^\d+s$/, {
        timeout: 15_000,
      });

      await max.reload();
      await expect(stage(max)).toBeVisible({ timeout: 20_000 });
      await expect(stage(ola)).toBeVisible();

      // A real click where the button is: nothing may lie over it.
      await hangUp(ola).click({ timeout: 5000 });
      await idle();
    });

    test(`${kind}: declining tells the caller; cancelling stops the ring`, async () => {
      await dialButton(ola, kind).click();
      await expect(ring(max)).toBeVisible({ timeout: 10_000 });
      await max.locator('[data-shortcut="call.decline"]').first().click();
      await expect(ola.getByTestId('call-outcome')).toContainText('Call declined');
      await idle();

      await dialButton(max, kind).click();
      await expect(ring(ola)).toBeVisible({ timeout: 10_000 });
      await hangUp(max).click();
      await expect(ring(ola)).toHaveCount(0);
      await idle();
    });
  }

  test('a double click dials once and the call stays up', async () => {
    let dials = 0;
    ola.on('request', (r) => {
      if (r.method() === 'POST' && /conversations\/[^/]+\/calls$/.test(r.url())) dials++;
    });
    await dialButton(ola, 'voice').dblclick();
    await expect(ring(max)).toBeVisible({ timeout: 10_000 });
    await ola.waitForTimeout(1500);
    expect(dials).toBe(1);
    await expect(stage(ola)).toHaveCount(1);
    await hangUp(ola).click();
    await idle();
  });

  test('a slow dial shows at once and can be cancelled before it connects', async () => {
    await ola.route('**/v1/conversations/*/calls', async (r) => {
      await new Promise((z) => setTimeout(z, 2000));
      await r.continue();
    });
    await dialButton(ola, 'voice').click();
    await expect(ola.getByTestId('call-pending')).toBeVisible({ timeout: 1000 });
    await ola.getByRole('button', { name: 'Cancel call' }).click();
    await ola.waitForTimeout(3000);
    await ola.unroute('**/v1/conversations/*/calls');
    await idle();
  });

  test('a call that comes in while the page is still loading its calls keeps ringing', async () => {
    // The list was read before the call started, and its answer arrives after the ring.
    await max.route('**/v1/calls/ringing', async (r) => {
      const res = await r.fetch();
      await new Promise((z) => setTimeout(z, 6000));
      await r.fulfill({ response: res });
    });
    const asked = max.waitForRequest('**/v1/calls/ringing');
    const answered = max.waitForResponse('**/v1/calls/ringing', { timeout: 30_000 });
    await max.reload();
    await asked;
    await expect(dialButton(max, 'voice')).toBeVisible();
    await max.waitForTimeout(1000);
    await dialButton(ola, 'voice').click();
    await expect(ring(max)).toBeVisible({ timeout: 10_000 });
    await answered;
    await max.waitForTimeout(500);
    await expect(ring(max)).toBeVisible();
    await max.unroute('**/v1/calls/ringing');
    await hangUp(ola).click();
    await idle();
  });
});
