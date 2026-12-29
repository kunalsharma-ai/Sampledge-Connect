/**
 * The 18 subjects of the Discovery Hub (docs/learning-hub.md → Subjects) in the real app: finding one,
 * its page, the quick session, a reading, the share card, the journey with its certificate, the
 * weekly challenge and the leaderboard.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { calm, openHub, ownWorkspace, search, SHOTS } from './learning-hub.helper';

test.describe.configure({ timeout: 180_000 });
ownWorkspace();

type Question = [ask: string, right: string, ...rest: unknown[]];
const bank = JSON.parse(
  readFileSync(new URL('../public/learn/data/bank.json', import.meta.url), 'utf8'),
) as { subjects: Record<string, Question[]> };

const hub = (page: Page) => page.getByTestId('learning-hub');
const noOverflow = async (page: Page, where: string) =>
  expect(await hub(page).evaluate((e) => e.scrollWidth - e.clientWidth), where).toBeLessThanOrEqual(0); // prettier-ignore

/** Answers a round with what the bank says. */
async function answer(page: Page, n: number, right: Map<string, string>) {
  for (let i = 0; i < n; i++) {
    const asked = (await page.getByTestId('learn-question').innerText()).trim();
    const good = right.get(asked);
    expect(good, asked).toBeTruthy();
    await page
      .getByTestId('learn-option')
      .filter({ has: page.getByText(good!, { exact: true }) })
      .click();
    await page.getByTestId('learn-next').click();
  }
}
const keyOf = (...ids: string[]) =>
  new Map(ids.flatMap((id) => bank.subjects[id]!.map((q) => [q[0], q[1]] as const)));

test('find a subject and open every page', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openHub(page);
  const list = page.getByTestId('learn-subjects');
  await calm(list.getByRole('listitem')).toHaveCount(18);
  await list.getByRole('searchbox', { name: 'Find a subject' }).fill('ocean');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await list.getByRole('searchbox', { name: 'Find a subject' }).fill('zzz');
  await list.getByRole('button', { name: 'Show all subjects' }).click();
  await list.getByRole('tab', { name: 'Finished' }).click();
  await expect(list).toContainText('No finished journey yet');
  await list.getByRole('button', { name: 'Show all subjects' }).click();

  for (const id of Object.keys(bank.subjects)) {
    await page.getByTestId(`learn-module-${id}`).click();
    await calm(page.getByTestId('learn-lab'), id).toBeVisible();
    await calm(page.getByTestId('learn-subject-fact').first(), id).toBeVisible();
    await expect(page.getByTestId('learn-lab').locator('.lh-wait'), id).toHaveCount(0);
    await noOverflow(page, id);
    if (SHOTS) {
      await page.getByTestId('learn-lab').scrollIntoViewIfNeeded();
      await page.waitForTimeout(700);
      await page.getByTestId('learn-lab').screenshot({ path: `${SHOTS}/${info.project.name}-lab-${id}.png` }); // prettier-ignore
    }
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  }
  expect(errors).toEqual([]);
});

test('a journey from the session to the certificate', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string, full = false) => {
    if (!SHOTS) return;
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png`, fullPage: full });
  };
  await openHub(page);
  await page.getByTestId('learn-module-sub-ocean').click();
  const steps = page.getByTestId('learn-journey');
  await calm(steps).toContainText('0/6');
  await shot('subject');

  // The quick session, to its end.
  await page.getByTestId('learn-session-open').click();
  await shot('session');
  const next = page.getByTestId('learn-session-next');
  for (let i = 0; i < 12 && (await next.isVisible()); i++) await next.click();
  await page.getByRole('button', { name: 'See the whole subject' }).click();
  await calm(steps).toContainText('1/6');

  // Both readings, opened from the steps.
  for (const n of [1, 2]) {
    await steps.getByRole('listitem').nth(n === 1 ? 1 : 4).click(); // prettier-ignore
    const read = page.getByTestId('learn-read');
    await calm(read.getByRole('heading', { level: 2 }).first()).toBeVisible();
    if (n === 1) await shot('reading');
    await hub(page).evaluate((e) => e.scrollTo(0, e.scrollHeight));
    // Two seconds at the end count as read.
    await page.waitForTimeout(2000);
    await page.getByRole('button', { name: 'Back', exact: true }).first().click();
  }
  await page.getByTestId('learn-lab').getByRole('button').first().click();
  await steps.getByRole('listitem').nth(3).click();
  await calm(steps).toContainText('5/6');
  await shot('infographic');

  // The quiz is marked by the server; ten right answers finish the journey.
  await page.getByTestId('learn-subject-quiz').click();
  await calm(page.getByTestId('learn-question')).toBeVisible();
  await shot('question');
  await answer(page, 10, keyOf('sub-ocean'));
  const result = page.getByTestId('learn-result');
  await calm(result).toContainText('10 of 10');
  await shot('result');
  await result.getByRole('button', { name: 'Your certificate' }).click();
  await calm(page.getByTestId('learn-share-picture')).toHaveAttribute('alt', /Asha Rao\. finished/);
  await shot('certificate');
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
});

test('fact of the day, weekly challenge and leaderboard', async ({ page }, info) => {
  await openHub(page);
  const shot = async (name: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
  };
  const day = page.getByTestId('learn-fact-day');
  await calm(day.getByRole('heading')).toBeVisible();
  const first = await day.getByRole('heading').innerText();
  await day.getByRole('button', { name: 'Save' }).click();
  await day.getByTestId('learn-share').click();
  await calm(page.getByTestId('learn-share-picture')).toBeVisible();
  await shot('share');
  await page.keyboard.press('Escape');
  await day.getByRole('button', { name: 'Another fact' }).click();
  await expect(day.getByRole('heading')).not.toHaveText(first);

  // Nobody is on the board before they choose to be.
  const board = page.getByTestId('learn-board');
  await board.scrollIntoViewIfNeeded();
  await expect(board).toContainText('Nobody is on the board yet');
  await page.getByTestId('learn-board-join').click();
  await expect(page.getByTestId('learn-board-join')).toHaveText('Leave the leaderboard');

  // The weekly round can be left and goes on where it stopped.
  const key = keyOf(...Object.keys(bank.subjects));
  await page.getByTestId('learn-home-weekly').click();
  await calm(page.getByTestId('learn-question')).toBeVisible();
  await answer(page, 4, key);
  await page.reload();
  await calm(page.getByTestId('learn-home-weekly')).toBeVisible();
  await page.getByTestId('learn-home-weekly').click();
  await calm(page.getByRole('list', { name: 'Question 5 of 18' })).toBeVisible();
  await answer(page, 14, key);
  await calm(page.getByTestId('learn-result')).toContainText('18 of 18');
  await page.getByRole('button', { name: 'Done' }).click();
  await calm(page.getByTestId('learn-home-weekly')).toBeDisabled();
  await calm(board).toContainText('Asha Rao');
  await calm(board).toContainText('18');
  await board.scrollIntoViewIfNeeded();
  await shot('board');

  await page.getByTestId('learn-mine').click();
  await calm(page.getByRole('button', { name: first }).first()).toBeVisible();
  await shot('progress');
});

test('search finds what a subject says', async ({ page }) => {
  await openHub(page);
  await search(page).fill('habits');
  await page.getByRole('option', { name: /How habits really form/ }).click();
  await calm(page.getByTestId('learn-read')).toBeVisible();
});
