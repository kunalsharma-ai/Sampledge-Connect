/**
 * Trinity Theme Studio (docs/trinity-themes.md): a look per panel, applied without a reload, kept
 * after signing in again, limited to a place when asked, and kept inside the organization's rules.
 * Every ready-made theme is also drawn in the app and its text measured.
 */
import { randomUUID } from 'node:crypto';
import { ZONE_LIBRARY, contrastRatio, zonesOfTheme } from '@sampledge/design-tokens';
import { expect, test, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'trinity theme check 2026';
let owner: { slug: string; email: string; token: string };

const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${owner.token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(res.ok, `${method} ${path} ${res.status}`).toBe(true);
  return res.json();
};
const setTrinity = async (trinity: unknown) => {
  const { appearance } = await call('GET', '/v1/me/appearance');
  await call('PUT', '/v1/me/appearance', {
    palette: 'forest',
    mode: 'light',
    ...appearance,
    season: { theme: 'off' },
    trinity,
  });
};

test.beforeAll(async () => {
  const id = randomUUID().slice(0, 8);
  owner = { slug: `trinity-${id}`, email: `asha@trinity-${id}.test`, token: '' };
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
  const body = await res.json();
  expect(res.ok, JSON.stringify(body)).toBe(true);
  owner.token = body.accessToken;
});

async function signIn(page: Page) {
  await page.goto('/login');
  await page.fill('#workspace', owner.slug);
  await page.fill('#email', owner.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await expect(page.locator('[data-app-sidebar]')).toBeVisible();
}
const openStudio = async (page: Page) => {
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('sampconnect:open-appearance', { detail: { section: 'zones' } }),
    ),
  );
  await expect(page.getByTestId('trinity-studio')).toBeVisible();
};
/** The app's own panels (not the studio's preview). */
const nav = (page: Page) => page.locator('nav[aria-label="Modules"]').locator('visible=true');
const list = (page: Page) => page.locator('[data-app-sidebar]');
const main = (page: Page) => page.locator('[data-section]').first();
const look = (page: Page) =>
  Promise.all(
    [nav(page), list(page), main(page)].map((l) =>
      l.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--zone-bg')),
    ),
  );

test.describe.configure({ mode: 'serial' });

test('applies a combination, keeps it after signing in again, and restores the default', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'phone', 'the studio flow is checked on a computer');
  await signIn(page);
  expect(await look(page)).toEqual(['', '', '']);
  await openStudio(page);
  await page.getByTestId('theme-c-cyber-experience').click();
  // Only previewed: the app behind has not changed.
  expect(await look(page)).toEqual(['', '', '']);
  await page.getByTestId('trinity-apply').click();
  await expect.poll(() => look(page)).not.toContain('');
  const applied = await look(page);
  expect(new Set(applied).size).toBe(3);

  // Changing only the middle panel leaves the other two exactly as they were.
  await page.getByTestId('theme-galaxy-vision').click();
  await page.getByTestId('trinity-zone-nav').uncheck();
  await page.getByTestId('trinity-zone-main').uncheck();
  await page.getByTestId('trinity-apply').click();
  await expect.poll(async () => (await look(page))[1]).not.toBe(applied[1]);
  const mixed = await look(page);
  expect([mixed[0], mixed[2]]).toEqual([applied[0], applied[2]]);

  // A new browser: the look comes from the account.
  await expect
    .poll(async () => (await call('GET', '/v1/me/appearance')).appearance.trinity?.rules.length)
    .toBeGreaterThan(0);
  const other = await page.context().browser()!.newPage();
  await signIn(other);
  await expect.poll(() => look(other)).toEqual(mixed);

  await page.getByTestId('trinity-default').click();
  await expect.poll(() => look(page)).toEqual(['', '', '']);
  // Live on the other one too.
  await expect.poll(() => look(other), { timeout: 15_000 }).toEqual(['', '', '']);
  await other.close();
});

test('designs, saves, duplicates, cancels and limits a look to one section', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'phone', 'the studio flow is checked on a computer');
  await signIn(page);
  await openStudio(page);
  const name = page.getByTestId('draft-name');
  await page.getByTestId('theme-royal-executive').click();
  await expect(name).toHaveText('Royal Executive');
  await page.getByTestId('nav-zones-design').click();
  await page.getByTestId('zone-bg-gradient3').click();
  await page.getByTestId('zone-color-text').click();
  // Text almost the colour of the panel is moved until it can be read, and says so.
  await page.getByRole('textbox', { name: 'Text HEX' }).fill('#1E3A9F');
  await expect(page.getByTestId('zone-adjusted')).toContainText('Text');
  await expect(name).toHaveText('Royal Executive, changed');
  await page.getByTestId('zone-save-color').click();
  await page.getByTestId('trinity-save').click();
  await page.getByTestId('trinity-name').fill('Focus Mode');
  await page.getByTestId('trinity-save-name').click();
  await expect(name).toHaveText('Focus Mode');
  await page.getByTestId('trinity-duplicate').click();
  await expect(name).toHaveText('Focus Mode copy');
  await expect
    .poll(async () => {
      const s = await call('GET', '/v1/me/zone-themes');
      return [s.mine.map((t: { name: string }) => t.name), s.colors];
    })
    .toEqual([['Focus Mode', 'Focus Mode copy'], ['#1E3A9F']]);
  await page.getByTestId('trinity-cancel').click();
  await expect(name).toHaveText('SampConnect’s own look');

  await page.getByTestId('nav-zones-gallery').click();
  await page.getByTestId('trinity-filter-mine').click();
  await page.getByRole('button', { name: /^Focus Mode Made by you/ }).click();
  await page.getByTestId('trinity-scope').selectOption('module:tasks');
  await page.getByTestId('trinity-apply').click();
  await page.keyboard.press('Escape');
  expect(await look(page)).toEqual(['', '', '']);
  await nav(page).locator('[data-section-item="tasks"]').click();
  await expect(nav(page)).toHaveAttribute('data-zone', 'nav');
  await expect(main(page)).toHaveAttribute('data-zone', 'main');
  await nav(page).locator('[data-section-item="messages"]').click();
  await expect(nav(page)).not.toHaveAttribute('data-zone', 'nav');
});

test('follows the organization: one look for everyone, or none', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'the studio flow is checked on a computer');
  await setTrinity({ rules: [{ scope: 'all', zones: zonesOfTheme(ZONE_LIBRARY[2]!) }] });
  await signIn(page);
  await expect.poll(() => look(page)).not.toContain('');
  const own = await look(page);
  // On a slow connection the rules change while the new theme is still being read: the answer
  // already on its way is out of date and must not be the last word.
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  let reading = () => {};
  const firstRead = new Promise<void>((r) => (reading = r));
  await page.route('**/v1/me/zone-themes', async (route) => {
    const response = await route.fetch();
    reading();
    await held;
    await route.fulfill({ response });
  });
  const id = 'companyblue1';
  await call('PUT', `/v1/admin/zone-themes/${id}`, {
    name: 'Company blue',
    zones: zonesOfTheme(ZONE_LIBRARY[0]!),
  });
  const rules = { enabled: true, personal: 'locked', collections: null, defaultThemeId: id };
  await firstRead;
  await call('PUT', '/v1/admin/zone-themes', rules);
  // Time for the second change to reach the page before the first answer does.
  await page.waitForTimeout(1_000);
  release();
  await expect.poll(() => look(page), { timeout: 15_000 }).not.toEqual(own);
  await openLocked(page);
  await call('PUT', '/v1/admin/zone-themes', { ...rules, enabled: false });
  await expect.poll(() => look(page), { timeout: 15_000 }).toEqual(['', '', '']);
  await call('PUT', '/v1/admin/zone-themes', {
    ...rules,
    personal: 'full',
    defaultThemeId: null,
  });
  // What they had chosen comes back.
  await expect.poll(() => look(page), { timeout: 15_000 }).toEqual(own);
});
const openLocked = async (page: Page) => {
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('sampconnect:open-appearance', { detail: { section: 'zones' } }),
    ),
  );
  await expect(page.getByTestId('trinity-off')).toBeVisible();
  await page.keyboard.press('Escape');
};

test('every ready-made theme draws readable panels', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const failures: string[] = [];
  for (const t of ZONE_LIBRARY) {
    await setTrinity({ rules: [{ scope: 'all', zones: zonesOfTheme(t) }] });
    // The side menu, or the bottom bar on a phone.
    await expect(nav(page)).toHaveAttribute('data-zone', 'nav');
    await page.waitForFunction(
      (was) => {
        const el = document.querySelector<HTMLElement>('[data-zone="list"]');
        const now = el?.getAttribute('style') ?? '';
        if (!now || now === was.style) return false;
        was.style = now;
        return true;
      },
      { style: '' },
    );
    // Colours fade in, so a panel is see-through for its first moment.
    await expect
      .poll(() =>
        page
          .locator('[data-zone]')
          .evaluateAll((els) =>
            els.every((el) => getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'),
          ),
      )
      .toBe(true)
      .catch(() => failures.push(`${t.name}: a panel is not painted`));
    const seen = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-zone]')].map((el) => {
        const v = (k: string) => el.style.getPropertyValue(k).trim();
        return {
          zone: el.dataset.zone!,
          pairs: [
            ['text', v('--sc-color-text'), v('--zone-bg')],
            ['quiet text', v('--sc-color-text-muted'), v('--zone-bg')],
            ['accent', v('--sc-color-accent'), v('--zone-bg')],
            ['button', v('--sc-color-button-fg'), v('--sc-color-button')],
            ['badge', v('--sc-color-badge-fg'), v('--sc-color-badge')],
            ['field', v('--sc-color-text'), v('--sc-color-input')],
            ['own bubble', v('--sc-color-bubble-own-fg'), v('--sc-color-bubble-own')],
            ['other bubble', v('--sc-color-text'), v('--sc-color-bubble-other')],
          ],
        };
      }),
    );
    for (const z of seen) {
      for (const [what, ink, bg] of z.pairs as [string, string, string][])
        if (contrastRatio(ink.slice(0, 7), bg.slice(0, 7)) < 4.49)
          failures.push(`${t.name} ${z.zone}: ${what} ${ink} on ${bg}`);
    }
  }
  expect(failures).toEqual([]);
});
