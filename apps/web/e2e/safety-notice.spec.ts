/**
 * "Your Safety Matters" can always be used and closed (docs/safety.md). Regressions: an open window
 * switches presses off for the rest of the page, the notice included, so none of its buttons did
 * anything; and Dismiss waited for the server, so a failing request kept the whole app covered.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'safety notice 2026';
const slug = `notice-${Date.now().toString(36)}`;
const email = `ola@${slug}.test`;

async function api<T>(method: string, path: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  expect(res.ok, `${method} ${path}: ${res.status} ${text}`).toBe(true);
  return activateInvited(API, path, body, JSON.parse(text) as T);
}

test.beforeAll(async () => {
  const owner = await api<{ accessToken: string }>('POST', '/v1/auth/register', {
    organizationName: slug,
    tenantSlug: slug,
    ownerName: 'Ola Berg',
    ownerEmail: email,
    password: PASSWORD,
    device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
  });
  const max = await api<{ userId?: string; user?: { userId: string } }>(
    'POST',
    '/v1/users',
    { email: `max@${slug}.test`, displayName: 'Max Lund', role: 'member', password: PASSWORD },
    owner.accessToken,
  );
  await api(
    'POST',
    '/v1/conversations',
    { kind: 'group', name: 'Layer Team', memberIds: [max.userId ?? max.user!.userId] },
    owner.accessToken,
  );
});

const notice = (group: boolean) => ({
  id: 'n1',
  reference: 'SI-TEST',
  at: new Date().toISOString(),
  sender: { userId: 'someone', name: 'Example Person', avatarUrl: null },
  group: group ? { conversationId: 'c1', name: 'Launch team' } : null,
  surface: group ? 'chat_group' : 'chat_direct',
  category: 'harassment',
  severity: 3,
  hidden: 'text',
  count: 1,
  repeated: false,
  look: 'shield',
  title: 'Your Safety Matters!',
  text: 'This content has been hidden.',
  state: 'new',
  blocked: false,
  reported: false,
  canTellAdmins: false,
});

/** Signs in. The notice comes up when the returned function is called. */
async function signIn(page: Page, group = false): Promise<() => void> {
  let arrive = () => undefined as void;
  const arrived = new Promise<void>((r) => (arrive = r));
  await page.route('**/api/v1/safety/mine', async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    await arrived;
    await route.fulfill({ response: res, json: { ...json, notices: [notice(group)] } });
  });
  // The server never answers: the person must get past the notice all the same.
  await page.route('**/api/v1/safety/notices/n1', () => new Promise(() => undefined));
  await page.goto('/login');
  await page.fill('#workspace', slug);
  await page.fill('#email', email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await page.goto('/app?s=messages');
  return arrive;
}

async function openGroupInfo(page: Page) {
  await page
    .locator('aside[aria-label="Conversations"]:visible button', { hasText: 'Layer Team' })
    .first()
    .click();
  await page
    .locator('main:visible header')
    .first()
    .getByText('Layer Team', { exact: true })
    .first()
    .click();
  const info = page.getByRole('dialog', { name: 'Group info' });
  await expect(info).toBeVisible();
  return info;
}

test('Dismiss closes the notice at once after signing in, whatever the server does', async ({
  page,
}) => {
  (await signIn(page))();
  const card = page.getByTestId('protection-notice');
  await expect(card).toBeVisible();
  // Waiting for a block that never answers does not lock Dismiss either.
  await card.getByRole('button', { name: 'Block User' }).click();
  await card.getByRole('button', { name: 'Dismiss' }).click({ timeout: 5000 });
  await expect(card).toHaveCount(0, { timeout: 2000 });
});

for (const group of [false, true])
  test(`every button works over an open window (${group ? 'group' : 'direct'})`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'The chat header differs on phones');
    const arrive = await signIn(page, group);
    const groupInfo = await openGroupInfo(page);
    arrive();
    const card = page.getByTestId('protection-notice');
    await expect(card).toBeVisible();
    const press = (name: string) =>
      card.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
    await press('Report User');
    await card.getByRole('textbox').fill('Please look');
    await expect(card.getByRole('textbox')).toHaveValue('Please look');
    await press('Back');
    await press('Dismiss');
    await expect(card).toHaveCount(0, { timeout: 2000 });
    // The window that was open is still there, and works.
    await expect(groupInfo).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(groupInfo).toHaveCount(0);
  });
