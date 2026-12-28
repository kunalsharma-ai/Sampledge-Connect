/**
 * Work and Social mode, Clear chat, and the chat layout (docs/messaging.md): nothing overlaps or
 * runs off the screen at any width, and the two sides of a chat never mix.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'chat modes check 2026';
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
  return activateInvited(API, path, body, (text ? JSON.parse(text) : null) as T);
}
interface Session {
  accessToken: string;
  user: { userId: string };
}
const LONG = 'We need the field team to confirm quotas before Thursday. '.repeat(6);
const id = Date.now().toString(36);
const slug = `modes-${id}`;
const email = `asha@${slug}.test`;
let dm = '';
let stranger = '';

test.beforeAll(async () => {
  const owner = await api<Session>('POST', '/v1/auth/register', {
    organizationName: slug,
    tenantSlug: slug,
    ownerName: 'Asha Rao',
    ownerEmail: email,
    password: PASSWORD,
    device: device(),
  });
  const member = async (name: string) => {
    const mail = `${name.split(' ')[0]!.toLowerCase()}@${slug}.test`;
    await api(
      'POST',
      '/v1/users',
      { email: mail, displayName: name, role: 'member', password: PASSWORD },
      owner.accessToken,
    );
    return api<Session>('POST', '/v1/auth/login', {
      tenantSlug: slug,
      email: mail,
      password: PASSWORD,
      device: device(),
    });
  };
  const ravi = await member('Ravi Venkataraghavan Subramaniam');
  const sam = await member('Sam Stone');
  const link = (s: Session) =>
    api<Session>('POST', '/v1/network/link', { device: device() }, s.accessToken);
  const [an, rn] = [await link(owner), await link(ravi)];
  await link(sam);
  const req = await api<{ requestId: string }>(
    'POST',
    '/v1/network/requests',
    { clientActionId: randomUUID(), toUserId: rn.user.userId },
    an.accessToken,
  );
  await api(
    'POST',
    `/v1/network/requests/${req.requestId}/respond`,
    { clientActionId: randomUUID(), accept: true },
    rn.accessToken,
  );
  const chat = async (s: Session) =>
    (
      await api<{ conversationId: string }>(
        'POST',
        '/v1/conversations',
        { kind: 'dm', memberIds: [s.user.userId] },
        owner.accessToken,
      )
    ).conversationId;
  dm = await chat(ravi);
  stranger = await chat(sam);
  const say = async (s: Session, c: string, text: string) => {
    const body = { clientMessageId: randomUUID(), content: { text, mentions: [] } };
    const path = `/v1/conversations/${c}/messages`;
    const first = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${s.accessToken}` },
      body: JSON.stringify(body),
    });
    if (first.ok) return;
    // An address nobody can open asks first (docs/security.md): say yes, as a person would.
    const refused = (await first.json()) as {
      error: { details?: { security?: { ackToken: string | null } } };
    };
    const token = refused.error.details?.security?.ackToken;
    expect(token, JSON.stringify(refused)).toBeTruthy();
    await api('POST', '/v1/security/acknowledge', { token }, s.accessToken);
    await api('POST', path, body, s.accessToken);
  };
  for (const [s, t] of [
    [ravi, 'Morning'],
    [owner, LONG],
    [ravi, `https://example.test/${'a'.repeat(180)}`],
    [ravi, LONG],
    [owner, 'Work words'],
  ] as const)
    await say(s, dm, t);
  await say(sam, stranger, 'Hello');
});

async function open(page: Page, conversationId: string) {
  await page.goto('/login');
  await page.fill('#workspace', slug);
  await page.fill('#email', email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await page.goto(`/app?s=messages&c=${conversationId}`);
  await expect(page.getByTestId('message-bubble').filter({ visible: true }).first()).toBeVisible({
    timeout: 30_000,
  });
}
const mode = (page: Page) => page.getByTestId('chat-mode').filter({ visible: true });
const log = (page: Page) => page.locator('[role=log]:visible');

test('switches between Work and Social without mixing them', async ({ page }) => {
  await open(page, dm);
  await expect(mode(page)).toHaveAttribute('data-mode', 'work');
  await page.getByTestId('chat-mode-social').filter({ visible: true }).click();
  await expect(mode(page)).toHaveAttribute('data-mode', 'social');
  await expect(page.getByTestId('social-empty').filter({ visible: true })).toBeVisible();
  await page.locator('textarea:visible').last().fill('Movie night?');
  await page.keyboard.press('Enter');
  await expect(log(page)).toContainText('Movie night?');
  await expect(log(page)).not.toContainText('Work words');
  await page.getByTestId('chat-mode-work').filter({ visible: true }).click();
  await expect(mode(page)).toHaveAttribute('data-mode', 'work');
  await expect(log(page)).toContainText('Work words');
  await expect(log(page)).not.toContainText('Movie night?');
});

test('has no switch with someone outside your network', async ({ page }) => {
  await open(page, stranger);
  await expect(mode(page)).toHaveCount(0);
});

test('nothing overlaps or runs off the screen at any width', async ({ page }) => {
  await open(page, dm);
  for (const width of [360, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 850 });
    await expect
      .poll(
        () =>
          log(page).evaluate((el) => {
            const box = el.getBoundingClientRect();
            const rows = [...el.querySelectorAll('[data-testid=message-bubble]')]
              .map((b) => b.getBoundingClientRect())
              .filter((r) => r.height > 0);
            const bad: string[] = [];
            if (el.scrollWidth > el.clientWidth + 1) bad.push('messages scroll sideways');
            if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('page too wide');
            rows.forEach((r, i) => {
              if (r.left < box.left - 1 || r.right > box.right + 1) bad.push(`outside: ${i}`);
              const p = rows[i - 1];
              if (p && r.top < p.bottom - 1 && r.left < p.right && p.left < r.right)
                bad.push(`overlap: ${i}`);
            });
            return bad;
          }),
        { message: `layout at ${width}px` },
      )
      .toEqual([]);
  }
});

test('Clear chat empties your copy and Undo brings it back', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'the list and the chat are separate screens on phones');
  await open(page, dm);
  await page
    .locator('aside[aria-label="Conversations"]:visible [data-conversation-item]')
    .filter({ hasText: 'Ravi' })
    .click({ button: 'right' });
  await page.getByTestId('row-clear-chat').click();
  await expect(page.getByTestId('remove-chat-points')).toContainText('Others keep their messages');
  const social = page.getByTestId('remove-side-social');
  if (await social.count()) await social.uncheck();
  await page.getByTestId('confirm-clear-chat').click();
  await expect(page.getByTestId('message-bubble').filter({ visible: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(log(page)).toContainText('Work words', { timeout: 15_000 });
});
