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
      const b = document.querySelector('.sc-film__phone')!.getBoundingClientRect();
      return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
    }, i - 1);
    expect(covered, `part ${i}: the phone covers the words`).toBe(false);
    await page.waitForTimeout(700);
    await shot(page, `film-${i}`);
  }
  expect(await sideways(page)).toBe(0);
  // The people on the hill take you to their part of the day.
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
    await expect(li.getByRole('img')).toBeVisible();
  }
  await expect(page.locator('.sc-film__phone')).toBeHidden();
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
  await expect(page.getByRole('tabpanel').getByRole('img')).toHaveAccessibleName(/My Notebooks/);
});
