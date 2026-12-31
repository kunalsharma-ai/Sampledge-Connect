/**
 * A profile opened from inside a window is drawn on top of it (docs/profiles.md → Open a profile
 * from anywhere). Regression: pressing a member in Group info opened their card behind Group info.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'profile over dialog 2026';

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

const slug = `layers-${Date.now().toString(36)}`;
const email = `ola@${slug}.test`;

test.beforeAll(async () => {
  const owner = await api<{ accessToken: string }>('POST', '/v1/auth/register', {
    organizationName: slug,
    tenantSlug: slug,
    ownerName: 'Ola Berg',
    ownerEmail: email,
    password: PASSWORD,
    device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
  });
  const memberIds: string[] = [];
  for (const name of ['Max Lund', 'Ida Holm']) {
    const m = await api<{ userId?: string; user?: { userId: string } }>(
      'POST',
      '/v1/users',
      {
        email: `${name.split(' ')[0]!.toLowerCase()}@${slug}.test`,
        displayName: name,
        role: 'member',
        password: PASSWORD,
      },
      owner.accessToken,
    );
    memberIds.push(m.userId ?? m.user!.userId);
  }
  await api(
    'POST',
    '/v1/conversations',
    { kind: 'group', name: 'Layer Team', memberIds },
    owner.accessToken,
  );
});

/** What a person sees at the middle and near the top of a window is that window. */
async function onTop(page: Page, el: Locator) {
  await expect(el).toBeVisible();
  await expect
    .poll(() =>
      el.evaluate((node) => {
        const r = node.getBoundingClientRect();
        return [0.1, 0.5, 0.9].every((part) =>
          node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height * part)),
        );
      }),
    )
    .toBe(true);
}

test('a member pressed in Group info opens over it, and Message closes both', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'The chat header differs on phones; layers do not');
  await page.goto('/login');
  await page.fill('#workspace', slug);
  await page.fill('#email', email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await page.goto('/app?s=messages');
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
  const group = page.getByRole('dialog', { name: 'Group info' });
  const member = group.getByRole('button', { name: 'Max Lund', exact: true });
  const card = page.getByTestId('profile-preview');
  await onTop(page, group);

  await member.click();
  await onTop(page, card);

  // Escape closes the card only; Group info is still there.
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await onTop(page, group);

  // The full profile is on top as well.
  await member.click();
  await page.getByTestId('preview-full-profile').click();
  await onTop(page, page.getByRole('dialog', { name: 'Max Lund' }));
  await page.getByRole('button', { name: 'Close profile' }).click();
  await onTop(page, group);

  // Message goes to the chat, and nothing is left in front of it.
  await member.click();
  await page.getByTestId('preview-message').click();
  await expect(page.getByPlaceholder('Message Max Lund')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
