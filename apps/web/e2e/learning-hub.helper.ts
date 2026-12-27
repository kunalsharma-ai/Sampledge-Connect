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
  await page.goto('/login');
  await page.fill('#workspace', owner.slug);
  await page.fill('#email', owner.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await page.goto('/app?s=learning');
  await calm(page.getByRole('heading', { name: 'Welcome to Learning Hub' })).toBeVisible();
}
export const map = (page: Page) => page.getByTestId('world-map');
export const search = (page: Page) => page.getByTestId('learn-search');

/** Presses the middle of the map. */
export async function pressMiddle(page: Page) {
  const box = (await map(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
