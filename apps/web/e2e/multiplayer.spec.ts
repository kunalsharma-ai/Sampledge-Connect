import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

/**
 * Find an Opponent (docs/multiplayer.md): two people who are not connected, from the search to the
 * result, in Games and in Brain Arena. Makes its own demo accounts, so it can run again and again:
 *   WEB_URL=http://localhost:8080 API_URL=http://localhost:8080/api \
 *     pnpm --filter @sampledge/web e2e e2e/multiplayer.spec.ts
 */
const API = process.env.API_URL ?? 'http://localhost:8080/api';

/** The opponents of a test both look for its game, so tests must not run side by side. */
test.describe.configure({ mode: 'serial', timeout: 150_000 });

const shot = (name: string) =>
  `${process.env.SHOTS}/${name.toLowerCase().replaceAll(' ', '-')}.png`;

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

/** Both press the button for this game: that was their yes, the match starts by itself. */
async function meet(pages: Page[], section: 'games' | 'brain', game: string) {
  await Promise.all(pages.map((p) => p.goto(`/app?s=${section}`)));
  for (const p of pages) {
    await p.getByTestId('find-opponent').waitFor();
    await p.getByTestId('find-opponent-game').click();
    await p.getByTestId(`pick-${game}`).click();
  }
}

/** Answers the sums as long as the run is on the screen. */
async function answer(p: Page, run: Locator) {
  const input = p.getByTestId('math-input');
  while (await run.count()) {
    const text = await p
      .getByTestId('math-prompt')
      .innerText({ timeout: 500 })
      .catch(() => '');
    const m = /(\d+)\s*([+−×÷-])\s*(\d+)/.exec(text);
    if (!m || !(await input.isEnabled().catch(() => false))) {
      await p.waitForTimeout(100);
      continue;
    }
    const [x, y] = [Number(m[1]), Number(m[3])];
    const value = { '+': x + y, '×': x * y, '÷': x / y }[m[2]!] ?? x - y;
    // Answers quicker than a person could give are refused.
    await p.waitForTimeout(400);
    await input.fill(String(value), { timeout: 2000 }).catch(() => undefined);
    await input.press('Enter', { timeout: 2000 }).catch(() => undefined);
    // Not taken (too quick, or the field was not ready): the same question is answered again.
    await p
      .getByTestId('math-prompt')
      .filter({ hasNotText: text })
      .waitFor({ timeout: 2500 })
      .catch(() => undefined);
  }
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
  // Both read at once that this one counts.
  for (const p of [a, b])
    await expect(p.getByTestId('match-rated')).toHaveText(/^Rated.*counts for your Games rank$/);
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
  await expect(x.getByTestId('match-after').getByTestId('points-note')).toBeVisible();
  await expect(x.getByText('You won!')).toBeVisible();

  await x.getByTestId('match-again').click();
  await y.getByTestId('match-again').click();
  await Promise.all([a, b].map((p) => p.getByTestId('match-countdown').waitFor()));

  // The rank card counts the match and finds the next one.
  await x.evaluate(() => sessionStorage.removeItem('sc.match.room'));
  await x.goto('/app?s=games');
  await x.getByTestId('center-achievements').click();
  const card = x.getByTestId('my-rank-games');
  await expect(card.getByTestId('rated-count')).toHaveText('1 of 3');
  await expect(card.getByTestId('rated-how')).toBeVisible();
  await card.getByTestId('play-rated').click();
  await x.getByTestId('match-searching').or(x.getByTestId('match-offer')).first().waitFor();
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

  await Promise.all([
    answer(a, a.getByTestId('battle-run')),
    b.getByRole('button', { name: /^Leave \(counts/ }).click(),
  ]);
  await Promise.all([a, b].map((p) => p.getByTestId('match-after').waitFor()));
  await expect(a.getByText('You won!')).toBeVisible();
  await expect(a.getByText(/1[0-5] of 15 right/)).toBeVisible();
  await Promise.all([a, b].map((p) => p.context().close()));
});

for (const [section, one, two] of [
  ['games', 'chess', 'fourinrow'],
  ['brain', 'brain-quickcalc', 'brain-sequence'],
] as const)
  test(`${section}: two people who look for different games still meet`, async ({
    browser,
    isMobile,
  }) => {
    const [a, b] = await Promise.all([
      person(browser, 'Ana', isMobile),
      person(browser, 'Bo', isMobile),
    ]);
    await Promise.all(
      [a, b].map(async (p, i) => {
        await p.goto(`/app?s=${section}`);
        await p.getByTestId('find-opponent-game').click();
        await p.getByTestId(`pick-${i ? two : one}`).click();
      }),
    );
    // Only the one whose game would change is asked, and may ask for their own instead.
    const x = await Promise.any(
      [a, b].map((p) =>
        p
          .getByTestId('match-swap')
          .waitFor({ timeout: 40_000 })
          .then(() => p),
      ),
    );
    const y = x === a ? b : a;
    await x.getByTestId('match-swap').click();
    await y.getByTestId('match-accept').click();
    await Promise.all(
      [a, b].map((p) =>
        p
          .getByTestId('game-room')
          .or(p.getByTestId('battle-run'))
          .first()
          .waitFor({ timeout: 30_000 }),
      ),
    );
    await Promise.all([a, b].map((p) => p.context().close()));
  });

for (const [section, game] of [
  ['games', 'tictactoe'],
  ['brain', 'brain-quickcalc'],
] as const)
  test(`${section}: challenge a player from the online list`, async ({ browser, isMobile }) => {
    const [a, b] = await Promise.all([
      person(browser, 'Ana', isMobile),
      person(browser, 'Bo', isMobile),
    ]);
    // Bo gets a player name, then does something else in the app: being online is enough.
    const name = `Comet ${randomUUID().slice(0, 6)}`;
    await b.goto('/app?s=games');
    await b.getByTestId('find-opponent').waitFor();
    const put = await b.evaluate(
      async ([url, name]) => {
        const token = await new Promise<string>((done) => {
          const real = window.fetch;
          window.fetch = (...x) => {
            const h = new Headers((x[1]?.headers ?? {}) as HeadersInit);
            const t = h.get('authorization');
            if (t) {
              window.fetch = real;
              done(t);
            }
            return real(...x);
          };
        });
        const r = await fetch(`${url}/v1/games/me/name`, {
          method: 'PUT',
          headers: { authorization: token, 'content-type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        return r.status;
      },
      [API, name],
    );
    expect(put).toBe(200);
    await b.goto('/app?s=network-home');

    await a.goto(`/app?s=${section}`);
    await a.getByTestId('open-arena').click();
    const ask = async () => {
      await a.getByTestId('player-search').fill(name);
      const row = a.getByTestId('online-player').filter({ hasText: name });
      await row.getByTestId('challenge-player').click();
      await a.getByTestId(`pick-${game}`).first().click();
      await expect(a.getByTestId('challenge-asked')).toBeVisible();
      await b.getByTestId('challenge-card').waitFor();
    };
    await ask();
    await b.getByTestId('challenge-decline').click();
    await expect(a.getByText(/can’t play now/)).toBeVisible();
    await ask();
    await a.getByTestId('challenge-cancel').click();
    await expect(b.getByTestId('challenge-card')).toHaveCount(0);
    await ask();
    await b.getByTestId('challenge-accept').click();
    await Promise.all(
      [a, b].map((p) =>
        p
          .getByTestId('game-room')
          .or(p.getByTestId('battle-run'))
          .first()
          .waitFor({ timeout: 30_000 }),
      ),
    );
    await Promise.all([a, b].map((p) => p.context().close()));
  });

test('a link opens a private room', async ({ browser, isMobile }) => {
  const [a, b] = await Promise.all([
    person(browser, 'Ana', isMobile),
    person(browser, 'Bo', isMobile),
  ]);
  await a.goto('/app?s=games');
  await a.getByTestId('open-arena').click();
  await a.getByTestId('room-private').click();
  await a.getByTestId('room-create').click();
  const code = (await a.getByTestId('room-code-text').innerText()).trim();
  await b.goto(`/app?s=games&room=${code}`);
  await Promise.all([a, b].map((p) => p.getByTestId('match-countdown').waitFor()));
  for (const p of [a, b])
    await expect(p.getByTestId('match-rated')).toHaveText(/^Not rated.*a room match$/);
  await Promise.all([a, b].map((p) => p.context().close()));
});

/** Signs in as many people as a Battle Room needs, two at a time. */
async function people(browser: Browser, names: string[], isMobile: boolean): Promise<Page[]> {
  const out: Page[] = [];
  for (let i = 0; i < names.length; i += 2)
    out.push(
      ...(await Promise.all(names.slice(i, i + 2).map((n) => person(browser, n, isMobile)))),
    );
  return out;
}
/** Quick battle for this many, in this game. */
async function battle(p: Page, section: 'games' | 'brain', kind: string, game: string) {
  await p.goto(`/app?s=${section}`);
  await p.getByTestId('open-arena').click();
  await p.getByTestId('tile-battle').click();
  await p.getByTestId(`battle-${kind}`).click();
  await p.getByTestId('battle-game').click();
  await p.getByTestId(`pick-${game}`).click();
  await p.getByTestId('battle-go').click();
  await p.getByTestId('battle-lobby').waitFor();
}
/** Nothing sticks out of the page to the side. */
async function fits(p: Page) {
  const over = await p.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(1);
}

test('Games: four strangers fill a battle room, play, and go on when one leaves', async ({
  browser,
  isMobile,
}) => {
  const all = await people(browser, ['Ana', 'Bo', 'Cid', 'Dee'], isMobile);
  const [a, b, c, d] = all as [Page, Page, Page, Page];
  await battle(a, 'games', '4', 'ludo');
  await expect(a.getByTestId('battle-count')).toHaveText('1 of 4 here');
  // Two press the button, one takes the free place from the list of open rooms, which is live.
  await d.goto('/app?s=games');
  await d.getByTestId('open-arena').click();
  await battle(b, 'games', '4', 'ludo');
  await battle(c, 'games', '4', 'ludo');
  await expect(a.getByTestId('battle-count')).toHaveText('3 of 4 here');
  await fits(a);
  await d
    .getByTestId('open-room')
    .filter({ hasText: 'Ludo' })
    .getByTestId('open-room-join')
    .first()
    .click();
  await Promise.all(all.map((p) => p.getByTestId('match-countdown').waitFor({ timeout: 25_000 })));
  await Promise.all(
    all.map((p) =>
      expect(p.getByTestId('match-players').getByTestId('player-face')).toHaveCount(4),
    ),
  );
  for (const n of ['Bo', 'Cid', 'Dee']) await expect(a.getByText(`${n} Demo`)).toHaveCount(0);

  // Back to the games by mistake: the running match is one press away.
  await a.getByTestId('match-countdown').waitFor({ state: 'detached' });
  await a.goto('/app?s=games');
  if (
    await a
      .getByTestId('game-room')
      .isVisible()
      .catch(() => false)
  )
    await a.getByRole('button', { name: 'Back' }).first().click();
  await a.getByTestId('match-resume-go').or(a.getByTestId('game-room')).first().waitFor();
  if (await a.getByTestId('match-resume-go').isVisible())
    await a.getByTestId('match-resume-go').click();
  await a.getByTestId('game-room').waitFor();

  await b.getByRole('button', { name: 'Leave game' }).click();
  await b.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(a.getByTestId('match-players').getByText('Left the game')).toBeVisible();
  await expect(a.getByTestId('match-after')).toHaveCount(0);
  await Promise.all(all.map((p) => p.context().close()));
});

test('Brain Arena: two against two, teams, ready, the result and again together', async ({
  browser,
  isMobile,
}) => {
  const all = await people(browser, ['Ana', 'Bo', 'Cid', 'Dee'], isMobile);
  const [a, b, c, d] = all as [Page, Page, Page, Page];
  await battle(a, 'brain', '4-teams', 'brain-quickcalc');
  await battle(b, 'brain', '4-teams', 'brain-quickcalc');
  await expect(a.getByTestId('battle-seat')).toHaveCount(2);
  // One in each team; Bo comes over and goes back.
  await b.getByTestId('battle-switch').first().click();
  await expect(a.getByText('Both teams need the same number of players')).toBeVisible();
  await b.getByTestId('battle-switch').first().click();
  await battle(c, 'brain', '4-teams', 'brain-quickcalc');
  await a.getByTestId('battle-ready').click();
  await expect(c.locator('[data-testid="battle-seat"][data-ready="true"]')).toHaveCount(1);
  await fits(a);
  await battle(d, 'brain', '4-teams', 'brain-quickcalc').catch(() => undefined);
  await Promise.all(all.map((p) => p.getByTestId('math-prompt').waitFor({ timeout: 40_000 })));
  const prompts = await Promise.all(all.map((p) => p.getByTestId('math-prompt').innerText()));
  expect(new Set(prompts).size).toBe(1);
  await Promise.all(all.map((p) => p.getByRole('button', { name: /^Leave \(counts/ }).click()));
  await Promise.all(all.map((p) => p.getByTestId('match-after').waitFor()));

  await Promise.all(all.map((p) => p.getByTestId('match-again').click()));
  await Promise.all(all.map((p) => p.getByTestId('battle-run').waitFor({ timeout: 40_000 })));
  await Promise.all(all.map((p) => p.context().close()));
});

test('a page loaded while Leave is on its way does not open the room again', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = (await people(browser, ['Ana', 'Bo'], isMobile)) as [Page, Page];
  await battle(a, 'games', '3', 'ludo');
  await battle(b, 'games', '3', 'ludo');
  await expect(b.getByTestId('battle-count')).toHaveText('2 of 3 here', { timeout: 25_000 });
  // The answer to Leave never comes back to this page.
  await b.route('**/games/rooms/*/actions', async (r) => {
    await r.fetch();
  });
  const pressed = b.waitForRequest('**/games/rooms/*/actions');
  await b.getByRole('button', { name: 'Leave', exact: true }).click();
  await pressed;
  expect(await b.evaluate(() => sessionStorage.getItem('sc.match.room'))).toBeNull();
  await expect(a.getByTestId('battle-count')).toHaveText('1 of 3 here');
  await b.goto('/app?s=games');
  await b.getByTestId('open-arena').click();
  await b.getByTestId('tile-battle').waitFor();
  await expect(b.getByTestId('game-room')).toHaveCount(0);
  await Promise.all([a, b].map((p) => p.context().close()));
});

test('three play when three are in, and somebody who goes away gives the place back', async ({
  browser,
  isMobile,
}) => {
  const all = await people(browser, ['Ana', 'Bo', 'Cid'], isMobile);
  const [a, b, c] = all as [Page, Page, Page];
  // Two press at the same moment: they still end up in one room.
  await Promise.all([a, b].map((p) => battle(p, 'games', '3', 'dominoes')));
  await expect(a.getByTestId('battle-count')).toHaveText('2 of 3 here', { timeout: 25_000 });
  await expect(b.getByTestId('battle-count')).toHaveText('2 of 3 here');
  await b.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(a.getByTestId('battle-count')).toHaveText('1 of 3 here');
  await battle(b, 'games', '3', 'dominoes');
  await battle(c, 'games', '3', 'dominoes');
  await Promise.all(all.map((p) => p.getByTestId('match-countdown').waitFor({ timeout: 25_000 })));
  await Promise.all(all.map((p) => p.context().close()));
});

test('roulette: a free player and a game by chance', async ({ browser, isMobile }) => {
  const [a, b] = (await people(browser, ['Ana', 'Bo'], isMobile)) as [Page, Page];
  await b.goto('/app?s=games');
  await b.getByTestId('find-opponent').waitFor();
  await a.goto('/app?s=games');
  await a.getByTestId('open-arena').click();
  await a.getByTestId('tile-roulette').click();
  await a.getByTestId('roulette-spin').click();
  await a.getByTestId('roulette-ask').click();
  await b.getByTestId('challenge-accept').click();
  await Promise.all(
    [a, b].map((p) =>
      p
        .getByTestId('game-room')
        .or(p.getByTestId('battle-run'))
        .first()
        .waitFor({ timeout: 30_000 }),
    ),
  );
  await Promise.all([a, b].map((p) => p.context().close()));
});

for (const section of ['games', 'brain'] as const)
  test(`${section}: the weekly cup takes strangers and opens its game`, async ({
    browser,
    isMobile,
  }) => {
    const [a, b] = await Promise.all([
      person(browser, 'Ana', isMobile),
      person(browser, 'Bo', isMobile),
    ]);
    for (const p of [a, b]) {
      await p.goto(`/app?s=${section}`);
      await p.getByTestId('center-tournaments').click();
    }
    const cup = (p: Page) => p.getByTestId('cup-score');
    const count = async () => Number(/(\d+) players?/.exec(await cup(a).innerText())?.[1]);
    await cup(a).getByRole('button', { name: 'Sign up' }).click();
    await cup(a).getByRole('button', { name: 'Play now' }).waitFor();
    const before = await count();
    await cup(b).getByRole('button', { name: 'Sign up' }).click();
    // The other one's sign-up arrives by itself, under a player name.
    await expect.poll(count, { timeout: 15_000 }).toBe(before + 1);
    await cup(a).getByRole('button', { name: 'Standings' }).click();
    const page = a.getByTestId('tournament-page');
    await expect(page.getByText(/\w+ \w+ \d{4}/).first()).toBeVisible();
    await expect(page.getByText('Bo Demo')).toHaveCount(0);
    await page.getByRole('button', { name: 'Play now' }).click();
    // Brain Arena's cup is one of its own games one week and a puzzle another.
    const opened =
      section === 'brain'
        ? a.getByTestId('brain-play').or(a.getByTestId('game-detail'))
        : a.getByTestId('game-detail');
    await expect(opened).toBeVisible();
    await Promise.all([a, b].map((p) => p.context().close()));
  });

test('a cup of one’s own: sign up, play, and both see the same standings', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = await Promise.all([
    person(browser, 'Ana', isMobile),
    person(browser, 'Bo', isMobile),
  ]);
  const name = `Sums ${randomUUID().replace(/\d/g, 'x').slice(0, 13)}`;
  await a.goto('/app?s=brain');
  await a.getByTestId('center-tournaments').click();
  await a.getByTestId('cup-score').getByRole('button', { name: 'Standings' }).click();
  await a.getByRole('button', { name: 'All tournaments' }).click();
  await a.getByRole('button', { name: 'New tournament' }).click();
  const form = a.getByTestId('tournament-form');
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('Game').selectOption('brain-quickcalc');
  await form.getByLabel('Format').selectOption('score');
  await expect(form.getByText(/no SampCoins are won or lost/)).toBeVisible();
  await a.getByRole('button', { name: 'Create tournament' }).click();
  await a.getByRole('button', { name: 'Sign up' }).click();

  await b.goto('/app?s=brain');
  await b.getByTestId('center-tournaments').click();
  await b.getByTestId('cup-score').getByRole('button', { name: 'Standings' }).click();
  await b.getByRole('button', { name: 'All tournaments' }).click();
  await b.getByRole('button', { name: new RegExp(name) }).click();
  await b.getByRole('button', { name: 'Sign up' }).click();
  await a.getByRole('button', { name: 'Start now' }).click();

  // It started on the other device: the button to play is there by itself.
  await b.getByRole('button', { name: 'Play now' }).click();
  await b.getByTestId('brain-level-easy').click();
  await b.getByTestId('brain-play').click();
  await b.getByTestId('math-prompt').waitFor({ timeout: 30_000 });
  await answer(b, b.getByTestId('math-prompt'));
  await b.getByTestId('brain-result').waitFor();

  // The result is on the other one's screen by itself.
  const row = a.getByTestId('standings').getByRole('listitem');
  await expect(row).toHaveCount(1, { timeout: 15_000 });
  await expect(row).toContainText(/\w+ \w+ \d{4}/);
  await expect(row).toContainText('1 played');
  await Promise.all([a, b].map((p) => p.context().close()));
});

test('a party of three stays together from Games to Brain Arena', async ({ browser, isMobile }) => {
  const all = await people(browser, ['Ana', 'Bo', 'Cid'], isMobile);
  const [a, b, c] = all as [Page, Page, Page];
  await b.goto('/app?s=games');
  await b.getByTestId('find-opponent').waitFor();
  await a.goto('/app?s=games');
  await a.getByTestId('open-arena').click();
  await a.getByTestId('tile-party').click();
  await a.getByTestId('party-create').click();
  await a.getByTestId('party-invite').click();
  await a.getByTestId('party-ask').first().click();
  // The invitation shows wherever the other one is, under a player name.
  await expect(b.getByTestId('party-invitation')).toBeVisible();
  await expect(b.getByTestId('party-invitation')).not.toContainText('Ana Demo');
  await b.getByTestId('party-accept').click();
  await a.getByRole('dialog', { name: 'Invite to your party' }).press('Escape');
  await expect(a.getByTestId('party-member')).toHaveCount(2);

  // The third one comes with the code, from Brain Arena.
  const code = await a.getByTestId('party-code-text').innerText();
  await c.goto('/app?s=brain');
  await c.getByTestId('open-arena').click();
  await c.getByTestId('tile-party').click();
  await c.getByTestId('party-code').fill(code);
  await c.getByTestId('party-code-join').click();
  for (const p of [a, c]) await expect(p.getByTestId('party-member')).toHaveCount(3);
  await expect(c.getByTestId('party')).not.toContainText('Demo');
  await expect(c.getByTestId('party-play-games')).toHaveCount(0);

  const play = async (section: 'games' | 'brain', game: string) => {
    await a.getByTestId(`party-play-${section}`).click();
    await a.getByTestId(`pick-${game}`).click();
    await a.getByTestId('party-size-3').click();
    await a.getByTestId('battle-lobby').waitFor();
    for (const p of [b, c]) await p.getByTestId('party-call-join').click();
    await expect(a.getByTestId('battle-count')).toHaveText('3 of 3 here');
  };
  await play('games', 'ludo');
  await Promise.all(all.map((p) => p.getByTestId('match-countdown').waitFor({ timeout: 25_000 })));

  // Out of that game, and into the next one with the same people.
  for (const p of [c, b, a]) {
    await p.getByTestId('match-countdown').waitFor({ state: 'detached' });
    // The last one's game is over as soon as the others are gone.
    if (p !== a) {
      await p.getByRole('button', { name: 'Leave game' }).click();
      await p.getByRole('button', { name: 'Leave', exact: true }).click();
    } else await p.getByTestId('match-after').waitFor();
  }
  await a.goto('/app?s=brain');
  await a.getByTestId('open-arena').click();
  await a.getByTestId('tile-party').click();
  await expect(a.getByTestId('party-member')).toHaveCount(3);
  await play('brain', 'brain-quickcalc');
  await Promise.all(all.map((p) => p.getByTestId('math-prompt').waitFor({ timeout: 40_000 })));
  await Promise.all(all.map((p) => p.context().close()));
});

test('free places of a party’s room go to others only when the host says so', async ({
  browser,
  isMobile,
}) => {
  const all = await people(browser, ['Ana', 'Bo', 'Cid'], isMobile);
  const [a, b, c] = all as [Page, Page, Page];
  await a.goto('/app?s=games');
  await a.getByTestId('open-arena').click();
  await a.getByTestId('tile-party').click();
  await a.getByTestId('party-create').click();
  const code = await a.getByTestId('party-code-text').innerText();
  await b.goto('/app?s=games');
  await b.getByTestId('open-arena').click();
  await b.getByTestId('tile-party').click();
  await b.getByTestId('party-code').fill(code);
  await b.getByTestId('party-code-join').click();
  await expect(a.getByTestId('party-member')).toHaveCount(2);
  await a.getByTestId('party-play-games').click();
  await a.getByTestId('pick-ludo').click();
  await a.getByTestId('party-size-3').click();
  await b.getByTestId('party-call-join').click();
  await expect(a.getByTestId('battle-count')).toHaveText('2 of 3 here');
  await a.getByTestId('battle-fill').click();
  await expect(a.getByTestId('battle-fill')).toHaveCount(0);
  await battle(c, 'games', '3', 'ludo');
  await Promise.all(all.map((p) => p.getByTestId('match-countdown').waitFor({ timeout: 25_000 })));
  await Promise.all(all.map((p) => p.context().close()));
});

test('a third one watches when both players allow it, and sees their gaming profile', async ({
  browser,
  isMobile,
}) => {
  const all = await people(browser, ['Ana', 'Bo', 'Cid'], isMobile);
  const [a, b, c] = all as [Page, Page, Page];
  for (const p of [a, b]) {
    // The offer to turn notifications on lies above the page's end on a phone.
    await p.addLocatorHandler(p.getByTestId('push-prompt'), () =>
      p.getByTestId('push-prompt').getByRole('button', { name: 'Not now' }).click(),
    );
    await p.goto('/app?s=games');
    await p.getByTestId('open-arena').click();
    const box = p.getByTestId('pref-watchable');
    await expect(box).toBeEnabled();
    await expect(box).not.toBeChecked();
    const saved = p.waitForResponse((r) => r.url().endsWith('/games/me/prefs') && r.ok());
    await box.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await box.check();
    await saved;
  }
  await meet([a, b], 'games', 'tictactoe');
  await Promise.all([a, b].map((p) => p.getByTestId('game-room').waitFor()));
  await c.goto('/app?s=games');
  await c.getByTestId('open-arena').click();
  await c.getByTestId('tile-watch').click();
  await c.getByTestId('watch-go').first().click();
  await expect(c.getByTestId('watch-seat')).toHaveCount(2);
  await expect(c.getByTestId('watch')).not.toContainText('Demo');
  await c.getByTestId('watch-cheer').first().click();
  await expect(a.getByTestId('watched-by')).toContainText('1 watching');
  // A move shows on the viewer's board, who can't move there.
  const x = await Promise.any(
    [a, b].map((p) =>
      p
        .getByText('Your turn ·')
        .first()
        .waitFor({ state: 'attached', timeout: 20_000 })
        .then(() => p),
    ),
  );
  await x.getByRole('button', { name: /^Square 1/ }).click();
  await expect(c.getByTestId('watch').getByRole('button', { name: /^Square 1, / })).toBeVisible();
  await c.keyboard.press('Escape');
  await c.keyboard.press('Escape');
  await c.getByTestId('player-profile').first().click();
  await expect(c.getByTestId('gaming-profile')).toContainText('win rate');
  await expect(c.getByTestId('gaming-profile')).not.toContainText('Demo');
  await Promise.all(all.map((p) => p.context().close()));
});

test('live games: both play at the same moment, and both see the same end', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = await Promise.all([
    person(browser, 'Ira', isMobile),
    person(browser, 'Raj', isMobile),
  ]);
  await meet([a, b], 'games', 'roboring');
  await Promise.all([a, b].map((p) => p.getByTestId('live-board').locator('canvas').waitFor()));
  // On a phone there are buttons; they are as good as the keys.
  const punch = a.getByRole('button', { name: 'Punch' });
  if (isMobile) await expect(punch).toBeVisible();
  // Nothing sticks out at the side.
  for (const p of [a, b])
    expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThan(
      2,
    );
  // One attacks, the other only stands there.
  const won = a.getByTestId('match-after');
  const left = (await a.locator('.gb-live-bar .who').first().innerText()).includes('You');
  await a.keyboard.down(left ? 'd' : 'a');
  for (let i = 0; i < 400 && !(await won.count()); i++) {
    if (isMobile && i % 2) {
      await punch.dispatchEvent('pointerdown').catch(() => undefined);
      await punch.dispatchEvent('pointerup').catch(() => undefined);
    } else await a.keyboard.press('j');
    await a.waitForTimeout(150);
  }
  await Promise.all([a, b].map((p) => p.getByTestId('match-after').waitFor()));
  await expect(a.getByText('You won!')).toBeVisible();
  await expect(b.getByText('You won!')).toHaveCount(0);
  // The scores are at the top: no second card with an empty 3D table under the result.
  for (const p of [a, b]) await expect(p.getByTestId('game-scene')).toHaveCount(0);
  await Promise.all([a, b].map((p) => p.context().close()));
});

test('Blade Duel: both fight, both see the same clock, and one of them wins', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = await Promise.all([
    person(browser, 'Kim', isMobile),
    person(browser, 'Leo', isMobile),
  ]);
  await meet([a, b], 'games', 'bladeduel');
  await Promise.all([a, b].map((p) => p.getByTestId('live-board').locator('canvas').waitFor()));
  if (isMobile) await expect(a.getByRole('button', { name: 'High cut' })).toBeVisible();
  for (const p of [a, b])
    expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThan(
      2,
    );
  // One walks up and cuts, the other only stands there.
  const won = a.getByTestId('match-after');
  const left = (await a.locator('.gb-live-bar .who').first().innerText()).includes('You');
  await a.keyboard.down(left ? 'd' : 'a');
  for (let i = 0; i < 400 && !(await won.count()); i++) {
    await a.keyboard.press(i % 3 ? 'j' : 'k');
    await a.waitForTimeout(150);
  }
  await Promise.all([a, b].map((p) => p.getByTestId('match-after').waitFor()));
  await expect(a.getByText('You won!')).toBeVisible();
  await expect(b.getByText('You won!')).toHaveCount(0);
  await Promise.all([a, b].map((p) => p.context().close()));
});

test('Puck Clash: the table works for both, and who leaves loses', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = await Promise.all([
    person(browser, 'Uma', isMobile),
    person(browser, 'Jon', isMobile),
  ]);
  await meet([a, b], 'games', 'puckclash');
  const board = (p: Page) => p.getByTestId('live-board');
  await Promise.all([a, b].map((p) => board(p).locator('canvas').waitFor()));
  // The clock runs on both: the server has heard from both.
  for (const p of [a, b])
    await expect(board(p).locator('.t')).toHaveText(/^1:5\d$/, { timeout: 15_000 });
  await a.waitForTimeout(3_500);
  await a.getByRole('button', { name: 'Leave game' }).click();
  await a.getByRole('dialog').getByRole('button', { name: /Leave/ }).click();
  await b.getByTestId('match-after').waitFor();
  await expect(b.getByText('You won!')).toBeVisible();
  await Promise.all([a, b].map((p) => p.context().close()));
});

test('every live game can be played with the computer', async ({ browser, isMobile }) => {
  const a = await person(browser, 'Mia', isMobile);
  const later = a.getByTestId('push-prompt').getByRole('button', { name: 'Not now' });
  await a.addLocatorHandler(later, () => later.click({ timeout: 3000 }).catch(() => undefined), {
    noWaitAfter: true,
  });
  for (const [game, clock] of [
    ['Puck Clash', /^1:5\d$/],
    ['Tag Titans', /^\d:\d\d$/],
    ['Blade Duel', /^\d:\d\d$/],
    ['Wizard Clash', /^\d:\d\d$/],
    ['Tank Arena', /^\d:\d\d$/],
    ['Sky Joust', /^\d:\d\d$/],
    ['Fort Fight', /^\d:\d\d$/],
    ['Monster Mash', /^\d:\d\d$/],
    ['Dodge Storm', /^\d:\d\d$/],
    ['Tug Titans', /^\d:\d\d$/],
    ['Orbit Duel', /^\d:\d\d$/],
    ['Paint Wars', /^\d:\d\d$/],
    ['Head Football', /^\d:\d\d$/],
  ] as const) {
    await a.goto('/app?s=games');
    await a
      .getByPlaceholder(/search/i)
      .first()
      .fill(game);
    await a
      .getByRole('button', { name: new RegExp(game) })
      .first()
      .click();
    if (process.env.SHOTS)
      await a.waitForTimeout(700).then(() => a.screenshot({ path: shot(`detail-${game}`) }));
    await a.getByTestId('way-practice').click();
    const board = a.getByTestId('live-practice');
    await expect(board.locator('.t')).toHaveText(clock, { timeout: 15_000 });
    // It moves.
    const at = await board.locator('.t').innerText();
    await expect(board.locator('.t')).not.toHaveText(at, { timeout: 15_000 });
    // Arrow keys reach the board, although it is in a dialog.
    await a.keyboard.press('ArrowUp');
    if (process.env.SHOTS)
      await a.waitForTimeout(3000).then(() => a.screenshot({ path: shot(`play-${game}`) }));
  }
  await a.context().close();
});

test('Word chain, Scramble battle and Team Sudoku have a computer with six levels', async ({
  browser,
  isMobile,
}) => {
  const a = await person(browser, 'Nia', isMobile);
  const later = a.getByTestId('push-prompt').getByRole('button', { name: 'Not now' });
  await a.addLocatorHandler(later, () => later.click({ timeout: 3000 }).catch(() => undefined), {
    noWaitAfter: true,
  });
  for (const game of ['Word chain', 'Scramble battle', 'Team Sudoku']) {
    await a.goto('/app?s=games');
    await a
      .getByPlaceholder(/search/i)
      .first()
      .fill(game);
    await a
      .getByRole('button', { name: new RegExp(game, 'i') })
      .first()
      .click();
    await a.getByTestId('way-computer').click();
    const levels = a.getByTestId('computer-levels');
    await levels.getByRole('radio', { name: /Impossible/ }).click();
    if (process.env.SHOTS) await a.screenshot({ path: shot(`levels-${game}`) });
    await a.getByTestId('computer-start').click();
    await expect(a.getByText(/Vs computer · Impossible/)).toBeVisible();
    // The computer takes its part by itself.
    if (game === 'Scramble battle' || game === 'Team Sudoku')
      await expect(a.getByText(/Computer/).first()).toBeVisible();
    if (process.env.SHOTS)
      await a.waitForTimeout(6000).then(() => a.screenshot({ path: shot(`solo-${game}`) }));
  }
  await a.context().close();
});

test('game cards lean towards the mouse, and stay still with calm movement', async ({
  browser,
  isMobile,
}) => {
  test.skip(isMobile, 'There is no mouse on a phone.');
  const a = await person(browser, 'Hal', false);
  await a.goto('/app?s=games');
  const card = a.locator('[data-testid^="game-tile-"]').first();
  const lean = () => card.evaluate((x: HTMLElement) => x.style.getPropertyValue('--lx'));
  // Again when the page above the card was still loading, or closing the policy took the mouse away.
  await expect(async () => {
    await card.hover({ position: { x: 20, y: 60 } });
    expect(await lean()).toMatch(/^-0\.[34]/);
  }).toPass({ timeout: 20_000 });
  await a.evaluate(() => (document.documentElement.dataset.motion = 'reduced'));
  await a.mouse.move(2, 2);
  await expect.poll(lean).toBe('');
  await card.hover({ position: { x: 40, y: 60 } });
  expect(await lean()).toBe('');
  await a.context().close();
});

test('Grid Rivals: three race, one leaves and the race goes on, the last one wins', async ({
  browser,
  isMobile,
}) => {
  const all = await people(browser, ['Eli', 'Fay', 'Gus'], isMobile);
  const [a, b, c] = all as [Page, Page, Page];
  for (const p of all) await battle(p, 'games', '3', 'gridrivals');
  const board = (p: Page) => p.getByTestId('live-board');
  // Everybody drives in the same race.
  for (const p of all) {
    await expect(board(p).locator('.t')).toHaveText('Lap 1 of 3', { timeout: 30_000 });
    await expect(board(p).locator('.gb-live-list li')).toHaveCount(3);
    await fits(p);
  }
  if (isMobile) await expect(a.getByRole('button', { name: 'Boost' })).toBeVisible();
  await a.waitForTimeout(3_000);
  const leave = async (p: Page) => {
    await p.getByRole('button', { name: 'Leave game' }).click();
    await p.getByRole('dialog').getByRole('button', { name: /Leave/ }).click();
  };
  await leave(b);
  await expect(board(a).locator('li.out')).toHaveCount(1, { timeout: 15_000 });
  await expect(a.getByTestId('match-after')).toHaveCount(0);
  await leave(c);
  await a.getByTestId('match-after').waitFor();
  await expect(a.getByText('You won!')).toBeVisible();
  await expect(a.getByTestId('prize')).toHaveAttribute('data-outcome', 'win');
  await Promise.all(all.map((p) => p.context().close()));
});

test('Last Bot Standing: who stays on the platform wins, and all see it', async ({
  browser,
  isMobile,
}) => {
  const all = await people(browser, ['Hal', 'Ivy', 'Jay'], isMobile);
  const [a, b, c] = all as [Page, Page, Page];
  for (const p of all) await battle(p, 'games', '3', 'lastbot');
  await Promise.all(
    all.map((p) => p.getByTestId('live-board').locator('canvas').waitFor({ timeout: 30_000 })),
  );
  await fits(a);
  if (isMobile) await expect(a.getByRole('button', { name: 'Dash' })).toBeVisible();
  // Two of them walk off the platform in every round.
  await Promise.all([b, c].map((p) => p.keyboard.down('ArrowUp')));
  await Promise.all(all.map((p) => p.getByTestId('match-after').waitFor({ timeout: 90_000 })));
  await expect(a.getByText('You won!')).toBeVisible();
  for (const p of [b, c]) await expect(p.getByText('You won!')).toHaveCount(0);
  await Promise.all(all.map((p) => p.context().close()));
});

/** The game covers the whole page, and the way back lies on top. */
async function fillsThePage(game: Locator) {
  await expect
    .poll(() =>
      game.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const way = e.ownerDocument
          .querySelector('[data-testid="game-fullscreen"]')!
          .getBoundingClientRect();
        const on = document.elementFromPoint(way.x + way.width / 2, way.y + way.height / 2);
        return [
          [r.x, r.y].every((n) => Math.abs(n) < 1),
          innerWidth - r.width < 1 && innerHeight - r.height < 1,
          !!on?.closest('[data-testid="game-fullscreen"]'),
          e.scrollWidth - e.clientWidth < 2,
        ];
      }),
    )
    .toEqual([true, true, true, true]);
}

test('full view: chosen before the game, for a game alone, a brain game and a match', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = await Promise.all([
    person(browser, 'Zoe', isMobile),
    person(browser, 'Max', isMobile),
  ]);
  const full = a.locator('[data-play-full]');
  await a.goto('/app?s=games');
  await a.getByTestId('games-search').fill('Quick Tap');
  await a.getByTestId('game-tile-quicktap').first().click();
  await expect(a.getByTestId('play-view-normal')).toBeChecked();
  await a.getByTestId('play-view-full').click();
  await a.getByTestId('play-now').click();
  const alone = a.getByTestId('solo-runner');
  await fillsThePage(alone);
  await expect(alone.getByText('How to play')).toBeHidden();
  // Back to normal and in again: the game goes on.
  await a.getByRole('button', { name: 'Exit full view' }).click();
  await expect(full).toHaveCount(0);
  await expect(alone).toBeVisible();
  await expect(alone.getByText('How to play')).toBeVisible();
  await a.getByRole('button', { name: 'Full view', exact: true }).click();
  await fillsThePage(alone);

  // The next game opens the same way, in Brain Arena too.
  await a.goto('/app?s=brain');
  await a.getByTestId('games-search').fill('Quick Calculation');
  await a.locator('[data-testid$="brain-quickcalc"]').first().click();
  await a.getByTestId('brain-play').click();
  await fillsThePage(a.getByTestId('brain-run'));

  // And in a match, for the one who chose it.
  await meet([a, b], 'games', 'puckclash');
  await Promise.all([a, b].map((p) => p.getByTestId('live-board').locator('canvas').waitFor()));
  await fillsThePage(a.getByTestId('game-room'));
  await expect(b.locator('[data-play-full]')).toHaveCount(0);
  await Promise.all([a, b].map((p) => p.context().close()));
});
