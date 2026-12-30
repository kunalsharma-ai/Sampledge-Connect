/**
 * Switching chats never lands on MySpace (docs/unified-app.md → Switching chats).
 * Regression: after a refresh on MySpace, picking an External (SampConnect Network) chat and
 * then a work chat opened MySpace instead of the work chat. Both accounts are loaded; the
 * hidden work account still held 'home' and handed it to MySpace, replacing the chat you picked.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'chat switching check 2026';
const device = () => ({ deviceId: randomUUID(), name: 'e2e', platform: 'web' });

async function api<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  expect(res.ok, `${method} ${path}: ${res.status} ${text}`).toBe(true);
  return (text ? JSON.parse(text) : null) as T;
}

interface Session {
  accessToken: string;
  user: { userId: string };
}

let asha: { slug: string; email: string };

test.beforeAll(async () => {
  const id = Date.now().toString(36);
  const register = (slug: string, name: string, email: string) =>
    api<Session>('POST', '/v1/auth/register', {
      organizationName: slug,
      tenantSlug: slug,
      ownerName: name,
      ownerEmail: email,
      password: PASSWORD,
      device: device(),
    });
  asha = { slug: `switch-a-${id}`, email: `asha@switch-a-${id}.test` };
  const a = await register(asha.slug, 'Asha Rao', asha.email);
  const c = await register(`switch-c-${id}`, 'Chris Zeta', `chris@switch-c-${id}.test`);
  // Both in SampConnect Network, connected, with an External chat between them.
  const an = await api<Session>('POST', '/v1/network/link', { device: device() }, a.accessToken);
  const cn = await api<Session>('POST', '/v1/network/link', { device: device() }, c.accessToken);
  const req = await api<{ requestId: string }>(
    'POST',
    '/v1/network/requests',
    { clientActionId: randomUUID(), toUserId: cn.user.userId },
    an.accessToken,
  );
  await api(
    'POST',
    `/v1/network/requests/${req.requestId}/respond`,
    { clientActionId: randomUUID(), accept: true },
    cn.accessToken,
  );
  await api(
    'POST',
    '/v1/conversations',
    { kind: 'dm', memberIds: [cn.user.userId] },
    an.accessToken,
  );
});

const section = (page: Page) => new URL(page.url()).searchParams.get('s');
const chatList = (page: Page) => page.locator('aside[aria-label="Conversations"]:visible');
const chatHeader = (page: Page) => page.locator('main:visible header').first();
const pick = (page: Page, name: string) =>
  chatList(page).locator('button', { hasText: name }).first().click();

test('switching between work and External chats keeps the chat you picked', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Both lists side by side need the wide layout');
  await page.goto('/login');
  await page.fill('#workspace', asha.slug);
  await page.fill('#email', asha.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);

  // A refresh on MySpace: the hidden work account starts on 'home'.
  await page.goto('/app?s=myspace');
  await expect.poll(() => section(page)).toBe('network-home');
  await page
    .getByRole('button', { name: /^Messages/ })
    .first()
    .click();
  await expect(chatList(page).locator('button', { hasText: 'Chris Zeta' })).toBeVisible();

  await pick(page, 'Chris Zeta');
  await expect(chatHeader(page)).toContainText('Chris Zeta');
  await pick(page, 'general');
  await expect(chatHeader(page)).toContainText('general');
  expect(section(page)).toBe('messages');

  // Rapid switching: the last pick wins.
  for (let i = 0; i < 8; i++) {
    await pick(page, i % 2 ? 'general' : 'Chris Zeta');
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(1500);
  await expect(chatHeader(page)).toContainText('general');
  expect(section(page)).toBe('messages');

  // Choosing MySpace itself still opens it.
  await page.getByRole('radio', { name: 'Connect' }).click();
  await expect.poll(() => section(page)).toBe('network-home');
});
