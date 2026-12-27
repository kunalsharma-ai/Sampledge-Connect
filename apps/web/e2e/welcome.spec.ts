/**
 * The welcome animation (docs/occasion-themes.md → Welcome animation): the full introduction the
 * first time, the short one after that, never on a reload or a move inside the app, and never in
 * the way: any key or click opens the app, and it ends on time when the server is slow.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'welcome show check 2026';
let owner: { slug: string; email: string };

test.beforeAll(async () => {
  const id = `${Date.now().toString(36)}${randomUUID().slice(0, 4)}`;
  owner = { slug: `welcome-${id}`, email: `asha@welcome-${id}.test` };
  const res = await fetch(`${API}/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      organizationName: owner.slug,
      tenantSlug: owner.slug,
      ownerName: 'Asha Rao',
      ownerEmail: owner.email,
      password: PASSWORD,
      device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
    }),
  });
  expect(res.ok, await res.text()).toBe(true);
});

const show = (page: Page) => page.getByTestId('welcome-greeting');

async function signIn(page: Page) {
  await page.goto('/login');
  await page.fill('#workspace', owner.slug);
  await page.fill('#email', owner.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
}

/** A window of its own, as when SampConnect is closed and opened again. */
async function reopen(page: Page) {
  const context = page.context();
  await page.close();
  const next = await context.newPage();
  await next.goto('/app');
  return next;
}

test('introduces SampConnect once, then greets by name', async ({ page }) => {
  await signIn(page);
  await expect(show(page)).toHaveAttribute('data-variant', 'first');
  await expect(show(page)).toContainText('Connect. Communicate. Collaborate. Celebrate.');
  await expect(show(page)).toContainText('Asha');
  // It opens the app by itself.
  await expect(show(page)).toBeHidden({ timeout: 12_000 });

  await page.reload();
  await page.waitForTimeout(2500);
  await expect(show(page)).toHaveCount(0);

  const next = await reopen(page);
  await expect(show(next)).toBeVisible();
  await expect(show(next)).not.toHaveAttribute('data-variant', 'first');
  await expect(show(next)).toContainText('Asha');
  await expect(show(next)).toBeHidden({ timeout: 8000 });
});

test('any key, or Skip, opens the app at once', async ({ page }) => {
  await signIn(page);
  await expect(show(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(show(page)).toBeHidden({ timeout: 1500 });

  const next = await reopen(page);
  await next.getByTestId('welcome-skip').click();
  await expect(show(next)).toBeHidden({ timeout: 1500 });
});

test('a key pressed the moment it appears counts', async ({ page }) => {
  await page.addInitScript(() =>
    new MutationObserver((_, seen) => {
      if (!document.querySelector('[data-testid="welcome-greeting"]')) return;
      seen.disconnect();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    }).observe(document, { childList: true, subtree: true }),
  );
  await signIn(page);
  await expect(show(page)).toBeVisible();
  await expect(show(page)).toBeHidden({ timeout: 1500 });
});

test('is one calm picture with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await expect(show(page)).toHaveAttribute('data-calm', /.*/);
  await expect(show(page)).toContainText('Asha');
  await expect(show(page)).toBeHidden({ timeout: 5000 });
});

test('ends on time while the server is slow', async ({ page }) => {
  await signIn(page);
  await expect(show(page)).toBeVisible();
  await page.route('**/api/v1/**', async (route) => {
    await new Promise((done) => setTimeout(done, 15_000));
    await route.continue().catch(() => undefined);
  });
  await expect(show(page)).toBeHidden({ timeout: 12_000 });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('in Arabic the sentences run right to left and the logo stays in the middle', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('sampconnect.language', 'ar'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await expect(show(page)).toContainText('Asha');
  const at = await show(page).evaluate((el) => ({
    words: getComputedStyle(el.querySelector('.wg-words')!).direction,
    logo: el.querySelector('.wg-logo')!.getBoundingClientRect(),
    photo: el.querySelector('.wg-you')!.getBoundingClientRect(),
  }));
  expect(at.words).toBe('rtl');
  const middle = (r: { x: number; width: number }) => r.x + r.width / 2;
  expect(Math.abs(middle(at.logo) - middle(at.photo))).toBeLessThan(3);
});
