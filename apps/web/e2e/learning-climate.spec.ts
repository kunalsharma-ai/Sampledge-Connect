/**
 * Climate Explorer (docs/climate-explorer.md → Tests), drawn in 3D by software; the last test has no 3D.
 */
import { expect, test, type Page } from '@playwright/test';
import { calm, fillsTheScreen, openHub, overlaps, ownWorkspace, readMore } from './learning-hub.helper'; // prettier-ignore

const DRAW = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: DRAW } });
ownWorkspace();
test.describe.configure({ timeout: 240_000 });

const climate = (page: Page) => page.getByTestId('learn-climate');
const chip = (page: Page, name: string) =>
  page.getByTestId('climate-dock').getByRole('button', { name }).click();
async function enter(page: Page, card: 'climate' | 'sea') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openHub(page);
  await page.getByTestId('explorers-search').fill(card === 'sea' ? 'flood' : 'global warming');
  await page.getByTestId(`door-${card}`).click();
  await calm(climate(page)).toBeVisible();
  return errors;
}

test('go through the years and the months, with sources', async ({ page }) => {
  const errors = await enter(page, 'climate');
  await calm(climate(page).locator('canvas').first()).toBeVisible();
  await fillsTheScreen(page, 'learn-climate');
  expect(await overlaps(page)).toEqual([]);
  await calm(page.getByTestId('climate-card')).toContainText('A warming Earth');
  await page.getByTestId('climate-part').press('End');
  await expect(page.getByTestId('climate-where')).toHaveText('2025: +0.81 °C');
  await page.getByTestId('climate-part').press('Home');
  await expect(page.getByTestId('climate-where')).toHaveText('1980: +0.14 °C');
  await page.getByTestId('climate-picture').focus();
  for (const k of ['ArrowLeft', 'ArrowUp', '+', '-', '0']) await page.keyboard.press(k);

  await chip(page, 'Arctic sea ice');
  await page.getByTestId('climate-part').press('End');
  await calm(page.getByTestId('climate-where')).toHaveText('2024: 4.4 million km²');
  await page.getByTestId('climate-seasons').click();
  await chip(page, 'India and the monsoon');
  await page.getByTestId('climate-card').getByRole('button', { name: /^Save/ }).click();
  await readMore(page);
  await page.getByTestId('climate-panel').getByRole('button', { name: /^Sep/ }).click();
  await calm(page.getByTestId('climate-where')).toHaveText('September 2024');
  await expect(page.getByTestId('climate-panel')).toContainText('Source:');
  await page.getByRole('tab', { name: 'What is real' }).click();
  await expect(page.getByTestId('climate-about')).toContainText('no flood map');
  await page.getByTestId('climate-close').click();
  expect(await overlaps(page)).toEqual([]);
  await page.getByTestId('climate-back').click();
  // What was saved waits on the first page.
  await page.getByTestId('explorers-saved').getByRole('button', { name: /India and the monsoon/ }).first().click(); // prettier-ignore
  await calm(page.getByTestId('climate-card')).toContainText('India and the monsoon');
  expect(errors).toEqual([]);
});

test('raise the sea, look into a cyclone and take the tour', async ({ page }) => {
  const errors = await enter(page, 'sea');
  await calm(page.getByTestId('climate-card')).toContainText('Mumbai');
  await expect(page.getByTestId('climate-where')).toHaveText('Today');
  await page.getByTestId('climate-part').press('End');
  await calm(page.getByTestId('climate-where')).toHaveText(/^\+70 m: \d+ % under water$/);
  await expect(page.getByTestId('climate-card')).toContainText('If all ice on land melted');
  expect(await overlaps(page)).toEqual([]);

  await page.getByTestId('climate-works').click();
  await chip(page, 'Birth of a cyclone');
  await page.getByTestId('climate-part').press('End');
  await calm(page.getByTestId('climate-card')).toContainText('loses its fuel');
  await page.getByTestId('climate-tour').click();
  await calm(page.getByTestId('climate-card')).toContainText('Greenhouse effect');
  await page.getByRole('button', { name: 'Next stop' }).click();
  await calm(page.getByTestId('climate-card')).toContainText('Water cycle');
  await page.getByRole('button', { name: 'Stop the tour' }).click();
  expect(errors).toEqual([]);
});

test('without 3D every thing still opens on a flat picture', async ({ page }) => {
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
  const errors = await enter(page, 'climate');
  await calm(page.getByTestId('climate-flat').getByRole('img', { name: 'A warming Earth' })).toBeVisible(); // prettier-ignore
  await page.getByTestId('climate-part').press('End');
  await expect(page.getByTestId('climate-where')).toHaveText('2025: +0.81 °C');
  await page.getByTestId('climate-sea').click();
  await calm(page.getByTestId('climate-flat').getByRole('img', { name: 'Kolkata and the Sundarbans' })).toBeVisible(); // prettier-ignore
  await page.getByTestId('climate-works').click();
  await calm(page.getByTestId('climate-card')).toContainText('Greenhouse effect');
  expect(errors).toEqual([]);
});
