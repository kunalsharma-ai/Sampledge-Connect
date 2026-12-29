import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SAM_TERMS_VERSION } from '@sampledge/contracts';

/**
 * SampConnect as a panel member sees it (docs/panel-network.md → The screen). Needs MADP's key: from a
 * connection code of the Console, or PANEL_NETWORK=true with PANEL_NETWORK_KEY on the API. Makes its own
 * demo people, so it can run again and again:
 *   PANEL_NETWORK_KEY=… WEB_URL=http://localhost:8080 API_URL=http://localhost:8080/api \
 *     pnpm --filter @sampledge/web e2e e2e/connect.spec.ts
 * SAMPCONNECT_URL is the address of SampConnect's own web app on the same API; without it, the
 * test that looks from that side is left out.
 */
const MADP = process.env.PANEL_NETWORK_KEY ?? '';
const API = process.env.API_URL ?? 'http://localhost:8080/api';
const SAMPCONNECT = process.env.SAMPCONNECT_URL ?? '';
const RUN = randomUUID().slice(0, 6);
const OLD = new Date(Date.now() - 20 * 86_400_000).toISOString();
const keys: Record<string, string> = {};
/** Panels of its own, so the keys of the ones already there stay as they are. */
const ASKS = `demo-asks-${RUN}`;
const LISTS = `demo-lists-${RUN}`;

test.skip(!MADP, 'needs an installation for panel members (PANEL_NETWORK_KEY)');
test.describe.configure({ mode: 'default' });

async function call<T>(method: string, path: string, token: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API}/v1/panel-network/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(r.ok, `${method} ${path}: ${r.status}`).toBe(true);
  return (await r.json()) as T;
}
const id = (who: string) => `demo-e2e-${who}-${RUN}`;
const nameOf = (who: string) => `${who} Demo${RUN}`;

/** Opens Connect the way a dashboard does: a one-use address from the panel's server. */
async function enter(
  browser: Browser,
  who: string,
  panel = LISTS,
  section?: string,
  agreed = true,
) {
  const { url } = await call<{ url: string }>('POST', 'launch', keys[panel]!, {
    externalUserId: id(who),
    ...(section ? { section } : {}),
    // What the panel sends for somebody who agreed when they signed up there.
    ...(agreed
      ? { terms: { version: SAM_TERMS_VERSION, acceptedAt: new Date().toISOString() } }
      : {}),
  });
  const page = await (await browser.newContext()).newPage();
  await page.goto(url);
  await page.waitForURL('**/app**');
  return page;
}
const go = async (page: Page, section: string) => {
  await page.goto(`/app?s=${section}`);
};

test.beforeAll(async () => {
  await call('PATCH', 'admin/settings', MADP, { enabled: true });
  for (const [panel, listing] of [
    [LISTS, 'notice'],
    [ASKS, 'join'],
  ] as const) {
    await call('PUT', `admin/panels/${panel}`, MADP, {
      name: 'Demo panel',
      origins: ['https://panel.example.invalid'],
      enabled: true,
      listing,
    });
    keys[panel] = (await call<{ key: string }>('POST', `admin/panels/${panel}/key`, MADP)).key;
  }
  const adult = (who: string, panel = LISTS) => ({
    personId: id(who),
    displayName: nameOf(who),
    audience: 'adult',
    accounts: [{ panel, externalUserId: id(who) }],
    noticeAt: OLD,
  });
  await call('POST', 'admin/people', MADP, {
    people: [
      adult('Ana'),
      adult('Bo'),
      adult('Eva'),
      adult('Mira', ASKS),
      {
        ...adult('Tim'),
        audience: 'teen',
        guardianConsentAt: OLD,
      },
    ],
  });
});

test('opens signed in, with the sections in their groups and no other menus', async ({
  browser,
  isMobile,
}) => {
  const page = await enter(browser, 'Ana');
  await expect(page.getByTestId('connect-home')).toBeVisible();
  await expect(page).toHaveTitle(/SampConnect/);
  if (isMobile) await page.getByRole('button', { name: 'More' }).last().click();
  const menu = isMobile ? page.getByRole('dialog') : page.getByTestId('connect-nav');
  for (const label of [
    ...['My Space', 'My Calendar', 'My Journey', 'Streaks & Rewards'],
    ...['Avatar Studio', 'Celebration', 'Insights', 'Games'],
    ...['Brain Arena', 'Knowledge Hub', 'Discovery Hub', 'Network', 'Messages'],
  ])
    await expect(menu.getByRole('button', { name: label }).first()).toBeAttached();
  // Messages first, Network second.
  const names = await menu.locator('ul button, .grid button').allInnerTexts();
  expect(names[0]).toMatch(/^Messages/);
  expect(names[1]).toMatch(/^Network/);
  // Every section once, and no tour.
  expect(new Set(names).size).toBe(names.length);
  await expect(page.getByText(/tour/i)).toHaveCount(0);
  await expect(menu.getByText(/^(Work|Business|Feed|Calls|Live|Vibe)$/)).toHaveCount(0);
});

test('every section opens, without an error and without sideways scrolling', async ({
  browser,
  isMobile,
}) => {
  test.setTimeout(150_000);
  const page = await enter(browser, 'Ana');
  const broken: string[] = [];
  page.on('pageerror', (e) => broken.push(String(e)));
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes('/api/'))
      broken.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
  });
  for (const s of [
    ...['network-home', 'my-calendy', 'journey', 'streaks', 'avatar'],
    ...['celebrations', 'insights', 'games', 'brain', 'reading', 'learning', 'people'],
    ...['messages', 'settings', 'profile', 'notifications'],
  ]) {
    await go(page, s);
    await expect(page.getByTestId(isMobile ? 'connect-bar' : 'connect-nav')).toBeVisible();
    await page.waitForTimeout(900);
    expect(page.url(), s).toContain(`s=${s}`);
    await expect(page.getByText('Something went wrong'), s).toHaveCount(0);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wide, `${s} scrolls sideways`).toBeLessThanOrEqual(1);
  }
  expect(broken).toEqual([]);
});

test('the sections do their work: calendar, goals, avatar, a game, learning, own numbers', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const page = await enter(browser, 'Ana');
  const refused: string[] = [];
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes('/api/'))
      refused.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
  });
  const saved = (method: string, path: string) =>
    page.waitForResponse(
      (r) => r.request().method() === method && new URL(r.url()).pathname.endsWith(path) && r.ok(),
    );
  const dialog = page.getByRole('dialog');

  await go(page, 'my-calendy');
  await page.getByRole('button', { name: 'New event' }).first().click();
  await dialog.locator('input[type=text],input:not([type])').first().fill(`Demo day ${RUN}`);
  await Promise.all([
    saved('POST', '/v1/calendy/events'),
    dialog
      .getByRole('button', { name: /save|create|add event/i })
      .last()
      .click(),
  ]);
  await page.reload();
  await expect(page.getByText(`Demo day ${RUN}`).first()).toBeAttached();

  await go(page, 'journey');
  await page.getByRole('button', { name: 'First goal' }).first().click();
  await dialog.getByPlaceholder('Run a half marathon').fill(`Demo goal ${RUN}`);
  // The window closes before the answer is there, so the reload waits for the answer.
  await Promise.all([
    saved('POST', '/v1/journey/goals'),
    dialog.getByRole('button', { name: 'Create goal' }).click(),
  ]);
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(`Demo goal ${RUN}`).first()).toBeAttached();

  await go(page, 'avatar');
  await page.getByRole('radio', { name: 'Ananya' }).click();
  await Promise.all([
    saved('PUT', '/v1/avatar-studio/me'),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  await Promise.all([
    saved('PUT', '/v1/me/avatar'),
    page.getByRole('button', { name: 'Use as profile picture' }).click(),
  ]);

  await go(page, 'games');
  await Promise.all([
    saved('POST', '/v1/games/solo'),
    page.getByRole('button', { name: /Sudoku.*played today/ }).click(),
  ]);

  await go(page, 'learning');
  await Promise.all([
    saved('POST', '/v1/learning/me/recent'),
    page.getByRole('button', { name: 'Surprise me' }).click(),
  ]);

  await go(page, 'insights');
  await expect(page.getByTestId('insights-sections')).toBeVisible();
  for (const absent of ['Voice calls', 'Video calls', 'Posts published', 'Stories published'])
    await expect(page.getByText(absent), absent).toHaveCount(0);
  expect(refused).toEqual([]);
});

test('people connect first and write then; no calls; text only', async ({ browser }) => {
  test.setTimeout(120_000);
  const ana = await enter(browser, 'Ana', LISTS, 'network');
  const search = ana.getByTestId('connect-search');
  await search.fill(nameOf('Bo'));
  const card = ana.getByTestId('connect-person').filter({ hasText: nameOf('Bo') });
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('button', { name: 'Message' })).toHaveCount(0);
  await card.getByRole('button', { name: 'Connect' }).click();
  await expect(card.getByTestId('connect-pending')).toBeVisible();

  const bo = await enter(browser, 'Bo', LISTS, 'network');
  await bo.getByTestId('network-nav-requests').filter({ visible: true }).click();
  await bo.getByRole('button', { name: 'Accept' }).click();

  // Without a reload: the card now offers a message.
  await card.getByRole('button', { name: 'Message' }).click();
  const box = ana.getByRole('textbox', { name: /message/i }).last();
  await box.fill(`Hello from ${RUN}`);
  await box.press('Enter');
  await expect(ana.getByText(`Hello from ${RUN}`).last()).toBeVisible();
  // The new connection's name is there at once, and nothing offers a call.
  await expect(ana.locator('header, [role=banner]').getByText(nameOf('Bo')).first()).toBeVisible();
  await expect(ana.getByRole('button', { name: /call/i })).toHaveCount(0);

  await go(bo, 'messages');
  await bo.locator('[data-conversation-item]', { hasText: nameOf('Ana') }).click();
  await expect(bo.getByText(`Hello from ${RUN}`).last()).toBeVisible();

  // Words only: nothing offers a file, and one that is pasted or dropped goes nowhere.
  for (const absent of ['Attach files', 'GIF', 'Stickers', 'Record a voice message'])
    await expect(ana.getByRole('button', { name: absent, exact: true }), absent).toHaveCount(0);
  await ana
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'demo.txt', mimeType: 'text/plain', buffer: Buffer.from('demo') });
  await expect(ana.getByText('Only text can be sent here')).toBeVisible();
});

test('the support team is asked without a connection and answers from MADP', async ({
  browser,
}) => {
  const team = `${LISTS.toUpperCase()} Support Team`;
  const page = await enter(browser, 'Bo', LISTS, 'messages');
  await page.getByTestId('support-row').click();
  await page.getByRole('textbox', { name: `Message to ${team}` }).fill(`Question ${RUN}`);
  const file = page.getByTestId('support-file');
  await file.setInputFiles({
    name: 'big.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(1_100_000, 1),
  });
  await expect(page.getByText(/Files can be up to 1 MB\./)).toBeVisible();
  await file.setInputFiles({
    name: 'demo-note.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('demo'),
  });
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save demo-note.txt' })).toBeVisible();
  const chat = encodeURIComponent(`${LISTS}:${id('Bo')}`);
  await call('POST', `admin/support/${chat}/messages`, MADP, {
    clientId: randomUUID(),
    text: `Answer ${RUN}`,
  });
  await expect(page.getByTestId('support-chat').getByText(`Answer ${RUN}`)).toBeVisible({
    timeout: 20_000,
  });
  // A teen and somebody who has not joined can ask too.
  const teen = await enter(browser, 'Tim');
  await teen.getByRole('button', { name: 'Support', exact: true }).click();
  await expect(teen.getByTestId('support-chat')).toBeVisible();
  const mira = await enter(browser, 'Mira', ASKS);
  await mira.getByRole('button', { name: /Ask the support team/i }).click();
  await expect(mira.getByTestId('support-chat')).toBeVisible();
});

/** Somebody of SampConnect itself, with a personal account. */
async function outsider(who: string) {
  const email = `demo-${who.toLowerCase()}-${RUN}-${randomUUID().slice(0, 4)}@example.invalid`;
  const password = 'Correct-Horse-9-Battery';
  const r = await fetch(`${API}/v1/network/public/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      displayName: nameOf(who),
      email,
      password,
      device: { deviceId: randomUUID(), name: 'Browser', platform: 'web' },
    }),
  });
  expect(r.ok, await r.clone().text()).toBe(true);
  const { accessToken } = (await r.json()) as { accessToken: string };
  const ask = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const x = await fetch(`${API}/v1/network/${path}`, {
      method,
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    expect(x.ok, `${method} ${path}: ${x.status}`).toBe(true);
    return (await x.json()) as T;
  };
  return { email, password, ask };
}

test('one list of names for everybody: by letter, in one tap, also outside the panels', async ({
  browser,
}) => {
  const zoe = await outsider('Zoe');
  const ana = await enter(browser, 'Ana', LISTS, 'network');
  // A letter shows only the names that start with it; tapping it again shows everybody.
  await ana.getByRole('button', { name: 'Names', exact: true }).click();
  await ana.getByTestId('letter-bar').getByRole('button', { name: 'Z', exact: true }).click();
  await expect(ana.getByRole('heading', { name: /Names with Z/ })).toBeVisible();
  const rows = ana.getByTestId('connect-person');
  await expect(rows.first()).toHaveAttribute('aria-label', /^z/i);
  for (const name of await rows.evaluateAll((l) => l.map((e) => e.getAttribute('aria-label'))))
    expect(name).toMatch(/^z/i);
  await ana.getByTestId('letter-bar').getByRole('button', { name: 'All names' }).click();
  await ana.getByTestId('connect-search').fill(nameOf('Zoe'));
  const row = rows.filter({ hasText: nameOf('Zoe') });
  await row.getByRole('button', { name: 'Connect' }).click();
  await expect(row.getByTestId('connect-pending')).toBeVisible();
  const { incoming } = await zoe.ask<{ incoming: { requestId: string }[] }>('GET', 'requests');
  await zoe.ask('POST', `requests/${incoming[0]!.requestId}/respond`, {
    accept: true,
    circle: 'friends',
    clientActionId: randomUUID(),
  });
  await expect(row.getByRole('button', { name: 'Message' })).toBeVisible();
  // As cards it is the same list.
  await ana.getByRole('button', { name: 'Cards' }).click();
  await expect(rows.filter({ hasText: nameOf('Zoe') })).toHaveCount(1);
});

test('SampConnect lists the members too, and connecting works from there', async ({ browser }) => {
  test.skip(!SAMPCONNECT, 'needs SAMPCONNECT_URL');
  const yan = await outsider('Yan');
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${SAMPCONNECT}/login`);
  await page.getByRole('tab', { name: 'Personal' }).click();
  await page.getByLabel(/email/i).first().fill(yan.email);
  await page.locator('input[type=password]').fill(yan.password);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/app**');
  await page.goto(`${SAMPCONNECT}/app?s=people`);
  await page.getByRole('button', { name: 'Names', exact: true }).click();
  await page.getByTestId('letter-bar').getByRole('button', { name: 'B', exact: true }).click();
  const row = page.getByTestId('connect-person').filter({ hasText: nameOf('Bo') });
  await row.getByRole('button', { name: 'Connect' }).click();
  await expect(row.getByTestId('connect-pending')).toBeVisible();
  // Neither the panel nor what Connect is stands anywhere.
  await expect(row).not.toContainText(/panel|madp/i);

  const bo = await enter(browser, 'Bo', LISTS, 'network');
  await bo.getByTestId('network-nav-requests').filter({ visible: true }).click();
  await bo
    .locator('li', { hasText: nameOf('Yan') })
    .getByRole('button', { name: 'Accept' })
    .click();
  await expect(row.getByRole('button', { name: 'Message' })).toBeVisible();
});

const settings = (page: Page, id: string) =>
  page
    .locator(`[data-testid=settings-nav-${id}], [data-testid=settings-tab-${id}]`)
    .filter({ visible: true })
    .click();

test('nothing opens before the terms; then questions, a complaint, and deleting for good', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await enter(browser, 'Eva', LISTS, undefined, false);
  await expect(page.getByTestId('connect-terms')).toBeVisible();
  await expect(page.getByTestId('terms-box')).not.toBeChecked();
  await expect(page.getByTestId('terms-agree')).toBeDisabled();
  await page.reload();
  await expect(page.getByTestId('connect-terms')).toBeVisible();
  await page.getByTestId('terms-box').check();
  await page.getByTestId('terms-agree').click();
  await expect(page.getByTestId('connect-home')).toBeVisible();

  await go(page, 'settings');
  await settings(page, 'faq');
  await page.getByRole('searchbox', { name: 'Search the questions' }).fill('attachments');
  await expect(page.getByTestId('connect-faq').getByRole('heading')).toHaveCount(1);
  await settings(page, 'terms');
  await expect(page.getByText(/You agreed to these terms on/)).toBeVisible();

  await settings(page, 'complaints');
  await expect(page.getByText('Manish Arora')).toBeVisible();
  await page.getByLabel('What is it about?').selectOption('privacy');
  await page.getByLabel('What happened?').fill(`Demo complaint ${RUN}`);
  await page.getByRole('button', { name: 'Send complaint' }).click();
  const complaint = page.getByTestId('complaint');
  await expect(complaint).toContainText(/SC-\d{4}-\d{6}/);
  const ticket = (await complaint.getByRole('heading').innerText()).trim();
  await call('POST', `admin/grievances/${ticket}/answers`, MADP, {
    clientId: randomUUID(),
    text: `Demo solution ${RUN}`,
    resolve: true,
  });
  await page.reload();
  await settings(page, 'complaints');
  await expect(complaint).toContainText(`Demo solution ${RUN}`);
  await expect(complaint).toContainText('Solved');

  await settings(page, 'account');
  await page.getByRole('button', { name: 'Delete my SampConnect account' }).click();
  await expect(page.getByTestId('delete-account')).toContainText('Stays as it is');
  await expect(page.getByTestId('delete-confirm')).toBeDisabled();
  await page.getByTestId('delete-word').fill('DELETE');
  await page.getByTestId('delete-confirm').click();
  await expect(page.getByRole('heading', { name: /account is deleted/ })).toBeVisible();
  // Opening it again does not bring anything back by itself.
  const again = await fetch(`${API}/v1/panel-network/launch`, {
    method: 'POST',
    headers: { authorization: `Bearer ${keys[LISTS]}`, 'content-type': 'application/json' },
    body: JSON.stringify({ externalUserId: id('Eva') }),
  });
  expect(again.status).toBe(403);
  // Nobody finds her.
  const ana = await enter(browser, 'Ana', LISTS, 'network');
  await ana.getByTestId('connect-search').fill(nameOf('Eva'));
  await expect(ana.getByText('Nobody found')).toBeVisible();
});

test('a profile is filled in, looked at with other eyes, and suggests alike people', async ({
  browser,
}) => {
  const page = await enter(browser, 'Ana');
  await go(page, 'profile');
  await expect(page.getByTestId('connect-profile-page')).toBeVisible();
  await page.getByRole('button', { name: /(Add|Edit): Interests/ }).click();
  const box = page.getByRole('dialog').getByRole('textbox', { name: /interest/i });
  await box.fill(`Demo hiking ${RUN}`);
  await box.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByTestId('profile-part-interests')).toContainText(`Demo hiking ${RUN}`);
  await page.getByTestId('profile-preview').click();
  await expect(page.getByTestId('preview-as')).toContainText(`Demo hiking ${RUN}`);
  await expect(page.getByTestId('preview-as').getByTestId('profile-edit')).toHaveCount(0);
});

test('a member of a panel that asks first joins, and can deactivate again', async ({ browser }) => {
  const page = await enter(browser, 'Mira', ASKS);
  await expect(page.getByTestId('connect-join')).toBeVisible();
  await page.getByRole('button', { name: 'Join SampConnect' }).click();
  await expect(page.getByTestId('connect-home')).toBeVisible();
  await go(page, 'settings');
  await settings(page, 'account');
  await page.getByRole('button', { name: 'Deactivate', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Deactivate', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Come back/ })).toBeVisible();
});

test('teens get games, and no other people', async ({ browser }) => {
  const page = await enter(browser, 'Tim');
  await expect(page.getByTestId('connect-teen')).toBeVisible();
  await expect(page.getByRole('button', { name: /Network|Messages|Search/ })).toHaveCount(0);
  await page
    .getByRole('button', { name: /Memory/ })
    .first()
    .click();
  await expect(page.locator('main')).toContainText(/Memory/);
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);
});

test('without the dashboard a member gets no sign-in', async ({ page }) => {
  await page.goto('/app?connect=1');
  await expect(page.getByRole('heading', { name: 'Open SampConnect again' })).toBeVisible();
  await expect(page.locator('input[type=password]')).toHaveCount(0);
});
