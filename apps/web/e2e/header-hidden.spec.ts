/**
 * The header starts hidden every time the app opens (docs/navigation.md → Header). A small tab
 * shows it until the app is closed; while hidden the tab carries the unread notification count.
 */
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'header hidden check 2026';
const SHOTS = process.env.SHOTS_DIR;

let owner: { slug: string; email: string };

test.beforeAll(async () => {
  const id = Date.now().toString(36);
  owner = { slug: `header-${id}`, email: `asha@header-${id}.test` };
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

test('header is hidden on open, shows on demand and is hidden again after a reload', async ({
  page,
}, info) => {
  await page.goto('/login');
  await page.fill('#workspace', owner.slug);
  await page.fill('#email', owner.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);

  const show = page.getByTestId('top-bar-show');
  await expect(show).toBeVisible();
  await expect(page.getByTestId('top-bar')).toHaveCount(0);
  await page.waitForTimeout(1200);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-1-hidden.png` });

  await show.click();
  await expect(page.getByTestId('top-bar')).toBeVisible();
  await expect(page.getByTestId('notification-bell').locator('visible=true')).toHaveCount(1);
  await page.waitForTimeout(600);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-2-shown.png` });

  // Stays shown while you move around the app.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('top-bar')).toBeVisible();

  await page.getByTestId('top-bar-hide').click();
  await expect(page.getByTestId('top-bar')).toHaveCount(0);
  await expect(show).toBeVisible();

  // Not remembered: shown, then reopened, starts hidden again.
  await show.click();
  await page.reload();
  await expect(page.getByTestId('top-bar-show')).toBeVisible();
  await expect(page.getByTestId('top-bar')).toHaveCount(0);
});
