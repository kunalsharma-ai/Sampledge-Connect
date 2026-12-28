/**
 * Solar System & Space (docs/solar-system.md → Tests), signed in and drawn in 3D by software. The
 * last test has no 3D at all: everything must still work on the flat map.
 */
import { expect, test, type Page } from '@playwright/test';
import { LEARN_LEVELS, SOLAR_PLANETS, SOLAR_QUIZZES } from '@sampledge/contracts';
import { calm, openHub, ownWorkspace, SHOTS } from './learning-hub.helper';

const DRAW = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: DRAW } });
ownWorkspace();
// The app's keyboard tips would lie over the pictures these tests take.
test.beforeEach(({ page }) =>
  page.addInitScript(() =>
    localStorage.setItem('sampconnect.shortcutTips', '["start","learning"]'),
  ),
);
test.describe.configure({ timeout: 240_000 });

/** Drawing in software is slow; the other tests cover both sizes. */
const ONE = 'one size is enough here';

const solar = (page: Page) => page.getByTestId('learn-solar');
const panel = (page: Page) => page.getByTestId('solar-panel');
const section = (page: Page, name: string) => solar(page).getByRole('navigation', { name: 'Space sections' }).filter({ visible: true }).getByRole('button', { name, exact: true }).click(); // prettier-ignore
const row = (page: Page, name: string | RegExp) =>
  panel(page).getByRole('button', { name }).first().click();
const shot = async (page: Page, name: string, wait = 3500) => {
  if (!SHOTS) return;
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
};
/** Signed in, straight into space: the way in itself is walked in the first test. */
async function openSolar(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openHub(page);
  await page.evaluate(() => sessionStorage.setItem('sc.learn.view', '{"at":"solar"}'));
  await page.reload();
  await calm(solar(page)).toBeVisible();
  await calm(solar(page).locator('canvas').first()).toBeVisible();
  return errors;
}
/** The parts of the page stand beside each other, and nothing is wider than its place. */
async function tidy(page: Page, what: string) {
  const wrong = await page.evaluate(() => {
    const parts = ['.sol-nav', '.sol-bar', '.sol-stage', '.sol-tools', '.sol-panel']
      .map((q) => [q, document.querySelector(q)!] as const)
      .filter(([, e]) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
    const out: string[] = [];
    for (const [q, e] of parts) {
      if (e.scrollWidth > e.clientWidth + 1) out.push(`${q} is too wide`);
      const a = e.getBoundingClientRect();
      if (a.right > innerWidth + 1 || a.bottom > innerHeight + 1) out.push(`${q} leaves the screen`);
      for (const [r, f] of parts) {
        const b = f.getBoundingClientRect();
        if (q < r && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${q} covers ${r}`);
      }
    }
    const box = document.querySelector('[data-testid=solar-panel]')!;
    if (box.scrollWidth > box.clientWidth + 1) out.push('the words are too wide');
    // Words and buttons of the panel: no two of them on the same spot.
    const bits = [...box.querySelectorAll('button, h2, h3, dt, dd, p')].filter((e) => !e.closest('.sr-only') && e.getClientRects().length);
    for (const [i, x] of bits.entries())
      for (const y of bits.slice(i + 1)) {
        if (x.contains(y) || y.contains(x)) continue;
        const [a, b] = [x.getBoundingClientRect(), y.getBoundingClientRect()];
        if (a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2) out.push(`“${x.textContent!.slice(0, 30)}” covers “${y.textContent!.slice(0, 30)}”`);
      }
    return out;
  }); // prettier-ignore
  expect(wrong, what).toEqual([]);
}

test('from the hub to the first planet, and back out', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openHub(page);
  // It is offered at the top of the first page, and the search knows it.
  await expect(page.getByTestId('learn-solar-open')).toBeVisible();
  await shot(page, '00-first-page');
  await page.getByTestId('learn-search').first().fill('sat');
  await page
    .getByRole('option', { name: /^Saturn/ })
    .first()
    .click();
  await expect(page.getByTestId('solar-body').getByRole('heading', { name: 'Saturn', exact: true })).toBeVisible(); // prettier-ignore
  await solar(page)
    .getByRole('button', { name: 'Learning Hub' })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByTestId('solar-invite-open').click();
  await calm(solar(page).locator('canvas').first()).toBeVisible();
  await expect(page.getByTestId('solar-scale')).toHaveText('Overview: not to scale');
  await tidy(page, 'the first page');
  await shot(page, '01-solar-system', 7000);
  await row(page, /^Neptune/);
  await page.getByTestId('solar-body').getByRole('button', { name: 'Explore more' }).click();
  await shot(page, '04-neptune-close');
  await page.getByRole('button', { name: 'Back to Solar System' }).click();
  await expect(panel(page).getByRole('heading', { name: 'The star' })).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [name, from] of [
  ['four rocky planets', 0],
  ['four giant planets', 4],
] as const)
  test(`the ${name}, with every tab`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', ONE);
    const errors = await openSolar(page);
    for (const p of SOLAR_PLANETS.slice(from, from + 4)) {
      await section(page, 'Planets');
      await row(page, new RegExp(`^${p.name}`));
      const body = page.getByTestId('solar-body');
      await expect(body.getByRole('heading', { name: p.name })).toBeVisible();
      await expect(body).toContainText(`${p.across!.toLocaleString('en')} km`);
      const tabs = body.getByRole('tab');
      await expect(tabs).toHaveCount(8);
      await tidy(page, p.name);
      await shot(page, `02-${p.id}`);
      for (const name of ['Physical', 'Atmosphere', 'Moons & rings', 'Orbit & rotation', 'Missions', 'Amazing facts', 'Compare']) {
        await tabs.filter({ hasText: name }).click();
        await expect(body.getByRole('tabpanel', { name })).not.toBeEmpty();
        await tidy(page, `${p.name}, ${name}`);
        if (p.id === 'saturn') await shot(page, `03-saturn-${name.split(' ')[0]!.toLowerCase()}`, 500);
      } // prettier-ignore
    }
    expect(errors).toEqual([]);
  });

test('the Sun, moons, small and dwarf worlds, the galaxy and what lies beyond', async ({
  page,
}) => {
  const errors = await openSolar(page);
  const place = page.getByTestId('solar-place');
  const visit = async (from: string, name: string, says: string, pic?: string) => {
    await section(page, from);
    await row(page, new RegExp(`^${name}`));
    await expect(panel(page)).toContainText(says);
    await expect(panel(page)).toContainText('Source:');
    await tidy(page, name);
    if (pic) await shot(page, pic);
  };
  await section(page, 'The Sun');
  await expect(page.getByTestId('solar-body')).toContainText('About 4.6 billion years');
  await shot(page, '05-sun');
  await visit('The Sun', 'Solar flares', 'flare');
  await visit('Moons', 'Titan', 'Moon of Saturn', '06-moon-titan');
  await page.getByRole('button', { name: 'See under the clouds' }).click();
  await visit('Asteroids & Comets', 'Meteoroids', 'reaches the ground', '07-meteor');
  await visit('Asteroids & Comets', 'Comets', 'two tails', '08-comet');
  await visit('Asteroids & Comets', 'Vesta', 'Vesta', '08-vesta');
  await visit('Dwarf Planets & Beyond', 'Planet or dwarf', 'cleared its path', '09-dwarf');
  await visit('Dwarf Planets & Beyond', 'Pluto', 'Dwarf planet', '09-pluto');
  await visit('Dwarf Planets & Beyond', 'Heliopause', 'Voyager 1', '10-heliopause');
  await section(page, 'Milky Way');
  await expect(page.getByTestId('solar-scale')).toHaveText('Model of our galaxy');
  await shot(page, '11-milky-way', 7000);
  await visit('Explore the Universe', 'Black holes', 'Observed', '12-black-hole');
  await visit('Explore the Universe', 'Dark matter', 'Open question');
  await expect(place).toBeVisible();
  await section(page, 'Explore the Universe');
  await shot(page, '13-universe');
  expect(errors).toEqual([]);
});

test('distances, comparing, missions, discovering and the controls', async ({ page }) => {
  const errors = await openSolar(page);
  await section(page, 'Distance Calculator');
  const km = page.getByTestId('solar-distance-km');
  await expect(km).toHaveText(/^[\d,]+ km$/);
  await shot(page, '14-distance-now');
  await page.getByRole('radio', { name: 'Custom date' }).click();
  // Mars was nearer than in about 60,000 years: 55.76 million km.
  await page.getByTestId('solar-distance-date').fill('2003-08-27T09:51');
  await expect(km).toHaveText(/^55,7[56]\d,000 km$/);
  await expect(page.getByTestId('solar-distance')).toContainText('0.3727 AU');
  await expect(page.getByTestId('solar-date')).toHaveText('Aug 27, 2003');
  await tidy(page, 'distances');
  await shot(page, '15-distance-2003');
  await page.getByTestId('solar-distance-b').selectOption('ceres');
  await expect(page.getByTestId('solar-distance')).toContainText('Approximate');

  await section(page, 'Planet Comparison');
  const compare = page.getByTestId('solar-compare');
  await expect(compare).toContainText('What makes them different');
  await compare.getByRole('button', { name: 'Jupiter' }).click();
  await compare.getByRole('button', { name: 'Saturn' }).click();
  await expect(compare.getByRole('button', { name: 'Venus' })).toBeDisabled();
  await tidy(page, 'comparing');
  await shot(page, '16-compare');

  await section(page, 'Space Missions');
  await panel(page).getByRole('radio', { name: 'Timeline' }).click();
  await panel(page).getByRole('button', { name: 'Cassini–Huygens is launched.' }).click();
  await expect(page.getByTestId('solar-mission')).toContainText('Checked');
  const photo = page.getByTestId('solar-photo');
  await expect(photo).toContainText('Painted, not a photo.');
  await expect.poll(() => photo.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0); // prettier-ignore
  await tidy(page, 'a mission');
  await shot(page, '17-mission');

  await section(page, 'Discover Space');
  await panel(page).getByRole('button', { name: 'Show the answer' }).click();
  await panel(page).getByRole('button', { name: /^Save/ }).first().click();
  await expect(panel(page).getByText('Press the heart')).toHaveCount(0);
  await tidy(page, 'discovering');
  await shot(page, '18-discover', 800);

  await section(page, 'Solar System');
  const date = page.getByTestId('solar-date');
  await page.getByTestId('solar-play').click();
  const still = await date.textContent();
  await page.waitForTimeout(2500);
  expect(await date.textContent()).toBe(still);
  await page.getByTestId('solar-play').click();
  await calm(date).not.toHaveText(still!);
  await page.getByRole('radio', { name: 'True scale' }).click();
  await expect(page.getByTestId('solar-scale')).toHaveText('True to scale');
  await shot(page, '19-true-scale');
  await page.getByRole('radio', { name: 'Overview' }).click();
  await page.getByTestId('solar-options').click();
  for (const name of ['Constellations', 'Paths', 'Names']) await page.getByRole('checkbox', { name }).click(); // prettier-ignore
  await tidy(page, 'view options');
  await page.getByRole('radio', { name: 'Simple' }).click();
  await calm(solar(page).locator('canvas').first()).toBeVisible();
  await shot(page, '20-options-simple');
  const picture = page.getByRole('application');
  await picture.focus();
  for (const key of ['ArrowLeft', 'ArrowUp', '+', '-', 'Shift+ArrowRight', '0']) await picture.press(key); // prettier-ignore
  for (const name of ['Zoom in', 'Zoom out', 'Reset the view']) await page.getByRole('button', { name }).click(); // prettier-ignore
  expect(errors).toEqual([]);
});

test('a quiz counts in the same points, progress and badges as the rest of the hub', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', ONE);
  await openSolar(page);
  await section(page, 'Space Quizzes');
  await expect(page.getByTestId('solar-quizzes')).toContainText('0/4');
  await shot(page, '21-quizzes', 800);
  await row(page, new RegExp(`^${SOLAR_QUIZZES.planets.label}`));
  for (let i = 0; i < 10; i++) {
    await page.getByTestId('learn-option').first().click();
    if (i === 1) await shot(page, '22-question', 800);
    await page.getByTestId('learn-next').click();
  }
  const result = page.getByTestId('learn-result');
  await expect(result).toContainText('of 10');
  await shot(page, '23-result', 1500);
  const right = Number((await result.textContent())!.match(/(\d+) of 10/)![1]);
  await result.getByRole('button', { name: /Back|Done|Leave/ }).first().click();
  const stats = page.getByTestId('solar-quizzes');
  await calm(stats).toContainText('1/4');
  await expect(stats).toContainText(`${right} of 10`);
  await expect(stats).toContainText(`Points${right * LEARN_LEVELS.beginner.points}`);
}); // prettier-ignore

test('without 3D, the flat map shows the same planets and every page still works', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', ONE);
    await page.addInitScript(() => {
      const ask = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind.startsWith('webgl') ? null : (ask as (...a: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof ask;
    });
    await openHub(page);
    await page.evaluate(() => sessionStorage.setItem('sc.learn.view', '{"at":"solar"}'));
    await page.reload();
    const flat = page.getByTestId('solar-flat');
    await calm(flat).toBeVisible();
    await expect(solar(page)).toContainText('can’t show 3D');
    await shot(page, '24-without-3d', 800);
    await flat.getByRole('button', { name: 'Mars' }).click();
    await expect(page.getByTestId('solar-body').getByRole('heading', { name: 'Mars' })).toBeVisible();
    await section(page, 'Planet Comparison');
    await expect(flat.getByRole('button', { name: 'Earth' })).toBeVisible();
    await section(page, 'Milky Way');
    await expect(panel(page)).toContainText('Orion Spur');
    await tidy(page, 'without 3D');
  }); // prettier-ignore
