/**
 * Teams-style inline message translation (docs/translation.md), end to end on the web app:
 * "Spanish · Translate · Never translate Spanish" under a message, the translation in the
 * bubble with Show original / Hide translation, Never translate, failure + Retry, and
 * Settings → Translation keeping your choices after signing in again.
 *
 * The API talks to a small stand-in LibreTranslate server started here (a phrasebook), so the
 * test needs no translation models. Set SHOTS=<folder> to save screenshots.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const SHOTS = process.env.SHOTS;
const MODE = (process.env.SHOT_MODE ?? 'light') as 'light' | 'dark';
const PASSWORD = 'translation check 2026';
const device = () => ({ deviceId: randomUUID(), name: 'e2e', platform: 'web' });

const PHRASES: Record<string, string> = {
  '¡Hola equipo!': 'Hello team!',
  'La demo con el cliente es el jueves a las 10:30.': 'The client demo is on Thursday at 10:30.',
  'Por favor revisen las diapositivas antes.': 'Please review the slides beforehand.',
  'नमस्ते सबको, मैं कल की रिपोर्ट आज शाम तक भेज दूँगी।':
    'Hello everyone, I will send yesterday’s report by this evening.',
  'Merci beaucoup pour votre aide, c’est parfait pour nous.':
    'Thank you very much for your help, it is perfect for us.',
};

let server: Server;
let engineDown = false;
let owner: { slug: string; email: string; token: string };
let chatName = '';
let chatId = '';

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

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (engineDown) return void res.writeHead(503).end('{}');
      if (req.url === '/languages')
        return void res.end(JSON.stringify(['en', 'es', 'fr', 'hi'].map((code) => ({ code }))));
      const j = JSON.parse(body || '{}');
      const q = j.q as string[];
      res.end(
        JSON.stringify({
          translatedText: q.map((p) =>
            Object.entries(PHRASES).reduce((out, [from, to]) => out.replace(from, to), p),
          ),
          detectedLanguage: q.map(() => ({ language: 'es', confidence: 90 })),
        }),
      );
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const engineUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const id = Date.now().toString(36);
  const slug = `polyglot-${id}`;
  const email = `asha@${slug}.test`;
  const a = await api<{ accessToken: string }>('POST', '/v1/auth/register', {
    organizationName: 'Polyglot Labs',
    tenantSlug: slug,
    ownerName: 'Asha Rao',
    ownerEmail: email,
    password: PASSWORD,
    device: device(),
  });
  owner = { slug, email, token: a.accessToken };
  await api(
    'PUT',
    '/v1/admin/integrations/translation.server',
    { enabled: true, values: { engine: 'libretranslate', baseUrl: engineUrl } },
    a.accessToken,
  );
  await api('PUT', '/v1/me/appearance', { palette: 'emerald', mode: MODE }, a.accessToken);
  // No keyboard tip pop-ups over the chat in screenshots.
  await api('PUT', '/v1/me/shortcuts', { tips: false }, a.accessToken);
  const member = async (name: string) => {
    const mail = `${name.split(' ')[0]!.toLowerCase()}@${slug}.test`;
    const created = await api<{ userId: string }>(
      'POST',
      '/v1/users',
      {
        email: mail,
        displayName: name,
        role: 'member',
        password: 'temporary password 123',
      },
      a.accessToken,
    );
    const s = await api<{ accessToken: string; user: { userId: string } }>(
      'POST',
      '/v1/auth/login',
      { tenantSlug: slug, email: mail, password: 'temporary password 123', device: device() },
    );
    return { ...s, userId: created.userId ?? s.user.userId };
  };
  const carlos = await member('Carlos Ortega');
  const meera = await member('Meera Iyer');
  chatName = 'Global launch team';
  const chat = await api<{ conversationId: string }>(
    'POST',
    '/v1/conversations',
    { kind: 'group', name: chatName, memberIds: [carlos.user.userId, meera.user.userId] },
    a.accessToken,
  );
  chatId = chat.conversationId;
  const send = (token: string, text: string) =>
    api(
      'POST',
      `/v1/conversations/${chat.conversationId}/messages`,
      {
        clientMessageId: randomUUID(),
        content: { text, mentions: [] },
      },
      token,
    );
  await send(a.accessToken, 'Morning all! Quick check-in before Thursday’s client demo.');
  await send(
    carlos.accessToken,
    '¡Hola equipo! 👋 La demo con el cliente es el jueves a las 10:30.\nPor favor revisen las diapositivas antes.',
  );
  await send(meera.accessToken, 'नमस्ते सबको, मैं कल की रिपोर्ट आज शाम तक भेज दूँगी। 🙏');
  await send(carlos.accessToken, 'Merci beaucoup pour votre aide, c’est parfait pour nous.');
});

test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const visible = (page: Page) => page.locator('[data-account]:not(.sc-account-hidden)');
/** The message row, pinned by its id (its text changes while translated). */
async function bubbleOf(page: Page, text: string) {
  const row = visible(page).locator('[data-message-id]', { hasText: text }).first();
  await expect(row).toBeVisible();
  const id = await row.getAttribute('data-message-id');
  return visible(page).locator(`[data-message-id="${id}"]`);
}

async function signIn(page: Page) {
  // The "turn on notifications" card would sit over the last messages on a phone.
  await page.addInitScript(() =>
    localStorage.setItem('sampconnect.pushPrompt.dismissedAt', String(Date.now())),
  );
  await page.goto('/login');
  await page.fill('#workspace', owner.slug);
  await page.fill('#email', owner.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
}

async function openChat(page: Page) {
  await page.goto(`/app?s=messages&c=${chatId}`);
  await bubbleOf(page, 'Hola equipo');
}

test('translate, show original, hide, never translate and settings', async ({
  page,
  browser,
}, info) => {
  const tag = `${info.project.name}-${MODE}`;
  await signIn(page);
  await openChat(page);

  // Suggestion under someone else's message in another language.
  const spanish = await bubbleOf(page, 'Hola equipo');
  const bar = spanish.getByTestId('translation-bar');
  await expect(bar).toContainText('Spanish');
  await expect(bar).toContainText('Never translate Spanish');
  // Your own English message gets nothing.
  await expect((await bubbleOf(page, 'Morning all')).getByTestId('translation-bar')).toHaveCount(0);
  await shot(page, `${tag}-01-suggestions`);

  await bar.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(spanish.getByTestId('translation-label')).toHaveText('Translated from Spanish');
  await expect(spanish).toContainText('The client demo is on Thursday at 10:30.');
  // Emoji and the line break survive.
  await expect(spanish).toContainText('Hello team! 👋');
  await shot(page, `${tag}-02-translated`);

  await spanish.getByTestId('translation-toggle').click();
  await expect(spanish).toContainText('La demo con el cliente es el jueves');
  await expect(spanish.getByTestId('translation-label')).toHaveText('Original from Spanish');
  await shot(page, `${tag}-03-show-original`);
  await spanish.getByTestId('translation-toggle').click();
  await expect(spanish).toContainText('Please review the slides beforehand.');

  // Hindi in the same chat, from the message menu.
  const hindi = await bubbleOf(page, 'नमस्ते');
  await hindi
    .getByTestId('translation-bar')
    .getByRole('button', { name: 'Translate', exact: true })
    .click();
  await expect(hindi).toContainText('I will send yesterday’s report by this evening.');
  await expect(hindi).toContainText('🙏');

  // Never translate French: the suggestion goes, everywhere.
  const french = await bubbleOf(page, 'Merci beaucoup');
  await french.getByRole('button', { name: 'Never translate French' }).click();
  await expect(french.getByTestId('translation-bar')).toHaveCount(0);
  await shot(page, `${tag}-04-multiple-languages`);

  // Hide translation brings the original back; the menu's Translate shows it again (cached).
  await spanish.getByRole('button', { name: 'Hide translation' }).click();
  await expect(spanish).toContainText('La demo con el cliente');
  await spanish.hover();
  await spanish.getByTestId('message-more').click();
  await page.getByRole('menuitem', { name: 'Translate' }).click();
  await expect(spanish.getByTestId('translation-label')).toHaveText('Translated from Spanish');

  // Settings → Translation shows French in "Never translate", and it survives signing in again.
  await page.goto('/app?s=settings-translation');
  const settings = page.getByTestId('translation-settings').first();
  await expect(settings.getByTestId('translation-never-list')).toContainText('French');
  await shot(page, `${tag}-05-settings`);
  // A fresh browser (nothing stored on this device): the account brings the choices back.
  const fresh = await browser.newContext({
    ...info.project.use,
    baseURL: info.project.use.baseURL,
  });
  const again = await fresh.newPage();
  await signIn(again);
  await again.goto('/app?s=settings-translation');
  await expect(
    again.getByTestId('translation-settings').first().getByTestId('translation-never-list'),
  ).toContainText('French');
  await fresh.close();
});

test('a failed translation shows a friendly error and Retry works', async ({ page }, info) => {
  const tag = `${info.project.name}-${MODE}`;
  // A fresh message, so nothing is cached for it.
  const chats = await api<{ conversationId: string; name: string | null }[]>(
    'GET',
    '/v1/conversations',
    undefined,
    owner.token,
  );
  const chat = chats.find((c) => c.name === chatName)!;
  const me = await api<{ accessToken: string }>('POST', '/v1/auth/login', {
    tenantSlug: owner.slug,
    email: `carlos@${owner.slug}.test`,
    password: 'temporary password 123',
    device: device(),
  });
  const text = `Por favor revisen las diapositivas antes. (${info.project.name})`;
  await api(
    'POST',
    `/v1/conversations/${chat.conversationId}/messages`,
    { clientMessageId: randomUUID(), content: { text, mentions: [] } },
    me.accessToken,
  );
  await signIn(page);
  await openChat(page);
  const msg = await bubbleOf(page, `(${info.project.name})`);
  engineDown = true;
  await msg
    .getByTestId('translation-bar')
    .getByRole('button', { name: 'Translate', exact: true })
    .click();
  await expect(msg.getByTestId('translation-error')).toContainText(/try again/i);
  await msg.getByRole('button', { name: 'Retry' }).scrollIntoViewIfNeeded();
  await expect(msg).toContainText('Por favor revisen las diapositivas antes.');
  await shot(page, `${tag}-06-error-retry`);
  engineDown = false;
  await msg.getByRole('button', { name: 'Retry' }).click();
  await expect(msg).toContainText('Please review the slides beforehand.');
});
