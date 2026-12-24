/**
 * Voice effects and High noise cancellation on a real Jitsi call (docs/jitsi.md): the listener's
 * Jitsi page hears the changed voice and the background cut, and the normal voice comes back.
 * Needs a Jitsi server built from deploy/jitsi: JITSI_URL + JITSI_APP_SECRET (app ID
 * "sampconnect"); skipped otherwise. NOISY_VOICE_WAV: see noise-cancellation.spec.ts.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { expect, test, type Browser, type Frame, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const WAV = process.env.NOISY_VOICE_WAV ?? '/tmp/e2e/noisy-voice.wav';
const SHOTS = process.env.VOICE_SHOTS ?? '';
const JITSI = process.env.JITSI_URL ?? '';
const SECRET = process.env.JITSI_APP_SECRET ?? '';
const PASSWORD = 'jitsi voice 2026';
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
const ids = { owner: '', member: '' };
const emails = { owner: '', member: '' };

test.beforeAll(async () => {
  if (!JITSI) return;
  const id = Date.now().toString(36);
  slug = `jvoice-${id}`;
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
  await api(
    'PUT',
    '/v1/admin/integrations/jitsi',
    {
      enabled: true,
      values: { serverUrl: JITSI, appId: 'sampconnect', appSecret: SECRET, use: 'all' },
    },
    o.accessToken,
  );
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
async function heardLevels(page: Frame): Promise<{ floor: number; voice: number }> {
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

async function steady(page: Frame) {
  // Let the level settle (noise learning, AGC) and take the middle of three readings.
  await page.waitForTimeout(2500);
  const r = [await heardLevels(page), await heardLevels(page), await heardLevels(page)];
  r.sort((a, b) => a.floor - b.floor);
  return r[1]!;
}

/**
 * The strongest pitch Ola hears from the call, measured from the call's audio elements
 * (autocorrelation over ~0.7 s of what arrives).
 */
async function heardPitch(page: Frame): Promise<number> {
  return page.evaluate(async () => {
    const els = [...document.querySelectorAll('audio')].filter(
      (a) => a.srcObject instanceof MediaStream && a.srcObject.getAudioTracks().length,
    );
    if (!els.length) return 0;
    const ctx = new AudioContext();
    await ctx.resume();
    const an = new AnalyserNode(ctx, { fftSize: 32768 });
    for (const el of els) ctx.createMediaStreamSource(el.srcObject as MediaStream).connect(an);
    await new Promise((r) => setTimeout(r, 900));
    const buf = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(buf);
    await ctx.close();
    const rate = ctx.sampleRate;
    let best = 0;
    let lag0 = 0;
    for (let lag = Math.round(rate / 1500); lag < rate / 80; lag++) {
      let c = 0;
      for (let i = 0; i + lag < buf.length; i += 2) c += buf[i]! * buf[i + lag]!;
      if (c > best) {
        best = c;
        lag0 = lag;
      }
    }
    return lag0 ? rate / lag0 : 0;
  });
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const preview = (page: Page, userId: string) =>
  page.evaluate(
    (id) => window.dispatchEvent(new CustomEvent('sc:preview-profile', { detail: id })),
    userId,
  );
const jitsiFrame = (page: Page) => page.frames().find((f) => f.url().startsWith(JITSI))!;

test('a Jitsi call sends the changed voice and cuts the background on High', async ({
  browser,
}, info) => {
  test.skip(!JITSI || !SECRET, 'No Jitsi server for this run');
  test.skip(info.project.name !== 'desktop', 'Two people in one run; the wide layout is enough');
  test.setTimeout(180_000);
  const [ola, max] = await Promise.all([
    signIn(browser, emails.owner),
    signIn(browser, emails.member),
  ]);
  await preview(max, ids.owner);
  await max.getByTestId('preview-voice').click();
  await expect(ola.getByTestId('incoming-call')).toBeVisible({ timeout: 20_000 });
  await ola
    .getByRole('button', { name: /^Accept/ })
    .first()
    .click();
  await expect(ola.getByTestId('jitsi-call-stage')).toBeVisible({ timeout: 20_000 });
  await expect(max.getByTestId('jitsi-call-stage')).toBeVisible();

  // The normal voice first.
  await expect
    .poll(() => heardPitch(jitsiFrame(ola)).catch(() => 0), { timeout: 40_000 })
    .toBeGreaterThan(270);
  await max.getByTestId('jitsi-voice').click();
  const panel = max.getByTestId('voice-effects-panel');
  await expect(panel).toBeVisible({ timeout: 10_000 });
  const noise = max.getByTestId('noise-cancellation');
  const before = await steady(jitsiFrame(ola));

  // High noise cancellation, inside the Jitsi page.
  await noise.getByTestId('noise-strong').click();
  const high = await steady(jitsiFrame(ola));
  console.log(`Before: floor ${before.floor.toFixed(1)} dB, voice ${before.voice.toFixed(1)} dB`);
  console.log(`High:   floor ${high.floor.toFixed(1)} dB, voice ${high.voice.toFixed(1)} dB`);
  expect(before.floor - high.floor).toBeGreaterThan(12);
  expect(Math.abs(high.voice - before.voice)).toBeLessThan(5);

  // Voices, switched without rejoining.
  await panel.getByTestId('voice-effect-chipmunk').click();
  await expect.poll(() => heardPitch(jitsiFrame(ola)), { timeout: 15_000 }).toBeGreaterThan(500);
  await shot(max, '07-jitsi-voices');
  await panel.getByTestId('voice-effect-deep').click();
  await expect.poll(() => heardPitch(jitsiFrame(ola)), { timeout: 15_000 }).toBeLessThan(250);
  await panel.getByTestId('voice-effect-normal').click();
  await expect.poll(() => heardPitch(jitsiFrame(ola)), { timeout: 15_000 }).toBeGreaterThan(270);
  await noise.getByTestId('noise-off').click();
  await expect
    .poll(async () => (await heardLevels(jitsiFrame(ola))).voice, { timeout: 15_000 })
    .toBeGreaterThan(-40);

  await Promise.all([ola.context().close(), max.context().close()]);
});
