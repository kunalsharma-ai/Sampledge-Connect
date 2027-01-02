import { expect, test, type Page } from '@playwright/test';

/** The home page, the pages behind it and the film between them (docs/public-site.md). */
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
};
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the tour answers with the real screen of a feature', async ({ page }) => {
  const broken: string[] = [];
  page.on('pageerror', (e) => broken.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /One Platform.*Every Connection/,
  );
  await shot(page, 'home');
  const tour = page.locator('.hp-app');
  await tour.scrollIntoViewIfNeeded();
  await tour
    .getByRole('group', { name: 'Work, Connect or Business' })
    .getByRole('button', { name: 'Business' })
    .click();
  await tour.getByRole('button', { name: /^Automation/ }).click();
  await expect(tour.getByText('What can Automation do for my business?')).toBeVisible();
  await expect(tour.getByRole('img', { name: /A workflow on a computer/ })).toBeVisible();
  // The search looks in all three worlds.
  await tour.getByRole('searchbox', { name: 'Find a feature' }).fill('polls');
  await expect(tour.locator('.hp-app__list li').first()).toContainText('Polls');
  // It never pretends to be a person: a real one is one press away.
  await expect(tour.getByText('Guided tour, written by our team')).toBeVisible();
  await tour.getByRole('button', { name: /Ask a real person/ }).click();
  await expect(page.getByTestId('support-panel')).toBeVisible();
  expect(await sideways(page)).toBe(0);
  expect(broken).toEqual([]);
});

test('the film plays once, can be skipped, and the screens change by press', async ({ page }) => {
  await page.goto('/');
  const film = page.locator('.fl');
  await expect(film.locator('.fl__scene[data-at]')).toHaveCount(1);
  await film.getByRole('button', { name: 'Skip the film' }).click();
  await expect(film).toHaveAttribute('data-end', /.*/);
  await expect(film.getByRole('link', { name: 'Get Started' })).toBeVisible();
  // Seen once, it does not play again by itself. Who wants to, can.
  await page.reload();
  await expect(film).toHaveAttribute('data-end', /.*/);
  await film.getByRole('button', { name: 'Watch the film' }).click();
  await expect(film.locator('.fl__scene[data-at]')).toHaveCount(1);

  const universe = page.locator('#universe');
  await universe.getByRole('button', { name: 'Campaigns' }).click();
  await expect(universe.getByRole('heading', { name: 'One goal, one clear result' })).toBeVisible();
  const work = page.locator('#work');
  const approvals = work.getByRole('button', { name: /^Approvals/ });
  await approvals.click();
  await expect(approvals).toHaveAttribute('aria-pressed', 'true');
  await expect(work.getByRole('img', { name: /Six requests waiting/ })).toBeVisible();
  await film.getByRole('button', { name: 'Pause motion' }).click();
  await expect(page.locator('.hp[data-paused]')).toHaveCount(1);
});

test('the menus open, show a picture, and lead to their pages', async ({ page, isMobile }) => {
  await page.goto('/pricing');
  await page.waitForLoadState('networkidle');
  if (isMobile || (page.viewportSize()?.width ?? 0) < 1280) {
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.locator('.sh__sheet summary', { hasText: 'Business' }).click();
    await page
      .locator('.sh__sheet')
      .getByRole('link', { name: /^Broadcasts/ })
      .click();
  } else {
    const nav = page.getByRole('navigation', { name: 'Main' });
    const business = nav.getByRole('button', { name: 'Business' });
    await business.click();
    await expect(business).toHaveAttribute('aria-expanded', 'true');
    await shot(page, 'menu');
    await page.keyboard.press('Escape');
    await expect(business).toHaveAttribute('aria-expanded', 'false');
    await business.click();
    await page
      .getByRole('link', { name: /^Broadcasts/ })
      .first()
      .click();
  }
  await expect(page).toHaveURL(/\/broadcasting$/);
});

test('with reduced motion nothing moves and every word can be read', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const moving = () =>
    page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
  for (const id of ['work', 'connect', 'business']) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    await expect(page.locator(`#${id}`).getByRole('heading').first()).toBeVisible();
    await page.waitForTimeout(600);
    expect(await moving(), id).toBe(0);
  }
  expect(await sideways(page)).toBe(0);
  await page.getByRole('main').getByRole('link', { name: 'Get Started' }).first().click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.locator('.sc-pagefilm')).toHaveCount(0);
});

test('the film between pages opens the page and leaves', async ({ page }) => {
  await page.goto('/');
  // A press before the page is alive is a plain link.
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Skip the film' }).click();
  const played = page.waitForSelector('.sc-pagefilm', { state: 'attached' });
  await page.getByRole('main').getByRole('link', { name: 'Get Started' }).first().click();
  await played;
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.locator('.sc-pagefilm')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.sc-pagefilm')).toHaveCount(0);
});

const PAGES = [
  'work',
  'connect',
  'business',
  'avatar-studio',
  'jobs',
  'broadcasting',
  'automation',
  'about',
  'pricing',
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
