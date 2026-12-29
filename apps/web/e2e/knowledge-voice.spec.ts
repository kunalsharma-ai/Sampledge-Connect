/**
 * Voice notes in the Knowledge Hub (docs/knowledge-hub.md → Voice notes). A stand-in plays the
 * browser's speech recognition and translator, so what is checked is ours: starting, pausing,
 * stopping, going on after the browser stops by itself, tidy text, saving, and clear messages.
 * The organization's own speech server is a small local stand-in too; the microphone is Chrome's
 * test device. Real recognition of each language has to be tried by people.
 *   WEB_URL=http://localhost:8080 API_URL=http://localhost:8080/api pnpm --filter @sampledge/web e2e knowledge-voice
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import AxeBuilder from '@axe-core/playwright';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const PASSWORD = 'voice notes check 2026';
const slug = `voice-${Date.now().toString(36)}`;
let token: string;

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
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
  return (text ? JSON.parse(text) : null) as T;
}

test.beforeAll(async () => {
  token = (
    await api<{ accessToken: string }>('POST', '/v1/auth/register', {
      organizationName: 'Voice Co',
      tenantSlug: slug,
      ownerName: 'Asha Rao',
      ownerEmail: `asha@${slug}.test`,
      password: PASSWORD,
      device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
    })
  ).accessToken;
});

type Speech = {
  langs: string[];
  /** Words the "browser" hears; `final` when it is sure of them. */
  hear(text: string, final?: boolean): void;
  error(code: string): void;
  /** The browser stops by itself. */
  drop(): void;
};
const w = (page: Page) => ({
  hear: (t: string, final = true) =>
    page.evaluate(([x, f]) => (window as never as { speech: Speech }).speech.hear(x, f), [
      t,
      final,
    ] as const),
  drop: () => page.evaluate(() => (window as never as { speech: Speech }).speech.drop()),
  error: (c: string) =>
    page.evaluate((x) => (window as never as { speech: Speech }).speech.error(x), c),
  langs: () => page.evaluate(() => (window as never as { speech: Speech }).speech.langs),
});

/** Puts the stand-in in place of the browser's recognition ('none': a browser without it). */
async function fake(page: Page, kind: 'speech' | 'none', translator = false) {
  await page.addInitScript(
    ([k, tr]) => {
      const win = window as never as Record<string, unknown>;
      delete win.SpeechRecognition;
      delete win.webkitSpeechRecognition;
      delete win.Translator;
      if (tr)
        win.Translator = {
          availability: async () => 'available',
          create: async () => ({ translate: async (t: string) => `english for ${t}` }),
        };
      if (k === 'none') return;
      let live: Record<string, unknown> | null = null;
      let results: unknown[] = [];
      const call = (name: string, v?: unknown) =>
        (live?.[name] as ((x: unknown) => void) | undefined)?.(v);
      const end = () => {
        const was = live;
        live = null;
        results = [];
        (was?.onend as (() => void) | undefined)?.();
      };
      const speech = {
        langs: [] as string[],
        hear(text: string, final = true) {
          const at = results.length && !(results.at(-1) as { isFinal: boolean }).isFinal;
          if (at) results.pop();
          results.push({ isFinal: final, 0: { transcript: text } });
          call('onresult', { resultIndex: results.length - 1, results });
        },
        error(error: string) {
          call('onerror', { error });
          end();
        },
        drop: end,
      };
      win.speech = speech;
      win.webkitSpeechRecognition = class {
        lang = '';
        start() {
          speech.langs.push(this.lang);
          live = this as never;
        }
        stop() {
          setTimeout(end, 30);
        }
        abort() {
          end();
        }
      };
    },
    [kind, translator] as const,
  );
}

const by = (page: Page, id: string) =>
  page
    .locator(`[data-account]:not(.sc-account-hidden) [data-testid="${id}"]`)
    .filter({ visible: true })
    .first();
const inDialog = (page: Page, id: string) => page.getByTestId('kh-voice').getByTestId(id);

async function openHub(browser: Browser, kind: 'speech' | 'none', translator = false) {
  const page = await (await browser.newContext({ locale: 'en-IN' })).newPage();
  await fake(page, kind, translator);
  await page.goto('/app?s=knowledge');
  await page.waitForURL(/\/login/);
  await page.fill('#workspace', slug);
  await page.fill('#email', `asha@${slug}.test`);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await by(page, 'knowledge-hub').waitFor({ timeout: 20_000 });
  return page;
}
const phase = (page: Page, p: string) =>
  expect(inDialog(page, 'kh-voice-stage')).toHaveAttribute('data-phase', p);

test('speak, pause, correct, go on, stop and save a tidy note', async ({ browser }) => {
  const page = await openHub(browser, 'speech');
  await by(page, 'kh-quick-voice').click();
  await expect(inDialog(page, 'kh-voice-lang')).toHaveValue('en-IN');
  await inDialog(page, 'kh-voice-start').click();
  await phase(page, 'listening');
  await w(page).hear('heading client');
  await w(page).hear('heading client call');
  await w(page).hear('we will meet at the', false);
  await expect(inDialog(page, 'kh-voice-interim')).toHaveText('we will meet at the');
  await w(page).hear('we will meet at the');
  // The browser stops by itself after a while: it goes on, and no word is doubled.
  await w(page).drop();
  await expect.poll(async () => (await w(page).langs()).length).toBe(2);
  await w(page).hear('office on Monday');
  const text = inDialog(page, 'kh-voice-text');
  await expect(text).toHaveValue(
    '# Client\n\n# Client call\n\nWe will meet at the office on Monday.',
  );
  // Words not confirmed yet when pausing are kept.
  await w(page).hear('bring the', false);
  await inDialog(page, 'kh-voice-pause').click();
  await phase(page, 'paused');
  await expect(text).toHaveValue(/Bring the\.$/);
  await text.fill('# Client call\n\nWe will meet at the office on Tuesday.');
  const axe = await new AxeBuilder({ page }).include('[data-testid=kh-voice]').analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  await inDialog(page, 'kh-voice-start').click();
  await phase(page, 'listening');
  await w(page).hear('bullet point budget bullet point people');
  await inDialog(page, 'kh-voice-stop').click();
  await phase(page, 'review');
  await inDialog(page, 'kh-voice-save').click();
  await expect(by(page, 'kh-title')).toHaveValue('Client call');
  const editor = by(page, 'kh-editor');
  await expect(editor.locator('h2')).toHaveText('Client call');
  await expect(editor.locator('p').first()).toHaveText('We will meet at the office on Tuesday.');
  await expect(editor.locator('ul li')).toHaveText(['Budget', 'People']);

  // Into the open note, where the cursor is.
  await editor.click();
  await page.keyboard.press('Control+Home');
  await by(page, 'kh-voice-tool').click();
  await inDialog(page, 'kh-voice-start').click();
  await phase(page, 'listening');
  await w(page).hear('added by voice');
  // Closing while listening stops first, so the last words stay.
  await page.keyboard.press('Escape');
  await phase(page, 'review');
  await inDialog(page, 'kh-voice-save').click();
  await expect(page.getByTestId('kh-voice')).toHaveCount(0);
  await expect(editor).toContainText('Added by voice.');
  await expect(by(page, 'kh-status')).toHaveText(/^Saved/, { timeout: 15_000 });
  await page.context().close();
});

test('Hindi, English notes, and words kept after closing', async ({ browser }) => {
  const page = await openHub(browser, 'speech', true);
  await by(page, 'kh-quick-voice').click();
  await inDialog(page, 'kh-voice-lang').selectOption('hi-IN');
  await inDialog(page, 'kh-voice-start').click();
  await phase(page, 'listening');
  expect(await w(page).langs()).toEqual(['hi-IN']);
  await w(page).hear('कल मीटिंग है');
  await w(page).hear('क्या सब आएंगे');
  await inDialog(page, 'kh-voice-pause').click();
  const text = inDialog(page, 'kh-voice-text');
  await expect(text).toHaveValue('कल मीटिंग है। क्या सब आएंगे?');
  await inDialog(page, 'kh-voice-english').click();
  await inDialog(page, 'kh-voice-start').click();
  await phase(page, 'listening');
  await w(page).hear('धन्यवाद');
  await inDialog(page, 'kh-voice-stop').click();
  await expect(text).toHaveValue('कल मीटिंग है। क्या सब आएंगे? English for धन्यवाद.');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('kh-voice')).toHaveCount(0);
  await page.reload();
  await by(page, 'kh-quick-voice').click();
  await expect(inDialog(page, 'kh-voice-found')).toBeVisible();
  await expect(text).toHaveValue(/धन्यवाद/);
  await inDialog(page, 'kh-voice-over').click();
  await expect(text).toHaveValue('');
  await page.context().close();
});

test('says what is wrong: blocked microphone, unknown language, no speech service', async ({
  browser,
}) => {
  const page = await openHub(browser, 'speech');
  await by(page, 'kh-quick-voice').click();
  for (const [error, code] of [
    ['not-allowed', 'blocked'],
    ['audio-capture', 'no-mic'],
    ['language-not-supported', 'language'],
    ['network', 'service'],
  ] as const) {
    await inDialog(page, 'kh-voice-start').click();
    await phase(page, 'listening');
    await w(page).error(error);
    await expect(inDialog(page, 'kh-voice-problem')).toHaveAttribute('data-code', code);
    await phase(page, 'ready');
  }
  await page.context().close();
  const old = await openHub(browser, 'none');
  await by(old, 'kh-quick-voice').click();
  await expect(inDialog(old, 'kh-voice-problem')).toHaveAttribute('data-code', 'unsupported');
  await old.context().close();
});

test('the workspace’s own speech server works in any browser and finds the language', async ({}, info) => {
  let calls: string[] = [];
  let failing = false;
  const stt: Server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (b: Buffer) => parts.push(b));
    req.on('end', () => {
      const body = Buffer.concat(parts).toString('latin1');
      const lang = /name="language"\r\n\r\n(\w+)/.exec(body)?.[1] ?? 'auto';
      if (failing) return void res.writeHead(500).end();
      calls.push(`${req.url!.split('/').pop()} ${lang}`);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ text: 'कल मीटिंग है', language: 'hindi' }));
    });
  });
  await new Promise<void>((r) => stt.listen(0, '127.0.0.1', r));
  await api('PUT', '/v1/admin/integrations/ai.transcription', {
    enabled: true,
    values: {
      baseUrl: `http://127.0.0.1:${(stt.address() as AddressInfo).port}`,
      model: 'whisper-small',
    },
  });
  const browser = await chromium.launch({
    ...info.project.use.launchOptions,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  try {
    // A browser with no speech recognition of its own, such as Firefox.
    const page = await openHub(
      {
        newContext: (o: object) => browser.newContext({ baseURL: info.project.use.baseURL, ...o }),
      } as never,
      'none',
    );
    await by(page, 'kh-quick-voice').click();
    await inDialog(page, 'kh-voice-lang').selectOption('auto');
    await expect(inDialog(page, 'kh-voice-privacy')).toContainText('own server');
    calls = [];
    await inDialog(page, 'kh-voice-start').click();
    await phase(page, 'listening');
    await page.waitForTimeout(3000);
    await inDialog(page, 'kh-voice-pause').click();
    const text = inDialog(page, 'kh-voice-text');
    await expect(text).toHaveValue(/^कल मीटिंग है।/, { timeout: 15_000 });
    expect(new Set(calls)).toEqual(new Set(['transcriptions auto']));

    // The server is down for a while: nothing is lost, and Try again brings the words back.
    await inDialog(page, 'kh-voice-over').click();
    failing = true;
    await inDialog(page, 'kh-voice-start').click();
    await phase(page, 'listening');
    await page.waitForTimeout(3000);
    await inDialog(page, 'kh-voice-stop').click();
    const problem = inDialog(page, 'kh-voice-problem');
    await expect(problem).toHaveAttribute('data-code', 'server', { timeout: 20_000 });
    failing = false;
    await problem.getByRole('button', { name: 'Try again' }).click();
    await expect(text).toHaveValue(/मीटिंग/, { timeout: 15_000 });
  } finally {
    await browser.close();
    stt.close();
    await api('PUT', '/v1/admin/integrations/ai.transcription', { enabled: false, values: {} });
  }
});
