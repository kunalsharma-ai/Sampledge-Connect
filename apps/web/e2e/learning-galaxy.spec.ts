/**
 * Galaxy Explorer (docs/galaxy-explorer.md → Tests), drawn in 3D by software; the last test has no 3D.
 */
import { expect, test, type Page } from '@playwright/test';
import { calm, fillsTheScreen, openHub, overlaps, ownWorkspace, readMore } from './learning-hub.helper'; // prettier-ignore

const DRAW = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: DRAW } });
ownWorkspace();
test.describe.configure({ timeout: 240_000 });

const galaxy = (page: Page) => page.getByTestId('learn-galaxy');
const chip = (page: Page, name: string) =>
  page.getByTestId('galaxy-dock').getByRole('button', { name }).click();
async function enter(page: Page, card: 'galaxies' | 'hole') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openHub(page);
  await page.getByTestId('explorers-search').fill(card === 'hole' ? 'black hole' : 'nebula');
  await page.getByTestId(`door-${card}`).click();
  await calm(galaxy(page)).toBeVisible();
  return errors;
}

test('see a galaxy and a nebula in space, with their pictures and sources', async ({ page }) => {
  const errors = await enter(page, 'galaxies');
  await calm(galaxy(page).locator('canvas').first()).toBeVisible();
  await fillsTheScreen(page, 'learn-galaxy');
  expect(await overlaps(page)).toEqual([]);
  await calm(page.getByTestId('galaxy-card')).toContainText('Andromeda Galaxy');
  await expect(page.getByTestId('galaxy-truth')).toHaveText('Real picture, depth worked out');
  await page.getByTestId('galaxy-picture').focus();
  for (const k of ['ArrowLeft', 'ArrowUp', '+', '-', '0']) await page.keyboard.press(k);

  await page.getByTestId('galaxy-nebulae').click();
  await calm(page.getByTestId('galaxy-card')).toContainText('Orion Nebula');
  await chip(page, 'Pillars of Creation');
  await page.getByTestId('galaxy-card').getByRole('button', { name: /^Save/ }).click();
  await readMore(page);
  const picture = page.getByTestId('galaxy-panel').locator('figure');
  await calm(picture).toContainText('The picture this shape is made from');
  await expect(picture.getByRole('link')).toHaveAttribute('href', /nasa\.gov/);
  await expect(page.getByTestId('galaxy-panel')).toContainText('Source:');
  await page.getByRole('tab', { name: 'What is real' }).click();
  await expect(page.getByTestId('galaxy-about')).toContainText('nobody has seen these things from');
  await page.getByTestId('galaxy-close').click();
  expect(await overlaps(page)).toEqual([]);
  await page.getByTestId('galaxy-back').click();
  // What was saved waits on the first page.
  await calm(page.getByTestId('explorers-saved')).toContainText('Pillars of Creation');
  await page.getByTestId('explorers-saved').getByRole('button', { name: /Pillars of Creation/ }).first().click(); // prettier-ignore
  await calm(page.getByTestId('galaxy-card')).toContainText('Pillars of Creation');
  expect(errors).toEqual([]);
});

test('fly to a black hole, live a star’s life and see Orion from the side', async ({ page }) => {
  const errors = await enter(page, 'hole');
  await calm(page.getByTestId('galaxy-card')).toContainText('Sagittarius A*');
  await page.getByTestId('galaxy-part').press('Home');
  await expect(page.getByTestId('galaxy-far')).toContainText('420 million km');
  await page.getByTestId('galaxy-part').press('End');
  await expect(page.getByTestId('galaxy-far')).toContainText('80 million km');
  expect(await overlaps(page)).toEqual([]);

  await page.getByTestId('galaxy-stars').click();
  await page.getByTestId('galaxy-part').press('End');
  await calm(page.getByTestId('galaxy-card')).toContainText('A white dwarf is left');
  await chip(page, 'Orion from the side');
  await page.getByTestId('galaxy-part').press('End');
  await calm(page.getByTestId('galaxy-card')).toContainText('every star at its real distance');
  expect(await overlaps(page)).toEqual([]);
  await page.getByTestId('galaxy-tour').click();
  await calm(page.getByTestId('galaxy-card')).toContainText('Life of a star like the Sun');
  await page.getByRole('button', { name: 'Next stop' }).click();
  await calm(page.getByTestId('galaxy-card')).toContainText('Life of a giant star');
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
  const errors = await enter(page, 'galaxies');
  await calm(page.getByTestId('galaxy-flat').getByRole('img', { name: 'Andromeda Galaxy' })).toBeVisible(); // prettier-ignore
  await page.getByTestId('galaxy-stars').click();
  await chip(page, 'Cassiopeia');
  await calm(page.getByTestId('galaxy-card')).toContainText('Cassiopeia');
  await page.getByTestId('galaxy-holes').click();
  await calm(page.getByTestId('galaxy-card')).toContainText('Gaia BH27');
  expect(errors).toEqual([]);
});
