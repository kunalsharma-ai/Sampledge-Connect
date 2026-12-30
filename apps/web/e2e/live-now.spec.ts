import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SAM_TERMS_VERSION } from '@sampledge/contracts';

/**
 * LIVE NOW with several people at once (docs/live-now.md), each in a browser of their own. Runs like
 * connect.spec.ts and makes its own demo people:
 *   PANEL_NETWORK_KEY=… pnpm --filter @sampledge/web e2e e2e/live-now.spec.ts
 */
const MADP = process.env.PANEL_NETWORK_KEY ?? '';
const API = process.env.API_URL ?? 'http://localhost:8080/api';
const RUN = randomUUID().slice(0, 6);
const PANEL = `demo-live-${RUN}`;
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

async function join(whos: string[]) {
  await call('POST', 'admin/people', MADP, {
    people: whos.map((who) => ({
      personId: `demo-${who}-${RUN}`,
      displayName: nameOf(who),
      audience: 'adult',
      accounts: [{ panel: PANEL, externalUserId: `demo-${who}-${RUN}` }],
      noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
    })),
  });
}
/** Comes online: opens SampConnect at `section`, the way a dashboard does. */
async function enter(browser: Browser, who: string, section = 'live-now') {
  const { url } = await call<{ url: string }>('POST', 'launch', key, {
    externalUserId: `demo-${who}-${RUN}`,
    terms: { version: SAM_TERMS_VERSION, acceptedAt: new Date().toISOString() },
  });
  const page = await (await browser.newContext()).newPage();
  await page.goto(url);
  await page.waitForURL('**/app**');
  await page.goto(`/app?s=${section}`);
  return page;
}
const person = (page: Page, who: string) =>
  page.getByTestId('live-person').filter({ hasText: nameOf(who) });
/** How far each face in the circles leans, in degrees. */
const tilts = (page: Page) =>
  page.locator('[data-testid="live-seat"]').evaluateAll((seats) =>
    seats.map((seat) => {
      let m = new DOMMatrix();
      for (let e: Element | null = seat.firstElementChild; e; e = e.parentElement)
        m = new DOMMatrix(getComputedStyle(e).transform).multiply(m);
      return Math.abs((Math.atan2(m.b, m.a) * 180) / Math.PI);
    }),
  );
/** Only the people of this run, whoever else is online. */
const search = async (page: Page, words: string) => {
  await page.getByTestId('live-search').fill(words);
};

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

test('a stranger who comes online appears by themselves, is asked, accepts and gets a message', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  await join(['Ada', 'Ben']);
  const ada = await enter(browser, 'Ada');
  await expect(ada.getByRole('heading', { name: 'LIVE NOW', exact: true })).toBeVisible();
  await search(ada, `Demo${RUN}`);
  await expect(person(ada, 'Ben')).toHaveCount(0);

  const ben = await enter(browser, 'Ben');
  await search(ben, nameOf('Ada'));
  await expect(person(ben, 'Ada')).toBeVisible();
  // Ada's screen says that somebody came, without a reload and without a notification.
  await expect(person(ada, 'Ben').or(ada.getByText('People came and went'))).toBeVisible({
    timeout: 30_000,
  });
  if (!(await person(ada, 'Ben').isVisible())) await ada.getByText('People came and went').click();
  await expect(person(ada, 'Ben')).toBeVisible();
  await expect(ada.getByText(/is online now/)).toHaveCount(0);
  // The faces at the top stand upright, also that of somebody who came after the page opened.
  await expect.poll(() => tilts(ada).then((t) => t.length)).toBeGreaterThan(0);
  await expect.poll(async () => Math.max(...(await tilts(ada)))).toBeLessThan(0.5);

  // Not connected: no message, only Connect. The request is then waiting.
  await expect(person(ada, 'Ben').getByRole('button', { name: /^Message/ })).toHaveCount(0);
  await person(ada, 'Ben')
    .getByRole('button', { name: /^Connect/ })
    .click();
  const send = ada.getByRole('dialog').getByRole('button', { name: /send/i });
  if (await send.isVisible().catch(() => false)) await send.click();
  await expect(person(ada, 'Ben').getByText('Pending')).toBeVisible();

  await person(ben, 'Ada')
    .getByRole('button', { name: /^Accept/ })
    .click();
  await expect(person(ben, 'Ada').getByRole('button', { name: /^Message/ })).toBeVisible();
  await expect(person(ada, 'Ben').getByRole('button', { name: /^Message/ })).toBeVisible({
    timeout: 30_000,
  });
  await person(ada, 'Ben')
    .getByRole('button', { name: /^Message/ })
    .click();
  await expect(ada).toHaveURL(/s=(chat|messages)|c=/);
  await expect(ada.getByText(nameOf('Ben')).first()).toBeVisible();
});

test('hiding yourself takes you out of the list of others, and back in', async ({ browser }) => {
  test.setTimeout(120_000);
  await join(['Cleo', 'Dan']);
  const [cleo, dan] = await Promise.all([enter(browser, 'Cleo'), enter(browser, 'Dan')]);
  await search(cleo, nameOf('Dan'));
  await expect(person(cleo, 'Dan')).toBeVisible({ timeout: 30_000 });

  await dan.getByTestId('live-privacy').click();
  const show = dan.getByRole('switch', { name: 'Show me in LIVE NOW' });
  await show.click();
  await expect(show).not.toBeChecked();
  await dan.keyboard.press('Escape');
  await expect(dan.getByTestId('live-seen')).toContainText('Nobody sees you here');
  await cleo.reload();
  await search(cleo, nameOf('Dan'));
  await expect(cleo.getByTestId('live-reset')).toBeVisible();
  await expect(person(cleo, 'Dan')).toHaveCount(0);

  await dan.getByTestId('live-privacy').click();
  await show.click();
  await dan.keyboard.press('Escape');
  await expect(dan.getByTestId('live-seen')).toContainText('Everybody on SampConnect');
  await dan.getByTestId('live-me-busy').click();
  await expect(async () => {
    await cleo.reload();
    await search(cleo, nameOf('Dan'));
    await expect(person(cleo, 'Dan').getByTestId('live-status')).toHaveText('Busy');
  }).toPass({ timeout: 30_000 });
});

test('whoever closes SampConnect leaves by themselves and counts as recently active', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  await join(['Edda', 'Finn']);
  const [edda, finn] = await Promise.all([
    enter(browser, 'Edda'),
    enter(browser, 'Finn', 'network-home'),
  ]);
  await search(edda, nameOf('Finn'));
  await expect(person(edda, 'Finn')).toBeVisible({ timeout: 30_000 });
  await finn.context().close();
  await expect(person(edda, 'Finn')).toHaveCount(0, { timeout: 60_000 });
  await edda.getByTestId('live-tab-recent').click();
  await expect(person(edda, 'Finn')).toBeVisible({ timeout: 20_000 });
  await edda.getByTestId('live-reset').click();
  await expect(edda.getByTestId('live-search')).toHaveValue('');
});

test('nothing is cut off or runs over the side, on any width', async ({ browser }) => {
  test.setTimeout(120_000);
  await join(['Gus', 'Hana']);
  const [gus] = await Promise.all([enter(browser, 'Gus'), enter(browser, 'Hana')]);
  await expect(gus.getByTestId('live-people').or(gus.getByTestId('live-pulse'))).not.toHaveCount(0);
  for (const width of [1440, 1024, 768, 390, 320]) {
    await gus.setViewportSize({ width, height: 800 });
    const over = await gus
      .getByTestId('live-now-screen')
      .evaluate((m) => [
        document.documentElement.scrollWidth - window.innerWidth,
        m.scrollWidth - m.clientWidth,
      ]);
    expect(over, `${width}px`).toEqual([0, 0]);
  }
});
