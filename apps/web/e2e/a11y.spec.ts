/**
 * WCAG 2.2 AA checks with axe-core on the main screens, in the dark and light themes
 * and at phone size. Serious and critical issues fail the run.
 */
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const THEMES = ['midnight-executive', 'arctic-professional'] as const;

let org: { slug: string; email: string; password: string };

test.beforeAll(async () => {
  const slug = `a11y-${Date.now().toString(36)}`;
  org = { slug, email: `owner@${slug}.test`, password: 'accessibility check 2026' };
  const res = await fetch(`${API}/v1/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      organizationName: 'Accessibility Check',
      tenantSlug: slug,
      ownerName: 'Ada Owner',
      ownerEmail: org.email,
      password: org.password,
      device: { deviceId: randomUUID(), name: 'a11y', platform: 'web' },
    }),
  });
  expect(res.status, await res.text()).toBe(201);
});

async function audit(page: Page, label: string, include?: string) {
  let summary = await findings(page, include);
  // A keyboard tip can start fading in while axe is measuring. A real problem is still there on a
  // second look; half see-through text is not.
  if (summary.length) summary = await findings(page, include);
  expect(summary, `${label}\n${summary.join('\n')}`).toEqual([]);
}

/** Serious and critical axe findings on what is on screen now. */
async function findings(page: Page, include?: string): Promise<string[]> {
  await page.waitForTimeout(600); // let entrance animations settle
  // A keyboard tip fading in is measured half see-through (false contrast failures): wait for it.
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[data-testid=shortcut-tip]')].every(
      (t) => getComputedStyle(t).opacity === '1',
    ),
  );
  const builder = new AxeBuilder({ page });
  // A pop-up menu covers the side bar under it; audit the menu itself, not what it covers.
  if (include) builder.include(include);
  const result = await builder
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const blocking = result.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  return blocking.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help}\n` +
      v.nodes
        .slice(0, 5)
        .map((n) => `    ${n.target.join(' ')} — ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`)
        .join('\n'),
  );
}

/**
 * The landing page fades sections in as they scroll into view; scroll through once so axe
 * checks what people actually see rather than content still at opacity 0 below the fold.
 */
async function revealAll(page: Page) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 500) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(120);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1500);
}

async function useTheme(page: Page, theme: string) {
  await page.addInitScript((t) => {
    try {
      if (!sessionStorage.getItem('a11y-theme')) {
        localStorage.setItem('sampledge.theme', t);
        sessionStorage.setItem('a11y-theme', '1');
      }
    } catch {}
  }, theme);
}

async function signIn(page: Page) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.fill('input[name=workspace]', org.slug);
  await page.fill('input[name=email]', org.email);
  await page.fill('input[name=password]', org.password);
  await page.click('button[type=submit]');
  await page.waitForURL('**/app', { timeout: 30_000 });
  await page.waitForTimeout(1200);
}

/**
 * Opens a screen by its section id, the way a link or a refresh does (`/app?s=<id>`,
 * docs/navigation.md). Menus moved around a lot (Work | Social switch, one Settings area with
 * workspace tabs), so the audit goes straight to each screen; the menus themselves are audited
 * in `menus` below.
 */
async function openSection(page: Page, id: string) {
  await page.goto(`/app?s=${id}`, { waitUntil: 'networkidle' });
  await page.locator('[data-account]:not(.sc-account-hidden)').first().waitFor();
  await page.waitForTimeout(1000);
}

/** Work | Connect switch and the menus: desktop side bar, phone "More" sheet. */
async function auditMenus(page: Page) {
  const more = page
    .getByRole('button', { name: 'More', exact: true })
    .locator('visible=true')
    .first();
  if (await more.isVisible()) {
    await more.click();
    await page.getByRole('navigation', { name: 'More modules' }).waitFor();
    await audit(page, 'more sheet (work)');
    await page.getByRole('radio', { name: 'Connect' }).click();
    await page.waitForTimeout(800);
    await audit(page, 'more sheet (social)');
    await page.keyboard.press('Escape');
  } else {
    const modules = page.getByRole('navigation', { name: 'Modules' });
    await modules.getByRole('radio', { name: 'Connect' }).click();
    // Past the keyboard tip's 1.5 s delay, so it is not caught mid-fade.
    await page.waitForTimeout(2000);
    await audit(page, 'social menu');
    await modules.getByRole('radio', { name: 'Work' }).click();
    await page.waitForTimeout(800);
  }
}

/** Saved, Settings, Help… live in the account menu (your name at the bottom of the side bar). */
async function openFromAccount(page: Page, name: string) {
  // Both accounts can be mounted (work + Network, docs/unified-app.md): use the one on screen.
  const account = page.getByTestId('account-button').locator('visible=true').first();
  if (await account.isVisible()) {
    await account.click();
    await audit(page, 'account menu', '[role=menu]');
    await page.getByRole('menu', { name: 'Your account' }).getByRole('menuitem', { name }).click();
  } else {
    await page
      .getByRole('button', { name: 'More', exact: true })
      .locator('visible=true')
      .first()
      .click();
    await page
      .getByRole('navigation', { name: 'More modules' })
      .locator('visible=true')
      .first()
      .getByRole('button', { name })
      .click();
  }
  await page.waitForTimeout(800);
}

for (const theme of THEMES) {
  test.describe(theme, () => {
    test.beforeEach(({ page }) => useTheme(page, theme));

    test('My Calendar', async ({ page }) => {
      await signIn(page);
      await openSection(page, 'my-calendy');
      for (const view of ['Month', 'Week', 'Year', 'Timeline', 'Schedule', 'List']) {
        await page.getByRole('tab', { name: view, exact: true }).click();
        await audit(page, `my calendar: ${view}`);
      }
      await page.getByTestId('calendy-tab-world').click();
      await page.getByTestId('world-holidays').waitFor();
      await audit(page, 'my calendar: worldwide');
      await page.getByTestId('calendy-tab-clock').click();
      await audit(page, 'my calendar: world clock');
      await page.getByTestId('calendy-publish').click();
      await page.getByTestId('publish-title').waitFor();
      await audit(page, 'my calendar: publish', '[role=dialog]');
    });

    test('public pages', async ({ page }) => {
      await page.goto('/');
      // The opening film changes its scene every few seconds: look at the one that stays.
      await page.getByRole('button', { name: 'Skip the film' }).click();
      await page.getByRole('heading', { level: 1 }).waitFor();
      // The landing page fades sections in as they scroll into view. Scroll through it first so
      // axe checks what people actually see, not sections frozen at the start of their fade.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 400) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 60));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(900);
      // The landing page reveals sections as they scroll into view (opacity ~0 until then), so
      // scroll through once and audit what a visitor actually sees, not the hidden start state.
      for (let y = 0; y < 12_000; y += 600) {
        await page.mouse.wheel(0, 600);
        await page.waitForTimeout(120);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(1000);
      await revealAll(page);
      await audit(page, 'home');
      await page.goto('/login');
      await audit(page, 'login');
      await page.goto('/register');
      await audit(page, 'register');
      await page.goto('/signup');
      await audit(page, 'signup');
      await page.goto('/forgot-password');
      await audit(page, 'forgot password');
    });

    test('pages about the app', async ({ page }) => {
      test.setTimeout(240_000);
      for (const slug of [
        'work',
        'connect',
        'business',
        'avatar-studio',
        'broadcasting',
        'automation',
        'about',
        'pricing',
        'jobs',
        'discover',
        'features',
        'communication',
        'networking',
        'communities',
        'gaming',
        'digital-notebook',
        'e-books',
        'learning',
        'why-sampconnect',
        'ecosystem',
        'help',
        'faqs',
        'contact',
        'safety',
      ]) {
        // prettier-ignore
        await page.goto(`/${slug}`);
        await revealAll(page);
        await audit(page, slug);
      }
      await page.getByRole('button', { name: 'Support', exact: true }).click();
      await expect(page.getByTestId('support-panel')).toBeVisible();
      await audit(page, 'support panel');
    });

    test('workspace screens', async ({ page }) => {
      // Phone size opens every module through the More sheet and audits it too.
      test.setTimeout(480_000);
      await signIn(page);
      await audit(page, 'home');
      await auditMenus(page);
      for (const id of [
        'messages',
        'search',
        'home',
        'channels',
        'vault',
        'knowledge',
        'recordings',
        'call-records',
        'settings-recording',
        'insights',
        'analytics',
        'tasks',
        'approvals',
        'projects',
        'meetings',
        'games',
        'people',
        'live-now',
        'publishing',
        'streaks',
        'rankings',
        'avatar',
        'settings',
        'settings-notifications',
        'admin',
        'integrations',
        'billing',
        'branding',
        'ai',
      ]) {
        await openSection(page, id);
        await audit(page, id);
      }
      await openFromAccount(page, 'Saved');
      await audit(page, 'saved');
      // The header starts hidden (docs/navigation.md → Header): show it, then open the bell.
      await page.getByTestId('top-bar-show').locator('visible=true').first().click();
      await page.getByTestId('notification-bell').locator('visible=true').first().click();
      await page
        .getByRole('button', { name: 'See all notifications' })
        .locator('visible=true')
        .first()
        .click();
      await page.waitForTimeout(800);
      await audit(page, 'notifications');
    });

    test('high contrast', async ({ page }) => {
      await page.addInitScript(() => {
        try {
          localStorage.setItem('sampledge.appearancePrefs', JSON.stringify({ contrast: 'more' }));
        } catch {}
      });
      await page.goto('/login');
      await expect(page.locator('html')).toHaveAttribute('data-contrast', 'more');
      await audit(page, 'login (high contrast)');
      await signIn(page);
      for (const id of ['messages', 'search', 'tasks', 'settings']) {
        await openSection(page, id);
        await expect(page.locator('html')).toHaveAttribute('data-contrast', 'more');
        await audit(page, `${id} (high contrast)`);
      }
    });

    test('skip to content', async ({ page }) => {
      await signIn(page);
      await openSection(page, 'notifications');
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Skip to content' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('main').locator('visible=true').first()).toBeFocused();
    });
  });
}
