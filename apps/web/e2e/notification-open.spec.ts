/**
 * A notification opens exactly what it is about (docs/notifications.md → Opening a
 * notification): the chat scrolled to the message, the task, the call log, even when the app
 * was closed or you had to sign in first. Regressions: a closed-app click landed on the
 * dashboard, a hub task in the bell opened People, a message link fired before the chat had
 * loaded and never scrolled to the message.
 *   WEB_URL=http://localhost:8080 API_URL=http://localhost:8080/api pnpm --filter @sampledge/web e2e notification-open
 * SHOTS=<dir> also saves screenshots.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const SHOTS = process.env.SHOTS;
const PASSWORD = 'notification open check 2026';
const device = () => ({ deviceId: randomUUID(), name: 'e2e', platform: 'web' });

async function api<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  let res = await call(method, path, body, token);
  // Sending a long chat quickly hits the send rate limit: wait as told and go on.
  while (res.status === 429) {
    const wait = Number((await res.json()).error?.retryAfterMs ?? 1000);
    await new Promise((r) => setTimeout(r, wait + 100));
    res = await call(method, path, body, token);
  }
  const text = await res.text();
  expect(res.ok, `${method} ${path}: ${res.status} ${text}`).toBe(true);
  return activateInvited(API, path, body, (text ? JSON.parse(text) : null) as T);
}

function call(method: string, path: string, body?: unknown, token?: string) {
  return fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

interface Session {
  accessToken: string;
  user: { userId: string };
}

let slug: string;
let email: string;
let ravi: Session;
let dmId: string;
let oldMessageId: string;
let taskId: string;
const TASK = 'Check the Mexico quota sheet';

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const id = Date.now().toString(36);
  slug = `notif-${id}`;
  email = `asha@${slug}.test`;
  const asha = await api<Session>('POST', '/v1/auth/register', {
    organizationName: 'Notif Co',
    tenantSlug: slug,
    ownerName: 'Asha Rao',
    ownerEmail: email,
    password: PASSWORD,
    device: device(),
  });
  const temporaryPassword = 'temporary password 123';
  await api(
    'POST',
    '/v1/users',
    {
      email: `ravi@${slug}.test`,
      displayName: 'Ravi Kumar',
      role: 'member',
      password: temporaryPassword,
    },
    asha.accessToken,
  );
  ravi = await api<Session>('POST', '/v1/auth/login', {
    tenantSlug: slug,
    email: `ravi@${slug}.test`,
    password: temporaryPassword,
    device: device(),
  });
  dmId = (
    await api<{ conversationId: string }>(
      'POST',
      '/v1/conversations',
      { kind: 'dm', memberIds: [asha.user.userId] },
      ravi.accessToken,
    )
  ).conversationId;
  // A long chat: the message a notification points at is far above the newest one.
  for (let i = 1; i <= 25; i++) {
    const text = i === 3 ? 'The Mexico quota numbers are final' : `Fieldwork update ${i}`;
    const sent = await api<{ message: { messageId: string } }>(
      'POST',
      `/v1/conversations/${dmId}/messages`,
      { clientMessageId: randomUUID(), content: { text, mentions: [] }, replyToMessageId: null },
      ravi.accessToken,
    );
    if (i === 3) oldMessageId = sent.message.messageId;
  }
  // A Tasks hub task for Asha: its notification has no conversation.
  taskId = (
    await api<{ taskId: string }>(
      'POST',
      '/v1/tasks',
      { title: TASK, assigneeIds: [asha.user.userId] },
      ravi.accessToken,
    )
  ).taskId;
});

const shot = async (page: Page, name: string, dismiss = true) => {
  // The welcome greeting after a sign-in covers the screen for a moment.
  await expect(page.getByText(/what’s waiting for you/)).toHaveCount(0, {
    timeout: 15_000,
  });
  const notNow = page.getByRole('button', { name: 'Not now' });
  if (dismiss && (await notNow.isVisible())) {
    await notNow.click();
    // It slides away: the next shot must not find it half gone and try to press it again.
    await expect(notNow).toHaveCount(0);
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const signIn = async (page: Page) => {
  await page.fill('#workspace', slug);
  await page.fill('#email', email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
};
const message = (page: Page, id: string) => page.locator(`[data-message-id="${id}"]:visible`);
const section = (page: Page) => new URL(page.url()).searchParams.get('s');

test.describe.configure({ mode: 'serial' });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'Wide layout'));

test('closed app + signed out: the link survives sign-in and opens the message', async ({
  page,
}) => {
  // What the service worker opens when no SampConnect tab is open (push-provider.ts link).
  await page.goto(`/app?space=work&c=${dmId}&m=${oldMessageId}`);
  await page.waitForURL(/\/login/);
  await shot(page, '01-sign-in-first');
  await signIn(page);
  await expect(message(page, oldMessageId)).toBeInViewport({ timeout: 20_000 });
  await expect(message(page, oldMessageId)).toContainText('Mexico quota numbers are final');
  await expect(message(page, oldMessageId).locator('xpath=..')).toBeVisible();
  await shot(page, '02-after-sign-in-chat-at-message');
  expect(section(page)).toBe('messages');
});

test('app open: a browser notification click opens the chat at the message', async ({ page }) => {
  await page.goto('/login');
  await signIn(page);
  await page.waitForURL(/\/app/);
  await page.goto('/app?s=tasks');
  await expect.poll(() => section(page)).toBe('tasks');
  await expect(page.getByText(TASK).first()).toBeVisible();
  // The service worker hands the click to the open tab (public/sw.js openIn).
  const sw =
    page.context().serviceWorkers()[0] ?? (await page.context().waitForEvent('serviceworker'));
  const answered = await sw.evaluate(async (url) => {
    const tabs = await (self as unknown as { clients: Clients }).clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    return (self as unknown as { openIn: (t: unknown, u: string) => Promise<boolean> }).openIn(
      tabs[0],
      url,
    );
  }, `/app?space=work&c=${dmId}&m=${oldMessageId}`);
  expect(answered).toBe(true);
  await expect(message(page, oldMessageId)).toBeInViewport({ timeout: 10_000 });
  await shot(page, '03-push-click-app-open');

  // A missed call opens the call log.
  await sw.evaluate(
    async (url) => {
      const tabs = await (self as unknown as { clients: Clients }).clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      return (self as unknown as { openIn: (t: unknown, u: string) => Promise<boolean> }).openIn(
        tabs[0],
        url,
      );
    },
    `/app?space=work&c=${dmId}&call=${'a'.repeat(24)}&open=calls`,
  );
  await expect.poll(() => section(page)).toBe('calls');
  await shot(page, '04-missed-call-opens-calls');
});

test('bell: a Tasks hub notification opens the task, not People', async ({ page }) => {
  await page.goto('/login');
  await signIn(page);
  await page.waitForURL(/\/app/);
  await page.goto('/app?s=home');
  await page
    .getByRole('button', { name: /^Notifications, \d+ unread$/ })
    .first()
    .click();
  const item = page.getByRole('button', { name: new RegExp(TASK) }).first();
  await expect(item).toBeVisible();
  await shot(page, '05-bell-task-notification', false);
  await item.click();
  await expect.poll(() => section(page)).toBe('tasks');
  await expect(page.getByText(TASK).first()).toBeVisible();
  await expect(page.getByText('Loading…').or(page.getByText('Loading...'))).toHaveCount(0);
  await shot(page, '06-bell-opens-task');
});

test('desktop app: its native notification link opens the item', async ({ page }) => {
  // A stand-in for the desktop bridge (apps/desktop preload): records notifications and lets
  // the test play the click, as main.ts does (openLink → onOpen).
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const opens: ((url: string) => boolean)[] = [];
    w.__notes = [];
    w.__open = (url: string) => opens.some((cb) => cb(url));
    w.sampconnectDesktop = {
      isDesktop: true,
      info: { version: 'test', platform: 'linux' },
      notify: (n: unknown) => (w.__notes as unknown[]).push(n),
      closeNotification: () => undefined,
      setBadge: () => undefined,
      setMuteState: () => undefined,
      onMuteRequest: () => () => undefined,
      onOpen: (cb: (url: string) => boolean) => {
        opens.push(cb);
        return () => opens.splice(opens.indexOf(cb), 1);
      },
    };
  });
  await page.goto('/login');
  await signIn(page);
  await page.waitForURL(/\/app/);
  await page.goto('/app?s=home');
  await expect.poll(() => section(page)).toBe('home');
  // The tray click: the link the page gave the native notification for the task.
  const link = `/app?space=work&task=${taskId}&k=task&type=work`;
  // Retried while the workspace is still starting (main.ts reloads the link if nobody answers).
  await expect
    .poll(() =>
      page.evaluate(
        (url) => (window as unknown as { __open: (u: string) => boolean }).__open(url),
        link,
      ),
    )
    .toBe(true);
  await expect.poll(() => section(page)).toBe('tasks');
  await expect(page.getByText(TASK).first()).toBeVisible();
  await expect(page.getByText('Loading…').or(page.getByText('Loading...'))).toHaveCount(0);
  await shot(page, '07-desktop-click-opens-task');
});
