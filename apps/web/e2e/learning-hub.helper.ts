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

export async function openHub(page: Page, hub: 'learning' | 'reading' | 'my-notes' = 'learning') {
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
  await page.goto(`/app?s=${hub}`);
  await calm(
    page.getByRole('heading', {
      name: { reading: 'Knowledge Hub', 'my-notes': 'My Notes', learning: 'Discovery Hub' }[hub],
      level: 1,
    }),
  ).toBeVisible();
}
export const map = (page: Page) => page.getByTestId('world-map');
export const search = (page: Page) => page.getByTestId('learn-search');

/** Opens the panel with everything about the place on the small card, if it is not open yet. */
export async function readMore(page: Page) {
  const panel = page.locator('.xp-panel');
  await expect(async () => {
    if (!(await panel.count())) await page.getByTestId('xp-more').click({ timeout: 2000 });
    await expect(panel).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
}

/** What floats on the picture stands beside each other, inside the screen, with room for its words. */
export const overlaps = (page: Page) =>
  page.evaluate(async () => {
    // Parts glide in; what counts is where they come to rest.
    const short = document.getAnimations().filter((a) => a.effect!.getComputedTiming().endTime! < 1500);
    await Promise.all(short.map((a) => a.finished.catch(() => undefined)));
    const parts = ['.xp-top', '.xp-tools', '.xp-card', '.xp-dock', '.xp-panel']
      .map((q) => [q, document.querySelector(q)] as const)
      .filter((x): x is [string, Element] => !!x[1]?.getClientRects().length);
    const out: string[] = [];
    for (const [i, [q, e]] of parts.entries()) {
      if (e.scrollWidth > e.clientWidth + 1) out.push(`${q} is too wide`);
      const a = e.getBoundingClientRect();
      if (a.left < -1 || a.top < -1 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1)
        out.push(`${q} leaves the screen`);
      for (const [r, f] of parts.slice(i + 1)) {
        const b = f.getBoundingClientRect();
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)
          out.push(`${q} covers ${r}`);
      }
    }
    return out;
  }); // prettier-ignore

/** Edge to edge, whatever the app around it shows. */
export async function fillsTheScreen(page: Page, id: string) {
  const { width, height } = page.viewportSize()!;
  await expect
    .poll(() => page.getByTestId(id).boundingBox())
    .toEqual({ x: 0, y: 0, width, height });
}

/**
 * Flies to a country and presses the middle of the open part of the map until `then` holds. A
 * click stops the flight, so a slow machine that was not there yet starts again and waits longer.
 * With a country chosen a click chooses a region; `close` its card first to choose a country.
 */
export async function flyAndPress(
  page: Page,
  country: string,
  then: () => Promise<void>,
  close = false,
) {
  const card = page.getByTestId('learn-card');
  const panel = page.getByTestId('learn-panel');
  let wait = 0;
  await expect(async () => {
    await search(page).fill(country);
    await page.keyboard.press('Enter');
    if (!close) await readMore(page);
    await expect((close ? card : panel).getByRole('heading', { name: country, exact: true })).toBeVisible(); // prettier-ignore
    await page.waitForTimeout((wait += 4000));
    if (close) {
      await card.getByRole('button', { name: 'Close' }).click();
      await expect(card).toHaveCount(0);
    }
    const box = (await page.locator('.xp-free').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await then();
  }).toPass({ timeout: 120_000 });
}
