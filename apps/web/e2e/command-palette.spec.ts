/**
 * The Esc badge in the Ctrl/Cmd+K palette is a real close button: clicking it closes the
 * palette, it has an accessible name and a target of at least 24px (WCAG 2.5.8).
 */
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
let org: { slug: string; email: string; password: string };

test.beforeAll(async () => {
  const slug = `palette-${Date.now().toString(36)}`;
  org = { slug, email: `owner@${slug}.test`, password: 'palette close check 2026' };
  const res = await fetch(`${API}/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      organizationName: 'Palette Check',
      tenantSlug: slug,
      ownerName: 'Pat Owner',
      ownerEmail: org.email,
      password: org.password,
      device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
    }),
  });
  expect(res.status, await res.text()).toBe(201);
});

test('clicking Esc closes the command palette', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard palette is a desktop feature');
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.fill('input[name=workspace]', org.slug);
  await page.fill('input[name=email]', org.email);
  await page.fill('input[name=password]', org.password);
  await page.click('button[type=submit]');
  await page.waitForURL('**/app', { timeout: 30_000 });
  await page.waitForTimeout(1200);

  const palette = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('combobox', { name: 'Search' }) });
  await page.keyboard.press('ControlOrMeta+k');
  await expect(palette).toBeVisible();

  const close = palette.getByRole('button', { name: 'Close search (Esc)' });
  const box = await close.boundingBox();
  expect(box && box.width >= 24 && box.height >= 24, JSON.stringify(box)).toBe(true);

  await close.click();
  await expect(palette).toBeHidden();
});
