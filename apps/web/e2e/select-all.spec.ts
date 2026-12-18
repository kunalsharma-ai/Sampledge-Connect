/**
 * Ctrl+A selects only the current pane's text and copies clean text (docs/select-all.md).
 */
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'select all e2e 2026';
let slug = '';

test.beforeAll(async () => {
  slug = `sel-${Date.now().toString(36)}`;
  const res = await fetch(`${API}/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      organizationName: slug,
      tenantSlug: slug,
      ownerName: 'Sara Lind',
      ownerEmail: `sara@${slug}.test`,
      password: PASSWORD,
      device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
    }),
  });
  expect(res.ok).toBe(true);
});

test('Ctrl+A on Calls selects the section only and copies clean text', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Keyboard select all is a desktop feature');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.fill('#workspace', slug);
  await page.fill('#email', `sara@${slug}.test`);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await page.goto('/app?s=calls');
  const pane = page.locator('[data-select-scope]').filter({ visible: true }).first();
  await expect(pane).toBeVisible();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');

  const box = (await pane.boundingBox())!;
  await page.mouse.click(box.x + box.width - 30, box.y + box.height - 30);
  await page.keyboard.press('Control+a');
  const pill = page.getByTestId('select-pill');
  await expect(pill).toContainText('All text in Calls selected');

  // The menu and tabs are not part of the selection.
  const selected = await page.evaluate(() => String(window.getSelection()));
  expect(selected).not.toContain('Teams & Channels');

  await pill.getByRole('button', { name: /Copy/ }).click();
  await expect(page.locator('[data-select-pill="copied"]')).toContainText('Copied');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Calls');
  for (const chrome of ['Messages', 'Teams & Channels', 'Call log', 'Incoming', 'Outgoing'])
    expect(copied).not.toContain(chrome);

  // Text fields keep their own Select all.
  const search = page.getByPlaceholder('Search calls').filter({ visible: true }).first();
  await search.fill('kabir');
  await search.press('Control+a');
  expect(await search.evaluate((el: HTMLInputElement) => el.selectionEnd - el.selectionStart)).toBe(
    5,
  );
  await ctx.close();
});
