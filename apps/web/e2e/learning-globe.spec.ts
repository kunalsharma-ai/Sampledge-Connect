/**
 * The Learning Hub's globe in 3D (docs/learning-hub.md → World Explorer), drawn in software. The
 * other tests (learning-hub.spec.ts) run without 3D, on the flat map, which has the same panels.
 */
import { expect, test } from '@playwright/test';
import {
  calm,
  map,
  openHub,
  ownWorkspace,
  pressMiddle,
  search,
  SHOTS,
} from './learning-hub.helper';

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  },
});

ownWorkspace();

test('explore the world on the globe and the flat map', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one size is enough for the 3D drawing itself');
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
  };
  await openHub(page);
  await calm(map(page)).toHaveAttribute('data-ready', 'true');
  await shot('home');

  await page.getByTestId('learn-explore').click();
  await calm(map(page)).toHaveAttribute('data-view', '3d');
  await calm(map(page)).toHaveAttribute('data-ready', 'true');
  await shot('globe');

  // A question is answered from the facts; a place opens on the globe.
  await search(page).fill('capital of Kenya');
  await calm(page.getByTestId('learn-answer')).toContainText('Nairobi');
  await search(page).fill('Japan');
  await page.keyboard.press('Enter');
  await calm(page.getByTestId('learn-panel')).toContainText('Tokyo');
  await shot('japan');

  // The country in the middle of the screen opens with a click, on both kinds of map.
  await search(page).fill('Australia');
  await page.keyboard.press('Enter');
  await calm(page.getByTestId('learn-panel')).toContainText('Canberra');
  await page.waitForTimeout(3000);
  for (const view of ['3d', '2d']) {
    await calm(map(page)).toHaveAttribute('data-view', view);
    await page.getByTestId('learn-panel').getByRole('button', { name: 'Close' }).click();
    await calm(page.getByTestId('learn-panel')).toHaveCount(0);
    await pressMiddle(page);
    await calm(page.getByTestId('learn-panel')).toContainText('Australia');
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
