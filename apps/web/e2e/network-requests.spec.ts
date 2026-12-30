import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SAM_TERMS_VERSION } from '@sampledge/contracts';

/** The greeting window of every Connect: the request goes with the picked line. */
const sendRequest = (page: Page) => page.getByTestId('connect-send').click();

/**
 * Connect, accept and follow between two members (docs/network.md → Asking to connect), as they see it.
 * Runs like connect.spec.ts and makes its own demo people:
 *   PANEL_NETWORK_KEY=… pnpm --filter @sampledge/web e2e e2e/network-requests.spec.ts
 */
const MADP = process.env.PANEL_NETWORK_KEY ?? '';
const API = process.env.API_URL ?? 'http://localhost:8080/api';
const RUN = randomUUID().slice(0, 6);
const PANEL = `demo-requests-${RUN}`;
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

async function pair(browser: Browser, names: [string, string]): Promise<[Page, Page]> {
  await call('POST', 'admin/people', MADP, {
    people: names.map((who) => ({
      personId: `demo-${who}-${RUN}`,
      displayName: nameOf(who),
      audience: 'adult',
      accounts: [{ panel: PANEL, externalUserId: `demo-${who}-${RUN}` }],
      noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
    })),
  });
  const [a, b] = await Promise.all(
    names.map(async (who) => {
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
    }),
  );
  return [a!, b!];
}
/** Suggestions with a Follow button are in the look "Classic" (docs/network.md). */
async function classic(page: Page) {
  await page.locator('[data-testid^="look-button"]:visible').click();
  await page.getByTestId('look-classic').click();
  await expect(page.getByTestId('look-chooser')).toHaveCount(0);
}
const card = (page: Page, who: string) =>
  page
    .getByTestId('everyone')
    .getByTestId('connect-person')
    .filter({ hasText: nameOf(who) });
const popup = (page: Page, who: string) =>
  page.getByTestId('notification-banner').filter({ hasText: nameOf(who) });

test.beforeAll(async () => {
  await call('PATCH', 'admin/settings', MADP, { enabled: true });
  await call('PUT', `admin/panels/${PANEL}`, MADP, {
    name: 'Demo panel',
    origins: ['https://panel.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await call<{ key: string }>('POST', `admin/panels/${PANEL}/key`, MADP)).key;
});

test('a request is answered in its pop-up, which leaves the tabs free', async ({ browser }) => {
  const [ana, bo] = await pair(browser, ['Ana', 'Bo']);
  await card(ana, 'Bo').getByTestId('connect').click();
  await sendRequest(ana);
  await expect(card(ana, 'Bo').getByTestId('connect-pending')).toBeEnabled();
  await expect(popup(bo, 'Ana')).toBeVisible();
  // Not covered: a real click reaches the tab while the pop-up is there.
  await bo.getByTestId('network-nav-connections').click({ timeout: 5000 });
  await popup(bo, 'Ana').getByRole('button', { name: 'Accept' }).click();
  await expect(bo.getByText(`You and ${nameOf('Ana')} are connected`)).toBeVisible();
  await expect(popup(bo, 'Ana')).toHaveCount(0);
  await expect(bo.getByText(/back online/)).toHaveCount(0);
  await expect(card(ana, 'Bo').getByRole('button', { name: 'Message' })).toBeVisible();
  // The menu of a connection knows everything about them.
  await bo.getByTestId('network-nav-connections').click();
  await bo.getByTestId('connection').getByTestId('more-actions').click();
  for (const name of ['Follow', 'Mute', 'Restrict', 'Remove connection'])
    await expect(bo.getByRole('menuitem', { name, exact: true })).toBeVisible();
  await bo.getByRole('menuitem', { name: 'Follow', exact: true }).click();
  await expect(bo.getByText('Following', { exact: true }).first()).toBeVisible();
});

test('a double press is one answer without a false notice', async ({ browser }) => {
  const [cy, di] = await pair(browser, ['Cy', 'Di']);
  await card(cy, 'Di').getByTestId('connect').click();
  await sendRequest(cy);
  await expect(popup(di, 'Cy')).toBeVisible();
  await di.getByTestId('network-nav-requests').click();
  // The list has it: the pop-up makes room.
  await expect(popup(di, 'Cy')).toHaveCount(0);
  await di.getByTestId('incoming-request').getByRole('button', { name: 'Accept' }).dblclick();
  await expect(di.getByTestId('incoming-request')).toHaveCount(0);
  await expect(di.getByText('Saved', { exact: true })).toHaveCount(0);
});

test('withdrawing twice warns first, then the button says from when', async ({ browser }) => {
  const [ed, fay] = await pair(browser, ['Ed', 'Fay']);
  for (const time of [1, 2]) {
    await card(ed, 'Fay').getByTestId('connect').click();
    await sendRequest(ed);
    const pending = card(ed, 'Fay').getByTestId('connect-pending');
    await expect(pending).toBeEnabled();
    await pending.click();
    if (time === 2) await expect(ed.getByText(/only ask again after 21 days/)).toBeVisible();
    await ed.getByRole('button', { name: 'Withdraw', exact: true }).click();
    await expect(pending).toHaveCount(0);
  }
  await expect(popup(fay, 'Ed').getByRole('button', { name: 'Accept' })).toHaveCount(0);
  const button = card(ed, 'Fay').getByTestId('connect');
  // "From Jan 20", or only the date where the button is small.
  await expect(button).toHaveText(/\d/);
  // Marked as disabled, yet a press explains it: Playwright would wait for "enabled".
  await button.click({ force: true });
  await expect(ed.getByText(/You can ask again from/)).toBeVisible();
});

test('Follow on a suggestion shows that it worked', async ({ browser }) => {
  const [gus] = await pair(browser, ['Gus', 'Hal']);
  await classic(gus);
  const row = gus.getByTestId('suggestion').first();
  const name = await row.getAttribute('aria-label');
  await row.getByRole('button', { name: `Follow ${name}` }).click();
  await expect(gus.getByRole('button', { name: `Following ${name}` }).first()).toBeVisible();
});

test('a slow server is tried again by itself', async ({ browser }) => {
  const [ida] = await pair(browser, ['Ida', 'Jon']);
  await classic(ida);
  let tries = 0;
  await ida.route('**/v1/network/follows/user/*', (r) =>
    ++tries === 1 ? r.fulfill({ status: 503, body: '{}' }) : r.continue(),
  );
  await card(ida, 'Jon')
    .getByRole('button', { name: /^Follow / })
    .click();
  await expect(ida.getByText(/slow at the moment/)).toBeVisible();
  await expect(card(ida, 'Jon').getByRole('button', { name: /^Following / })).toBeVisible({
    timeout: 10_000,
  });
});
