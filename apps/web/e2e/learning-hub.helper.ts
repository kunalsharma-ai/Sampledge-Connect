/** The hub of a workspace of its own, for the Learning Hub's tests. */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'learning hub check 2026';
/** Set to keep pictures of the screens. */
export const SHOTS = process.env.SHOTS_DIR;
/** For machines that draw everything in software, as in CI. */
export const calm = expect.configure({ timeout: 20_000 });

let owner: { slug: string; email: string };
export const ownWorkspace = () =>
  test.beforeAll(async () => {
    const id = Date.now().toString(36);
    owner = { slug: `learn-${id}`, email: `asha@learn-${id}.test` };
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

export async function openHub(page: Page) {
  // The "Turn on notifications" card would cover the hub's lower buttons on a phone.
  await page.addInitScript(() => {
    localStorage.setItem('sampconnect.pushPrompt.dismissedAt', String(Date.now()));
    localStorage.setItem('sampconnect.shortcutTips', '["start"]');
  });
  await page.goto('/login');
  await page.fill('#workspace', owner.slug);
  await page.fill('#email', owner.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await page.goto('/app?s=learning');
  await calm(page.getByRole('heading', { name: 'My Learning Hub', level: 1 })).toBeVisible();
}
export const map = (page: Page) => page.getByTestId('world-map');
export const search = (page: Page) => page.getByTestId('learn-search');

/**
 * Flies to a country and presses the middle of the map until `then` holds. A click stops the
 * flight, so a slow machine that was not there yet starts again and waits longer. With the panel
 * open a click chooses a region; `close` it first to choose a country.
 */
export async function flyAndPress(
  page: Page,
  country: string,
  then: () => Promise<void>,
  close = false,
) {
  const panel = page.getByTestId('learn-panel');
  let wait = 0;
  await expect(async () => {
    await search(page).fill(country);
    await page.keyboard.press('Enter');
    await expect(panel.getByRole('heading', { name: country, exact: true })).toBeVisible();
    await page.waitForTimeout((wait += 4000));
    if (close) {
      await panel.getByRole('button', { name: 'Close' }).click();
      await expect(panel).toHaveCount(0);
    }
    const box = (await map(page).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await then();
  }).toPass({ timeout: 120_000 });
}
