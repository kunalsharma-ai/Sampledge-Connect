/**
 * Noise cancellation in calls (docs/calls.md → Noise cancellation): in a real call, the other
 * person hears the background noise turned down when High is on, the voice stays at the same
 * level, and the choice is saved to the account. Needs a media server (LiveKit) configured for
 * the API; skipped otherwise.
 *
 * Each browser's microphone plays NOISY_VOICE_WAV (made by the test setup): a 300 Hz "voice" in
 * 0.7 s bursts with steady hiss underneath (about 15 dB below the voice). The listener measures
 * the quiet parts (noise floor) and the loud parts (voice) of what arrives through the call.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const WAV = process.env.NOISY_VOICE_WAV ?? '/tmp/e2e/noisy-voice.wav';
const SHOTS = process.env.NOISE_SHOTS ?? '';
const PASSWORD = 'noise cancel 2026';
const device = () => ({ deviceId: randomUUID(), name: 'e2e', platform: 'web' });

test.use({
  launchOptions: {
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${WAV}`,
      '--autoplay-policy=no-user-gesture-required',
    ],
  },
});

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

let slug = '';
let callsOn = false;
let memberToken = '';
const ids = { owner: '', member: '' };
const emails = { owner: '', member: '' };

test.beforeAll(async () => {
  const id = Date.now().toString(36);
  slug = `noise-${id}`;
  emails.owner = `ola@${slug}.test`;
  emails.member = `max@${slug}.test`;
  const o = await api<{ accessToken: string; user: { userId: string } }>(
    'POST',
    '/v1/auth/register',
    {
      organizationName: slug,
      tenantSlug: slug,
      ownerName: 'Ola Berg',
      ownerEmail: emails.owner,
      password: PASSWORD,
      device: device(),
    },
  );
  ids.owner = o.user.userId;
  const m = await api<{ userId?: string; user?: { userId: string } }>(
    'POST',
    '/v1/users',
    { email: emails.member, displayName: 'Max Lund', role: 'member', password: PASSWORD },
    o.accessToken,
  );
  ids.member = m.userId ?? m.user!.userId;
  callsOn = (await api<{ enabled: boolean }>('GET', '/v1/calls/config', undefined, o.accessToken))
    .enabled;
  const s = await api<{ accessToken: string }>('POST', '/v1/auth/login', {
    tenantSlug: slug,
    email: emails.member,
    password: PASSWORD,
    device: device(),
  }).catch(() => ({ accessToken: '' }));
  memberToken = s.accessToken;
  if (SHOTS && !existsSync(SHOTS)) mkdirSync(SHOTS, { recursive: true });
});

async function signIn(browser: Browser, email: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.grantPermissions(['microphone', 'camera']);
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.fill('#workspace', slug);
  await page.fill('#email', email);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app/);
  await expect(page.getByRole('navigation').first()).toBeVisible();
  return page;
}

/**
 * What Ola hears for ~3 s, cut into 20 ms pieces: the noise floor (quietest 20%) and the voice
 * (loudest 20%), in dB.
 */
async function heardLevels(page: Page): Promise<{ floor: number; voice: number }> {
  return page.evaluate(async () => {
    const els = [...document.querySelectorAll('audio')].filter(
      (a) => a.srcObject instanceof MediaStream && a.srcObject.getAudioTracks().length,
    );
    if (!els.length) return { floor: 0, voice: -200 };
    const ctx = new AudioContext();
    await ctx.resume();
    const an = new AnalyserNode(ctx, { fftSize: 1024 });
    for (const el of els) ctx.createMediaStreamSource(el.srcObject as MediaStream).connect(an);
    const buf = new Float32Array(an.fftSize);
    const rms: number[] = [];
    const until = performance.now() + 3000;
    while (performance.now() < until) {
      await new Promise((r) => setTimeout(r, 20));
      an.getFloatTimeDomainData(buf);
      let e = 0;
      for (let i = 0; i < buf.length; i++) e += buf[i]! * buf[i]!;
      rms.push(e / buf.length);
    }
    await ctx.close();
    rms.sort((a, b) => a - b);
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    const fifth = Math.max(1, Math.floor(rms.length / 5));
    const db = (v: number) => 10 * Math.log10(v + 1e-12);
    return { floor: db(avg(rms.slice(0, fifth))), voice: db(avg(rms.slice(-fifth))) };
  });
}

async function steady(page: Page) {
  // Let the level settle (noise learning, AGC) and take the middle of three readings.
  await page.waitForTimeout(2500);
  const r = [await heardLevels(page), await heardLevels(page), await heardLevels(page)];
  r.sort((a, b) => a.floor - b.floor);
  return r[1]!;
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test('High noise cancellation turns the background down for the listener, voice unchanged', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Two people in one run; the wide layout is enough');
  test.skip(!callsOn, 'No media server configured for this API');
  test.setTimeout(240_000);
  // Max starts with Off, so the first reading is the raw microphone.
  if (memberToken)
    await api('PUT', '/v1/me/voice-effects', { noise: 'off' }, memberToken).catch(() => null);
  const ola = await signIn(browser, emails.owner);
  const max = await signIn(browser, emails.member);

  // Settings → Calls shows the saved level.
  await max.goto('/app?s=settings-calls');
  const card = max.getByTestId('noise-card');
  await expect(card).toBeVisible({ timeout: 20_000 });
  if (!memberToken) await card.getByTestId('noise-off').click();
  await expect(card.getByTestId('noise-off')).toHaveAttribute('aria-checked', 'true');
  await card.scrollIntoViewIfNeeded();
  await max.waitForTimeout(400);
  await shot(max, '01-settings-calls');
  await max.goto('/app');
  await expect(max.getByRole('navigation').first()).toBeVisible();

  // Max calls Ola (voice call) and Ola answers.
  await max.evaluate(
    (id) => window.dispatchEvent(new CustomEvent('sc:preview-profile', { detail: id })),
    ids.owner,
  );
  await max.getByTestId('preview-voice').click();
  await expect(ola.getByTestId('incoming-call')).toBeVisible({ timeout: 20_000 });
  await ola
    .getByRole('button', { name: /^Accept/ })
    .first()
    .click();
  await expect(ola.getByTestId('voice-call-stage')).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(async () => (await heardLevels(ola)).voice, { timeout: 20_000 })
    .toBeGreaterThan(-60);

  const off = await steady(ola);

  // Max switches to High in the call.
  await max.getByRole('button', { name: /^Noise cancellation/ }).click();
  const panel = max.getByTestId('noise-cancellation');
  await expect(panel.getByTestId('noise-off')).toHaveAttribute('aria-checked', 'true');
  // Standard: the browser's own noise suppression.
  await panel.getByTestId('noise-standard').click();
  await expect(panel.getByTestId('noise-standard')).toHaveAttribute('aria-checked', 'true');
  const standard = await steady(ola);
  // High: Standard plus SampConnect's noise reducer.
  await panel.getByTestId('noise-strong').click();
  await expect(panel.getByTestId('noise-strong')).toHaveAttribute('aria-checked', 'true');
  await max.waitForTimeout(400);
  await shot(max, '02-in-call-strong');
  const strong = await steady(ola);

  const fmt = (r: { floor: number; voice: number }) =>
    `floor ${r.floor.toFixed(1)} dB, voice ${r.voice.toFixed(1)} dB`;
  console.log(`Off:      ${fmt(off)}`);
  console.log(`Standard: ${fmt(standard)}`);
  console.log(`High:   ${fmt(strong)}`);
  console.log(
    `High vs Standard: background ${(standard.floor - strong.floor).toFixed(1)} dB quieter`,
  );
  console.log(
    `High vs Off: background ${(off.floor - strong.floor).toFixed(1)} dB quieter, voice ${(strong.voice - off.voice).toFixed(1)} dB`,
  );

  // Background clearly quieter, voice kept (AGC may move it a little either way).
  expect(off.floor - strong.floor).toBeGreaterThan(30);
  // High goes clearly further than Standard (the browser's own suppression).
  expect(standard.floor - strong.floor).toBeGreaterThan(12);
  expect(Math.abs(strong.voice - off.voice)).toBeLessThan(4);
  // Others see no voice effect tag: noise cancellation isn't a voice effect.
  await expect(ola.getByTestId('voice-fx-tag')).toHaveCount(0);
  await shot(ola, '04-listener');

  // A voice effect on top: the cleanup still runs first, everyone sees the effect tag.
  await max.keyboard.press('Escape');
  await max.getByRole('button', { name: 'Voice effects' }).click();
  const fx = max.getByTestId('voice-effects-panel');
  await fx.getByTestId('voice-effect-chipmunk').click();
  await expect(ola.getByTestId('voice-fx-tag')).toContainText('Chipmunk', { timeout: 10_000 });
  const both = await steady(ola);
  console.log(`High + Chipmunk: ${fmt(both)}`);
  expect(off.floor - both.floor).toBeGreaterThan(25);
  await shot(max, '03-strong-with-voice-effect');
  await fx.getByTestId('voice-effect-normal').click();
  await expect(ola.getByTestId('voice-fx-tag')).toHaveCount(0, { timeout: 10_000 });

  // Saved to Max's account.
  await expect
    .poll(
      async () =>
        memberToken
          ? (await api<{ noise: string }>('GET', '/v1/me/voice-effects', undefined, memberToken))
              .noise
          : 'standard',
      { timeout: 10_000 },
    )
    .toBe('strong');

  await ola.context().close();
  await max.context().close();
});
