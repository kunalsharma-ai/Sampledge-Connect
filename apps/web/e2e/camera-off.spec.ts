/**
 * Everyone joins a call with the camera off, also in video calls, and turns it on with the
 * camera button (docs/calls.md → Camera starts off). Needs a media server (LiveKit) configured
 * for the API; skipped otherwise. Chromium's fake camera stands in for a real one.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'camera off 2026';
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
const ids: Record<'owner' | 'member', string> = { owner: '', member: '' };
const emails = { owner: '', member: '' };

test.beforeAll(async () => {
  const id = Date.now().toString(36);
  slug = `camoff-${id}`;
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
  ids.owner = o.user.userId;
  const m = await api<{ userId?: string; user?: { userId: string } }>(
    'POST',
    '/v1/users',
    { email: emails.member, displayName: 'Max Lund', role: 'member', password: PASSWORD },
    o.accessToken,
  );
  ids.member = m.userId ?? m.user!.userId;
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
  await expect(page.getByRole('navigation').first()).toBeVisible();
  return page;
}

const preview = (page: Page, userId: string) =>
  page.evaluate(
    (id) => window.dispatchEvent(new CustomEvent('sc:preview-profile', { detail: id })),
    userId,
  );

const SHOTS = process.env.SHOTS_DIR;
const shot = (page: Page, name: string) =>
  SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : Promise.resolve();

test.use({
  launchOptions: {
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

const camButton = (page: Page) =>
  page.getByTestId('call-stage').getByRole('button', { name: /^Turn camera (on|off)$/ });

test('a video call starts with every camera off, and the camera button turns it on', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Two people in one run; the wide layout is enough');
  test.skip(!callsOn, 'No media server configured for this API');
  const ola = await signIn(browser, emails.owner);
  const max = await signIn(browser, emails.member);

  // Ola starts a video call: her camera is off, with an obvious button to turn it on.
  await preview(ola, ids.member);
  await ola.getByTestId('preview-video').click();
  await expect(ola.getByTestId('call-stage')).toBeVisible({ timeout: 20_000 });
  await expect(camButton(ola)).toHaveAccessibleName('Turn camera on', { timeout: 15_000 });

  // Max's ring does not open his camera by itself; previewing it is a tap away.
  await expect(max.getByTestId('incoming-call')).toBeVisible({ timeout: 20_000 });
  await expect(
    max.getByTestId('incoming-self-preview').getByRole('button', { name: /Preview my camera/ }),
  ).toBeVisible();
  await shot(max, '01-incoming-video-call-camera-not-started');

  // Max answers with Accept video: he joins with his camera off too.
  await max
    .getByRole('button', { name: /^Accept video/ })
    .first()
    .click();
  await expect(max.getByTestId('call-stage')).toBeVisible({ timeout: 20_000 });
  await expect(camButton(max)).toHaveAccessibleName('Turn camera on', { timeout: 15_000 });
  await max.waitForTimeout(1500);
  await shot(max, '02-joined-camera-off');
  expect(
    await max.evaluate(() => document.querySelectorAll('[data-testid="call-stage"] video').length),
  ).toBe(0);

  // Max turns his camera on with the button; Ola keeps hers off.
  await camButton(max).click();
  await expect(camButton(max)).toHaveAccessibleName('Turn camera off', { timeout: 15_000 });
  await expect(camButton(ola)).toHaveAccessibleName('Turn camera on');
  await expect(ola.locator('[data-testid="call-stage"] video').first()).toBeVisible({
    timeout: 15_000,
  });
  await ola.waitForTimeout(1500);
  await max.waitForTimeout(500);
  await shot(max, '03-max-turned-camera-on');
  await shot(ola, '04-ola-sees-max-her-camera-still-off');

  await ola.context().close();
  await max.context().close();
});
