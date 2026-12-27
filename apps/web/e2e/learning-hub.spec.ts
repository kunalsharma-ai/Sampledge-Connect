/**
 * Learning Hub (docs/learning-hub.md) in the real app: search, the same country page for every part
 * of the world, regions, the library, quizzes and paths. The 3D globe has learning-globe.spec.ts.
 */
import { expect, test } from '@playwright/test';
import { calm, openHub, ownWorkspace, pressMiddle, search, SHOTS } from './learning-hub.helper';

test.describe.configure({ timeout: 180_000 });
ownWorkspace();

test('every country has the same page', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the parts of a page do not depend on its size');
  await openHub(page);
  await page.getByTestId('learn-module-countries').click();
  await calm(page.getByRole('status').filter({ hasText: 'places' })).toHaveText('250 places');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-countries.png` });

  const parts = async (name: string) => {
    await page.getByRole('searchbox', { name: 'Find a country' }).fill(name);
    await page.getByTestId('learn-country-card').first().click();
    const article = page.getByTestId('learn-country');
    await calm(article.getByRole('heading', { level: 1 })).toHaveText(name);
    const titles = await article.getByRole('heading', { level: 2 }).allTextContents();
    if (SHOTS && ['Japan', 'South Africa'].includes(name))
      await page.screenshot({ path: `${SHOTS}/${info.project.name}-page-${name}.png` });
    await article.getByRole('button', { name: 'Back' }).click();
    // “Discover …” needs something in the library; a few small territories have nothing yet.
    return titles.map((t) => t.replace(name, '…')).filter((t) => t !== 'Discover …');
  };
  const first = await parts('Japan');
  expect(first.length).toBeGreaterThan(4);
  for (const name of ['Brazil', 'South Africa', 'Tuvalu'])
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
  await calm(panel.getByRole('heading', { name: 'Bahia', exact: true })).toBeVisible();
  await calm(panel).toContainText('Salvador');
  await shot('region-bahia');

  // From the country to one of its own kind of regions, by list and by map.
  await search(page).fill('Japan');
  await page.keyboard.press('Enter');
  await calm(panel).toContainText('47 prefectures');
  await shot('japan-regions');
  await panel.getByRole('searchbox', { name: 'Find a region' }).fill('hokk');
  await panel.getByRole('button', { name: /Hokkaid/ }).click();
  await calm(panel).toContainText('Sapporo');
  await page.waitForTimeout(3000);
  await panel.getByRole('button', { name: 'Japan', exact: true }).click();
  await calm(panel).toContainText('47 prefectures');

  // A click stops the flight, so a slow machine that was not there yet starts again.
  await expect(async () => {
    await search(page).fill('Australia');
    await page.keyboard.press('Enter');
    await expect(panel).toContainText('Canberra');
    await page.waitForTimeout(4000);
    await pressMiddle(page);
    await expect(page.getByTestId('learn-region')).toContainText('Northern Territory');
  }).toPass({ timeout: 90_000 });
  await shot('region-by-click');

  await page.getByRole('button', { name: 'Open the page of Australia' }).click();
  const article = page.getByTestId('learn-country');
  await article.getByRole('tab', { name: 'Regions and cities' }).click();
  await calm(article).toContainText('Australia has 6 states and 2 territories.');
  await article.getByRole('searchbox', { name: 'Find a city or a region' }).fill('tasmania');
  await calm(article).toContainText('Launceston');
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
  await calm(page.getByTestId('learn-clocks').getByRole('listitem')).toHaveCount(3);
  await calm(page.getByTestId('learn-zones')).toContainText('UTC+5:45');
  await shot('clock');
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  await page.getByTestId('learn-module-languages').click();
  const find = page.getByRole('searchbox');
  await find.fill('swahili');
  await calm(page.getByTestId('learn-topics')).toContainText('Tanzania');
  await shot('languages');
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  await page.getByTestId('learn-module-money').click();
  await calm(page.getByRole('heading', { name: 'Currency', level: 1 })).toBeInViewport();
  await shot('money');
  await page.getByRole('searchbox').fill('EUR');
  await page.getByTestId('learn-topics').getByRole('button', { name: 'Finland' }).click();
  await calm(page.getByTestId('learn-country').getByRole('heading', { level: 1 })).toHaveText(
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
    await calm(page.getByTestId(`learn-page-${id}`)).toBeVisible();
    await page.waitForTimeout(200);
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
  await calm(thing).toContainText('Wikidata');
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
  await calm(page.getByTestId('learn-result')).toContainText('of 10');
  await shot('result');
  await page.getByRole('button', { name: 'Done' }).click();
  await back();

  await page.getByTestId('learn-mine').click();
  await calm(page.getByText('First steps')).toBeVisible();
  await calm(page.getByRole('button', { name: /^Sushi/ }).first()).toBeVisible();
  await shot('mine');
  await back();

  await page.getByTestId('learn-module-paths').click();
  await page.getByRole('button', { name: /World basics/ }).click();
  await page.getByRole('button', { name: /All countries/ }).click();
  await calm(page.getByTestId('learn-page-countries')).toBeVisible();
  await back();
  await calm(page.getByText('17%')).toBeVisible();
  expect(errors).toEqual([]);
});
