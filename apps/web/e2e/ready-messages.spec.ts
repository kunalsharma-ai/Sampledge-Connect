import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SAM_TERMS_VERSION } from '@sampledge/contracts';

/**
 * Ready-made messages between two members of a panel (docs/ready-messages.md). Makes its own demo people:
 *   PANEL_NETWORK_KEY=… pnpm --filter @sampledge/web e2e e2e/ready-messages.spec.ts
 */
const MADP = process.env.PANEL_NETWORK_KEY ?? '';
const API = process.env.API_URL ?? 'http://localhost:8080/api';
const RUN = randomUUID().slice(0, 6);
const PANEL = `demo-ready-${RUN}`;
let key = '';
test.skip(!MADP, 'needs an installation for panel members (PANEL_NETWORK_KEY)');

async function call<T>(method: string, path: string, token: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API}/v1/panel-network/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(r.ok, `${method} ${path}: ${r.status}`).toBe(true);
  return (await r.json()) as T;
}
const nameOf = (who: string) => `${who} Demo${RUN}`;
async function enter(browser: Browser, who: string): Promise<Page> {
  const { url } = await call<{ url: string }>('POST', 'launch', key, {
    externalUserId: `demo-${who}-${RUN}`,
    terms: { version: SAM_TERMS_VERSION, acceptedAt: new Date().toISOString() },
  });
  const page = await (await browser.newContext()).newPage();
  await page.goto(url);
  await page.waitForURL('**/app**');
  await page.goto('/app?s=people');
  await expect(page.getByTestId('network-screen')).toBeVisible();
  return page;
}

test.beforeAll(async () => {
  await call('PATCH', 'admin/settings', MADP, { enabled: true });
  await call('PUT', `admin/panels/${PANEL}`, MADP, {
    name: 'Demo panel',
    origins: ['https://panel.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await call<{ key: string }>('POST', `admin/panels/${PANEL}/key`, MADP)).key;
  await call('POST', 'admin/people', MADP, {
    people: ['Ria', 'Sam'].map((who) => ({
      personId: `demo-${who}-${RUN}`,
      displayName: nameOf(who),
      audience: 'adult',
      accounts: [{ panel: PANEL, externalUserId: `demo-${who}-${RUN}` }],
      noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
    })),
  });
});

test('a greeting goes with the request, and a new chat offers how to begin', async ({
  browser,
}) => {
  const ria = await enter(browser, 'Ria');
  const sam = await enter(browser, 'Sam');
  const card = (page: Page, who: string) =>
    page
      .getByTestId('everyone')
      .getByTestId('connect-person')
      .filter({ hasText: nameOf(who) });

  // Nothing goes before Send; work talk and own words are not offered to a member of a panel.
  await card(ria, 'Sam').getByTestId('connect').click();
  const ask = ria.getByTestId('connect-message');
  await expect(ask.getByRole('button', { name: 'Professional' })).toHaveCount(0);
  await expect(ask.getByTestId('connect-edit')).toHaveCount(0);
  const picked = ask.getByTestId('connect-greeting').nth(1);
  const greeting = (await picked.innerText()).trim();
  await picked.click();
  await ask.getByTestId('connect-send').dblclick();
  await expect(card(ria, 'Sam').getByTestId('connect-pending')).toBeVisible();

  await sam.getByTestId('network-nav-requests').click();
  await expect(sam.getByTestId('incoming-request')).toHaveCount(1);
  await expect(sam.getByTestId('incoming-request')).toContainText(greeting);
  await sam.getByTestId('incoming-request').getByRole('button', { name: 'Accept' }).click();

  // The greeting stands in the chat, once, and the strip is there for the first answer.
  await sam.goto('/app?s=messages');
  await sam.locator('[data-conversation-item]', { hasText: nameOf('Ria') }).click();
  await expect(sam.locator('[data-message-id]', { hasText: greeting })).toHaveCount(1);
  const strip = sam.getByTestId('ready-strip');
  await expect(strip).toBeVisible();

  // The words fill the box and send nothing; the arrow sends, once also when pressed twice.
  const box = sam.getByRole('textbox', { name: 'Message', exact: true });
  const first = (await strip.getByTestId('ready-line').first().innerText()).trim();
  await strip.getByTestId('ready-line').first().click();
  await expect(box).toHaveValue(first);
  await expect(sam.locator('[data-message-id]', { hasText: first })).toHaveCount(0);
  await strip.getByTestId('ready-send').first().dblclick();
  await expect(sam.locator('[data-message-id]', { hasText: first })).toHaveCount(1);
  await expect(strip).toHaveCount(0);
  await expect(box).toHaveValue('');

  // From now on it stays behind the small button; own words are kept.
  await box.fill('Hi Ria.');
  await sam.getByTestId('ready-button').click();
  await sam.getByTestId('ready-lang').click();
  const hindi = (await strip.getByTestId('ready-line').first().innerText()).trim();
  expect(hindi).toMatch(/[\u0900-\u097f]/);
  await strip.getByTestId('ready-line').first().click();
  await expect(box).toHaveValue(`Hi Ria. ${hindi}`);
});
