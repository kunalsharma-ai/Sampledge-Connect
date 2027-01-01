/**
 * Copying is for messages and text fields (docs/copy-protection.md). With that switched off in the
 * console, Ctrl+A selects the current pane and copies clean text (docs/select-all.md).
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'select all e2e 2026';
const HELLO = 'The demo moves to Thursday at 10:30.';
let slug = '';
let chatId = '';

async function post<T>(path: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  expect(res.ok, `${path}: ${res.status}`).toBe(true);
  return (await res.json()) as T;
}

test.beforeAll(async () => {
  slug = `sel-${Date.now().toString(36)}`;
  const { accessToken } = await post<{ accessToken: string }>('/v1/auth/register', {
    organizationName: slug,
    tenantSlug: slug,
    ownerName: 'Sara Lind',
    ownerEmail: `sara@${slug}.test`,
    password: PASSWORD,
    device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
  });
  const om = await post<{ userId: string }>(
    '/v1/users',
    { email: `om@${slug}.test`, displayName: 'Om Nair', role: 'member', password: PASSWORD },
    accessToken,
  );
  const chat = await post<{ conversationId: string }>(
    '/v1/conversations',
    { kind: 'group', name: 'Launch team', memberIds: [om.userId] },
    accessToken,
  );
  chatId = chat.conversationId;
  await post(
    `/v1/conversations/${chatId}/messages`,
    { clientMessageId: randomUUID(), content: { text: HELLO, mentions: [] } },
    accessToken,
  );
});

async function signIn(browser: Browser, { off = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  // The switch is for everyone on this server, so it is only played here.
  if (off)
    await ctx.route(/\/v1\/system\/(status|notices)$/, async (route) => {
      const res = await route.fetch();
      await route.fulfill({
        response: res,
        json: { ...((await res.json()) as object), copyProtection: false },
      });
    });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.fill('#workspace', slug);
  await page.fill('#email', `sara@${slug}.test`);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  return { ctx, page };
}

const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const selected = (page: Page) => page.evaluate(() => String(window.getSelection()).trim());

async function openCalls(page: Page) {
  await page.goto('/app?s=calls');
  const pane = page.locator('[data-select-scope]').filter({ visible: true }).first();
  await expect(pane).toBeVisible();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  const box = (await pane.boundingBox())!;
  await page.mouse.click(box.x + box.width - 30, box.y + box.height - 30);
  return pane;
}

test('only messages and text fields can be copied', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'Keyboard and mouse');
  const { ctx, page } = await signIn(browser);
  const pane = await openCalls(page);
  await page.evaluate(() => navigator.clipboard.writeText('before'));

  // A page: nothing by keyboard, mouse, menu, drag or print.
  await page.keyboard.press('Control+a');
  expect(await selected(page)).toBe('');
  const heading = pane.getByText('Calls', { exact: true }).filter({ visible: true }).first();
  await heading.dblclick();
  await page.keyboard.press('Control+c');
  expect(await selected(page)).toBe('');
  expect(await clipboard(page)).toBe('before');
  const allowed = (type: string) =>
    heading.evaluate(
      (el, t) => el.dispatchEvent(new Event(t, { bubbles: true, cancelable: true })),
      type,
    );
  expect(await allowed('contextmenu')).toBe(false);
  expect(await allowed('dragstart')).toBe(false);
  // Selected by a script anyway: still not copied.
  await heading.evaluate((el) => window.getSelection()!.selectAllChildren(el));
  await page.keyboard.press('Control+c');
  expect(await clipboard(page)).toBe('before');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('body')).toBeHidden();
  await page.emulateMedia({ media: null });

  // Text fields work as everywhere.
  const search = page.getByPlaceholder('Search calls').filter({ visible: true }).first();
  await search.fill('kabir');
  await search.press('Control+a');
  await search.press('Control+c');
  expect(await clipboard(page)).toBe('kabir');
  await search.press('Control+v');
  await search.press('Control+v');
  await expect(search).toHaveValue('kabirkabir');

  // Messages: Ctrl+A with the pill, a mouse selection, and pasting into the message box.
  await page.goto(`/app?s=messages&c=${chatId}`);
  const bubble = page.getByTestId('message-bubble').filter({ hasText: HELLO }).first();
  await expect(bubble).toBeVisible();
  const log = page.getByRole('log', { name: 'Messages' }).filter({ visible: true }).first();
  const at = (await log.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + 12);
  await page.keyboard.press('Control+a');
  const pill = page.getByTestId('select-pill');
  await expect(pill).toContainText('All text in Messages selected');
  await pill.getByRole('button', { name: /Copy/ }).click();
  await expect.poll(() => clipboard(page)).toContain(HELLO);
  expect(await clipboard(page)).not.toContain('Search');

  await bubble.getByText(HELLO).click({ clickCount: 3 });
  await page.keyboard.press('Control+c');
  await expect.poll(() => clipboard(page)).toBe(HELLO);
  const box = page.getByRole('textbox', { name: 'Message', exact: true }).first();
  await box.click();
  await page.keyboard.press('Control+v');
  await expect(box).toHaveValue(HELLO);
  await ctx.close();
});

test('switched off: Ctrl+A on Calls selects the section only and copies clean text', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Keyboard select all is a desktop feature');
  const { ctx, page } = await signIn(browser, { off: true });
  await openCalls(page);
  await page.keyboard.press('Control+a');
  const pill = page.getByTestId('select-pill');
  await expect(pill).toContainText('All text in Calls selected');

  // The menu and tabs are not part of the selection.
  expect(await selected(page)).not.toContain('Community Hub');

  await pill.getByRole('button', { name: /Copy/ }).click();
  await expect(page.locator('[data-select-pill="copied"]')).toContainText('Copied');
  const copied = await clipboard(page);
  expect(copied).toContain('Calls');
  for (const chrome of ['Messages', 'Community Hub', 'Call log', 'Incoming', 'Outgoing'])
    expect(copied).not.toContain(chrome);

  // Text fields keep their own Select all.
  const search = page.getByPlaceholder('Search calls').filter({ visible: true }).first();
  await search.fill('kabir');
  await search.press('Control+a');
  expect(
    await search.evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart!),
  ).toBe(5);
  await ctx.close();
});
