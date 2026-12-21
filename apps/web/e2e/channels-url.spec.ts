/**
 * Opening Teams & Channels never makes the address bar flicker (docs/navigation.md).
 * Regression: with a channel you had deleted ("Delete chat"), Channels kept picking it and
 * "Delete chat" kept closing it, so the address flipped between ?s=channels&c=<id> and
 * ?s=channels hundreds of times a second.
 */
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'channels url check 2026';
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

let owner: { slug: string; email: string };

test.beforeAll(async () => {
  const id = Date.now().toString(36);
  owner = { slug: `chan-url-${id}`, email: `owner@chan-url-${id}.test` };
  const s = await api<{ accessToken: string }>('POST', '/v1/auth/register', {
    organizationName: owner.slug,
    tenantSlug: owner.slug,
    ownerName: 'Uma Owner',
    ownerEmail: owner.email,
    password: PASSWORD,
    device: device(),
  });
  // Delete every channel for me (a new workspace has #general).
  const list = await api<{ conversationId: string; kind: string }[]>(
    'GET',
    '/v1/conversations',
    undefined,
    s.accessToken,
  );
  for (const c of list.filter((x) => x.kind.startsWith('channel')))
    await api('POST', `/v1/conversations/${c.conversationId}/delete-for-me`, {}, s.accessToken);
});

test('Teams & Channels settles on one address', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Channels picks a chat on wide screens only');
  await page.addInitScript(() => {
    const w = window as unknown as { __writes: number };
    w.__writes = 0;
    for (const k of ['replaceState', 'pushState'] as const) {
      const orig = history[k].bind(history);
      history[k] = (...a: Parameters<History['pushState']>) => {
        w.__writes++;
        return orig(...a);
      };
    }
  });
  await page.goto('/login');
  await page.fill('#workspace', owner.slug);
  await page.fill('#email', owner.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  // The app may still be settling right after sign-in; open Channels once it lets us.
  await expect(() => page.goto('/app?s=channels')).toPass({ timeout: 15_000 });
  await expect(
    page.locator('aside[aria-label="Conversations"]:visible', { hasText: 'Teams & Channels' }),
  ).toBeVisible();
  await page.waitForTimeout(2000);
  const before = await page.evaluate(() => (window as unknown as { __writes: number }).__writes);
  await page.waitForTimeout(2000);
  const after = await page.evaluate(() => (window as unknown as { __writes: number }).__writes);
  // Settled: nothing rewrites the address while you just look at the screen.
  expect(after - before).toBeLessThanOrEqual(1);
  expect(new URL(page.url()).searchParams.get('c')).toBeNull();
});
