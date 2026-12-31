/**
 * The Learning Hub's globe in 3D (docs/learning-hub.md → World Explorer), drawn in software. The
 * other tests (learning-hub.spec.ts) run without 3D, on the flat map, which has the same panels.
 */
import { expect, test } from '@playwright/test';
import {
  calm,
  fillsTheScreen,
  map,
  openHub,
  ownWorkspace,
  flyAndPress,
  overlaps,
  readMore,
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
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
  };
  await openHub(page);
  // The globe on the home is drawn when somebody comes near it.
  await page.getByTestId('learn-world').scrollIntoViewIfNeeded();
  await calm(map(page)).toHaveAttribute('data-ready', 'true');
  await shot('home');

  // Earth Explorer is the same globe as a planet: no country names, night on its dark side.
  await page.getByTestId('learn-earth-open').click();
  await calm(page.getByRole('heading', { name: 'Earth Explorer', level: 1 }).first()).toBeVisible();
  await calm(map(page)).toHaveAttribute('data-view', '3d');
  await expect(page.getByRole('button', { name: 'Day and night' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await shot('earth');
  await page.getByRole('button', { name: 'Back to the Discovery Hub' }).click();

  await page.getByTestId('learn-explore').click();
  await calm(map(page)).toHaveAttribute('data-view', '3d');
  await calm(map(page)).toHaveAttribute('data-ready', 'true');
  await fillsTheScreen(page, 'learn-explorer');
  expect(await overlaps(page)).toEqual([]);
  await shot('globe');

  // A question is answered from the facts; a place opens on the globe.
  await search(page).fill('capital of Kenya');
  await calm(page.getByTestId('learn-answer')).toContainText('Nairobi');
  await search(page).fill('Japan');
  await page.keyboard.press('Enter');
  const card = page.getByTestId('learn-card');
  await calm(card).toContainText('Tokyo');
  expect(await overlaps(page)).toEqual([]);
  await shot('japan');
  // Every fact on the card says where it comes from.
  const fact = card.getByTestId('xp-fact');
  const before = await fact.textContent();
  await card.getByTestId('xp-next-fact').click();
  await expect(fact).not.toHaveText(before!);
  await expect(fact).toContainText('Source:');
  await readMore(page);
  await calm(page.getByTestId('learn-panel')).toContainText('Tokyo');
  expect(await overlaps(page)).toEqual([]);
  await shot('japan-panel');
  await page.getByTestId('learn-panel').getByRole('button', { name: 'Close' }).click();

  // A continent, the towers, a tour that waits when asked, and nothing but the globe.
  await page.getByRole('button', { name: 'Africa', exact: true }).click();
  await calm(card).toContainText('Most people');
  // The globe really turns there: its middle is a country of Africa.
  let wait = 0;
  await expect(async () => {
    await page.getByRole('button', { name: 'Africa', exact: true }).click();
    await page.waitForTimeout((wait += 4000));
    await shot('africa');
    const box = (await page.locator('.xp-free').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(card).toContainText('· Africa');
  }).toPass({ timeout: 90_000 });
  await page.getByRole('button', { name: 'Africa', exact: true }).click();
  await page.waitForTimeout(wait);
  await page.getByTestId('learn-towers').click();
  await expect(page.getByText('The taller the tower')).toBeVisible();
  expect(await overlaps(page)).toEqual([]);
  await shot('africa-towers');
  await page.getByTestId('learn-towers').click();
  await page.getByTestId('learn-tour').click();
  await card.getByRole('button', { name: 'Pause the tour' }).click();
  await card.getByRole('button', { name: 'Next stop' }).click();
  await expect(card.getByRole('status')).toContainText('Stop 2 of');
  expect(await overlaps(page)).toEqual([]);
  await card.getByRole('button', { name: 'Stop the tour' }).click();
  await page.getByTestId('xp-hide').filter({ visible: true }).click();
  await expect(page.locator('.xp-hud')).toHaveCount(0);
  await page.getByTestId('xp-show').click();

  // The country in the middle of the screen opens with a click, on both kinds of map.
  for (const view of ['3d', '2d']) {
    await calm(map(page)).toHaveAttribute('data-view', view);
    await flyAndPress(page, 'Australia', () => expect(card).toContainText('Australia'), true);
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

test('a browser without 3D says so, and the globe comes when it is back', async ({ page }) => {
  test.setTimeout(120_000);
  // A browser that has switched its graphics off gives no WebGL 2 to anybody.
  await page.addInitScript(() => {
    const own = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
    const w = window as unknown as { off3d: boolean };
    w.off3d = true;
    HTMLCanvasElement.prototype.getContext = function (
      this: unknown,
      kind: string,
      ...a: unknown[]
    ) {
      return w.off3d && kind.startsWith('webgl') ? null : own.call(this, kind, ...a);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await openHub(page);
  const world = page.getByTestId('learn-world');
  await calm(world.getByTestId('learn-no3d')).toContainText('can’t show 3D');
  await calm(map(page)).toHaveAttribute('data-view', '2d');
  await page.evaluate(() => ((window as unknown as { off3d: boolean }).off3d = false));
  await world.getByRole('button', { name: 'try 3D again' }).click();
  await calm(map(page)).toHaveAttribute('data-view', '3d');
  await calm(map(page)).toHaveAttribute('data-ready', 'true');
  await expect(world.getByTestId('learn-no3d')).toHaveCount(0);
});
