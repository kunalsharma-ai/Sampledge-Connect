import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SAM_TERMS_VERSION, type BenefitDesk } from '@sampledge/contracts';

/**
 * Rewards & Benefits (docs/rewards-benefits.md) as a panel member sees it: a voucher with its code, a scratch card, a
 * wheel, My Rewards and the wallet. Everything it needs is put up the way MADP does it, so it needs MADP's key:
 *   PANEL_NETWORK_KEY=… WEB_URL=http://localhost:8080 API_URL=http://localhost:8080/api \
 *     pnpm --filter @sampledge/web e2e e2e/benefits.spec.ts
 */
const MADP = process.env.PANEL_NETWORK_KEY ?? '';
const API = process.env.API_URL ?? 'http://localhost:8080/api';
const RUN = randomUUID().slice(0, 6);
const PANEL = `demo-rb-${RUN}`;
const OLD = new Date(Date.now() - 20 * 86_400_000).toISOString();
let key = '';

test.use({ actionTimeout: 15_000 });
test.skip(!MADP, 'needs an installation for panel members (PANEL_NETWORK_KEY)');
test.describe.configure({ mode: 'serial', timeout: 90_000 });

async function call<T>(method: string, path: string, token: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API}/v1/panel-network/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(r.ok, `${method} ${path}: ${r.status}`).toBe(true);
  return (await r.json()) as T;
}
const benefits = (method: string, path: string, body?: unknown) =>
  call<BenefitDesk>(method, `admin/benefits${path}`, MADP, body);
const title = (what: string) => `Demo ${what} ${RUN}`;

async function enter(browser: Browser, who: string, isMobile: boolean): Promise<Page> {
  const id = `demo-rb-${who}-${RUN}`;
  await call('POST', 'admin/people', MADP, {
    people: [
      {
        personId: id,
        displayName: `${who} Demo${RUN}`,
        audience: 'adult',
        accounts: [{ panel: PANEL, externalUserId: id }],
        noticeAt: OLD,
        place: { country: 'IN', city: 'Pune' },
      },
    ],
  });
  const { url } = await call<{ url: string }>('POST', 'launch', key, {
    externalUserId: id,
    section: 'rewards-benefits',
    terms: { version: SAM_TERMS_VERSION, acceptedAt: new Date().toISOString() },
  });
  const context = await browser.newContext(
    isMobile
      ? { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1366, height: 860 } },
  );
  const page = await context.newPage();
  await page.goto(url);
  await expect(page.getByTestId('benefit-usable')).toBeVisible({ timeout: 60_000 });
  return page;
}
/** What keeps somebody from using this section, by axe's own rules (the frame around it: a11y.spec.ts). */
async function audit(page: Page) {
  // Cards rise and dialogs fade in: colours are measured once they stand still.
  await page.waitForTimeout(700);
  const dialog = await page.getByRole('dialog').count();
  const r = await new AxeBuilder({ page })
    .include(dialog ? '[role=dialog]' : '[data-testid=benefits]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 160)}`)).toEqual([]);
}

let before: BenefitDesk;
test.beforeAll(async () => {
  await call('PATCH', 'admin/settings', MADP, { enabled: true });
  await call('PUT', `admin/panels/${PANEL}`, MADP, {
    name: 'Demo panel',
    origins: ['https://panel.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await call<{ key: string }>('POST', `admin/panels/${PANEL}/key`, MADP)).key;
  before = await benefits('GET', '');
  await benefits('PATCH', '/settings', {
    enabled: true,
    redeem: true,
    minAccountDays: 0,
    maxOrdersDay: 0,
    reviewSameAddress: 0,
    reviewOtherCountry: false,
    chance: true,
    chanceNote: 'Demo test, no lawyer',
    chanceCountries: ['IN'],
  });
  const categoryId = before.categories[0]!.categoryId;
  let d = await benefits('POST', '/rewards', {
    categoryId,
    title: title('voucher'),
    delivery: 'codes',
    points: 0,
    perPerson: 1,
    how: 'Show the code at the till.',
    on: true,
  });
  const voucher = d.rewards.find((r) => r.title === title('voucher'))!.rewardId;
  await benefits('POST', `/rewards/${voucher}/codes`, {
    codes: ['A', 'B', 'C', 'D'].map((x) => ({ code: `DEMO-${RUN}-${x}` })),
  });
  d = await benefits('POST', '/rewards', {
    categoryId,
    title: title('coupon'),
    delivery: 'shared',
    code: `COUPON-${RUN}`,
    points: 0,
    prizeOnly: true,
    // Won on both, the card and the wheel.
    perPerson: 2,
    on: true,
  });
  const coupon = d.rewards.find((r) => r.title === title('coupon'))!.rewardId;
  // One point is there from the first check-in of the day.
  for (const kind of ['scratch', 'wheel'])
    await benefits('POST', '/games', {
      kind,
      title: title(kind),
      points: 1,
      perDay: 1,
      parts: [
        { id: 'prize1', label: title('prize'), rewardId: coupon, weight: 1 },
        { id: 'prize2', label: title('prize'), rewardId: coupon, weight: 1, color: '#0E7490' },
      ],
      on: true,
    });
});
test.afterAll(async () => {
  if (!before) return;
  const d = await benefits('GET', '');
  for (const kind of ['rewards', 'games'] as const)
    for (const x of d[kind])
      if (x.title.endsWith(RUN) && !x.archivedAt)
        await benefits('POST', `/${kind}/${'gameId' in x ? x.gameId : x.rewardId}/archive`);
  await benefits('PATCH', '/settings', before.settings);
});

const agree = async (page: Page) => {
  await page.getByLabel('I am 18 or older and I agree').check();
  await page.getByTestId('benefit-agree').click();
};

test('takes a voucher once, sees the code, and finds it in My Rewards', async ({
  browser,
  isMobile,
}) => {
  const page = await enter(browser, 'Ana', isMobile);
  await audit(page);
  await page
    .getByTestId('benefit-card')
    .filter({ hasText: title('voucher') })
    .click();
  await page.getByTestId('benefit-next').click();
  // Nothing is taken before the terms were agreed to.
  await agree(page);
  await page.getByTestId('benefit-confirm').click();
  const order = page.getByTestId('benefit-order');
  await order.getByTestId('benefit-show').click();
  await expect(order.getByTestId('benefit-code')).toHaveText(new RegExp(`^DEMO-${RUN}-[A-D]$`));
  // Handed over and looked at; used is a thing of its own.
  await expect(order.getByTestId('benefit-steps')).toContainText(/Issued.*Viewed.*Used\s*not yet/s);
  await order.getByTestId('benefit-help').getByRole('button').click();
  await order.getByRole('textbox').fill('The till does not take it.');
  await order.getByRole('button', { name: 'Send to our team' }).click();
  await expect(order.getByTestId('benefit-help')).toContainText('We are looking at it.');
  await audit(page);
  await order.getByRole('button', { name: 'Close' }).first().click();

  await page.getByTestId('benefits-tab-mine').click();
  await page
    .getByTestId('my-reward')
    .filter({ hasText: title('voucher') })
    .click();
  await order.getByRole('button', { name: 'I used it' }).click();
  await expect(order.getByRole('button', { name: 'Not used yet' })).toBeVisible();
  await page.keyboard.press('Escape');

  // One for each person: the second try is refused with the reason.
  await page.getByTestId('benefits-tab-shop').click();
  await page
    .getByTestId('benefit-card')
    .filter({ hasText: title('voucher') })
    .click();
  await expect(page.getByTestId('benefit-next')).toBeDisabled();
  await page.keyboard.press('Escape');

  await page.getByTestId('benefits-tab-wallet').click();
  await expect(page.getByTestId('wallet-row').first()).toBeVisible();
  await audit(page);
});

test('scratches a card and turns a wheel; the prizes are in My Rewards', async ({
  browser,
  isMobile,
}) => {
  const page = await enter(browser, 'Bo', isMobile);
  const turn = page.getByTestId('benefit-turn');
  const start = async (kind: string) => {
    await page
      .getByTestId('benefit-turn-card')
      .filter({ hasText: title(kind) })
      .getByRole('button')
      .click();
  };
  await start('scratch');
  await agree(page);
  await turn.getByTestId('benefit-chances').locator('summary').click();
  await expect(turn.getByTestId('benefit-chances')).toContainText('50%');
  await audit(page);
  // Tamil Nadu is closed: they say once that they don't live there.
  await turn.getByRole('checkbox').check();
  await turn.getByTestId('benefit-go').click();
  const foil = turn.getByTestId('benefit-foil');
  await foil.waitFor();
  await foil.scrollIntoViewIfNeeded();
  const b = (await foil.boundingBox())!;
  await page.mouse.move(b.x + 8, b.y + 12);
  await page.mouse.down();
  for (let y = 12, i = 0; y < b.height; y += 24, i++)
    await page.mouse.move(b.x + (i % 2 ? 8 : b.width - 8), b.y + y, { steps: 6 });
  await page.mouse.up();
  await expect(turn.getByTestId('benefit-result')).toContainText(title('prize'));
  await turn.getByRole('button', { name: 'Close' }).first().click();

  await start('wheel');
  await turn.getByTestId('benefit-go').click();
  await expect(turn.getByTestId('benefit-result')).toContainText(title('prize'), {
    timeout: 15_000,
  });
  await turn.getByRole('button', { name: 'See my reward' }).click();
  const order = page.getByTestId('benefit-order');
  await order.getByTestId('benefit-show').click();
  await expect(order.getByTestId('benefit-code')).toHaveText(`COUPON-${RUN}`);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('my-reward')).toHaveCount(2);
});
