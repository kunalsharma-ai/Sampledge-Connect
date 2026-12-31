import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * From yes to the first move (docs/multiplayer.md): one asks, the other accepts, and the same game
 * opens for both, also with a weak connection, a reload, a second tab or two presses.
 */
const API = process.env.API_URL ?? 'http://localhost:8080/api';
test.describe.configure({ mode: 'serial', timeout: 120_000 });

interface Who {
  accessToken: string;
  user: { userId: string };
}
const who = new Map<Page, Who>();

async function person(
  browser: Browser,
  name: string,
  isMobile: boolean,
  /** Where they came from before signing in. */
  from = '/login',
): Promise<Page> {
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
  const session = (await r.json()) as Who;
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
  await page.goto(from);
  await page.waitForURL('**/login');
  await page.getByRole('tab', { name: 'Personal' }).click();
  await page.getByLabel(/email/i).first().fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/app**');
  who.set(page, session);
  return page;
}

async function call<T>(p: Page, method: string, path: string, body?: object): Promise<T> {
  const r = await fetch(API + path, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${who.get(p)!.accessToken}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const x = (await r.json()) as T;
  expect(r.ok, `${path}: ${JSON.stringify(x)}`).toBe(true);
  return x;
}
const two = (browser: Browser, m: boolean) =>
  Promise.all([person(browser, 'Ana', m), person(browser, 'Bo', m)]);
const close = (ps: Page[]) => Promise.all(ps.map((p) => p.context().close()));
/** On the Games page, connected. */
const games = async (p: Page) => {
  await p.goto('/app?s=games');
  await p.getByTestId('find-opponent').waitFor();
};
/** A asks B, by the player name B has. */
async function challenge(a: Page, b: Page, game = 'tictactoe') {
  const name = `Comet ${randomUUID().slice(0, 6)}`;
  await call(b, 'PUT', '/v1/games/me/name', { name });
  await Promise.all([games(a), games(b)]);
  await a.getByTestId('open-arena').click();
  await a.getByTestId('player-search').fill(name);
  await a
    .getByTestId('online-player')
    .filter({ hasText: name })
    .getByTestId('challenge-player')
    .click();
  await a.getByTestId(`pick-${game}`).first().click();
  await expect(a.getByTestId('challenge-asked')).toContainText('Challenge sent');
  await b.getByTestId('challenge-card').waitFor();
}
/** Both are in the same running match, and nothing older lies over it. */
async function playing(a: Page, b: Page) {
  await Promise.all([a, b].map((p) => p.getByTestId('match-players').waitFor()));
  await Promise.all(
    [a, b].map((p) => p.getByTestId('match-countdown').waitFor({ state: 'detached' })),
  );
  for (const p of [a, b]) {
    await expect(p.getByText('Battle in progress')).toBeVisible();
    for (const id of ['challenge-card', 'challenge-asked', 'match-accept', 'match-searching'])
      await expect(p.getByTestId(id)).toHaveCount(0);
  }
  const [x, y] = await Promise.all(
    [a, b].map((p) => p.evaluate(() => document.body.dataset.gameRoom)),
  );
  expect(x).toBeTruthy();
  expect(x).toBe(y);
  return x!;
}
/** The first to move wins at tic-tac-toe. */
async function playOut(a: Page, b: Page) {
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
  for (const [p, i] of [
    [x, 1],
    [y, 4],
    [x, 2],
    [y, 5],
    [x, 3],
  ] as const)
    await p.getByRole('button', { name: new RegExp(`^Square ${i}`) }).click();
  await Promise.all([a, b].map((p) => p.getByTestId('match-after').waitFor()));
  return [x, y] as const;
}
const stat = (p: Page, id: string) => p.getByTestId(`gamer-${id}`).locator('dd');

test('one accepts, and the same match starts for both, counts and pays', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = await two(browser, isMobile);
  const problems: string[] = [];
  for (const p of [a, b]) p.on('pageerror', (e) => problems.push(e.message));
  await challenge(a, b);
  await expect(stat(a, 'played')).toHaveText('0');
  // Pressed twice in a hurry.
  await b.getByTestId('challenge-accept').dblclick();
  await playing(a, b);
  const [won, lost] = await playOut(a, b);
  await expect(won.getByText('You won!')).toBeVisible();
  await expect(won.getByText('Match completed')).toBeVisible();
  for (const p of [won, lost])
    await p.getByRole('button', { name: 'Back to games' }).first().click();
  // The header counts the match that was finished.
  for (const [p, wins, losses, rate] of [
    [won, '1', '0', '100%'],
    [lost, '0', '1', '0%'],
  ] as const) {
    await expect(stat(p, 'wins')).toHaveText(wins, { timeout: 10_000 });
    await expect(stat(p, 'losses')).toHaveText(losses);
    await expect(stat(p, 'played')).toHaveText('1');
    await expect(stat(p, 'rate')).toHaveText(rate);
    await expect(p.getByTestId('gamer-rank')).toContainText('1 of 3 rated matches');
  }
  // Playing earns a little, winning more.
  const coins = async (p: Page) => Number(await stat(p, 'coins').innerText());
  await expect
    .poll(async () => (await coins(won)) - (await coins(lost)), { timeout: 10_000 })
    .toBeGreaterThan(0);
  expect(problems).toEqual([]);
  await close([a, b]);
});

test('find an opponent: pressing the button was the yes of both', async ({ browser, isMobile }) => {
  const [a, b] = await two(browser, isMobile);
  await Promise.all([games(a), games(b)]);
  for (const p of [a, b]) {
    await p.getByTestId('find-opponent-game').click();
    await p.getByTestId('pick-tictactoe').click();
  }
  const id = await playing(a, b);
  // A reload in the middle comes back to the same match, and makes no second one.
  await a.reload();
  expect(await playing(a, b)).toBe(id);
  await close([a, b]);
});

test('the one who asked was without a connection when the yes came', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = await two(browser, isMobile);
  await challenge(a, b);
  await a.context().setOffline(true);
  await b.getByTestId('challenge-accept').click();
  await b.getByTestId('match-connecting').waitFor();
  await b.waitForTimeout(6_000);
  await expect(b.getByTestId('match-connecting')).toContainText('Waiting for');
  await a.context().setOffline(false);
  await playing(a, b);
  await close([a, b]);
});

test('one who never comes: no match, and a way on', async ({ browser, isMobile }) => {
  const [a, b] = await two(browser, isMobile);
  await challenge(a, b);
  await a.context().setOffline(true);
  await b.getByTestId('challenge-accept').click();
  await expect(b.getByTestId('match-failed')).toContainText('Nobody loses anything', {
    timeout: 40_000,
  });
  await expect(b.getByTestId('match-retry')).toBeVisible();
  await a.context().setOffline(false);
  // Back again, the one who asked reads it as well, on the card of the match or as a note.
  await expect(a.getByText(/didn’t start/).first()).toBeVisible({ timeout: 25_000 });
  await expect(a.getByTestId('challenge-asked')).toHaveCount(0);
  await b.getByTestId('match-retry').click();
  await b.getByTestId('match-searching').waitFor();
  await close([a, b]);
});

test('declined and called off, then a new challenge works', async ({ browser, isMobile }) => {
  const [a, b] = await two(browser, isMobile);
  await challenge(a, b);
  await b.getByTestId('challenge-decline').click();
  await expect(a.getByText(/can’t play now/)).toBeVisible();
  await challenge(a, b);
  await a.getByTestId('challenge-cancel').click();
  await expect(b.getByTestId('challenge-card')).toHaveCount(0);
  await challenge(a, b);
  // The page of the one who asked is loading again in this moment.
  await Promise.all([a.reload(), b.getByTestId('challenge-accept').click()]);
  await playing(a, b);
  await close([a, b]);
});

test('different games: one question to one of them, also with slow answers', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = await two(browser, isMobile);
  await Promise.all([games(a), games(b)]);
  // A weak network: the answers of the regular question come late.
  for (const p of [a, b])
    await p.route('**/match/beat', async (r) => {
      const res = await r.fetch().catch(() => null);
      await new Promise((x) => setTimeout(x, 2_500));
      await (res ? r.fulfill({ response: res }) : r.abort()).catch(() => undefined);
    });
  for (const [p, g] of [
    [a, 'tictactoe'],
    [b, 'fourinrow'],
  ] as const) {
    await p.getByTestId('find-opponent-game').click();
    await p.getByTestId(`pick-${g}`).click();
  }
  const asked = await Promise.any(
    [a, b].map((p) =>
      p
        .getByTestId('match-accept')
        .waitFor({ timeout: 40_000 })
        .then(() => p),
    ),
  );
  await expect((asked === a ? b : a).getByTestId('match-accept')).toHaveCount(0);
  await asked.getByTestId('match-accept').click();
  await playing(a, b);
  await close([a, b]);
});

test('a friend’s yes opens the game for the one who asked', async ({ browser, isMobile }) => {
  const [a, b] = await two(browser, isMobile);
  const req = await call<{ requestId: string }>(a, 'POST', '/v1/network/requests', {
    clientActionId: randomUUID(),
    toUserId: who.get(b)!.user.userId,
  });
  await call(b, 'POST', `/v1/network/requests/${req.requestId}/respond`, {
    clientActionId: randomUUID(),
    accept: true,
  });
  const ask = () =>
    call<{ roomId: string }>(a, 'POST', '/v1/games/challenges', {
      clientId: randomUUID(),
      opponentId: who.get(b)!.user.userId,
      game: 'tictactoe',
      type: 'friendly',
      stakes: 'easy',
      deadlineHours: 24,
    });
  await Promise.all([games(a), games(b)]);
  const first = await ask();
  await call(b, 'POST', `/v1/games/rooms/${first.roomId}/actions`, { action: 'join' });
  await expect(a.getByTestId('game-room')).toBeVisible();
  await expect(a.getByTestId('match-rated')).toContainText('Not rated');
  await call(b, 'POST', `/v1/games/rooms/${first.roomId}/actions`, { action: 'leave' });
  // Somewhere else in the app a card asks first.
  await a.goto('/app?s=network-home');
  await a.waitForTimeout(2_000);
  const second = await ask();
  await call(b, 'POST', `/v1/games/rooms/${second.roomId}/actions`, { action: 'join' });
  await a.getByTestId('match-begun-play').click();
  await expect(a.getByTestId('game-room')).toBeVisible();
  await close([a, b]);
});

/** A room with a code, in the browser of `a`. */
async function newRoom(a: Page) {
  await games(a);
  await a.getByTestId('open-arena').click();
  await a.getByTestId('room-private').click();
  await a.getByTestId('room-create').click();
  return (await a.getByTestId('room-code-text').innerText()).trim();
}
const countdown = (...ps: Page[]) =>
  Promise.all(ps.map((p) => p.getByTestId('match-countdown').waitFor()));

test('Send in the room: one press here, Join there, and the game begins', async ({
  browser,
  isMobile,
}) => {
  const [a, b] = await two(browser, isMobile);
  const name = `Comet ${randomUUID().slice(0, 6)}`;
  await call(b, 'PUT', '/v1/games/me/name', { name });
  await newRoom(a);
  await a.getByTestId('send-room-search').fill(name);
  const row = a.getByTestId('send-room-player').filter({ hasText: name });
  await row.getByTestId('send-room-send').click();
  await expect(row.getByTestId('send-room-sent')).toBeVisible();
  // They are anywhere in the app, not in Games.
  const card = b.getByTestId('challenge-card');
  await expect(card).toContainText('invites you to play');
  if (process.env.SHOTS) {
    await a.waitForTimeout(500);
    await a.getByTestId('send-room').screenshot({ path: `${process.env.SHOTS}-send.png` });
    await a.screenshot({ path: `${process.env.SHOTS}-room.png` });
    await b.screenshot({ path: `${process.env.SHOTS}-join.png` });
  }
  await card.getByRole('button', { name: 'Join' }).click();
  await countdown(a, b);
  await expect(b.getByTestId('challenge-card')).toHaveCount(0);
  await close([a, b]);
});

test('A pasted invitation is as good as the code', async ({ browser, isMobile }) => {
  const [a, b] = await two(browser, isMobile);
  const code = await newRoom(a);
  await games(b);
  await b.getByTestId('open-arena').click();
  await b
    .getByTestId('room-code')
    .fill(
      `Play with me on SampConnect. Enter the room code ${code}, or use this link: https://connect.example.invalid/app?s=games&room=${code}`,
    );
  await b.getByTestId('room-code-join').click();
  await countdown(a, b);
  await close([a, b]);
});

test('A link opened before signing in opens the room afterwards', async ({ browser, isMobile }) => {
  const a = await person(browser, 'Ana', isMobile);
  const code = await newRoom(a);
  const b = await person(browser, 'Bo', isMobile, `/app?s=games&room=${code}`);
  await countdown(a, b);
  await close([a, b]);
});
