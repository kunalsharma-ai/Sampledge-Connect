/**
 * Keyboard shortcuts (docs/shortcuts.md): default keys open places, your own keys replace them,
 * keys never fire while typing, browser keys are refused, keys used twice are flagged, and the
 * choice is saved to the account (a second browser gets it).
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'shortcut keys check 2026';

let user: { slug: string; email: string };

test.beforeAll(async () => {
  const id = Date.now().toString(36);
  user = { slug: `keys-${id}`, email: `asha@keys-${id}.test` };
  const res = await fetch(`${API}/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      organizationName: user.slug,
      tenantSlug: user.slug,
      ownerName: 'Asha Rao',
      ownerEmail: user.email,
      password: PASSWORD,
      device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
    }),
  });
  expect(res.ok).toBe(true);
});

const section = (page: Page) => new URL(page.url()).searchParams.get('s');

async function signIn(page: Page) {
  await page.goto('/login');
  await page.fill('#workspace', user.slug);
  await page.fill('#email', user.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  // The header (and its bell) starts hidden (#287), so wait for the visible account instead.
  await page.locator('[data-account]:not(.sc-account-hidden)').first().waitFor();
  // Let the app finish opening its first section (Messages), or that landing can replace the
  // section a key just opened.
  await page.waitForURL(/[?&]s=/);
  await page.waitForLoadState('networkidle');
}

test('your keys open places, sync to your account and never fire while typing', async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Hardware keyboard');
  await signIn(page);

  // Defaults: Alt+G opens Games, Alt+M chats, "?" the key list.
  await page.keyboard.press('Alt+KeyG');
  await expect.poll(() => section(page)).toBe('games');
  await page.keyboard.press('Alt+KeyM');
  await expect.poll(() => section(page)).toBe('messages');
  // Messages focuses the chat box, where "?" is just typed: leave the box first.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Shift+Slash');
  await expect(page.getByTestId('shortcut-help')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shortcut-help')).toBeHidden();

  // Settings → Keyboard shortcuts.
  await page.goto('/app?s=settings-shortcuts');
  const settings = page.getByTestId('shortcuts-settings');
  await expect(settings).toBeVisible();

  // Typing "?" in a text box types it; no key list.
  const find = settings.getByRole('textbox', { name: 'Find a shortcut' });
  await find.fill('');
  await find.press('Shift+Slash');
  await expect(find).toHaveValue('?');
  await expect(page.getByTestId('shortcut-help')).toBeHidden();
  await find.fill('');
  // Alt keys type nothing on Windows/Linux, so they work from a text box (the chat box).
  await find.press('Alt+KeyC');
  await expect.poll(() => section(page)).toBe('contacts');
  await page.goto('/app?s=settings-shortcuts');
  await expect(settings).toBeVisible();

  // Browser keys are refused as you press them.
  await settings.getByTestId('shortcut-edit-app.games').click();
  await page.keyboard.press('Control+Alt+KeyN');
  await expect(settings.getByTestId('shortcut-row-app.games').getByRole('alert')).toBeVisible();
  // A new key for Games.
  await page.keyboard.press('Alt+Shift+KeyG');
  await expect(settings.getByTestId('shortcut-row-app.games')).toContainText('Changed');

  // A key used twice is flagged.
  await settings.getByRole('tab', { name: 'Games' }).click();
  await settings.getByTestId('shortcut-edit-game.pause').click();
  await page.keyboard.press('Space');
  await expect(settings.getByTestId('shortcut-conflicts')).toBeVisible();
  await expect(settings.getByTestId('shortcut-row-game.select')).toContainText('Also used by');
  await settings
    .getByTestId('shortcut-row-game.pause')
    .getByRole('button', { name: 'Remove it there' })
    .click();
  await expect(settings.getByTestId('shortcut-conflicts')).toBeHidden();

  // The old key does nothing, the new one works.
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Alt+KeyG');
  await page.waitForTimeout(300);
  expect(section(page)).toBe('settings-shortcuts');
  await page.keyboard.press('Alt+Shift+KeyG');
  await expect.poll(() => section(page)).toBe('games');

  // Saved to the account: another browser signs in with the same keys.
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await signIn(p2);
  await expect
    .poll(() => p2.evaluate(() => localStorage.getItem('sampconnect.shortcuts') ?? ''))
    .toContain('Alt+Shift+G');
  // A welcome greeting may open on a new device; shortcuts don't act behind a dialog.
  await expect
    .poll(async () => {
      await p2.keyboard.press('Escape');
      await p2.keyboard.press('Alt+Shift+KeyG');
      return section(p2);
    })
    .toBe('games');
  await other.close();

  // Restore all defaults.
  await page.goto('/app?s=settings-shortcuts');
  await page.getByTestId('shortcuts-restore-all').click();
  await expect(page.getByTestId('shortcut-row-app.games')).not.toContainText('Changed');
});
