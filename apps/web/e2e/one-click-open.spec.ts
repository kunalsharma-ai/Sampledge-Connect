import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

/**
 * One-click opening (docs/applications.md → One-click opening), for real in a browser: My Applications opens a
 * stand-in SampBidx signed in, for two people of two companies, and a link of another person asks first.
 * SHOTS=<folder> also saves screenshots.
 */
const API = process.env.API_URL ?? 'http://localhost:8080/api';
const WEB = process.env.WEB_URL ?? 'http://localhost:8080';
const PASSWORD = 'a long enough password';
const run = randomUUID().slice(0, 8);
const APP = 'https://sampbidx.example.com';
let operator = '';
let key = '';
/** What the stand-in saw: the Origin header of each opening. */
const origins: (string | undefined)[] = [];
const moduleKeys: Record<string, string> = {};

const call = async <T>(method: string, path: string, body: unknown, token?: string): Promise<T> => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
};
const shot = async (page: Page, name: string, project: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.SHOTS}/${project}-${name}.png` });
};

/** SampBidx's own accounts: found by its own ids, never by email. */
const ACCOUNTS: Record<string, { name: string; company: string }> = {
  [`c1-${run}/101`]: { name: 'Kunal Sharma', company: 'Acme Research' },
  [`c1-${run}/102`]: { name: 'Manish Arora', company: 'Acme Research' },
  [`c2-${run}/101`]: { name: 'Manish Arora', company: 'Birla Foods' },
};

/** The stand-in app behind its https address: takes the POST, swaps the code on "its server", shows who it is. */
const openContext = async (browser: Browser, info: TestInfo) => {
  const context = await browser.newContext({ ...info.project.use, deviceScaleFactor: 2 });
  await context.route(`${APP}/**`, async (route) => {
    const req = route.request();
    origins.push((await req.allHeaders()).origin);
    const code = new URLSearchParams(req.postData() ?? '').get('code') ?? '';
    const who = await call<{ externalOrgId: string; externalUserId: string }>(
      'POST',
      '/v1/partner/open/exchange',
      { code },
      key,
    ).catch(() => null);
    const a = who && ACCOUNTS[`${who.externalOrgId}/${who.externalUserId}`];
    await route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>SampBidx</title><meta name="viewport" content="width=device-width">
        <body style="margin:0;font-family:system-ui;background:#f4f6fa;color:#172033">
        <header style="background:#1d4ed8;color:#fff;padding:18px 28px;font-size:20px;font-weight:700">SampBidx (stand-in for this test)</header>
        <main style="padding:28px"><h1 style="font-size:24px">${a ? `Signed in as ${a.name}` : 'Not signed in'}</h1>
        <p>${a ? a.company : ''}</p></main></body>`,
    });
  });
  return context;
};
const signIn = async (page: Page, org: string, user: string) => {
  const t = await call<{ url: string }>(
    'POST',
    '/v1/integration/launch',
    { user: { externalUserId: user }, view: 'tab', mode: 'full' },
    moduleKeys[org],
  );
  await page.goto(t.url);
  await page.waitForURL(/\/app/);
  // The welcome plays over the first screen after signing in.
  const skip = page.getByRole('button', { name: 'Skip' });
  await skip.click({ timeout: 8_000 }).catch(() => undefined);
  await page.goto('/app?s=apps');
};
const card = (page: Page) => page.getByRole('listitem').filter({ hasText: 'SampBidx' }).first();

test.beforeAll(async () => {
  operator = `operator-${run}@hq.test`;
  const out = execFileSync(
    'node',
    ['dist/platform/console-admin-cli.js', '--email', operator, '--name', 'Console Tester'],
    { cwd: resolve(import.meta.dirname, '../../api'), encoding: 'utf8' },
  );
  const { accessToken } = await call<{ accessToken: string }>('POST', '/v1/auth/login', {
    console: true,
    email: operator,
    password: /password[^:]*:\s*(\S+)/i.exec(out)![1]!,
    newPassword: PASSWORD,
    device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
  });
  key = (
    await call<{ partnerKey: string }>(
      'POST',
      '/v1/platform/partners',
      { product: 'sampbidx' },
      accessToken,
    )
  ).partnerKey;
  for (const [id, name] of [
    ['c1', 'Acme Research'],
    ['c2', 'Birla Foods'],
  ] as const) {
    const r = await call<{ moduleKey: { connectApiKey: string } }>(
      'PUT',
      `/v1/partner/orgs/${id}-${run}`,
      {
        name: `${name} ${run}`,
        owner: { externalUserId: 'owner', email: `owner-${id}-${run}@test.test`, name: 'Owner' },
      },
      key,
    );
    moduleKeys[id] = r.moduleKey.connectApiKey;
    await call(
      'PUT',
      `/v1/partner/orgs/${id}-${run}/people`,
      {
        people: Object.entries(ACCOUNTS)
          .filter(([k]) => k.startsWith(`${id}-`))
          .map(([k, a]) => ({
            externalUserId: k.split('/')[1],
            name: a.name,
            email: `${a.name.split(' ')[0]!.toLowerCase()}-${run}@test.test`,
          })),
      },
      key,
    );
  }
  await call('PUT', '/v1/partner/me/open', { openUrl: `${APP}/sampconnect/open` }, key);
});
test('one click opens each person’s own account', async ({ browser }, info) => {
  test.setTimeout(150_000);
  for (const [org, user, name, company] of [
    ['c1', '101', 'Kunal Sharma', 'Acme Research'],
    ['c1', '102', 'Manish Arora', 'Acme Research'],
    ['c2', '101', 'Manish Arora', 'Birla Foods'],
  ] as const) {
    const context = await openContext(browser, info);
    const page = await context.newPage();
    await signIn(page, org, user);
    await expect(card(page)).toContainText('One-click sign-in');
    await expect(card(page)).toContainText('Opens with one click');
    if (user === '101' && org === 'c1') await shot(page, '1-my-applications', info.project.name);
    const [opened] = await Promise.all([
      context.waitForEvent('page'),
      card(page).getByRole('button', { name: 'Open', exact: true }).click(),
    ]);
    await expect(opened.getByRole('heading', { name: `Signed in as ${name}` })).toBeVisible();
    await expect(opened.getByText(company)).toBeVisible();
    await shot(opened, `2-opened-${org}-${user}`, info.project.name);
    await context.close();
  }
  // The apps refuse any other Origin, `null` included.
  expect(new Set(origins)).toEqual(new Set([new URL(WEB).origin]));
});

test('another person’s link asks before it opens their account', async ({ browser }, info) => {
  const t = await call<{ url: string }>(
    'POST',
    '/v1/integration/launch',
    { user: { externalUserId: '102' } },
    moduleKeys.c1,
  );
  const manish = await call<{ accessToken: string }>('POST', '/v1/auth/launch/exchange', {
    code: new URLSearchParams(t.url.split('#')[1]).get('code'),
    device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
  });
  const apps = await fetch(`${API}/v1/apps`, {
    headers: { authorization: `Bearer ${manish.accessToken}` },
  }).then((r) => r.json() as Promise<{ apps: { id: string; name: string }[] }>);
  const link = await call<{ url: string }>(
    'POST',
    `/v1/apps/${apps.apps.find((a) => a.name === 'SampBidx')!.id}/launch`,
    {},
    manish.accessToken,
  );
  const context = await openContext(browser, info);
  const page = await context.newPage();
  await signIn(page, 'c1', '101');
  await page.goto('about:blank');
  await page.goto(link.url);
  await expect(page.getByTestId('open-as')).toContainText('Open SampBidx as Manish Arora?');
  await shot(page, '3-open-as-someone-else', info.project.name);
  await page.getByRole('button', { name: 'Open as Manish Arora' }).click();
  await expect(page.getByRole('heading', { name: 'Signed in as Manish Arora' })).toBeVisible();
  await context.close();
});

test('the Console makes a code for a client with its own copy', async ({ browser }, info) => {
  test.skip(info.project.name === 'phone', 'the Console is a computer screen');
  const context = await openContext(browser, info);
  const page = await context.newPage();
  await page.goto('/console');
  await page.getByLabel(/email/i).first().fill(operator);
  await page.locator('input[type=password]').first().fill(PASSWORD);
  await page.getByRole('button', { name: /^sign in/i }).click();
  await page
    .getByRole('button', { name: /Platform configuration/ })
    .first()
    .click();
  await page.getByRole('tab', { name: 'Connected apps' }).click();
  const bidx = page.getByTestId('connected-app-sampbidx');
  await bidx.getByText('More for SampBidx').click();
  const copies = page.getByTestId('client-copies-sampbidx');
  await copies.getByLabel('Client name').fill('Cipla');
  await copies.getByRole('button', { name: 'Make a code' }).click();
  await expect(copies.getByText(/^scc1_/)).toBeVisible();
  await expect(copies.getByText('Waiting for the code to be pasted').first()).toBeVisible();
  // The shared connection is still the same one.
  await expect(bidx).toHaveAttribute('data-state', 'connected');
  if (process.env.SHOTS) {
    await copies.scrollIntoViewIfNeeded();
    await shot(page, '4-client-copy', info.project.name);
  }
  await context.close();
});
