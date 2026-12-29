import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Find an Opponent (docs/multiplayer.md): two people who are not connected, from the search to the
 * result, in Games and in Brain Arena. Makes its own demo accounts, so it can run again and again:
 *   WEB_URL=http://localhost:8080 API_URL=http://localhost:8080/api \
 *     pnpm --filter @sampledge/web e2e e2e/multiplayer.spec.ts
 */
const API = process.env.API_URL ?? 'http://localhost:8080/api';

/** The opponents of a test both look for its game, so tests must not run side by side. */
test.describe.configure({ mode: 'serial', timeout: 150_000 });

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

/** Both press the button for this game, and both accept. */
async function meet(pages: Page[], section: 'games' | 'brain', game: string) {
  await Promise.all(pages.map((p) => p.goto(`/app?s=${section}`)));
  for (const p of pages) {
    await p.getByTestId('find-opponent').waitFor();
    await p.getByTestId('find-opponent-game').click();
    await p.getByTestId(`pick-${game}`).click();
  }
  await Promise.all(pages.map((p) => p.getByTestId('match-accept').click()));
}

test('Games: strangers meet, play to the result and play again', async ({ browser, isMobile }) => {
  const [a, b] = await Promise.all([
    person(browser, 'Ana', isMobile),
    person(browser, 'Bo', isMobile),
  ]);
  await meet([a, b], 'games', 'tictactoe');
  await Promise.all([a, b].map((p) => p.getByTestId('game-room').waitFor()));
  // Strangers never see each other's real names.
  await expect(a.getByText('Bo Demo')).toHaveCount(0);
  await expect(b.getByText('Ana Demo')).toHaveCount(0);
  await a.getByTestId('match-countdown').waitFor({ state: 'detached' });

  // Who begins is drawn by the server.
  const x = await Promise.any(
    [a, b].map((p) =>
      p
        .getByText('Your turn ·')
        .first()
        .waitFor({ state: 'attached', timeout: 15_000 })
        .then(() => p),
    ),
  );
  const y = x === a ? b : a;
  const press = (p: Page, i: number) =>
    p.getByRole('button', { name: new RegExp(`^Square ${i + 1}`) }).click();
  await press(x, 0);
  await press(y, 3);
  await press(x, 1);
  await press(y, 4);
  await press(x, 2);
  await Promise.all([a, b].map((p) => p.getByTestId('match-after').waitFor()));
  await expect(x.getByTestId('match-after').getByTestId('non-redeemable')).toBeVisible();
  await expect(x.getByText('You won!')).toBeVisible();

  await x.getByTestId('match-again').click();
  await y.getByTestId('match-again').click();
  await Promise.all([a, b].map((p) => p.getByTestId('match-countdown').waitFor()));
  await Promise.all([a, b].map((p) => p.context().close()));
});

test('Brain Arena: the same round for both, and the better score wins', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = await Promise.all([
    person(browser, 'Ana', isMobile),
    person(browser, 'Bo', isMobile),
  ]);
  await meet([a, b], 'brain', 'brain-quickcalc');
  await Promise.all([a, b].map((p) => p.getByTestId('math-prompt').waitFor({ timeout: 30_000 })));
  expect(await a.getByTestId('math-prompt').innerText()).toBe(
    await b.getByTestId('math-prompt').innerText(),
  );

  const answer = async (p: Page) => {
    const run = p.getByTestId('battle-run');
    const input = p.getByTestId('math-input');
    let last = '';
    while (await run.count()) {
      const text = await p
        .getByTestId('math-prompt')
        .innerText({ timeout: 500 })
        .catch(() => '');
      const m = /(\d+)\s*([+−×÷-])\s*(\d+)/.exec(text);
      if (!m || text === last || !(await input.isEnabled().catch(() => false))) {
        await p.waitForTimeout(100);
        continue;
      }
      const [x, y] = [Number(m[1]), Number(m[3])];
      const value = { '+': x + y, '×': x * y, '÷': x / y }[m[2]!] ?? x - y;
      // Answers quicker than a person could give are refused.
      await p.waitForTimeout(400);
      await input.fill(String(value), { timeout: 2000 }).catch(() => undefined);
      await input.press('Enter', { timeout: 2000 }).catch(() => undefined);
      last = text;
    }
  };
  await Promise.all([answer(a), b.getByRole('button', { name: /^Leave \(counts/ }).click()]);
  await Promise.all([a, b].map((p) => p.getByTestId('match-after').waitFor()));
  await expect(a.getByText('You won!')).toBeVisible();
  await expect(a.getByText(/1[0-5] of 15 right/)).toBeVisible();
  await Promise.all([a, b].map((p) => p.context().close()));
});
