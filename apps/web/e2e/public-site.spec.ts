import { expect, test, type Page } from '@playwright/test';

/** The opening film of the home page and the film between public pages (docs/public-site.md). */
const PARTS = 6;
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
};
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the film plays through the day and nothing covers the words', async ({ page }) => {
  const broken: string[] = [];
  page.on('pageerror', (e) => broken.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Create your free account' })).toHaveAttribute('href', '/signup'); // prettier-ignore
  await shot(page, 'film-0');
  const stage = page.locator('.sc-film__stage');
  for (let i = 1; i <= PARTS; i++) {
    await page.evaluate((u) => {
      const vh = document.querySelector('.sc-film__stage')!.clientHeight;
      window.scrollTo(0, vh * 0.9 * u);
    }, i);
    await expect(stage).toHaveAttribute('data-act', String(i));
    const words = page.locator('.sc-film__parts > li').nth(i - 1);
    await expect(words.getByRole('heading')).toBeVisible();
    await expect(page.locator('.sc-film__hero')).toBeHidden();
    const covered = await page.evaluate((n) => {
      const a = document.querySelectorAll('.sc-film__parts > li')[n]!.getBoundingClientRect();
      const b = document.querySelector('.sc-film__set')!.getBoundingClientRect();
      return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
    }, i - 1);
    expect(covered, `part ${i}: the screens cover the words`).toBe(false);
    await page.waitForTimeout(700);
    await shot(page, `film-${i}`);
  }
  expect(await sideways(page)).toBe(0);
  // The people of the logo take you to their part of the day.
  await page.getByRole('navigation', { name: 'Parts of the day' }).getByRole('button', { name: 'Noon', exact: true }).click(); // prettier-ignore
  await expect(stage).toHaveAttribute('data-act', '3');
  await page.getByRole('link', { name: 'Skip the film' }).click();
  await expect(page.getByRole('heading', { name: 'Learn, explore, play and connect' })).toBeInViewport(); // prettier-ignore
  expect(broken).toEqual([]);
});

test('with reduced motion the whole day stands still and can be read', async ({ page }) => {
  const broken: string[] = [];
  page.on('pageerror', (e) => broken.push(e.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  for (const li of await page.locator('.sc-film__parts > li').all()) {
    await li.scrollIntoViewIfNeeded();
    await expect(li.getByRole('heading')).toBeVisible();
    await expect(li.getByRole('img').first()).toBeVisible();
  }
  await expect(page.locator('.sc-film__set')).toBeHidden();
  expect(await sideways(page)).toBe(0);
  await page.getByRole('main').getByRole('link', { name: 'Create your free account' }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.locator('.sc-pagefilm')).toHaveCount(0);
  expect(broken).toEqual([]);
});

test('the film between pages opens the page and leaves', async ({ page }) => {
  await page.goto('/');
  // The film measures its words once the page is alive; a press before that is a plain link.
  await page.waitForFunction(() =>
    document.querySelector<HTMLElement>('.sc-film__stage')?.style.getPropertyValue('--words'),
  );
  const played = page.waitForSelector('.sc-pagefilm', { state: 'attached' });
  await page.getByRole('main').getByRole('link', { name: 'Create your free account' }).click();
  await played;
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.locator('.sc-pagefilm')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.sc-pagefilm')).toHaveCount(0);
});

const PAGES = [
  'discover',
  'features',
  'communication',
  'networking',
  'communities',
  'gaming',
  'digital-notebook',
  'e-books',
  'learning',
  'why-sampconnect',
  'ecosystem',
  'help',
  'faqs',
  'contact',
  'safety',
];

test('every page has one title of its own, whole pictures and no sideways scroll', async ({
  page,
}) => {
  const broken: string[] = [];
  page.on('pageerror', (e) => broken.push(e.message));
  page.on('response', (r) => r.status() === 404 && broken.push(r.url()));
  const titles = new Set<string>();
  for (const slug of PAGES) {
    await page.goto(`/${slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    titles.add(await page.title());
    expect(await sideways(page), slug).toBe(0);
    await shot(page, slug);
  }
  expect(titles.size).toBe(PAGES.length);
  expect(broken).toEqual([]);
});

test('a product without an address is never a link', async ({ page }) => {
  await page.goto('/ecosystem');
  const main = page.getByRole('main');
  await expect(main.getByText('SampMail', { exact: true })).toBeVisible();
  await expect(main.getByRole('link', { name: /SampMail/ })).toHaveCount(0);
  await expect(main.getByRole('link', { name: /SampForce/ })).toHaveAttribute(
    'href',
    /^https:\/\/sampforce\./,
  );
});

test('five worlds open by press and by keyboard', async ({ page }) => {
  await page.goto('/');
  const tab = (name: string) => page.getByRole('tab', { name });
  await tab('Communication').scrollIntoViewIfNeeded();
  await tab('Gaming').click();
  await expect(page.getByRole('heading', { name: 'Your move' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Digital notebook')).toBeFocused();
  await expect(tab('Digital notebook')).toHaveAttribute('aria-selected', 'true');
  const shots = page.getByRole('group', { name: 'Screens' }).getByRole('button');
  await shots.nth(1).click();
  await expect(shots.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('tabpanel').getByRole('img', { name: /[Tt]asks/ })).toHaveCount(2);
});

test('the support button finds answers and leads to people', async ({ page }) => {
  await page.goto('/discover');
  const button = page.getByRole('button', { name: 'Support', exact: true });
  await button.click();
  const panel = page.getByTestId('support-panel');
  await expect(panel.getByRole('heading', { name: 'How can we help?' })).toBeVisible();
  // Without a chat in the Console nothing pretends to be one.
  await expect(panel.getByRole('button', { name: /Chat with our team/ })).toHaveCount(0);
  await expect(panel.getByText('Contact us')).toBeVisible();
  await panel.getByRole('searchbox').fill('password');
  const answer = panel.locator('details', { hasText: 'I forgot my password' });
  await answer.locator('summary').click();
  await expect(answer.locator('p')).toBeVisible();
  await panel.getByRole('searchbox').fill('zzqqxx');
  await expect(panel.getByRole('status')).toContainText('Ask our team');
  await shot(page, 'support');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
  expect(await sideways(page)).toBe(0);
});

test('the Help Centre searches and opens its topics', async ({ page }) => {
  await page.goto('/help');
  await page.getByRole('button', { name: /^Calls and meetings/ }).click();
  await expect(page.getByRole('heading', { name: 'Calls and meetings', level: 2 })).toBeVisible();
  await page.getByRole('main').getByRole('searchbox').fill('password');
  await expect(page.getByRole('main').locator('summary', { hasText: 'password' }).first()).toBeVisible(); // prettier-ignore
});

test('search engines find titles, one address, structured data and a map', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  for (const path of ['/', '/communication', '/faqs', '/pricing']) {
    // Right after a build a page does not know its address yet. It is made again within a minute.
    await expect(async () => {
      await page.goto(path);
      await expect(page.locator('link[rel="canonical"]')).toHaveCount(1, { timeout: 500 });
    }).toPass({ timeout: 90_000, intervals: [3_000] });
    const data = await page.locator('script[type="application/ld+json"]').first().textContent();
    expect(JSON.parse(data!)['@graph'].length, path).toBeGreaterThan(1);
    await expect(page).toHaveTitle(/SampConnect/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{90,}/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/site\/share\/[a-z-]+\.jpg$/); // prettier-ignore
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  }
  const map = await (await request.get('/sitemap.xml')).text();
  for (const slug of ['discover', 'help', 'faqs', 'contact', 'safety'])
    expect(map).toContain(`/${slug}</loc>`);
  expect(map).not.toContain('/forgot-password<');
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toMatch(/Disallow: \/console[\s\S]*Sitemap: http/);
  const moved = await request.get('/faq', { maxRedirects: 0 });
  expect([moved.status(), moved.headers()['location']]).toEqual([301, '/faqs']);
  const gone = await page.goto('/no-such-page');
  expect(gone?.status()).toBe(404);
  await expect(page.getByRole('main').locator('a[href="/"]').first()).toBeVisible();
});
