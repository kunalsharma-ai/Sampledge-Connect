import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';

/**
 * A client's own app (docs/client-apps.md), for real: New client in the Console gives a line, the line goes into another
 * site (127.0.0.1, while SampConnect is localhost), and the client's person signs in and chats there.
 * SHOTS=<folder> also saves screenshots.
 */
const API = process.env.API_URL ?? 'http://localhost:8080/api';
const WEB = process.env.WEB_URL ?? 'http://localhost:8080';
const PASSWORD = 'a long enough password';
const run = randomUUID().slice(0, 8);
let site: Server;
let address = '';
let line = '';
let ticket: () => Promise<unknown> = async () => null;

const post = async <T>(path: string, body: unknown, token?: string): Promise<T> => {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
};
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

test.beforeAll(async () => {
  site = createServer((req, res) => {
    if (req.method === 'POST')
      return void ticket().then((t) => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(t));
      });
    res.setHeader('content-type', 'text/html');
    res.end(`<!doctype html><title>Northwind Portal</title><meta name="viewport" content="width=device-width">
      <body style="margin:0;font-family:system-ui;background:#f4f6fa;color:#172033">
      <header style="background:#7c2d5b;color:#fff;padding:18px 28px;font-size:20px;font-weight:700">Northwind Portal</header>
      <main style="padding:28px"><h1 style="font-size:24px">Projects</h1><p>Spring survey, Brand tracker, Store visits</p></main>
      ${line}</body>`);
  });
  await new Promise<void>((ok) => site.listen(0, '127.0.0.1', ok));
  address = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});
test.afterAll(() => site.close());

test('New client gives one line that puts the chat in the client’s own site', async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name === 'phone',
    'the Console is a computer screen; the frame is the same',
  );
  test.setTimeout(240_000);
  const operator = `operator-${run}@hq.test`;
  const out = execFileSync(
    'node',
    ['dist/platform/console-admin-cli.js', '--email', operator, '--name', 'Console Tester'],
    { cwd: resolve(import.meta.dirname, '../../api'), encoding: 'utf8' },
  );
  const temporary = /password[^:]*:\s*(\S+)/i.exec(out)![1]!;
  const console_ = await post<{ accessToken: string }>('/v1/auth/login', {
    console: true,
    email: operator,
    password: temporary,
    newPassword: PASSWORD,
    device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
  });
  const token = console_.accessToken;

  await page.goto('/console');
  await page.getByLabel(/email/i).first().fill(operator);
  await page.locator('input[type=password]').first().fill(PASSWORD);
  await page.getByRole('button', { name: /^sign in/i }).click();
  await page
    .getByRole('button', { name: /Organizations/ })
    .first()
    .click();
  await page.getByTestId('new-client').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Company name').fill('Northwind Research');
  await dialog.getByLabel('Workspace address').fill(`northwind-${run}`);
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByLabel('Super Admin’s name').fill('Olivia Owner');
  const owner = `olivia-${run}@northwind.test`;
  await dialog.getByLabel('Super Admin’s email').fill(owner);
  // Samp apps are ticked with the Super Admin; this client uses none.
  const samp = dialog.getByTestId('new-client-apps').getByRole('checkbox').first();
  await samp.click();
  await expect(samp).toBeChecked();
  await shot(page, 'console-1-samp-app');
  await samp.click();
  await expect(samp).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText('In a Samp app')).toHaveCount(0);
  await dialog.getByText('In their own app or website').click();
  await expect(dialog.getByRole('button', { name: 'Create client' })).toBeDisabled();
  await dialog.getByLabel('App name').fill('Northwind Portal');
  await dialog.getByLabel('Web address').fill(`${address}/projects`);
  await shot(page, 'console-2-own-app');
  await dialog.getByRole('button', { name: 'Create client' }).click();
  await expect(dialog.getByTestId('app-state')).toContainText('Waiting');
  line = (await dialog.getByTestId('own-app-setup').locator('code').nth(1).textContent())!;
  expect(line).toContain('/chat.js" data-client="');
  const invite = await dialog.getByTestId('invite-link').textContent();
  await post('/v1/auth/invitation/accept', {
    token: decodeURIComponent(/token=([\w%.~-]+)/.exec(invite!)![1]!),
    newPassword: PASSWORD,
  });
  await dialog.getByTestId('own-app-setup').scrollIntoViewIfNeeded();
  await shot(page, 'console-3-line');

  // The client's site. A new connection can take a minute to reach the web server.
  const portal = await context.newPage();
  await portal.goto(address);
  const chat = portal.getByRole('button', { name: 'Chat', exact: true });
  await expect(chat).toHaveCount(0);
  await expect(chat).toBeVisible({ timeout: 90_000 });
  await chat.click();
  const frame = portal.frameLocator('iframe');
  await expect(frame.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await shot(portal, 'client-1-sign-in');

  // The Console saw it without a reload.
  await page.bringToFront();
  await expect(dialog.getByTestId('app-state')).toContainText('Connected');
  await shot(page, 'console-4-connected');

  await portal.bringToFront();
  const [popup] = await Promise.all([
    portal.waitForEvent('popup'),
    frame.getByRole('button', { name: 'Sign in' }).click(),
  ]);
  await popup.locator('#email').fill(owner);
  await popup.locator('#password').fill(PASSWORD);
  await shot(popup, 'client-2-window');
  const closed = popup.waitForEvent('close');
  await popup.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await closed;
  await expect(frame.getByText(/general/i).first()).toBeVisible({ timeout: 30_000 });
  await portal.waitForTimeout(1500);
  await shot(portal, 'client-3-chat');

  // Still signed in the next day.
  await portal.reload();
  await portal.getByRole('button', { name: /^Chat/ }).first().click();
  await expect(frame.getByText(/general/i).first()).toBeVisible({ timeout: 30_000 });

  // Automatic sign-in: the client's server names the person, and nobody types anything.
  const orgs = await fetch(`${API}/v1/platform/orgs?q=northwind-${run}`, {
    headers: { authorization: `Bearer ${token}` },
  }).then((r) => r.json() as Promise<{ items: { tenantId: string }[] }>);
  const tenantId = orgs.items[0]!.tenantId;
  const [app] = await fetch(`${API}/v1/platform/orgs/${tenantId}/apps`, {
    headers: { authorization: `Bearer ${token}` },
  }).then((r) => r.json() as Promise<{ id: string }[]>);
  const { key } = await post<{ key: string }>(
    `/v1/platform/orgs/${tenantId}/apps/${app!.id}/key`,
    {},
    token,
  );
  ticket = () => post('/v1/client-apps/launch', { email: owner }, key);
  line = line.replace(' defer', ' data-sign-in="/chat-sign-in" defer');
  const other = await context.browser()!.newContext();
  const fresh = await other.newPage();
  await fresh.goto(address);
  await fresh.getByRole('button', { name: /^Chat/ }).first().click({ timeout: 30_000 });
  await expect(
    fresh
      .frameLocator('iframe')
      .getByText(/general/i)
      .first(),
  ).toBeVisible({
    timeout: 30_000,
  });

  // On a phone the chat fills the screen.
  const small = await other.newPage();
  await small.setViewportSize({ width: 390, height: 844 });
  await small.goto(address);
  await small.getByRole('button', { name: /^Chat/ }).first().click({ timeout: 30_000 });
  await expect(
    small
      .frameLocator('iframe')
      .getByText(/general/i)
      .first(),
  ).toBeVisible();
  await shot(small, 'client-4-phone');
  await other.close();

  // Off means gone from the client's site.
  await page.bringToFront();
  await dialog.getByRole('button', { name: 'Open the workspace' }).click();
  const card = page.getByTestId('client-apps');
  await expect(card).toContainText('Connected');
  await card.scrollIntoViewIfNeeded();
  await shot(page, 'console-5-client-page');

  // The full SampConnect, in a tab of its own, already signed in: Work, Connect and every section.
  await portal.bringToFront();
  const [full] = await Promise.all([
    context.waitForEvent('page'),
    portal.getByRole('button', { name: /Open full SampConnect/ }).click(),
  ]);
  const menu = (name: string) => full.getByRole('button', { name, exact: true }).first();
  const connectSide = full.getByTestId('side-social').first();
  await expect(menu('Vault')).toBeVisible({ timeout: 30_000 });
  await expect(connectSide).toBeVisible();
  const skip = full.getByTestId('welcome-skip');
  if (await skip.isVisible()) await skip.click();
  await expect(skip).toHaveCount(0);
  await shot(full, 'full-1-everything');

  // The Console hides features for this app, and the open tab follows.
  await page.bringToFront();
  await card.getByRole('button', { name: /what the full SampConnect shows/ }).click();
  const features = page.getByTestId('app-layout');
  await expect(features).toContainText('Everything shows');
  await features.getByRole('switch', { name: 'Vault' }).click();
  await expect(features).toContainText('1 hidden');
  await expect(features.getByRole('switch', { name: 'Tasks' })).toBeEnabled();
  await shot(page, 'console-6-features');
  await full.bringToFront();
  await expect(menu('Vault')).toHaveCount(0);
  await connectSide.click();
  await expect(menu('Gaming Center')).toBeVisible();
  await page.bringToFront();
  await features.getByRole('switch', { name: 'Connect side' }).click();
  await expect(features.getByRole('switch', { name: 'Games' })).not.toBeChecked();
  await full.bringToFront();
  await expect(connectSide).toHaveCount(0);
  await expect(menu('Tasks')).toBeVisible();
  await full.reload();
  await expect(menu('Tasks')).toBeVisible({ timeout: 30_000 });
  await expect(connectSide).toHaveCount(0);
  await expect(menu('Vault')).toHaveCount(0);
  await shot(full, 'full-2-hidden');

  // Opened on its own, SampConnect shows everything.
  const direct = await context.newPage();
  await direct.goto('/app');
  await expect(direct.getByRole('button', { name: 'Vault', exact: true }).first()).toBeVisible({
    timeout: 30_000,
  });
  await direct.close();

  await page.bringToFront();
  await features.getByRole('button', { name: 'Bring everything back' }).click();
  await expect(features).toContainText('Everything shows');
  await full.bringToFront();
  await expect(connectSide).toBeVisible();
  await expect(menu('Vault')).toBeVisible();
  await full.close();
  await page.bringToFront();
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: 'Turn off' }).click();
  await expect(card.getByText('Off', { exact: true })).toBeVisible();
  await portal.reload();
  await portal.waitForTimeout(3000);
  await expect(portal.getByRole('button', { name: /^Chat/ })).toHaveCount(0);
});
