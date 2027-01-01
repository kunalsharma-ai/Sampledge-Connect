/**
 * The font (docs/appearance.md → The font): the device's own for everybody, nothing bold, another font from
 * Settings that comes along to a new browser, and the way back.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'a font for everybody 2026';

const family = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).fontFamily.split(',')[0]);
/** The heaviest weight on the screen, without the logo. */
const heaviest = (page: Page) =>
  page.evaluate(() =>
    Math.max(
      ...[...document.querySelectorAll('body *')]
        .filter((e) => e.textContent?.trim() && !e.closest('.sc-wordmark'))
        .map((e) => Number(getComputedStyle(e).fontWeight)),
    ),
  );

test("is the device's own, never bold, and can be changed and put back", async ({ page }) => {
  const slug = `font-${randomUUID().slice(0, 8)}`;
  const email = `asha@${slug}.test`;
  const res = await fetch(`${API}/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      organizationName: slug,
      tenantSlug: slug,
      ownerName: 'Asha Rao',
      ownerEmail: email,
      password: PASSWORD,
      device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
    }),
  });
  expect(res.ok, String(res.status)).toBe(true);
  const signIn = async (p: Page) => {
    await p.goto('/login');
    await p.fill('#workspace', slug);
    await p.fill('#email', email);
    await p.fill('#password', PASSWORD);
    await p.keyboard.press('Enter');
    await p.waitForURL(/\/app/);
  };
  await signIn(page);
  await expect.poll(() => heaviest(page)).toBeLessThanOrEqual(500);
  expect(await family(page)).toBe('-apple-system');

  const pick = async (words: string, id: string) => {
    await page.getByTestId('font-search').fill(words);
    await page.getByTestId(`font-${id}`).click();
  };
  await expect(async () => {
    await page.evaluate(() =>
      window.dispatchEvent(
        new CustomEvent('sampconnect:open-appearance', { detail: { section: 'app', tab: 'font' } }),
      ),
    );
    await expect(page.getByTestId('font-list')).toBeVisible({ timeout: 2000 });
  }).toPass();
  const saved = page.waitForResponse(
    (r) => r.url().includes('/me/appearance') && r.request().method() === 'PUT',
  );
  await pick('quick', 'quicksand');
  await expect.poll(() => family(page)).toBe('sc-quicksand');
  await expect
    .poll(() => page.evaluate(() => document.fonts.check('16px sc-quicksand', 'abc')))
    .toBe(true);
  expect((await saved).ok()).toBe(true);

  const other = await page.context().browser()!.newPage();
  await signIn(other);
  await expect.poll(() => family(other)).toBe('sc-quicksand');
  await other.close();

  await page.getByTestId('font-reset').click();
  await expect.poll(() => family(page)).toBe('-apple-system');
});
