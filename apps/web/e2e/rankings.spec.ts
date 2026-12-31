import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Rankings (docs/rankings.md): the page, somebody else's growth, and leaving the boards. Makes its
 * own demo accounts, so it can run again and again:
 *   WEB_URL=http://localhost:8080 API_URL=http://localhost:8080/api \
 *     pnpm --filter @sampledge/web e2e e2e/rankings.spec.ts
 */
const API = process.env.API_URL ?? 'http://localhost:8080/api';

test.describe.configure({ timeout: 150_000 });

async function person(browser: Browser, name: string, isMobile: boolean): Promise<Page> {
  const email = `demo-${name}-${randomUUID().slice(0, 8)}@example.invalid`.toLowerCase();
  const password = `Demo-${randomUUID()}`;
  const r = await fetch(`${API}/v1/network/public/signup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      displayName: `${name} Demo`,
      device: { deviceId: randomUUID(), name: 'Browser', platform: 'web' },
    }),
  });
  expect(r.ok, `sign up: ${r.status}`).toBe(true);
  const context = await browser.newContext(
    isMobile
      ? { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1366, height: 860 } },
  );
  // The flat boards can be read and pressed by name.
  await context.addInitScript(() =>
    localStorage.setItem('sc.games.look', JSON.stringify({ view: '2d' })),
  );
  const page = await context.newPage();
  // The rewards policy, once per person on their first visit to games.
  const policy = page.getByTestId('rewards-policy-ok');
  await page.addLocatorHandler(policy, () => policy.click(), { noWaitAfter: true });
  // The welcome and the shortcut tips can follow each other, so each has its own handler. They also
  // leave by themselves, even while being pressed, which is as good as a press.
  for (const name of ['Skip', 'No more tips']) {
    const button = page.getByRole('button', { name, exact: true }).first();
    await page.addLocatorHandler(
      button,
      () => button.click({ timeout: 3000 }).catch(() => undefined),
      { noWaitAfter: true },
    );
  }
  await page.goto('/login');
  await page.getByRole('tab', { name: 'Personal' }).click();
  await page.getByLabel(/email/i).first().fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/app**');
  return page;
}

test('strangers share a league as players: follow, cheer, and leave the boards', async ({
  browser,
  isMobile,
}) => {
  const [ana, bo] = await Promise.all([
    person(browser, 'Ana', isMobile),
    person(browser, 'Bo', isMobile),
  ]);
  for (const p of [ana, bo]) {
    await p.goto('/app?s=rankings');
    await p.getByRole('button', { name: /My league/ }).click();
    await p.getByTestId('league').getByText('You', { exact: true }).waitFor();
  }
  // Bo came second, so Ana (or somebody from another run) is there: as a player, never by name.
  await expect(bo.getByText('Ana Demo')).toHaveCount(0);
  const other = bo
    .getByTestId('league')
    .getByTestId('rank-row')
    .filter({ hasNot: bo.getByText('You', { exact: true }) })
    .first();
  await other.click();
  const growth = bo.getByTestId('rank-growth');
  await growth.getByText('SampCoins per week').first().waitFor();
  await expect(growth.getByRole('button', { name: 'Profile' })).toHaveCount(0);
  await growth.getByRole('button', { name: 'Follow growth' }).click();
  await growth.getByRole('button', { name: 'Following growth' }).waitFor();
  await growth.getByRole('button', { name: 'Cheer', exact: true }).click();
  await expect(growth.getByRole('button', { name: 'Cheered this week' })).toBeDisabled();
  await bo.keyboard.press('Escape');
  await bo
    .getByRole('button', { name: /Following/ })
    .first()
    .click();
  await expect(bo.getByTestId('following').getByRole('listitem')).toHaveCount(1);

  // One switch takes Ana off every board, and back.
  await ana.getByRole('button', { name: 'How others see me' }).click();
  const show = ana.getByRole('switch', { name: 'Show me on the rankings' });
  await show.click();
  await expect(show).not.toBeChecked();
  await ana.keyboard.press('Escape');
  await ana
    .getByRole('button', { name: /Boards/ })
    .first()
    .click();
  await ana.getByRole('button', { name: 'Today', exact: true }).click();
  await ana.getByRole('button', { name: 'Join the boards' }).click();
  await show.click();
  await expect(show).toBeChecked();
  await Promise.all([ana, bo].map((p) => p.context().close()));
});

test('every section leads to its own board', async ({ browser, isMobile }) => {
  const p = await person(browser, 'Cleo', isMobile);
  for (const [section, board, title] of [
    ['games', 'games', 'Games'],
    ['brain', 'brain', 'Brain Arena'],
    ['streaks', 'streaks', 'Streaks'],
    ['learning', 'learning', 'Learning'],
  ] as const) {
    await p.goto(`/app?s=${section}`);
    if (section === 'games' || section === 'brain')
      await p.getByTestId('center-leaderboard').click();
    const card = p.getByTestId(`rank-card-${board}`);
    await card.getByText('See ranking').click();
    await expect(p.getByTestId(`board-${board}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(p.getByTestId(`board-${board}`)).toContainText(title);
    await p.getByTestId('my-rank').waitFor();
  }
  await p.context().close();
});
