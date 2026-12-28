/**
 * Face filters in a video call (docs/camera-filters.md): tried on alone while the camera is off,
 * worn in the call and seen by the other side, starred for every device, all off in one tap.
 * Needs a media server (LiveKit) configured for the API; skipped otherwise. Chromium's fake
 * camera has no face: FAKE_CAMERA=/path/to/face.mjpeg also checks that the face is found.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'face filters 2026';
const FACE = process.env.FAKE_CAMERA;
const SHOTS = process.env.SHOTS_DIR;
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

const slug = `filters-${Date.now().toString(36)}`;
const emails = { owner: `mira@${slug}.test`, member: `leon@${slug}.test` };
let memberId = '';
let ownerToken = '';
let callsOn = false;

test.use({
  launchOptions: {
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--enable-unsafe-swiftshader',
      ...(FACE ? [`--use-file-for-fake-video-capture=${FACE}`] : []),
    ],
  },
});

test.beforeAll(async () => {
  const o = await api<Session>('POST', '/v1/auth/register', {
    organizationName: slug,
    tenantSlug: slug,
    ownerName: 'Mira Holm',
    ownerEmail: emails.owner,
    password: PASSWORD,
    device: device(),
  });
  ownerToken = o.accessToken;
  const m = await api<{ userId?: string; user?: { userId: string } }>(
    'POST',
    '/v1/users',
    { email: emails.member, displayName: 'Leon Ritter', role: 'member', password: PASSWORD },
    ownerToken,
  );
  memberId = m.userId ?? m.user!.userId;
  callsOn = (await api<{ enabled: boolean }>('GET', '/v1/calls/config', undefined, ownerToken))
    .enabled;
});

async function signIn(browser: Browser, email: string): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 1330, height: 870 },
    deviceScaleFactor: SHOTS ? 2 : 1,
  });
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
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test('face filters are tried on alone, worn in the call and taken off at once', async ({
  browser,
}, info) => {
  test.setTimeout(240_000);
  test.skip(info.project.name !== 'desktop', 'Two people in one run; the wide layout is enough');
  test.skip(!callsOn, 'No media server configured for this API');
  const mira = await signIn(browser, emails.owner);
  const leon = await signIn(browser, emails.member);

  await mira.evaluate(
    (id) => window.dispatchEvent(new CustomEvent('sc:preview-profile', { detail: id })),
    memberId,
  );
  await mira.getByTestId('preview-video').click();
  const stage = mira.getByTestId('call-stage');
  await expect(stage).toBeVisible({ timeout: 20_000 });
  await expect(leon.getByTestId('incoming-call')).toBeVisible({ timeout: 20_000 });
  await leon.getByRole('button', { name: /^Accept video/ }).click();
  await expect(leon.getByTestId('call-stage')).toBeVisible({ timeout: 20_000 });

  // The camera is still off: a private preview, for her alone.
  await stage.getByRole('button', { name: 'Face filters, beauty and backgrounds' }).click();
  const panel = mira.getByTestId('filter-panel');
  await panel.getByTestId('filter-aviator').click();
  await panel.getByTestId('filter-preview-start').click();
  await expect(panel.getByTestId('filter-preview').locator('video')).toBeVisible();
  const status = panel.getByTestId('filters-status');
  await expect(status).toHaveAttribute('data-status', FACE ? 'found' : /searching|found/, {
    timeout: 60_000,
  });
  await panel.getByTestId('filters-tab-head').click();
  await panel.getByTestId('filter-top-hat').click();
  await mira.waitForTimeout(1500);
  await shot(mira, '01-private-preview-camera-off');
  await expect(leon.getByTestId('call-stage').locator('video')).toHaveCount(0);

  // On for everyone, with what she tried on.
  await stage.getByRole('button', { name: 'Turn camera on' }).click();
  await expect(leon.getByTestId('call-stage').locator('video')).toHaveCount(1, {
    timeout: 20_000,
  });
  await expect(panel.getByTestId('filter-preview')).toHaveCount(0);
  await expect(status).toHaveAttribute('data-status', FACE ? 'found' : /searching|found/, {
    timeout: 60_000,
  });
  await mira.waitForTimeout(2500);
  await shot(mira, '02-in-the-call');
  await shot(leon, '03-seen-by-the-other-side');

  // The panel sits beside the video, never over it.
  const box = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!;
  const p = await box(panel);
  for (const v of await stage.locator('video').all()) {
    const b = await box(v);
    expect(b.x + b.width <= p.x || p.x + p.width <= b.x).toBe(true);
  }

  // Starred: saved to the account.
  await panel.getByTestId('filter-star-top-hat').click();
  await panel.getByTestId('filters-tab-favourites').click();
  await expect(panel.getByTestId('filter-top-hat')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => {
      const s = await api<{ filterFavourites: string[] }>(
        'GET',
        '/v1/me/call-background',
        undefined,
        ownerToken,
      );
      return s.filterFavourites;
    })
    .toEqual(['top-hat']);

  // All off in one tap, and back.
  await panel.getByTestId('filters-remove-all').click();
  await expect(panel.getByTestId('filter-top-hat')).toHaveAttribute('aria-pressed', 'false');
  await panel.getByTestId('filters-undo').click();
  await expect(panel.getByTestId('filter-top-hat')).toHaveAttribute('aria-pressed', 'true');

  // The next call starts without them.
  await stage.getByRole('button', { name: 'Leave call' }).click();
  await expect(stage).toHaveCount(0);
  await mira.evaluate(
    (id) => window.dispatchEvent(new CustomEvent('sc:preview-profile', { detail: id })),
    memberId,
  );
  await mira.getByTestId('preview-video').click();
  await expect(stage).toBeVisible({ timeout: 20_000 });
  await stage.getByRole('button', { name: 'Face filters, beauty and backgrounds' }).click();
  await expect(panel.getByTestId('filter-top-hat')).toHaveAttribute('aria-pressed', 'false');
});
