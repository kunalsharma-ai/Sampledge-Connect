/**
 * A profile left open under a call screen never blocks the call (docs/calls.md → Call screens
 * and open profiles).
 * Regression: a profile card or full profile (modal dialogs) stayed open under the incoming
 * call and call screens. It kept the page's focus and passed every click through to itself:
 * Accept and End did nothing, and pressing End opened that profile's Connections list over the
 * call. Needs a media server (LiveKit) configured for the API; skipped otherwise.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'call over profile 2026';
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

let slug = '';
let callsOn = false;
const ids: Record<'owner' | 'member', string> = { owner: '', member: '' };
const emails = { owner: '', member: '' };

test.beforeAll(async () => {
  const id = Date.now().toString(36);
  slug = `calls-${id}`;
  emails.owner = `ola@${slug}.test`;
  emails.member = `max@${slug}.test`;
  const o = await api<Session>('POST', '/v1/auth/register', {
    organizationName: slug,
    tenantSlug: slug,
    ownerName: 'Ola Berg',
    ownerEmail: emails.owner,
    password: PASSWORD,
    device: device(),
  });
  ids.owner = o.user.userId;
  const m = await api<{ userId?: string; user?: { userId: string } }>(
    'POST',
    '/v1/users',
    { email: emails.member, displayName: 'Max Lund', role: 'member', password: PASSWORD },
    o.accessToken,
  );
  ids.member = m.userId ?? m.user!.userId;
  callsOn = (await api<{ enabled: boolean }>('GET', '/v1/calls/config', undefined, o.accessToken))
    .enabled;
});

async function signIn(browser: Browser, email: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1330, height: 870 } });
  await ctx.grantPermissions(['microphone']);
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.fill('#workspace', slug);
  await page.fill('#email', email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await expect(page.getByRole('navigation').first()).toBeVisible();
  return page;
}

const preview = (page: Page, userId: string) =>
  page.evaluate(
    (id) => window.dispatchEvent(new CustomEvent('sc:preview-profile', { detail: id })),
    userId,
  );

/** A real mouse click where the button is drawn (what a person does). */
async function press(page: Page, testIdOrName: string | RegExp) {
  const el =
    typeof testIdOrName === 'string'
      ? page.getByTestId(testIdOrName)
      : page.getByRole('button', { name: testIdOrName }).first();
  const box = await el.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

test('accepting and ending a voice call works with a profile open underneath', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Two people in one run; the wide layout is enough');
  test.skip(!callsOn, 'No media server configured for this API');
  const ola = await signIn(browser, emails.owner);
  const max = await signIn(browser, emails.member);

  // Ola is looking at Max's full profile when Max calls.
  await preview(ola, ids.member);
  await ola.getByTestId('preview-full-profile').click();
  await expect(ola.getByRole('dialog', { name: 'Max Lund' })).toBeVisible();

  await preview(max, ids.owner);
  await max.getByTestId('preview-voice').click();
  await expect(ola.getByTestId('incoming-call')).toBeVisible({ timeout: 20_000 });
  // The ring closed the profile, so nothing sits under it holding the page.
  await expect(ola.getByRole('dialog', { name: 'Max Lund' })).toHaveCount(0);

  await press(ola, /^Accept/);
  await expect(ola.getByTestId('voice-call-stage')).toBeVisible({ timeout: 20_000 });
  await expect(max.getByTestId('call-status')).not.toContainText('Ringing', { timeout: 20_000 });

  await press(ola, 'voice-end');
  // Both screens close (one-to-one), and no profile or people list pops up after.
  await expect(ola.getByTestId('voice-call-stage')).toHaveCount(0);
  await expect(max.getByTestId('voice-call-stage')).toHaveCount(0, { timeout: 15_000 });
  await expect(ola.getByTestId('people-list')).toHaveCount(0);
  await expect(ola.getByTestId('profile-preview')).toHaveCount(0);
  // Back in the chat with Max.
  await expect(ola.getByPlaceholder('Message Max Lund')).toBeVisible();
  await ola.context().close();
  await max.context().close();
});
