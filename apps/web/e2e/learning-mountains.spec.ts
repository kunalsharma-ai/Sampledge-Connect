/**
 * Mountain Explorer (docs/mountain-explorer.md → Tests), drawn in 3D by software; the last test has
 * no 3D.
 */
import { expect, test, type Page } from '@playwright/test';
import { calm, fillsTheScreen, openHub, overlaps, ownWorkspace, readMore } from './learning-hub.helper'; // prettier-ignore

const DRAW = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: DRAW } });
ownWorkspace();
test.describe.configure({ timeout: 240_000 });

const mountains = (page: Page) => page.getByTestId('learn-mountains');
const chip = (page: Page, name: string) =>
  page.getByTestId('mountain-dock').getByRole('button', { name }).click();
async function enter(page: Page, card: 'peaks' | 'climb') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openHub(page);
  await page.getByTestId('explorers-search').fill('climb');
  await page.getByTestId('explorers-search').fill('mountain');
  await page.getByTestId(`door-${card}`).click();
  await calm(mountains(page)).toBeVisible();
  return errors;
}

test('see a real mountain close up, move the sun, and how it was made', async ({ page }) => {
  const errors = await enter(page, 'peaks');
  await calm(mountains(page).locator('canvas').first()).toBeVisible();
  await fillsTheScreen(page, 'learn-mountains');
  expect(await overlaps(page)).toEqual([]);
  await expect(page.getByTestId('mountain-scale')).toHaveText('Real peaks, all at one scale');

  await chip(page, 'Mount Everest');
  await calm(page.getByTestId('mountain-card')).toContainText('8,848.86 m');
  await calm(page.getByTestId('mountain-scale')).toHaveText('Real relief at its true scale');
  expect(await overlaps(page)).toEqual([]);
  await page.getByTestId('mountain-sun').press('End');
  await expect(page.getByTestId('mountain-hour')).toHaveText('18:00');
  await page.getByTestId('mountain-options').click();
  await page.getByRole('radio', { name: 'Twice as high' }).click();
  await expect(page.getByTestId('mountain-scale')).toContainText('drawn 2 times');
  await page.getByTestId('mountain-options').click();
  await readMore(page);
  await calm(page.getByTestId('mountain-panel')).toContainText('Highest point in this relief');
  await expect(page.getByTestId('mountain-panel')).toContainText(/Satellite picture.*2022/);
  await page.getByRole('tab', { name: 'What is real' }).click();
  await expect(page.getByTestId('mountain-about')).toContainText('Landsat');
  await page.getByTestId('mountain-close').click();

  await page.getByTestId('mountain-make').click();
  await calm(page.getByTestId('mountain-card')).toContainText('Two plates collide');
  await chip(page, 'A volcano builds itself');
  await page.getByTestId('mountain-time').press('End');
  await calm(page.getByTestId('mountain-card')).toContainText('steep cone');
  expect(await overlaps(page)).toEqual([]);
  await page.getByTestId('mountain-real').click();
  await calm(page.getByTestId('mountain-card')).toContainText('3,776 m');
  // Back goes to all mountains first, then to the hub.
  await page.getByTestId('mountain-back').click();
  await calm(page.getByRole('heading', { name: 'Mountain Explorer', level: 1 })).toBeVisible();
  await page.getByTestId('mountain-back').click();
  await calm(page.getByTestId('discovery-doors')).toBeVisible();
  expect(errors).toEqual([]);
});

test('climb to the highest point and save a stop', async ({ page }) => {
  const errors = await enter(page, 'climb');
  await calm(page.getByTestId('mountain-height')).toHaveText('0 m');
  await expect(page.getByTestId('mountain-air')).toContainText('100%');
  await chip(page, 'Bar-headed goose');
  await calm(page.getByTestId('mountain-height')).toHaveText('7,290 m');
  await calm(page.getByTestId('mountain-card')).toContainText('91 geese');
  await page.getByTestId('mountain-card').getByRole('button', { name: /^Save/ }).click();
  await page.getByTestId('mountain-gauge').press('End');
  await calm(page.getByTestId('mountain-height')).toHaveText('8,849 m');
  await calm(page.getByTestId('mountain-card')).toContainText('As high as Everest');
  await expect(page.getByTestId('mountain-air')).toContainText('31%');
  expect(await overlaps(page)).toEqual([]);
  await page.getByTestId('mountain-tour').click();
  await calm(page.getByTestId('mountain-card')).toContainText('tallest building');
  await page.getByRole('button', { name: 'Next stop' }).click();
  await calm(page.getByTestId('mountain-card')).toContainText('La Paz');
  await page.getByRole('button', { name: 'Stop the tour' }).click();
  await page.getByTestId('mountain-back').click();
  // What was saved waits on the first page and opens the climb at that stop.
  await calm(page.getByTestId('explorers-saved')).toContainText('Bar-headed goose');
  await page.getByTestId('explorers-saved').getByRole('button', { name: /Bar-headed goose/ }).first().click(); // prettier-ignore
  await calm(page.getByTestId('mountain-height')).toHaveText('7,290 m');
  expect(errors).toEqual([]);
});

test('without 3D every place and stop still opens on a flat picture', async ({ page }) => {
  await page.addInitScript(() => {
    const ask = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      ...rest: unknown[]
    ) {
      return kind.startsWith('webgl')
        ? null
        : (ask as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof ask;
  });
  const errors = await enter(page, 'peaks');
  await calm(page.getByTestId('mountain-flat')).toBeVisible();
  await chip(page, 'Nanda Devi');
  await calm(page.getByTestId('mountain-card')).toContainText('7,816 m');
  await page.getByTestId('mountain-climb').click();
  await page.getByTestId('mountain-gauge').press('End');
  await calm(page.getByTestId('mountain-card')).toContainText('As high as Everest');
  await page.getByTestId('mountain-make').click();
  await calm(page.getByTestId('mountain-card')).toContainText('Two plates collide');
  expect(errors).toEqual([]);
});
