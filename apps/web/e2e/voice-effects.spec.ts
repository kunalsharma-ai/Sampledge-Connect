/**
 * Voice changer in calls (docs/calls.md → Voice effects): the other person really hears the
 * changed voice, everyone sees that an effect is on, and Normal voice / OFF go straight back to
 * the original. Needs a media server (LiveKit) configured for the API; skipped otherwise.
 *
 * Each browser's microphone plays a steady 300 Hz tone (VOICE_TONE_WAV, a mono WAV made by the
 * test setup), so the listener can measure the pitch that arrives through the call.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { activateInvited } from './accounts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const TONE = process.env.VOICE_TONE_WAV ?? '/tmp/e2e/tone.wav';
const SHOTS = process.env.VOICE_SHOTS ?? '';
const PASSWORD = 'voice effects 2026';
const device = () => ({ deviceId: randomUUID(), name: 'e2e', platform: 'web' });

test.use({
  launchOptions: {
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${TONE}`,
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

interface Session {
  accessToken: string;
  user: { userId: string };
}

let slug = '';
let callsOn = false;
const ids: Record<'owner' | 'member', string> = { owner: '', member: '' };
const emails = { owner: '', member: '' };

test.beforeAll(async () => {
  const id = Date.now().toString(36);
  slug = `voicefx-${id}`;
  emails.owner = `ola@${slug}.test`;
  emails.member = `max@${slug}.test`;
  const o = await api<Session>('POST', '/v1/auth/register', {
    organizationName: slug,
    tenantSlug: slug,
    ownerName: 'Ola Berg',
    ownerEmail: emails.owner,
    password: PASSWORD,
    device: device(),
  });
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

const preview = (page: Page, userId: string) =>
  page.evaluate(
    (id) => window.dispatchEvent(new CustomEvent('sc:preview-profile', { detail: id })),
    userId,
  );

/**
 * The strongest pitch Ola hears from the call, measured from the call's audio elements
 * (autocorrelation over ~0.7 s of what arrives).
 */
async function heardPitch(page: Page): Promise<number> {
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

test('the other person hears the changed voice, sees it is on, and normal voice comes back', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Two people in one run; the wide layout is enough');
  test.skip(!callsOn, 'No media server configured for this API');
  test.setTimeout(180_000);
  const ola = await signIn(browser, emails.owner);
  const max = await signIn(browser, emails.member);

  // Max calls Ola (voice call) and Ola answers.
  await preview(max, ids.owner);
  await max.getByTestId('preview-voice').click();
  await expect(ola.getByTestId('incoming-call')).toBeVisible({ timeout: 20_000 });
  await ola
    .getByRole('button', { name: /^Accept/ })
    .first()
    .click();
  await expect(ola.getByTestId('voice-call-stage')).toBeVisible({ timeout: 20_000 });
  await expect(max.getByTestId('call-status')).not.toContainText('Ringing', { timeout: 20_000 });

  // Before any effect Ola hears the original 300 Hz.
  await expect.poll(() => heardPitch(ola), { timeout: 20_000 }).toBeGreaterThan(270);
  expect(await heardPitch(ola)).toBeLessThan(330);

  // Max opens Voice effects and picks Chipmunk (one octave up).
  await max.getByRole('button', { name: 'Voice effects' }).click();
  const panel = max.getByTestId('voice-effects-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('voice-effect-normal')).toHaveAttribute('aria-pressed', 'true');
  await shot(max, '01-voice-call-panel');
  // Listening to a voice first: only Max hears it, and nothing changes for the call.
  await panel.getByTestId('voice-hear-robot').click();
  await expect(panel.getByRole('button', { name: 'Stop Robot' })).toBeVisible();
  await expect(ola.getByTestId('voice-fx-tag')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Stop Robot' }).click();
  // Voices come in groups.
  await panel.getByTestId('voice-group-scary').click();
  await expect(panel.getByTestId('voice-effect-demon')).toBeVisible();
  await expect(panel.getByTestId('voice-effect-chipmunk')).toHaveCount(0);
  await shot(max, '01b-scary-group');
  await panel.getByTestId('voice-group-all').click();
  await panel.getByTestId('voice-effect-chipmunk').click();
  await expect(panel.getByTestId('voice-effects-status')).toContainText('Others hear: Chipmunk');
  await expect.poll(() => heardPitch(ola), { timeout: 15_000 }).toBeGreaterThan(540);
  // Ola sees that Max is using a voice effect.
  await expect(ola.getByTestId('voice-fx-tag')).toContainText('Chipmunk', { timeout: 10_000 });
  await shot(max, '02-chipmunk-on');
  await shot(ola, '03-listener-sees-effect');

  // Deep voice: lower than the original, switched without reconnecting.
  await panel.getByTestId('voice-effect-deep').click();
  await expect.poll(() => heardPitch(ola), { timeout: 15_000 }).toBeLessThan(250);
  await expect(ola.getByTestId('voice-fx-tag')).toContainText('Deep');

  // Favourite + sliders + saving an own preset.
  await panel.getByRole('button', { name: 'Add Robot to favourites' }).click();
  await panel.getByTestId('voice-effects-adjust').click();
  await panel.getByTestId('voice-slider-pitch').fill('7');
  await expect(panel.getByTestId('voice-effects-status')).toContainText('Deep Boss (adjusted)');
  await expect.poll(() => heardPitch(ola), { timeout: 15_000 }).toBeGreaterThan(400);
  await panel.getByTestId('voice-effects-save').click();
  await panel.getByTestId('voice-effects-name').fill('My bright voice');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByTestId('voice-effects-status')).toContainText('My bright voice');
  await shot(max, '04-sliders-and-my-preset');

  // Before/after preview: a 4-second sample in memory; the mic pauses while it plays and
  // comes back by itself.
  await panel.getByTestId('voice-preview-record').click();
  await expect(panel.getByTestId('voice-preview-after')).toBeVisible({ timeout: 10_000 });
  await panel.getByTestId('voice-preview-after').click();
  await expect(panel.getByTestId('voice-preview-after')).toContainText('Stop');
  await shot(max, '04b-preview-playing');
  await expect(panel.getByTestId('voice-preview-before')).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => heardPitch(ola), { timeout: 15_000 }).toBeGreaterThan(400);

  // The switch turns the effect off at once: Ola hears 300 Hz again and the tag goes.
  await panel.getByTestId('voice-effects-switch').click();
  await expect(panel.getByTestId('voice-effects-status')).toContainText('Effect paused');
  await expect(ola.getByTestId('voice-fx-tag')).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(() => heardPitch(ola), { timeout: 15_000 }).toBeLessThan(330);
  expect(await heardPitch(ola)).toBeGreaterThan(270);
  // …and on again.
  await panel.getByTestId('voice-effects-switch').click();
  await expect.poll(() => heardPitch(ola), { timeout: 15_000 }).toBeGreaterThan(400);

  // Switch to a video call: the effect stays on and shows on Max's video tile for Ola.
  await max.keyboard.press('Escape');
  await max.getByTestId('voice-to-video').click();
  await expect(max.getByTestId('call-stage')).toBeVisible({ timeout: 20_000 });
  await expect(ola.getByTestId('call-stage')).toBeVisible({ timeout: 20_000 });
  await expect(ola.getByTestId('voice-fx-tag').first()).toBeVisible({ timeout: 10_000 });
  await expect(max.getByTestId('voice-effect-chip')).toBeVisible();
  await expect.poll(() => heardPitch(ola), { timeout: 15_000 }).toBeGreaterThan(400);
  await max.getByRole('button', { name: 'Voice effects' }).click();
  await expect(max.getByTestId('voice-effects-panel')).toBeVisible();
  await shot(max, '05-video-call-panel');
  await max.getByTestId('voice-effects-panel').getByTestId('voice-effect-robot').click();
  await shot(ola, '06-video-listener-tag');

  // The header chip is the quickest way back to the normal voice.
  await max.keyboard.press('Escape');
  await max.getByTestId('voice-effect-chip').click();
  await expect(max.getByTestId('voice-effect-chip')).toHaveCount(0);
  await expect(ola.getByTestId('voice-fx-tag')).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(() => heardPitch(ola), { timeout: 15_000 }).toBeLessThan(330);

  await ola.context().close();
  await max.context().close();
});
