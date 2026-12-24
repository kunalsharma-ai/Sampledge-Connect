/**
 * Notes never vanish and "Saved" is the truth (docs/knowledge-hub.md → Nothing gets lost), and
 * two people can write in one note. Regressions: a long note was refused by the server while the
 * page said "Saved"; the hub opened for whichever account was on screen, so notes looked gone.
 *   WEB_URL=http://localhost:8080 API_URL=http://localhost:8080/api pnpm --filter @sampledge/web e2e knowledge-hub
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'knowledge hub check 2026';
const device = () => ({ deviceId: randomUUID(), name: 'e2e', platform: 'web' });

async function api<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  expect(res.ok, `${method} ${path}: ${res.status} ${text}`).toBe(true);
  return activateInvited(API, path, body, (text ? JSON.parse(text) : null) as T);
}

let slug: string;
let token: string;

test.beforeAll(async () => {
  slug = `notes-${Date.now().toString(36)}`;
  const owner = await api<{ accessToken: string }>('POST', '/v1/auth/register', {
    organizationName: 'Notes Co',
    tenantSlug: slug,
    ownerName: 'Asha Rao',
    ownerEmail: `asha@${slug}.test`,
    password: PASSWORD,
    device: device(),
  });
  token = owner.accessToken;
  await api(
    'POST',
    '/v1/users',
    {
      email: `ravi@${slug}.test`,
      displayName: 'Ravi Kumar',
      role: 'member',
      password: PASSWORD,
    },
    token,
  );
});

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'Wide layout'));

const VISIBLE = '[data-account]:not(.sc-account-hidden) ';
const by = (page: Page, id: string) => page.locator(`${VISIBLE}[data-testid="${id}"]`).first();
const saved = (page: Page) =>
  expect(by(page, 'kh-status')).toHaveText(/^Saved/, { timeout: 15_000 });

async function openHub(browser: Browser, who: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/app?s=knowledge');
  await page.waitForURL(/\/login/);
  await page.fill('#workspace', slug);
  await page.fill('#email', `${who}@${slug}.test`);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await by(page, 'knowledge-hub').waitFor({ timeout: 20_000 });
  return page;
}
async function newNote(page: Page, title: string, text: string) {
  await by(page, 'kh-side-new').click();
  await by(page, 'kh-title').fill(title);
  await by(page, 'kh-editor').click();
  await page.keyboard.type(text);
}

test('says "Saved" only when the server has it, and brings text back after a crash', async ({
  browser,
}) => {
  const page = await openHub(browser, 'asha');
  await newNote(page, 'Safety', 'First line. ');
  await saved(page);

  // The server fails: never "Saved".
  await page.route(/\/v1\/knowledge\/items\/\w+$/, (r) =>
    r.request().method() === 'PUT' ? r.fulfill({ status: 503, body: '{}' }) : r.continue(),
  );
  await by(page, 'kh-editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('Written while the server was down.');
  await expect(by(page, 'kh-retrying')).toBeVisible({ timeout: 15_000 });
  await expect(by(page, 'kh-status')).toHaveText(/Not saved yet/);

  // The tab is gone without a goodbye; a new one has the text and saves it.
  const context = page.context();
  await page.close({ runBeforeUnload: false });
  const again = await context.newPage();
  await again.goto('/app?s=knowledge');
  await expect(by(again, 'kh-editor')).toContainText('Written while the server was down.', {
    timeout: 20_000,
  });
  await saved(again);
  const list = await api<{ title: string; excerpt: string }[]>(
    'GET',
    '/v1/knowledge/items?view=all&kind=note',
    undefined,
    token,
  );
  expect(list.filter((n) => n.title === 'Safety')).toHaveLength(1);
  expect(list.find((n) => n.title === 'Safety')!.excerpt).toContain('while the server was down');
  await context.close();
});

test('a very long note is saved in full', async ({ browser }) => {
  const page = await openHub(browser, 'asha');
  await newNote(page, 'Long note', 'x');
  // About 600 KB: more than the old limit that made long notes vanish.
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('[data-testid=kh-editor]')].find(
      (e) => (e as HTMLElement).offsetParent,
    ) as unknown as { editor: { commands: { setContent(c: unknown, o: unknown): void } } };
    const line = 'Every word that people write has to reach the server, however long the note is. ';
    el.editor.commands.setContent(
      {
        type: 'doc',
        content: Array.from({ length: 2500 }, (_, i) => ({
          type: 'paragraph',
          content: [{ type: 'text', text: `${i} ${line}${line}` }],
        })),
      },
      { emitUpdate: true },
    );
  });
  await expect(by(page, 'kh-status')).toHaveText(/Saving/);
  await saved(page);
  await page.reload();
  await expect(by(page, 'kh-editor')).toContainText('2499 Every word', { timeout: 20_000 });
  await page.context().close();
});

test('two people write in one note at the same time', async ({ browser }) => {
  const [asha, ravi] = await Promise.all([openHub(browser, 'asha'), openHub(browser, 'ravi')]);
  await newNote(asha, 'Plan', 'One\nTwo');
  await saved(asha);
  await by(asha, 'kh-share').click();
  await asha.getByTestId('kh-share-search').fill('ravi');
  await asha.getByTestId('kh-share-target').first().click();
  await asha.getByTestId('kh-share-send').click();
  await expect(asha.getByTestId('kh-share-dialog')).toContainText('Ravi Kumar');
  await asha.keyboard.press('Escape');

  await by(ravi, 'kh-nav-shared').click();
  await by(ravi, 'kh-note-card').click();
  await expect(by(ravi, 'kh-role')).toHaveText('Editor');
  await expect(by(asha, 'kh-people')).toBeVisible();

  await by(asha, 'kh-editor').locator('p').first().click();
  await asha.keyboard.press('End');
  await by(ravi, 'kh-editor').locator('p').nth(1).click();
  await ravi.keyboard.press('End');
  await Promise.all([
    asha.keyboard.type(' from Asha', { delay: 40 }),
    ravi.keyboard.type(' from Ravi', { delay: 40 }),
  ]);
  for (const page of [asha, ravi]) {
    await expect(by(page, 'kh-editor')).toContainText('One from Asha', { timeout: 15_000 });
    await expect(by(page, 'kh-editor')).toContainText('Two from Ravi', { timeout: 15_000 });
  }
  await Promise.all([asha.context().close(), ravi.context().close()]);
});

test('work and personal notes stay apart and the hub reopens where you were', async ({
  browser,
}) => {
  const page = await openHub(browser, 'ravi');
  let auth = '';
  page.on('request', (r) => (auth = r.headers().authorization ?? auth));
  await page.reload();
  await by(page, 'knowledge-hub').waitFor();
  await expect.poll(() => auth).not.toBe('');
  await api('POST', '/v1/network/link', { device: device() }, auth.replace('Bearer ', ''));
  await page.reload();
  await expect(by(page, 'kh-account')).toBeVisible({ timeout: 20_000 });
  await newNote(page, 'A work note', 'Only at work');
  await saved(page);
  await by(page, 'kh-account').getByText('Personal notes').click();
  await by(page, 'kh-nav-notes').click();
  await expect(by(page, 'kh-notes')).toContainText('No notes yet');
  await by(page, 'kh-account').getByText('Work notes').click();
  await page.reload();
  await expect(by(page, 'kh-title')).toHaveValue('A work note', { timeout: 20_000 });
  await page.context().close();
});
