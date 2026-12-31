/**
 * Ocean Explorer (docs/ocean-explorer.md → Tests), drawn in 3D by software; the last test has no 3D.
 */
import { expect, test, type Page } from '@playwright/test';
import { OCEAN_PLACES } from '@sampledge/contracts';
import { calm, fillsTheScreen, openHub, overlaps, ownWorkspace, readMore, SHOTS } from './learning-hub.helper'; // prettier-ignore

const DRAW = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: DRAW } });
ownWorkspace();
test.describe.configure({ timeout: 240_000 });

const ocean = (page: Page) => page.getByTestId('learn-ocean');
const shot = async (page: Page, name: string, wait = 4000) => {
  if (!SHOTS) return;
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
};
async function enter(page: Page, card: 'ocean' | 'dive') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openHub(page);
  await page.getByTestId('explorers-search').fill('sea');
  await page.getByTestId(`door-${card}`).click();
  await calm(ocean(page)).toBeVisible();
  return errors;
}

test('let out the sea and see a real trench close up', async ({ page }) => {
  const errors = await enter(page, 'ocean');
  await calm(ocean(page).locator('canvas').first()).toBeVisible();
  await fillsTheScreen(page, 'learn-ocean');
  expect(await overlaps(page)).toEqual([]);
  await expect(page.getByTestId('ocean-level')).toHaveText('Full');
  await page.getByRole('button', { name: 'Empty', exact: true }).click();
  await expect(page.getByTestId('ocean-level')).toHaveText('11,000 m lower');
  await shot(page, 'ocean-empty');
  await page.getByRole('button', { name: 'Fill', exact: true }).click();

  // The middle of the picture is the Pacific: a tap says how deep it is.
  const box = (await page.getByTestId('ocean-picture').boundingBox())!;
  const point = page.getByTestId('ocean-point');
  await expect(async () => {
    await page.mouse.click(box.x + box.width / 2 + 24, box.y + box.height * 0.36);
    await expect(point).toContainText('deep here', { timeout: 1500 });
  }).toPass({ timeout: 40_000 });

  await page.getByTestId('ocean-dock').getByRole('button', { name: 'Mariana Trench' }).click();
  await calm(page.getByTestId('ocean-card')).toContainText('10,935 m');
  await calm(page.getByTestId('ocean-scale')).toContainText(/heights drawn \d+ times/);
  expect(await overlaps(page)).toEqual([]);
  await shot(page, 'ocean-mariana');
  await readMore(page);
  await calm(page.getByTestId('ocean-panel')).toContainText('Lowest point in this relief');
  await page.getByRole('tab', { name: 'What is real' }).click();
  await expect(page.getByTestId('ocean-about')).toContainText('ETOPO1');
  await page.getByTestId('ocean-close').click();
  // Back goes to the globe first, then to the hub.
  await page.getByTestId('ocean-back').click();
  await calm(page.getByRole('heading', { name: 'Ocean Explorer', level: 1 })).toBeVisible();
  await page.getByTestId('ocean-back').click();
  await calm(page.getByTestId('discovery-doors')).toBeVisible();
  expect(errors).toEqual([]);
});

test('dive to the deepest point and save an animal', async ({ page }) => {
  const errors = await enter(page, 'dive');
  await calm(page.getByTestId('ocean-depth')).toHaveText('0 m');
  await expect(page.getByTestId('ocean-pressure')).toContainText('Normal');
  await page.getByTestId('ocean-dock').getByRole('button', { name: 'Anglerfish' }).click();
  await calm(page.getByTestId('ocean-depth')).toHaveText('2,000 m');
  await calm(page.getByTestId('ocean-card')).toContainText('bacteria');
  await expect(page.getByTestId('ocean-pressure')).toContainText('200 times');
  expect(await overlaps(page)).toEqual([]);
  await shot(page, 'ocean-angler');
  await page.getByTestId('ocean-card').getByRole('button', { name: /^Save/ }).click();
  await page.getByTestId('ocean-gauge').press('End');
  await calm(page.getByTestId('ocean-depth')).toHaveText('10,935 m');
  await calm(page.getByTestId('ocean-card')).toContainText('Challenger Deep');
  await shot(page, 'ocean-bottom');
  await page.getByTestId('ocean-tour').click();
  await calm(page.getByTestId('ocean-card')).toContainText('Coral reef');
  await page.getByRole('button', { name: 'Next stop' }).click();
  await calm(page.getByTestId('ocean-card')).toContainText('Leatherback');
  await page.getByRole('button', { name: 'Stop the tour' }).click();
  await page.getByTestId('ocean-back').click();
  // What was saved waits on the first page and opens the dive at that stop.
  await calm(page.getByTestId('explorers-saved')).toContainText('Anglerfish');
  await page.getByTestId('explorers-saved').getByRole('button', { name: /Anglerfish/ }).first().click(); // prettier-ignore
  await calm(page.getByTestId('ocean-depth')).toHaveText('2,000 m');
  expect(errors).toEqual([]);
});

test('without 3D every place and stop still opens on the flat picture', async ({ page }) => {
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
  const errors = await enter(page, 'ocean');
  const flat = page.getByTestId('ocean-flat');
  await calm(flat).toBeVisible();
  await expect(flat.getByRole('button')).toHaveCount(OCEAN_PLACES.length);
  await page.getByTestId('ocean-dock').getByRole('button', { name: 'Java Trench' }).click();
  await calm(page.getByTestId('ocean-card')).toContainText('7,187 m');
  await page.getByTestId('ocean-dive').click();
  await page.getByTestId('ocean-gauge').press('End');
  await calm(page.getByTestId('ocean-card')).toContainText('Challenger Deep');
  expect(errors).toEqual([]);
});
