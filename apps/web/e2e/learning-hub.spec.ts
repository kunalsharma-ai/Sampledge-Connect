/**
 * Learning Hub (docs/learning-hub.md) in the real app: the globe, the flat map, search and the
 * same country page for every part of the world.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'learning hub check 2026';
const SHOTS = process.env.SHOTS_DIR;

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  },
});

let owner: { slug: string; email: string };
test.beforeAll(async () => {
  const id = Date.now().toString(36);
  owner = { slug: `learn-${id}`, email: `asha@learn-${id}.test` };
  const res = await fetch(`${API}/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      organizationName: owner.slug,
      tenantSlug: owner.slug,
      ownerName: 'Asha Rao',
      ownerEmail: owner.email,
      password: PASSWORD,
      device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
    }),
  });
  expect(res.ok, await res.text()).toBe(true);
});

async function openHub(page: Page) {
  await page.goto('/login');
  await page.fill('#workspace', owner.slug);
  await page.fill('#email', owner.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await page.goto('/app?s=learning');
  await expect(page.getByRole('heading', { name: 'Welcome to Learning Hub' })).toBeVisible();
}
const map = (page: Page) => page.getByTestId('world-map');
const search = (page: Page) => page.getByTestId('learn-search');

test('explore the world on the globe and the flat map', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
  };
  await openHub(page);
  await expect(map(page)).toHaveAttribute('data-ready', 'true');
  await shot('home');

  await page.getByTestId('learn-explore').click();
  await expect(map(page)).toHaveAttribute('data-view', '3d');
  await expect(map(page)).toHaveAttribute('data-ready', 'true');
  await shot('globe');

  // A question is answered from the facts; a place opens on the globe.
  await search(page).fill('capital of Kenya');
  await expect(page.getByTestId('learn-answer')).toContainText('Nairobi');
  await search(page).fill('Japan');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('learn-panel')).toContainText('Tokyo');
  await shot('japan');

  // The country in the middle of the screen opens with a click, on both kinds of map.
  await search(page).fill('Australia');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('learn-panel')).toContainText('Canberra');
  await page.waitForTimeout(3000);
  for (const view of ['3d', '2d']) {
    await expect(map(page)).toHaveAttribute('data-view', view);
    await page.getByTestId('learn-panel').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByTestId('learn-panel')).toHaveCount(0);
    const box = (await map(page).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByTestId('learn-panel')).toContainText('Australia');
    if (view === '3d') {
      await page.getByTestId('learn-3d').click();
      await page.waitForTimeout(2000);
    }
  }
  await page.getByTestId('learn-layers').click();
  await page.getByRole('button', { name: 'Political' }).click();
  await shot('flat-political');
  expect(errors).toEqual([]);
});

test('every country has the same page', async ({ page }, info) => {
  await openHub(page);
  await page.getByTestId('learn-module-countries').click();
  await expect(page.getByRole('status').filter({ hasText: 'places' })).toHaveText('250 places');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-countries.png` });

  const parts = async (name: string) => {
    await page.getByRole('searchbox', { name: 'Find a country' }).fill(name);
    await page.getByTestId('learn-country-card').first().click();
    const article = page.getByTestId('learn-country');
    await expect(article.getByRole('heading', { level: 1 })).toHaveText(name);
    const titles = await article.getByRole('heading', { level: 2 }).allTextContents();
    if (SHOTS && ['Japan', 'South Africa'].includes(name))
      await page.screenshot({ path: `${SHOTS}/${info.project.name}-page-${name}.png` });
    await article.getByRole('button', { name: 'Back' }).click();
    // “Discover …” needs something in the library; a few small territories have nothing yet.
    return titles.map((t) => t.replace(name, '…')).filter((t) => t !== 'Discover …');
  };
  const first = await parts('Japan');
  expect(first.length).toBeGreaterThan(4);
  for (const name of ['India', 'Brazil', 'France', 'South Africa', 'Canada', 'Tuvalu'])
    expect(await parts(name), name).toEqual(first);
});

test('the regions and cities of a country, on the map and on its page', async ({ page }, info) => {
  const shot = async (name: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
  };
  const panel = page.getByTestId('learn-panel');
  await openHub(page);
  // A region from another part of the world opens straight from search.
  await search(page).fill('Bahia');
  await page.getByRole('option', { name: /Bahia State, Brazil/ }).click();
  await expect(panel.getByRole('heading', { name: 'Bahia', exact: true })).toBeVisible();
  await expect(panel).toContainText('Salvador');
  await shot('region-bahia');

  // From the country to one of its own kind of regions, by list and by map.
  await search(page).fill('Japan');
  await page.keyboard.press('Enter');
  await expect(panel).toContainText('47 prefectures');
  await shot('japan-regions');
  await panel.getByRole('searchbox', { name: 'Find a region' }).fill('hokk');
  await panel.getByRole('button', { name: /Hokkaid/ }).click();
  await expect(panel).toContainText('Sapporo');
  await page.waitForTimeout(3000);
  await panel.getByRole('button', { name: 'Japan', exact: true }).click();
  await expect(panel).toContainText('47 prefectures');

  await search(page).fill('Australia');
  await page.keyboard.press('Enter');
  await expect(panel).toContainText('Canberra');
  await page.waitForTimeout(3000);
  const box = (await map(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId('learn-region')).toContainText('Northern Territory');
  await shot('region-by-click');

  await page.getByRole('button', { name: 'Open the page of Australia' }).click();
  const article = page.getByTestId('learn-country');
  await article.getByRole('tab', { name: 'Regions and cities' }).click();
  await expect(article).toContainText('Australia has 6 states and 2 territories.');
  await article.getByRole('searchbox', { name: 'Find a city or a region' }).fill('tasmania');
  await expect(article).toContainText('Launceston');
  if (SHOTS) {
    await article.getByTestId('learn-regions').scrollIntoViewIfNeeded();
    await shot('page-regions');
  }
});

test('clocks, languages and currencies cover the whole world', async ({ page }, info) => {
  const shot = async (name: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
  };
  await openHub(page);
  await page.getByTestId('learn-module-time').click();
  for (const city of ['Nairobi', 'Tokyo', 'Santiago']) {
    await search(page).fill(city);
    await page
      .getByRole('option', { name: new RegExp(`^${city}`) })
      .first()
      .click();
  }
  await expect(page.getByTestId('learn-clocks').getByRole('listitem')).toHaveCount(3);
  await expect(page.getByTestId('learn-zones')).toContainText('UTC+5:45');
  await shot('clock');
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  await page.getByTestId('learn-module-languages').click();
  const find = page.getByRole('searchbox');
  await find.fill('swahili');
  await expect(page.getByTestId('learn-topics')).toContainText('Tanzania');
  await shot('languages');
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  await page.getByTestId('learn-module-money').click();
  await expect(page.getByRole('heading', { name: 'Currency', level: 1 })).toBeInViewport();
  await shot('money');
  await page.getByRole('searchbox').fill('EUR');
  await page.getByTestId('learn-topics').getByRole('button', { name: 'Finland' }).click();
  await expect(page.getByTestId('learn-country').getByRole('heading', { level: 1 })).toHaveText(
    'Finland',
  );
});

test('the library, a saved thing, a quiz and a path', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
  };
  const back = () => page.getByRole('button', { name: 'Back', exact: true }).click();
  await openHub(page);

  // Every category opens a page of its own, and nothing sticks out sideways.
  for (const id of [
    'heritage',
    'history',
    'culture',
    'food',
    'people',
    'science',
    'space',
    'nature',
    'inventions',
    'facts',
  ]) {
    await page.getByTestId(`learn-module-${id}`).click();
    await expect(page.getByTestId(`learn-page-${id}`)).toBeVisible();
    await page.waitForTimeout(600);
    const over = await page
      .getByTestId('learning-hub')
      .evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(over, id).toBeLessThanOrEqual(0);
    await back();
  }

  // Search finds more than places; what is saved is on the person's own page.
  await search(page).fill('sushi');
  await page
    .getByRole('option', { name: /^Sushi/ })
    .first()
    .click();
  const thing = page.getByTestId('learn-thing');
  await expect(thing).toContainText('Wikidata');
  await thing.getByRole('button', { name: 'Save' }).click();
  await shot('thing');
  await page.keyboard.press('Escape');

  // The server marks a round; it counts for the day.
  await page.getByTestId('learn-module-daily').click();
  await page.getByTestId('learn-quiz-capitals').click();
  for (let i = 0; i < 10; i++) {
    await page.getByTestId('learn-option').first().click();
    await page.getByTestId('learn-next').click();
  }
  await expect(page.getByTestId('learn-result')).toContainText('of 10');
  await shot('result');
  await page.getByRole('button', { name: 'Done' }).click();
  await back();

  await page.getByTestId('learn-mine').click();
  await expect(page.getByText('First steps')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Sushi/ }).first()).toBeVisible();
  await shot('mine');
  await back();

  await page.getByTestId('learn-module-paths').click();
  await page.getByRole('button', { name: /World basics/ }).click();
  await page.getByRole('button', { name: /All countries/ }).click();
  await expect(page.getByTestId('learn-page-countries')).toBeVisible();
  await back();
  await expect(page.getByText('17%')).toBeVisible();
  expect(errors).toEqual([]);
});
