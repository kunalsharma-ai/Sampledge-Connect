import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { SAM_TERMS_VERSION } from '@sampledge/contracts';

/**
 * Language Universe in the full app and inside a panel (docs/language-universe.md). Needs MADP's key, as
 * connect.spec.ts does. It loads our prepared French course and publishes it as two admins would.
 */
const MADP = process.env.PANEL_NETWORK_KEY ?? '';
const API = process.env.API_URL ?? 'http://localhost:8080/api';
const SHOTS = process.env.SHOTS_DIR;
const RUN = randomUUID().slice(0, 6);
const PASSWORD = 'language universe 2026';
const owner = { slug: `lang-${RUN}`, email: `asha@lang-${RUN}.test` };
const LANGS = (process.env.LU_LANGS ?? 'fr').split(',');
const calm = expect.configure({ timeout: 20_000 });

test.skip(!MADP, 'needs MADP (PANEL_NETWORK_KEY)');
test.describe.configure({ mode: 'default' });

async function desk<T>(method: string, path: string, body?: unknown, by = 'Asha', key = MADP) {
  const r = await fetch(`${API}/v1/panel-network/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      'x-madp-actor': by,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  expect(r.ok, `${method} ${path}: ${r.status}`).toBe(true);
  return (await r.json()) as T;
}
async function publish(lang: string) {
  await desk('POST', `admin/languages/prepared/${lang}`);
  for (const [to, by] of [
    ['review', 'Asha'],
    ['approved', 'Asha'],
    ['published', 'Ravi'],
  ] as const)
    // prettier-ignore
    await desk('POST', 'admin/languages/course', { lang, level: 'a1', to }, by);
}
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
};
/** Nothing may stick out sideways, and no picture out of its card. */
const fits = (page: Page) =>
  page.evaluate(() => [
    ...[...document.querySelectorAll('.lu .cv-art')].flatMap((a) => {
      const card = a.closest('.lu-card, .lu-lang, .lu-intro, .lu-stop, .lu-end, .lu-hero');
      // These two cut their picture off on purpose.
      if (card?.matches('.lu-hero, .lu-lang')) return [];
      if (!card) return [`${a.getAttribute('src')} stands alone`];
      const [x, y] = [a.getBoundingClientRect(), card.getBoundingClientRect()];
      return x.top < y.top - 2 || x.bottom > y.bottom + 2 || x.left < y.left - 2 || x.right > y.right + 2 ? [`${a.getAttribute('src')} leaves its card`] : []; // prettier-ignore
    }),
    ...[...document.querySelectorAll('.lu *')]
      .filter((e) => !e.closest('.lu-sky, .lu-pick, [aria-hidden]'))
      .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
      .map((e) => `${e.tagName}.${e.className}`),
  ]);

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const r = await fetch(`${API}/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      organizationName: owner.slug,
      tenantSlug: owner.slug,
      ownerName: 'Asha Rao',
      ownerEmail: owner.email,
      password: PASSWORD,
      device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
    }),
  });
  expect(r.ok, await r.text()).toBe(true);
  for (const l of LANGS) await publish(l);
});

/** The opening film stands over everything the first time. */
async function skipIntro(page: Page) {
  const skip = page.getByRole('button', { name: /^Skip/ }).filter({ hasNotText: 'content' });
  await skip.click({ timeout: 6000 }).catch(() => undefined);
}
async function open(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('sampconnect.pushPrompt.dismissedAt', String(Date.now()));
    localStorage.setItem('sampconnect.shortcutTips', '["start"]');
  });
  await page.goto('/login');
  await page.fill('#workspace', owner.slug);
  await page.fill('#email', owner.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await page.goto('/app?s=languages');
  await skipIntro(page);
  await calm(
    page.getByTestId('language-universe').getByRole('heading', { level: 1 }),
  ).toBeVisible();
}

/** Through a whole lesson: right or wrong does not matter, only that every step can be finished. */
async function through(page: Page, pictures = false, until = '') {
  const player = page.getByTestId('lu-player');
  const seen = new Set<string>();
  for (let i = 0; i < 90; i++) {
    if (await page.getByTestId('lu-end').count()) return seen;
    const next = page.getByTestId('lu-next');
    await calm(next).toBeVisible();
    const title = await player.locator('h2').first().innerText();
    if (title === until) return seen;
    if (pictures) await page.waitForTimeout(350);
    if (pictures && !seen.has(title)) await shot(page, `step-${seen.size + 1}`);
    seen.add(title);
    expect(await fits(page), title).toEqual([]);
    for (let tries = 0; tries < 40 && !(await next.isEnabled()); tries++) {
      const input = player.locator('input.lu-in');
      const tiles = player.locator('.lu-tile:enabled');
      if (await input.count()) {
        await input.fill('bonjour');
        await player.getByRole('button', { name: 'Check' }).click();
      } else if (await player.locator('.lu-slot').count()) {
        const left = player.locator('.lu-slot ~ div .lu-tile:enabled');
        if (await left.count()) await left.first().click();
        // The mark can arrive in between; then nothing is left to press.
        else
          await tiles
            .first()
            .click({ timeout: 2000 })
            .catch(() => undefined);
      } else if (await player.locator('.lu-opts button:enabled').count()) {
        const open = player.locator('.lu-opts button:enabled:not([data-is=wrong])');
        await open.first().click();
      } else if (await player.locator('.lu-two .lu-card').count())
        await player.locator('.lu-two .lu-card').first().click();
      await page.waitForTimeout(60);
    }
    const step = await player.getByRole('progressbar').getAttribute('aria-valuenow');
    await next.click();
    await expect
      .poll(async () =>
        (await page.getByTestId('lu-end').count())
          ? 'end'
          : player.getByRole('progressbar').getAttribute('aria-valuenow'),
      )
      .not.toBe(step);
  }
  throw new Error('The lesson does not end');
}

test('a whole lesson, then the cards, words, practice and the other tabs', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await shot(page, 'home-first');
  await page.getByTestId('lu-open-fr').click();
  await calm(page.getByTestId('lu-lesson-greetings')).toBeEnabled();
  await expect(page.getByTestId('lu-lesson-polite')).toBeDisabled();
  await shot(page, 'learn');
  expect(await fits(page)).toEqual([]);
  await page.getByTestId('lu-lesson-greetings').click();
  const seen = await through(page, true);
  for (const s of ['New word', 'Useful sentences', 'Build the sentence', 'Say it aloud'])
    expect([...seen]).toContain(s);
  // This browser has no voice, so nobody is asked about what they can't hear.
  expect([...seen].filter((s) => /hear\?|^Listen\./.test(s))).toEqual([]);
  await calm(page.getByTestId('lu-end')).toContainText('+20 XP');
  await page.waitForTimeout(1500);
  expect(await fits(page)).toEqual([]);
  await shot(page, 'end');
  await page.getByTestId('lu-done').click();
  await calm(page.getByTestId('lu-lesson-polite')).toBeEnabled();

  const tab = async (name: string) =>
    page.getByTestId('language-universe').getByRole('button', { name, exact: true }).first().click(); // prettier-ignore
  for (const [name, wait] of [
    ['Home', 'My learning journey'],
    ['Practice', 'Conversation studio'],
    ['My Words', 'Every word you met or saved'],
    ['Explore', 'About you'],
  ] as const) {
    await tab(name);
    await calm(page.getByTestId('language-universe')).toContainText(wait);
    await page.waitForTimeout(500);
    expect(await fits(page), name).toEqual([]);
    await shot(page, name.toLowerCase().replace(' ', '-'));
  }
  // The help follows the learner's own language at once.
  await page.getByRole('group', { name: 'I speak' }).getByRole('button', { name: 'हिन्दी' }).click();
  await tab('My Words');
  await calm(page.getByTestId('language-universe')).toContainText('नमस्ते');
  await tab('Home');
  await page.getByTestId('lu-daily').click();
  await through(page);
  await calm(page.getByTestId('lu-end')).toBeVisible();
  await page.getByTestId('lu-done').click();
  // The first cards come tomorrow; until then the round says so.
  await page.getByTestId('lu-cards').click();
  await calm(page.getByTestId('lu-cards-done')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('lu-player')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('courses nobody checked yet are open as Beta, and what somebody chooses is kept', async ({
  page,
}) => {
  // Spanish is not published here.
  await desk('POST', 'admin/languages/beta', { lang: 'es', on: true });
  await open(page);
  const lu = page.getByTestId('language-universe');
  await lu.getByRole('button', { name: 'Explore', exact: true }).click();
  const es = page.getByTestId('lu-open-es');
  await calm(es).toContainText('Beta');
  await expect(page.getByTestId('lu-open-fr')).not.toContainText('Beta');
  await page.waitForTimeout(1200);
  await shot(page, 'explore');
  expect(await fits(page)).toEqual([]);

  const minutes = lu.getByRole('group', { name: 'Minutes a day' });
  await minutes.getByRole('button', { name: '20' }).click();
  await lu.getByRole('group', { name: 'I speak' }).getByRole('button', { name: 'हिन्दी' }).click();
  await lu
    .getByRole('group', { name: 'I learn for' })
    .getByRole('button', { name: 'Work' })
    .click();
  const find = lu.getByRole('textbox', { name: 'Find a language' });
  await find.fill('tam');
  await expect(lu.getByRole('button', { name: /^I want / })).toHaveCount(1);
  await lu.getByRole('button', { name: 'I want Tamil' }).click();
  await find.fill('qqq');
  await expect(lu.getByText('No language with this name.')).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload();
  await skipIntro(page);
  await calm(minutes.getByRole('button', { name: '20' })).toHaveAttribute('aria-pressed', 'true');
  for (const name of ['हिन्दी', 'Work', 'I want Tamil'])
    await expect(lu.getByRole('button', { name, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

  await es.click();
  await calm(page.getByTestId('lu-beta')).toBeVisible();
  await page.waitForTimeout(1200);
  await shot(page, 'beta-course');
  expect(await fits(page)).toEqual([]);
});

test('in the full app somebody records themselves, and it never leaves the page', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const b = await browser.browserType().launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const page = await (
    await b.newContext({ baseURL: process.env.WEB_URL ?? 'http://localhost:8080' })
  ).newPage();
  const sent: string[] = [];
  // A computer with a French voice of its own; what it is asked to say is kept.
  await page.addInitScript(() => {
    const w = window as unknown as { said: string[] };
    w.said = [];
    const voice = { lang: 'fr-FR', name: 'Test', default: true, localService: true, voiceURI: 'x' };
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(public text: string) {} } }); // prettier-ignore
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [voice], cancel: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined, speak: (u: { text: string; lang: string }) => w.said.push(`${u.lang}: ${u.text}`) } }); // prettier-ignore
  });
  await open(page);
  // New here: from the language to its first lesson. After the test above: straight on.
  const first = page.getByTestId('lu-open-fr');
  if (await first.count()) {
    await first.click();
    await page.getByTestId('lu-lesson-greetings').click();
  } else await page.getByTestId('lu-go').click();
  const player = page.getByTestId('lu-player');
  await through(page, false, 'Say it aloud');
  await expect(player.getByTestId('voice-tag')).toHaveText('Device voice');
  await player.getByRole('button', { name: /^Listen:/ }).click();
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said.at(-1))).toMatch(/^fr-FR: ./); // prettier-ignore
  page.on('request', (r) => r.method() !== 'GET' && sent.push(r.url()));
  await player.getByRole('button', { name: 'Record yourself' }).click();
  await page.waitForTimeout(700);
  await player.getByRole('button', { name: 'Stop recording' }).click();
  await calm(player.getByRole('button', { name: 'Play my recording' })).toBeVisible();
  await player.getByRole('button', { name: 'Play my recording' }).click();
  expect(await player.locator('audio').evaluate((a: HTMLAudioElement) => a.src)).toMatch(/^blob:/);
  // Nothing that sounds like a judgement.
  await expect(player).not.toContainText(/score|%|points|accuracy/i);
  expect(sent.filter((u) => /learning/.test(u))).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-speak.png` });
  await b.close();
});

test('inside a panel: the same lessons, without a microphone', async ({ page }) => {
  test.setTimeout(180_000);
  const panel = `demo-lang-${RUN}`;
  await desk('PATCH', 'admin/settings', { enabled: true });
  await desk('PUT', `admin/panels/${panel}`, {
    name: 'Demo panel',
    origins: ['https://panel.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  const { key } = await desk<{ key: string }>('POST', `admin/panels/${panel}/key`);
  const who = `demo-lang-${RUN}-${test.info().project.name}`;
  await desk('POST', 'admin/people', {
    people: [
      {
        personId: who,
        displayName: 'Mia Demo',
        audience: 'adult',
        accounts: [{ panel, externalUserId: who }],
        noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
      },
    ],
  });
  const { url } = await desk<{ url: string }>('POST', 'launch', { externalUserId: who, section: 'languages', terms: { version: SAM_TERMS_VERSION, acceptedAt: new Date().toISOString() } }, 'Asha', key); // prettier-ignore
  await page.goto(url);
  await page.waitForURL('**/app**');
  await page.goto('/app?s=languages');
  await skipIntro(page);
  await calm(page.getByTestId('lu-open-fr')).toBeVisible();
  await shot(page, 'panel-home');
  await page.getByTestId('lu-open-fr').click();
  await page.getByTestId('lu-lesson-greetings').click();
  const seen = await through(page);
  expect([...seen]).toContain('Say it aloud');
  await expect(page.getByRole('button', { name: 'Record yourself' })).toHaveCount(0);
  await calm(page.getByTestId('lu-end')).toContainText('+20 XP');
  await shot(page, 'panel-end');
});
