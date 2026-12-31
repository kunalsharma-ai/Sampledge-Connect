import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SAM_TERMS_VERSION } from '@sampledge/contracts';

/** The greeting window of every Connect: the request goes with the picked line. */
const sendRequest = (page: Page) => page.getByTestId('connect-send').click();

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

/** "Pick your look": beside the tabs on a computer, beside the search on a phone. */
const pickLook = async (page: Page, look: string) => {
  await page.locator('[data-testid^="look-button"]:visible').click();
  await page.getByTestId(`look-${look}`).click();
  await expect(page.getByTestId('look-chooser')).toHaveCount(0);
  await expect(page.getByTestId('network-screen')).toHaveAttribute('data-look', look);
};
const openPreferences = async (page: Page) => {
  const button = page.getByTestId('network-settings');
  if (await button.isVisible()) return button.click();
  await page.locator('[data-testid^="look-button"]:visible').click();
  await page.getByTestId('look-more').click();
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
      adult('Lea'),
      adult('Max'),
      adult('Nia'),
      adult('Uma'),
      adult('Ivo'),
      adult('Mira', ASKS),
      { ...adult('Zoe'), noticeAt: null },
      { ...adult('Yan', ASKS), noticeAt: null },
      {
        ...adult('Tim'),
        audience: 'teen',
        // MADP switched teens on, and a parent said yes.
        teenAccess: true,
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
    ...['Avatar Studio', 'Celebration', 'Insights', 'Gaming Center'],
    ...['Knowledge Hub', 'My Notes', 'Discovery Hub', 'Network', 'Messages', 'Jobs'],
    'Community Posts',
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
    ...['celebrations', 'insights', 'games', 'brain', 'reading', 'my-notes', 'learning', 'people'],
    'community-posts',
    'live-now',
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
  // Once, before the first game: what points are for (docs/streaks.md).
  await expect(dialog).toContainText('cannot be redeemed');
  await page.getByTestId('rewards-policy-ok').click();
  await expect(dialog).toHaveCount(0);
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

test('people connect first and write then; no calls and no files', async ({ browser }) => {
  test.setTimeout(120_000);
  const ana = await enter(browser, 'Ana', LISTS, 'network');
  const search = ana.getByTestId('connect-search');
  await search.fill(nameOf('Bo'));
  const card = ana.getByTestId('connect-person').filter({ hasText: nameOf('Bo') });
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('button', { name: 'Message' })).toHaveCount(0);
  await card.getByRole('button', { name: 'Connect' }).click();
  await sendRequest(card.page());
  await expect(card.getByTestId('connect-pending')).toBeVisible();

  const bo = await enter(browser, 'Bo', LISTS, 'network');
  await bo.getByTestId('network-nav-requests').click();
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

  // Stickers yes; nothing offers a file, and one that is pasted or dropped goes nowhere.
  await expect(ana.getByRole('button', { name: 'Stickers', exact: true })).toBeVisible();
  for (const absent of ['Attach files', 'GIF', 'Record a voice message'])
    await expect(ana.getByRole('button', { name: absent, exact: true }), absent).toHaveCount(0);
  await ana
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'demo.txt', mimeType: 'text/plain', buffer: Buffer.from('demo') });
  await expect(ana.getByText(/Files, pictures and recordings can’t be sent here/)).toBeVisible();
});

test('My Space has the activity radar: people around you live, no colleagues', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const page = await enter(browser, 'Ana', LISTS, 'my-space');
  const card = page.getByTestId('myspace-radar');
  await expect(card).toBeVisible();
  // Eva asks Ana while the card is open: a yes brings Eva in without a reload.
  const eva = await enter(browser, 'Eva', LISTS, 'network');
  await eva.getByTestId('connect-search').fill(nameOf('Ana'));
  const ana = eva.getByTestId('connect-person').filter({ hasText: nameOf('Ana') });
  await ana.getByRole('button', { name: 'Connect' }).click();
  await sendRequest(ana.page());
  await expect(ana.getByTestId('connect-pending')).toBeVisible();
  const other = await enter(browser, 'Ana', LISTS, 'network');
  await other.getByTestId('network-nav-requests').click();
  await other.getByRole('button', { name: 'Accept' }).first().click();
  const face = card.getByRole('button', { name: new RegExp(nameOf('Eva')) }).first();
  await expect(face).toBeVisible();
  await expect(card.getByTestId('radar-focus')).toContainText('connected with you');
  await expect(card.getByRole('button', { name: /^Connections/ })).toBeVisible();
  await expect(card.getByText(/colleague/i)).toHaveCount(0);
  await expect(
    card.getByTestId('radar-focus').getByRole('button', { name: 'Message' }),
  ).toBeVisible();
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  expect(fits).toBe(true);
  // Reduced motion: the picture stands still.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(face).toBeVisible();
  expect(
    await page
      .getByTestId('myspace-radar-map')
      .evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0);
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
  await ana.getByLabel('Order', { exact: true }).selectOption('name');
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
  await sendRequest(row.page());
  await expect(row.getByTestId('connect-pending')).toBeVisible();
  const { incoming } = await zoe.ask<{ incoming: { requestId: string }[] }>('GET', 'requests');
  await zoe.ask('POST', `requests/${incoming[0]!.requestId}/respond`, {
    accept: true,
    circle: 'friends',
    clientActionId: randomUUID(),
  });
  await expect(row.getByRole('button', { name: 'Message' })).toBeVisible();
  // In every look it is the same person, and the choice is still there after a reload.
  for (const look of ['gallery', 'split', 'classic', 'orbit', 'world', 'story', 'quick', 'deck']) {
    await pickLook(ana, look);
    // The deck shows one person: with these words it is the one that was asked for.
    await expect(rows.filter({ hasText: nameOf('Zoe') })).toHaveCount(1);
  }
  await ana.reload();
  await expect(ana.getByTestId('network-screen')).toHaveAttribute('data-look', 'deck');
  await pickLook(ana, 'spotlight');
});

test('Network: quick filters, more filters, sections and what somebody prefers', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const ana = await enter(browser, 'Ana', LISTS, 'network');
  // One plain page: no switch between two sides.
  await expect(ana.getByText(/Social S(pace|phere)|CareerSpace/)).toHaveCount(0);
  // The sections are in Classic.
  await pickLook(ana, 'classic');
  await expect(ana.getByTestId('shelf-new')).toBeVisible();

  // A chip finds, "All" clears.
  await ana.getByTestId('chip-new').click();
  await expect(ana.getByRole('heading', { name: /^Results/ })).toBeVisible();
  await expect(ana.getByTestId('shelf-new')).toHaveCount(0);
  await ana.getByTestId('chip-all').click();
  await expect(ana.getByTestId('shelf-new')).toBeVisible();

  // The rest is in a panel that opens when asked for.
  await expect(ana.getByTestId('filters-panel')).toHaveCount(0);
  await ana.getByTestId('more-filters').click();
  await ana.getByTestId('filters-panel').getByPlaceholder('Designer').fill('Nowhere at all');
  await ana.getByTestId('filters-show').click();
  await expect(ana.getByText('Nobody found')).toBeVisible();
  await ana.getByRole('button', { name: 'Remove filter Nowhere at all' }).click();
  await expect(ana.getByTestId('shelf-new')).toBeVisible();

  // Put away for good: not in the row, and not after "other suggestions".
  const row = ana.getByTestId('suggestions');
  const first = row.getByTestId('suggestion').first();
  const name = (await first.getAttribute('aria-label'))!;
  await first.getByRole('button', { name: `Don’t suggest ${name}` }).click();
  await expect(row.getByRole('article', { name, exact: true })).toHaveCount(0);
  await ana.getByTestId('suggestions-refresh').click();
  await expect(row.getByTestId('suggestion').first()).toBeVisible();
  await expect(row.getByRole('article', { name, exact: true })).toHaveCount(0);

  // What somebody prefers is kept with the account.
  await openPreferences(ana);
  await ana.getByRole('button', { name: 'Travel', exact: true }).click();
  await ana.getByTestId('come-up-popular').click();
  await expect(ana.getByTestId('come-up-popular')).toHaveAttribute('aria-pressed', 'false');
  await expect(ana.getByText('Saved', { exact: true }).first()).toBeVisible();
  await ana.reload();
  await openPreferences(ana);
  await expect(ana.getByRole('button', { name: 'Travel', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(ana.getByTestId('come-up-popular')).toHaveAttribute('aria-pressed', 'false');
});

test('Network: each look shows people its own way', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await enter(browser, 'Lea', LISTS, 'network');
  // Nobody chose anything yet: Spotlight, and the next person with one tap.
  await expect(page.getByTestId('network-screen')).toHaveAttribute('data-look', 'spotlight');
  const name = page.getByTestId('spotlight').getByRole('button', { name: 'View profile' });
  await expect(name).toBeVisible();
  const said = await page.getByTestId('spotlight').innerText();
  // The button says who is next, and brings exactly them.
  const next = page.getByTestId('spotlight-next');
  // Read and pressed in one go: suggestions that arrive in between may change who is next.
  const coming = await next.evaluate((b: HTMLElement) => {
    const name = b.querySelector('[data-testid=next-name]')!.textContent!;
    b.click();
    return name;
  });
  await expect(page.getByTestId('spotlight').locator('[aria-live]')).toContainText(coming);
  await expect(next.getByTestId('next-name')).not.toHaveText(coming);
  await expect.poll(() => page.getByTestId('spotlight').innerText()).not.toBe(said);

  await pickLook(page, 'deck');
  const top = page.getByTestId('deck').getByTestId('connect-person');
  const first = await top.getAttribute('aria-label');
  await page.getByTestId('deck-next').click();
  await expect(top).not.toHaveAttribute('aria-label', first!);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(top).toHaveAttribute('aria-label', first!);

  await pickLook(page, 'orbit');
  await expect(page.getByTestId('orbit-picked')).toBeVisible();
  await pickLook(page, 'story');
  await expect(page.getByRole('heading', { name: 'Your story so far' })).toBeVisible();
  await pickLook(page, 'world');
  await expect(page.getByTestId('world')).toBeVisible();

  // Carousel: the arrow keys turn it. Passport and Bubbles show everyone; a bubble opens in its place.
  await pickLook(page, 'carousel');
  const middle = page.getByTestId('carousel').getByTestId('connect-person');
  const before = (await middle.getAttribute('aria-label'))!;
  await page.getByTestId('carousel-next').focus();
  await page.keyboard.press('ArrowRight');
  await expect(middle).not.toHaveAttribute('aria-label', before);
  await page.keyboard.press('ArrowLeft');
  await expect(middle).toHaveAttribute('aria-label', before);
  await pickLook(page, 'passport');
  await expect(page.getByRole('article', { name: before }).first()).toBeVisible();
  await pickLook(page, 'bubbles');
  await page.getByTestId('bubbles').getByRole('button', { name: before }).first().click();
  const open = page.getByRole('article', { name: before });
  await expect(open.getByRole('button', { name: 'View profile' })).toBeVisible();
  await open.getByRole('button', { name: `Close ${before}` }).click();
  await expect(open).toHaveCount(0);

  // Side by Side: who was tapped, with a way to the whole profile.
  await pickLook(page, 'split');
  const row = page.getByTestId('connect-person').nth(1);
  const who = (await row.getAttribute('aria-label'))!;
  await row.getByRole('button', { name: who }).first().click();
  await expect(page.getByTestId('split-detail').getByRole('heading', { name: who })).toBeVisible();
});

test('Jobs: one posts in seven steps, another asks and applies, and only the poster sees who', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const title = `Garden helper ${RUN}`;
  const boss = await enter(browser, 'Nia', LISTS, 'jobs');
  await boss.getByTestId('jobs-side-hire').click();
  await boss.getByTestId('jobs-tab-post').click();
  const next = boss.getByTestId('post-next');
  await boss.getByTestId('company-me').click();
  await next.click();
  // Nothing goes on while something needed is missing.
  await next.click();
  await expect(boss.locator('[data-field="title"][data-bad]')).toBeVisible();
  await boss.locator('#job-title').fill(title);
  await boss.locator('#job-category').selectOption('other');
  await boss.locator('#job-type').selectOption('part_time');
  await boss.getByRole('button', { name: 'Work from office', exact: true }).click();
  await boss.locator('#job-country').selectOption('IN');
  await boss.locator('#job-state').fill('Maharashtra');
  await boss.locator('#job-city').fill('Pune');
  await next.click();
  await boss.locator('.ProseMirror').first().fill('Two mornings a week: water, cut and plant.');
  await next.click();
  await next.click();
  // Nobody can hand in a file, on either side.
  await expect(boss.locator('input[type=file]')).toHaveCount(0);
  await next.click();
  await next.click();
  await boss.getByTestId('job-submit').click();
  await expect(boss.getByTestId('post-done')).toBeVisible();

  const page = await enter(browser, 'Max', LISTS, 'jobs');
  await page.getByTestId('job-search').fill(title);
  await expect(page.getByTestId('job-results')).toContainText('1 job');
  await page.getByRole('button', { name: title, exact: true }).click();
  await page.getByTestId('job-comment-text').fill('Are the tools there?');
  await page.getByTestId('job-comment-send').click();
  await expect(page.getByTestId('job-comment').first()).toContainText('Are the tools there?');
  await expect(page.getByTestId('job-applications')).toHaveCount(0);
  await page.getByTestId('job-apply-open').first().click();
  await page.locator('#job-email').fill('max@example.invalid');
  await page.locator('#job-mobile').fill('+91 98000 00000');
  await page.locator('#job-place').fill('Pune, India');
  await page.getByTestId('apply-next').click();
  const form = page.getByTestId('apply-form');
  await expect(form.locator('input[type=file]')).toHaveCount(0);
  for (let i = 0; i < 5 && !(await page.getByTestId('apply-send').isVisible()); i++) {
    for (const input of await form.locator('input[type=text], textarea').all())
      if (!(await input.inputValue())) await input.fill('I grew up on a farm');
    await page.getByTestId('apply-next').click();
  }
  await page.getByTestId('apply-sure').check();
  await page.getByTestId('apply-send').click();
  await expect(page.getByTestId('apply-ref')).toContainText('SC-');

  await boss.getByTestId('jobs-tab-my-jobs').click();
  await boss
    .getByTestId('my-posted')
    .filter({ hasText: title })
    .getByTestId('job-applicants')
    .click();
  await boss.getByTestId('applicant').first().getByRole('button').first().click();
  await expect(boss.getByTestId('applicant-detail')).toContainText('I grew up on a farm');
  await boss.getByTestId('applicant-shortlist').click();
  await page.getByTestId('jobs-tab-applications').click();
  await expect(page.getByTestId('my-application').filter({ hasText: title })).toContainText(
    'Shortlisted',
  );
});

test('Community Posts: MADP writes, members react and comment, and a deleted post is gone', async ({
  browser,
}) => {
  const posts = (path = '') => `admin/community-posts${path}`;
  const all = await call<{ communityId: string; name: string; careful: boolean }[]>(
    'GET',
    posts('/communities'),
    MADP,
  );
  const patient = all.find((c) => c.careful)!;
  const title = `Demo news ${RUN}`;
  const { postId } = await call<{ postId: string }>('POST', posts(), MADP, {
    format: 'post',
    everyone: false,
    communityIds: [patient.communityId],
    title,
    text: 'Something new for everybody.',
    media: [],
    links: [{ label: 'Read more', url: 'https://example.com/news' }],
    pinned: false,
    comments: true,
    alert: false,
    when: 'now',
  });

  const page = await enter(browser, 'Max', LISTS, 'community-posts');
  // Whoever it is for, every adult reads it, and nobody can write a post.
  await expect(page.getByTestId('cp-communities')).toContainText(patient.name);
  const post = page.getByTestId('cp-post').filter({ hasText: title });
  await expect(post).toBeVisible();
  await expect(post.getByTestId('cp-link')).toHaveAttribute('href', 'https://example.com/news');
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await post.getByTestId('cp-like').click();
  await expect(post.getByTestId('cp-like')).toHaveAttribute('aria-pressed', 'true');
  await post.getByTestId('cp-save').click();
  // Here they are told first that their name shows.
  await post.getByTestId('cp-comment-open').click();
  await post.getByTestId('cp-comment-text').fill('Good to know');
  await post.getByTestId('cp-comment-send').click();
  await expect(post.getByTestId('cp-comment')).toHaveCount(0);
  await post.getByTestId('cp-name-ok').click();
  await expect(post.getByTestId('cp-comment')).toContainText('Good to know');
  await page.getByTestId('cp-tab-saved').click();
  await expect(page.getByTestId('cp-post').filter({ hasText: title })).toBeVisible();
  await page.getByTestId('cp-tab-all').click();
  await page.getByTestId('cp-search').fill(title);
  await expect(page.getByTestId('cp-post')).toHaveCount(1);
  await expect(page.getByTestId('cp-post')).toContainText(title);

  const { comments, reactions } = await call<{
    comments: number;
    reactions: Record<string, number>;
  }>('GET', posts(`/${postId}`), MADP);
  expect({ comments, reactions }).toEqual({ comments: 1, reactions: { like: 1 } });
  await call('POST', posts('/delete'), MADP, { ids: [postId] });
  await page.reload();
  await expect(page.getByTestId('community-posts-screen')).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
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
  await page.getByLabel('Order', { exact: true }).selectOption('name');
  await page.getByTestId('letter-bar').getByRole('button', { name: 'B', exact: true }).click();
  const row = page.getByTestId('connect-person').filter({ hasText: nameOf('Bo') });
  await row.getByRole('button', { name: 'Connect' }).click();
  await sendRequest(row.page());
  await expect(row.getByTestId('connect-pending')).toBeVisible();
  // Neither the panel nor what Connect is stands anywhere.
  await expect(row).not.toContainText(/panel|madp/i);

  const bo = await enter(browser, 'Bo', LISTS, 'network');
  await bo.getByTestId('network-nav-requests').click();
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
  await page.getByTestId('edit-interests').click();
  const box = page.getByRole('dialog').getByRole('textbox', { name: 'Something else you enjoy' });
  await box.fill(`Demo hiking ${RUN}`);
  await box.press('Enter');
  await page.getByTestId('profile-save').click();
  await expect(page.getByTestId('profile-block-interests')).toContainText(`Demo hiking ${RUN}`);
  await page.getByTestId('profile-preview').click();
  await expect(page.getByTestId('preview-as')).toContainText(`Demo hiking ${RUN}`);
  await expect(page.getByTestId('preview-as').getByTestId('profile-edit')).toHaveCount(0);
});

test('somebody new completes the profile step by step, with a draft and own privacy', async ({
  browser,
}) => {
  const page = await enter(browser, 'Nia');
  await go(page, 'profile');
  await page.getByTestId('complete-profile').click();
  await page.getByLabel('You in one line').fill(`Demo baker ${RUN}`);
  await page.getByTestId('studio-next').click();
  await page.getByTestId('studio-skip').click();
  await expect(page.getByTestId('studio-identity')).toBeVisible();
  await page.getByTestId('studio-next').click();
  await expect(page.getByTestId('studio-basic')).toBeVisible();
  // Basic information is saved line by line, for the person alone.
  await page.getByTestId('basic-add-city').click();
  await page.locator('#basic-city').fill('Pune');
  await page.getByTestId('basic-save').click();
  await expect(page.getByTestId('basic-line-city')).toContainText('Pune');
  // Left halfway, nothing is published; the draft is there after a reload.
  await page.getByTestId('studio-draft').click();
  await expect(page.getByTestId('profile-studio')).toHaveCount(0);
  await expect(page.getByTestId('profile-hero')).not.toContainText(`Demo baker ${RUN}`);
  await page.reload();
  await page.getByTestId('complete-profile').click();
  await expect(page.getByTestId('basic-line-city')).toContainText('Pune');
  for (const step of ['skills', 'experience', 'availability', 'interests', 'privacy']) {
    await page.getByTestId('studio-next').click();
    await expect(page.getByTestId(`studio-${step}`)).toBeVisible();
  }
  await page.getByTestId('privacy-location-connections').click();
  await page.getByTestId('studio-next').click();
  await expect(page.getByTestId('studio-preview')).toBeVisible();
  await page.getByTestId('studio-publish').click();
  await page.getByTestId('studio-done').click();
  await expect(page.getByTestId('profile-hero')).toContainText(`Demo baker ${RUN}`);
  // Somebody who is not connected sees the line, not the city.
  const max = await enter(browser, 'Max', LISTS, 'network');
  await max.getByTestId('connect-search').fill(nameOf('Nia'));
  await max
    .getByTestId('connect-person')
    .filter({ hasText: `Demo baker ${RUN}` })
    .getByRole('button', { name: nameOf('Nia'), exact: true })
    .click();
  await expect(max.getByTestId('connect-profile-page')).toContainText(`Demo baker ${RUN}`);
  await expect(max.getByTestId('connect-profile-page')).not.toContainText('Pune');
});

test('a status is private unless it is made public; public ones are found by everybody', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const share = async (page: Page, words: string, open = false) => {
    await page.getByRole('button', { name: 'New status' }).first().click();
    const box = page.getByRole('dialog', { name: 'New status' });
    await expect(box.getByTestId('audience-connections')).toBeChecked();
    await expect(box.getByTestId('audience-sentence')).toContainText('only be visible to your');
    if (open) {
      await box.getByTestId('audience-public').click();
      await expect(box.getByTestId('audience-sentence')).toContainText('visible to everyone');
    }
    await box.getByLabel('Status text').fill(words);
    await box.getByRole('button', { name: 'Post status' }).click();
    await expect(box).toHaveCount(0);
  };
  const lea = await enter(browser, 'Lea');
  await share(lea, `Private ${RUN}`);
  await share(lea, `Public ${RUN}`, true);
  const max = await enter(browser, 'Max');
  const tile = max.getByTestId('public-status').filter({ hasText: nameOf('Lea') });
  await expect(tile).toHaveCount(1);
  await expect(tile).toContainText(`Public ${RUN}`);
  await tile.click();
  const viewer = max.getByRole('dialog', { name: `${nameOf('Lea')}'s status` });
  await viewer.getByRole('button', { name: 'Pause' }).click();
  await expect(viewer).toContainText(`Public ${RUN}`);
  // One status and not the other; a like, and no message before they are connected.
  await expect(viewer).not.toContainText(`Private ${RUN}`);
  await expect(viewer.getByLabel('Reply privately')).toHaveCount(0);
  await viewer.getByRole('button', { name: 'Like', exact: true }).click();
  await expect(viewer.getByRole('button', { name: 'Unlike' })).toBeVisible();
  await viewer.getByRole('button', { name: 'See profile and connect' }).click();
  await expect(max.getByTestId('connect-profile-page')).toContainText(nameOf('Lea'));
});

test('the blue tick comes when Work, Social and Spare time are complete', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await enter(browser, 'Lea');
  const token = page.waitForRequest((r) => r.url().includes('/v1/me/profile/completion'));
  await page.reload();
  const auth = (await token).headers().authorization!;
  const save = async (method: string, path: string, body: unknown) => {
    const r = await fetch(`${API}/v1/${path}`, {
      method,
      headers: { authorization: auth, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(r.ok, `${path}: ${await r.clone().text()}`).toBe(true);
  };
  const card = page.getByTestId('profile-completion');
  await expect(card).toContainText('All done brings the blue tick');
  await expect(card.getByTestId('part-work')).toContainText('of 3');
  await save('PATCH', 'me/profile/full', {
    headline: 'Demo gardener',
    bio: 'I like demo plants.',
    location: 'Demo City',
    skills: ['Gardening', 'Cooking', 'Painting'],
    interests: ['Plants', 'Hiking', 'Chess'],
    languages: [{ name: 'Hindi', proficiency: 'native' }],
    experience: [
      {
        id: randomUUID(),
        title: 'Gardener',
        company: 'Demo Garden',
        location: '',
        employmentType: null,
        workplace: null,
        start: { year: 2020, month: 1 },
        end: null,
        description: '',
      },
    ],
  });
  await save('PUT', 'me/avatar', {
    image:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  });
  await page.reload();
  await expect(card.getByTestId('part-work')).toContainText('Completed');
  await expect(card.getByTestId('part-social')).toContainText('Completed');
  // The last step is the avatar, one tap away.
  await card.getByRole('button', { name: 'Create your avatar' }).click();
  await page.getByRole('radio', { name: 'Ananya' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await go(page, 'network-home');
  const moment = page.getByTestId('tick-moment');
  await expect(moment).toContainText('not an identity check');
  await page.getByRole('button', { name: 'Great' }).click();
  await expect(moment).toHaveCount(0);
  await expect(card).toContainText('Your profile is complete');
  await page.reload();
  await expect(card).toContainText('Your profile is complete');
  await expect(moment).toHaveCount(0);
  // Others see it in the list and on the profile.
  const max = await enter(browser, 'Max', LISTS, 'network');
  await max.getByTestId('connect-search').fill(nameOf('Lea'));
  const found = max.getByTestId('connect-person').filter({ hasText: nameOf('Lea') });
  await expect(found.getByTestId('blue-tick')).toBeVisible();
});

test('sounds, quiet times and the look have settings of their own', async ({ browser }) => {
  const page = await enter(browser, 'Ana');
  await go(page, 'settings');
  await settings(page, 'notifications');
  await expect(page.getByTestId('connect-notifications').getByRole('switch').first()).toBeVisible();
  await settings(page, 'look');
  await expect(page.getByRole('radio', { name: /dark/i }).first()).toBeVisible();
  await settings(page, 'icons');
  await expect(page.getByTestId('icon-studio-locked')).toHaveCount(0);
  // Nothing of the settings lies over something else.
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(wide).toBeLessThanOrEqual(1);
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

test('agreeing to the terms is joining, in one step', async ({ browser }) => {
  for (const [who, panel] of [
    ['Zoe', LISTS],
    ['Yan', ASKS],
  ] as const) {
    const page = await enter(browser, who, panel, undefined, false);
    await expect(page.getByTestId('terms-joins')).toContainText('name, photo and city');
    await expect(page.getByTestId('terms-agree')).toHaveText(/Agree and join/);
    await expect(page.getByTestId('terms-agree')).toBeInViewport({ ratio: 1 });
    await page.getByTestId('terms-box').check();
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${process.env.SHOTS}/${test.info().project.name}-${who}.png`,
      });
    await page.getByTestId('terms-agree').click();
    await expect(page.getByTestId('connect-home')).toBeVisible();
    await expect(page.getByTestId('connect-join')).toHaveCount(0);
  }
});

test('teens, where MADP has them on, get games and no other people', async ({ browser }) => {
  const early = await enter(browser, 'Tim', LISTS, undefined, false);
  await expect(early.getByText('Your parent or guardian needs to agree')).toBeVisible();
  await expect(early.getByRole('checkbox')).toHaveCount(0);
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

/** A stand-in for a panel's dashboard: the frame, and the numbers its own server gave it (Connect.jsx there). */
async function dashboard(browser: Browser, who: string, news: object) {
  const { url } = await call<{ url: string }>('POST', 'launch', keys[LISTS]!, {
    externalUserId: id(who),
    terms: { version: SAM_TERMS_VERSION, acceptedAt: new Date().toISOString() },
  });
  // The dashboard's address is made up, and SampConnect may run on this machine: Chrome asks before that.
  const context = await browser.newContext({ permissions: ['local-network-access'] });
  const page = await context.newPage();
  await page.route('https://panel.example.invalid/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Demo dashboard</title><style>body{margin:0}iframe{border:0;width:100vw;height:100vh}</style>
        <iframe src="${url}"></iframe><script>
        window.news = ${JSON.stringify(news)}; window.asked = [];
        window.tell = () => frames[0].postMessage({ type: 'connect:panel', ...window.news }, '*');
        addEventListener('message', (e) => { if (e.data?.type !== 'connect:panel') return; asked.push(e.data);
          if (e.data.ask === 'read') news.items.forEach((i) => { i.isNew = false; });
          window.tell(); });</script>`,
    }),
  );
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/')) sent.push(`${r.url()} ${r.postData() ?? ''}`);
  });
  await page.goto('https://panel.example.invalid/');
  return { page, app: page.frameLocator('iframe'), sent };
}
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

test('a new survey of the panel is told in the bell and once as a pop-up, and opens in the panel', async ({
  browser,
}) => {
  const news = {
    on: true,
    panel: 'Demo panel',
    items: [
      { kind: 'survey', count: 2, at: ago(1), isNew: true },
      { kind: 'profile', count: 1, at: ago(3), isNew: true },
    ],
  };
  const { page, app, sent } = await dashboard(browser, 'Uma', news);
  const popup = app.getByTestId('notification-banner');
  await expect(popup).toContainText('2 new surveys available', { timeout: 20_000 });
  await expect(popup).toContainText('new profile to complete');
  await expect(popup).toHaveCount(1);
  await popup.getByRole('button', { name: 'Dismiss' }).click();

  const bell = app.getByTestId('notification-bell');
  await expect(bell).toHaveAccessibleName(/2 unread/);
  await bell.click();
  const rows = app.getByTestId('panel-news');
  await expect(rows).toHaveCount(2);
  await rows.first().getByRole('button').click();
  const asked = () => page.evaluate(() => (window as unknown as { asked: object[] }).asked);
  await expect.poll(asked).toContainEqual({ type: 'connect:panel', ask: 'open', kind: 'survey' });

  // Another one within half an hour waits in the bell.
  await page.evaluate((at) => {
    const w = window as unknown as { news: typeof news; tell(): void };
    w.news.items[0] = { kind: 'survey', count: 3, at, isNew: true };
    w.tell();
  }, new Date().toISOString());
  await bell.click();
  await expect(rows.first()).toContainText('3 new surveys available');
  await app.getByRole('button', { name: 'Mark all read' }).first().click();
  await expect(bell).toHaveAccessibleName('Notifications');
  await page.waitForTimeout(4000);
  await expect(popup).toHaveCount(0);
  // Nothing about it went to SampConnect's server.
  expect(sent.join(' ')).not.toMatch(/panel-news|connect:panel|new surveys/);
});

test('the pop-up can be switched off, and says nothing where the panel has it off', async ({
  browser,
  isMobile,
}) => {
  const item = { kind: 'survey', count: 1, at: ago(1), isNew: true };
  const off = await dashboard(browser, 'Ivo', { on: false, panel: null, items: [item] });
  await expect(off.app.getByTestId('notification-bell')).toBeVisible({ timeout: 20_000 });
  await off.page.waitForTimeout(4000);
  await expect(off.app.getByTestId('notification-banner')).toHaveCount(0);
  await expect(off.app.getByTestId('notification-bell')).toHaveAccessibleName('Notifications');

  const on = await dashboard(browser, 'Ivo', { on: true, panel: null, items: [] });
  await expect(on.app.getByTestId('notification-bell')).toBeVisible({ timeout: 20_000 });
  await on.page.frames()[1]!.goto('/app?s=settings');
  await on.app.getByTestId(`settings-${isMobile ? 'tab' : 'nav'}-notifications`).click();
  await on.app.getByRole('switch', { name: 'New surveys and profiles' }).click();
  await on.page.evaluate((i) => {
    const w = window as unknown as { news: { items: object[] }; tell(): void };
    w.news.items = [i];
    w.tell();
  }, item);
  await expect(on.app.getByTestId('notification-bell')).toHaveAccessibleName(/1 unread/);
  await on.page.waitForTimeout(4000);
  await expect(on.app.getByTestId('notification-banner')).toHaveCount(0);
  // A panel with health data is never named.
  await on.app.getByTestId('notification-bell').click();
  await expect(on.app.getByTestId('panel-news')).toContainText('your panel');
});

test('a teen hears of it too, above the games, and has a switch for it', async ({ browser }) => {
  const { app } = await dashboard(browser, 'Tim', {
    on: true,
    panel: 'Demo panel',
    items: [{ kind: 'survey', count: 1, at: ago(1), isNew: true }],
  });
  await expect(app.getByTestId('connect-teen')).toBeVisible({ timeout: 20_000 });
  await expect(app.getByTestId('panel-news')).toContainText('New survey available');
  await expect(app.getByTestId('notification-banner')).toContainText('New survey available', {
    timeout: 10_000,
  });
  await app.getByRole('button', { name: 'Settings' }).click();
  await expect(app.getByRole('switch', { name: 'New surveys and profiles' })).toBeChecked();
});

test('without the dashboard a member gets no sign-in', async ({ page }) => {
  await page.goto('/app?connect=1');
  await expect(page.getByRole('heading', { name: 'Open SampConnect again' })).toBeVisible();
  await expect(page.locator('input[type=password]')).toHaveCount(0);
});

test('two members who don’t know each other: seen online, challenged, in a game', async ({
  browser,
}) => {
  const [a, b] = await Promise.all([enter(browser, 'Ana'), enter(browser, 'Bo')]);
  for (const p of [a, b]) {
    const policy = p.getByTestId('rewards-policy-ok');
    await p.addLocatorHandler(policy, () => policy.click(), { noWaitAfter: true });
  }
  await b.goto('/app?s=brain');
  await b.getByTestId('open-arena').click();
  await b.getByTestId('online-players').waitFor();
  // Bo's own name in games, as others see it.
  const name = await b
    .getByTestId('arena-prefs')
    .getByText(/^\w+ \w+ \d{4}$/)
    .innerText();
  await go(a, 'games');
  await a.getByTestId('open-arena').click();
  await a.getByTestId('player-search').fill(name);
  const row = a.getByTestId('online-player').filter({ hasText: name });
  await expect(row).toHaveAttribute('data-state', 'available');
  await row.getByTestId('challenge-player').click();
  await a.getByTestId('pick-tictactoe').first().click();
  await b.getByTestId('challenge-card').waitFor();
  await expect(b.getByText(nameOf('Ana'))).toHaveCount(0);
  if (process.env.SHOTS) await b.screenshot({ path: `${process.env.SHOTS}/panel-challenge.png` });
  await b.getByTestId('challenge-accept').click();
  await Promise.all([a, b].map((p) => p.getByTestId('game-room').waitFor()));
  if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}/panel-game.png` });
  await Promise.all([a, b].map((p) => p.context().close()));
});

test('a private room is sent to a member with one press, and Join opens it', async ({
  browser,
}) => {
  const [a, b] = await Promise.all([enter(browser, 'Eva'), enter(browser, 'Lea')]);
  for (const p of [a, b]) {
    const policy = p.getByTestId('rewards-policy-ok');
    await p.addLocatorHandler(policy, () => policy.click(), { noWaitAfter: true });
    await go(p, 'games');
    await p.getByTestId('open-arena').click();
  }
  const name = await b
    .getByTestId('arena-prefs')
    .getByText(/^\w+ \w+ \d{4}$/)
    .innerText();
  await a.getByTestId('room-private').click();
  await a.getByTestId('room-create').click();
  await a.getByTestId('send-room-search').fill(name);
  const row = a.getByTestId('send-room-player').filter({ hasText: name });
  await row.getByTestId('send-room-send').click();
  await expect(row.getByTestId('send-room-sent')).toBeVisible();
  // Strangers read player names only.
  await expect(b.getByTestId('challenge-card')).toContainText('invites you to play');
  await expect(b.getByText(nameOf('Eva'))).toHaveCount(0);
  await b.getByTestId('challenge-accept').click();
  await Promise.all([a, b].map((p) => p.getByTestId('match-players').waitFor()));
  await Promise.all([a, b].map((p) => p.context().close()));
});

test('members meet in a battle room and begin when both are ready', async ({ browser }) => {
  const [a, b] = await Promise.all([enter(browser, 'Ana'), enter(browser, 'Bo')]);
  for (const p of [a, b]) {
    const policy = p.getByTestId('rewards-policy-ok');
    await p.addLocatorHandler(policy, () => policy.click(), { noWaitAfter: true });
    await go(p, 'games');
    await p.getByTestId('open-arena').click();
    await p.getByTestId('tile-battle').click();
    await p.getByTestId('battle-3').click();
    await p.getByTestId('battle-game').click();
    await p.getByTestId('pick-ludo').click();
    await p.getByTestId('battle-go').click();
    await p.getByTestId('battle-lobby').waitFor();
  }
  await expect(a.getByTestId('battle-count')).toHaveText('2 of 3 here');
  await expect(a.getByText(nameOf('Bo'))).toHaveCount(0);
  if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}/panel-lobby.png` });
  await a.getByTestId('battle-ready').click();
  await b.getByTestId('battle-ready').click();
  await Promise.all([a, b].map((p) => p.getByTestId('match-countdown').waitFor()));
  await Promise.all([a, b].map((p) => p.context().close()));
});

test('members stay together in a gaming party, by player name only', async ({ browser }) => {
  const [a, b] = await Promise.all([enter(browser, 'Ana'), enter(browser, 'Bo')]);
  for (const p of [a, b]) {
    const policy = p.getByTestId('rewards-policy-ok');
    await p.addLocatorHandler(policy, () => policy.click(), { noWaitAfter: true });
    await go(p, 'games');
    await p.getByTestId('open-arena').click();
    await p.getByTestId('tile-party').click();
  }
  await a.getByTestId('party-create').click();
  const code = await a.getByTestId('party-code-text').innerText();
  await b.getByTestId('party-code').fill(code);
  await b.getByTestId('party-code-join').click();
  await expect(a.getByTestId('party-member')).toHaveCount(2);
  await expect(a.getByText(nameOf('Bo'))).toHaveCount(0);
  if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}/panel-party.png` });
  // Who is in it has a gaming profile, and no way to who they are.
  await a
    .getByTestId('party-member')
    .filter({ hasNotText: 'You' })
    .getByRole('button')
    .first()
    .click();
  await a.getByTestId('gaming-profile').waitFor();
  await expect(a.getByText(nameOf('Bo'))).toHaveCount(0);
  await a.keyboard.press('Escape');
  await a.getByTestId('party-play-games').click();
  await a.getByTestId('pick-tictactoe').first().click();
  await a.getByTestId('game-room').or(a.getByTestId('battle-lobby')).first().waitFor();
  await b.getByTestId('party-enter').click();
  await Promise.all([a, b].map((p) => p.getByTestId('game-room').waitFor()));
  await Promise.all([a, b].map((p) => p.context().close()));
});

for (const [game, clock] of [
  ['puckclash', /^1:5\d$/],
  ['gridrivals', 'Lap 1 of 3'],
  ['lastbot', /^0:\d\d$/],
  ['tagtitans', /^\d:\d\d$/],
  ['tankarena', /^\d:\d\d$/],
  ['paintwars', /^\d:\d\d$/],
  ['headfootball', /^\d:\d\d$/],
  ['kingdomcards', /^\d:\d\d$/],
  ['hexempire', /^\d:\d\d$/],
  ['kitchenrush', /^\d:\d\d$/],
  ['beatstage', /^\d:\d\d$/],
] as const)
  test(`members play a live game against each other: ${game}`, async ({ browser }) => {
    const [a, b] = await Promise.all([enter(browser, 'Ana'), enter(browser, 'Bo')]);
    for (const p of [a, b]) {
      const policy = p.getByTestId('rewards-policy-ok');
      await p.addLocatorHandler(policy, () => policy.click(), { noWaitAfter: true });
      await go(p, 'games');
      await p.getByTestId('find-opponent-game').click();
      await p.getByTestId(`pick-${game}`).click();
    }
    for (const p of [a, b]) {
      // The clock runs: the server hears from both.
      await expect(p.getByTestId('live-board').locator('.t')).toHaveText(clock, {
        timeout: 15_000,
      });
      await expect(p.getByText(nameOf(p === a ? 'Bo' : 'Ana'))).toHaveCount(0);
    }
    await a.getByTestId('match-countdown').waitFor({ state: 'detached' });
    if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}/panel-${game}.png` });
    await Promise.all([a, b].map((p) => p.context().close()));
  });
