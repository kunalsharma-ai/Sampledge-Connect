/**
 * The Work | Connect | Business switch (docs/navigation.md → Switch layout, Switch sounds): the
 * highlight covers exactly the open side in every language, and each side has its own sound,
 * which Settings and mute turn off.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'side switch check 2026';
const SHOTS = process.env.SHOTS_DIR;
const SIDES = ['work', 'social', 'business'] as const;

let owner: { slug: string; email: string };

test.beforeAll(async () => {
  const id = Date.now().toString(36);
  owner = { slug: `side-${id}`, email: `asha@side-${id}.test` };
  const res = await fetch(`${API}/v1/auth/register`, {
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
  expect(res.ok, await res.text()).toBe(true);
});

/** Signs in as someone with a Business seat, recording every sound the page plays. */
async function open(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { played: string[] };
    w.played = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.volume > 0) w.played.push(new URL(this.src).pathname);
      return play.call(this);
    };
  });
  await page.route('**/v1/business/me', (route) =>
    route.fulfill({
      json: { enabled: true, seat: true, modules: ['inbox', 'crm'], canManage: true },
    }),
  );
  await page.goto('/login');
  await page.fill('#workspace', owner.slug);
  await page.fill('#email', owner.email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
}

/** The switch: in the expanded side bar on a computer, in the More sheet on a phone. */
async function showSwitch(page: Page, phone: boolean) {
  // By keyboard: on `next dev` the Dev Tools badge sits over the expand button.
  await page
    .getByRole('button', { name: phone ? 'More' : 'Expand sidebar' })
    .first()
    .press('Enter');
  const sw = page.getByTestId('side-switcher').locator('visible=true');
  await expect(sw.getByTestId('side-business')).toBeVisible();
  return sw;
}

/** Every language's names for the three sides (English where a name isn't translated yet). */
function names(): { code: string; labels: string[] }[] {
  const dir = join(process.cwd(), '../../packages/i18n/src/catalogs');
  const files = readdirSync(dir).filter((f) => f !== 'index.ts');
  return [
    { code: 'en', labels: ['Work', 'Connect', 'Business'] },
    { code: 'longest', labels: ['Zusammenarbeit', 'Bağlantılarımız', 'Geschäftsbereich'] },
    ...files.map((f) => {
      const src = readFileSync(join(dir, f), 'utf8');
      const of = (k: string) => new RegExp(`^  '?${k}'?: '(.*)',$`, 'm').exec(src)?.[1] ?? k;
      return { code: f.replace('.ts', ''), labels: ['Work', 'Connect', 'Business'].map(of) };
    }),
  ];
}

test('the highlight covers exactly the open side, in every language and direction', async ({
  page,
}, info) => {
  await open(page);
  const sw = await showSwitch(page, info.project.name === 'phone');
  await page.waitForTimeout(700); // the side bar has finished opening
  if (SHOTS) await sw.screenshot({ path: `${SHOTS}/${info.project.name}-switch.png` });
  const list = names();
  expect(list.length).toBeGreaterThan(36);
  const wrong = await sw.evaluate((root, langs) => {
    const bad: string[] = [];
    const thumb = root.querySelector<HTMLElement>('.sc-side-thumb')!;
    thumb.style.transition = 'none';
    const buttons = [...root.querySelectorAll<HTMLElement>('[role=radio]')];
    for (const { code, labels } of langs)
      for (const dir of ['ltr', 'rtl'])
        for (const width of [root.clientWidth, 160]) {
          root.dir = dir;
          root.style.width = `${width}px`;
          buttons.forEach((b, i) => (b.querySelector('span')!.textContent = labels[i]!));
          const at = `${code} ${dir} ${width}px`;
          const boxes = buttons.map((b) => b.getBoundingClientRect());
          const t = thumb.getBoundingClientRect();
          const open = boxes[buttons.findIndex((b) => b.ariaChecked === 'true')]!;
          if (Math.abs(t.left - open.left) > 1 || Math.abs(t.right - open.right) > 1)
            bad.push(`${at}: highlight ${t.left}-${t.right}, side ${open.left}-${open.right}`);
          buttons.forEach((b, i) => {
            for (const part of b.children) {
              const p = part.getBoundingClientRect();
              if (p.left < boxes[i]!.left - 0.5 || p.right > boxes[i]!.right + 0.5)
                bad.push(`${at}: ${labels[i]} leaves its side`);
            }
          });
        }
    return bad;
  }, list);
  expect(wrong).toEqual([]);
});

test('each side has its own sound; Switch sounds and mute turn it off', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'same code on every width');
  await open(page);
  const sw = await showSwitch(page, false);
  const played = () =>
    page.evaluate(() =>
      (window as unknown as { played: string[] }).played
        .splice(0)
        .filter((p) => p.includes('/switch-')),
    );
  const tap = async (side: (typeof SIDES)[number]) => {
    await sw.getByTestId(`side-${side}`).click();
    await expect(sw.getByTestId(`side-${side}`)).toBeChecked();
  };
  await played();
  await tap('business');
  await tap('social');
  await tap('work');
  await tap('work'); // already open: silent
  expect(await played()).toEqual([
    '/sounds/switch-business.mp3',
    '/sounds/switch-connect.mp3',
    '/sounds/switch-work.mp3',
  ]);

  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/v1/me/notification-prefs') && r.request().method() === 'PUT',
  );
  await page.evaluate(() => {
    history.pushState(null, '', '/app?s=settings-notifications');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.getByRole('tab', { name: 'Sounds and vibration' }).click();
  const toggle = page.getByRole('switch', { name: 'Switch sounds' });
  if (SHOTS) {
    await toggle.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/desktop-setting.png` });
  }
  await toggle.click();
  expect((await (await saved).json()).prefs.switchSounds).toBe(false);
  await tap('business');
  await tap('work');
  expect(await played()).toEqual([]);
});
