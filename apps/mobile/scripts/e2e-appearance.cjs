const { chromium, devices } = require('playwright');
const fs = require('fs');
const pathMod = require('path');
// Appearance & Personalisation end to end on the phone app (web build): the chat theme library,
// a personal theme for one chat (nobody else's view changes), your own colour theme, an offline
// pick that syncs on reconnect, app presets, text size and the app icon choice saved to the
// account. Usage: pnpm web:export, then node scripts/e2e-appearance.cjs <screenshot-dir> with the
// API seeded by e2e-seed.mjs.
const out = process.argv[2];
const API = process.env.API ?? 'http://localhost:4000/api';
const APP = 'http://localhost:8099';
const pw = 'correct-horse-battery-1';
const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failures.push(label);
};
async function api(method, path, body, token) {
  const r = await fetch(API + path, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${path} ${r.status} ${t}`);
  return t ? JSON.parse(t) : undefined;
}
const login = async (email) =>
  (
    await api('POST', '/v1/auth/login', {
      tenantSlug: 'northwind',
      email,
      password: pw,
      device: { deviceId: crypto.randomUUID(), name: 'e2e', platform: 'web' },
    })
  ).accessToken;

(async () => {
  const sam = await login('sam@northwind.test');
  const priya = await login('priya@northwind.test');
  const policy = (p) => api('PUT', '/v1/admin/chat-themes', p, priya);
  await policy({ defaultThemeId: 'default', allowed: null });
  await api('PUT', '/v1/me/chat-theme', { themeId: null }, sam);
  await api('DELETE', '/v1/me/chat-theme/chats', undefined, sam);
  const theme = () => api('GET', '/v1/me/chat-theme', undefined, sam);
  // Start from no saved themes, so reruns don't pile them up.
  for (const t of (await theme()).mine ?? [])
    await api('DELETE', `/v1/me/chat-themes/${t.id}`, undefined, sam);
  const convs = await api('GET', '/v1/conversations', undefined, sam);
  const list = Array.isArray(convs) ? convs : (convs.items ?? convs.conversations);
  const conv = list.find((c) => c.kind === 'channel') ?? list[0];

  const b = await chromium.launch({
    args: [
      '--disable-features=BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,LocalNetworkAccessChecks,PrivateNetworkAccessRespectPreflightResults',
    ],
  });
  const DIST = pathMod.join(__dirname, '..', 'dist-web');
  const ctx = await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' });
  await ctx.route('http://localhost:8099/**', (route) => {
    const u = new URL(route.request().url());
    // The API is under /api on the same address (scripts/serve-web.mjs forwards it).
    if (u.pathname.startsWith('/api/')) return route.continue();
    let f = pathMod.join(DIST, decodeURIComponent(u.pathname));
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) {
      const html = f.replace(/\/$/, '') + '.html';
      f = fs.existsSync(html) ? html : pathMod.join(DIST, 'index.html');
    }
    const types = {
      '.js': 'text/javascript',
      '.html': 'text/html',
      '.wasm': 'application/wasm',
      '.css': 'text/css',
      '.ttf': 'font/ttf',
      '.png': 'image/png',
      '.json': 'application/json',
    };
    return route.fulfill({
      path: f,
      headers: {
        'content-type': types[pathMod.extname(f)] ?? 'application/octet-stream',
        'Cross-Origin-Embedder-Policy': 'credentialless',
        'Cross-Origin-Opener-Policy': 'same-origin',
      },
    });
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror:', e.message.slice(0, 300)));
  await p.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(1500);
  const inputs = p.locator('input');
  await inputs.nth(0).fill(APP);
  await inputs.nth(1).fill('northwind');
  await inputs.nth(2).fill('sam@northwind.test');
  await inputs.nth(3).fill(pw);
  await p.getByRole('button', { name: 'Sign in', exact: true }).click();
  await p.waitForTimeout(5000);
  const shot = async (n) => {
    await p.waitForTimeout(900);
    await p.screenshot({ path: `${out}/${n}.png` });
    console.log('shot', n);
  };
  const go = async (path) => {
    await p.goto(`${APP}${path}`);
    await p.waitForTimeout(3000);
  };
  const look = () => api('GET', '/v1/me/appearance', undefined, sam);
  const backdrop = (id) => p.locator(`[data-testid="chat-backdrop-${id}"]`).count();

  // 1. Appearance hub.
  await go('/settings/appearance');
  await shot('01-appearance');

  // 2. Library: pick and apply for all chats.
  await go('/settings/chat-theme');
  await shot('02-chat-themes');
  await p
    .getByRole('radio', { name: /^Aurora Flow/ })
    .first()
    .click();
  await p.waitForTimeout(600);
  await p.mouse.wheel(0, -2000);
  await shot('03-preview-aurora');
  await p.getByRole('button', { name: 'Apply to all chats' }).click();
  await p.waitForTimeout(2500);
  let s = await theme();
  check('all-chats theme saved', s.themeId === 'prem-aurora-flow');

  // 3. One chat, personal.
  await go(`/settings/chat-theme?conversationId=${conv.conversationId}`);
  await p.getByTestId('tab-emoji').click();
  await p.waitForTimeout(500);
  await p
    .getByRole('radio', { name: /^Hearts/ })
    .first()
    .click();
  await p.waitForTimeout(400);
  await p.mouse.wheel(0, -2000);
  await shot('04-this-chat-hearts');
  await p.getByRole('button', { name: 'Apply to this chat' }).click();
  await p.waitForTimeout(2500);
  s = await theme();
  check('per-chat theme saved', s.perChat?.[conv.conversationId] === 'emoji-hearts');
  const other = await api('GET', '/v1/me/chat-theme', undefined, priya);
  check("other people's view unchanged", !other.perChat?.[conv.conversationId]);
  await go(`/conversation/${conv.conversationId}`);
  check('conversation shows the personal theme', (await backdrop('emoji-hearts')) === 1);
  await shot('05-conversation-hearts');

  // 4. Your own colour theme.
  await go('/settings/chat-theme');
  await p.getByTestId('tab-solid').click();
  await p.getByRole('button', { name: 'Make a colour of my own' }).click();
  await p.waitForTimeout(400);
  await p.getByRole('radio', { name: 'Background #EC4899' }).click();
  await p.waitForTimeout(400);
  await p.mouse.wheel(0, -3000);
  await shot('06-own-colour');
  await p.getByRole('button', { name: 'Apply to all chats' }).click();
  await p.waitForTimeout(2500);
  s = await theme();
  check('own theme saved and used', s.mine?.length === 1 && s.themeId === `my:${s.mine[0].id}`);

  // 5. Offline pick syncs on reconnect.
  await ctx.setOffline(true);
  await p.waitForTimeout(1000);
  await p.getByTestId('tab-library').click();
  await p
    .getByRole('radio', { name: /^Northern Lights/ })
    .first()
    .click();
  await p.mouse.wheel(0, -3000);
  await p.getByRole('button', { name: 'Apply to all chats' }).click();
  await p.waitForTimeout(800);
  await ctx.setOffline(false);
  await p.waitForTimeout(7000);
  s = await theme();
  check('offline pick reached the server', s.themeId === 'nature-northern-lights');
  await p.getByTestId('tab-mine').click();
  await p.waitForTimeout(500);
  await shot('07-my-themes');

  // 6. App look: preset and text size.
  await go('/settings/appearance');
  await p.getByTestId('preset-royal-purple').click();
  await p.waitForTimeout(400);
  await p.getByTestId('apply-preset').click();
  await p.waitForTimeout(2500);
  let a = (await look()).appearance;
  check('preset saved', a?.presetId === 'royal-purple' && a?.palette === 'royal');
  await p.getByTestId('font-large').click();
  await p.waitForTimeout(2500);
  a = (await look()).appearance;
  check('text size saved, preset kept', a?.fontSize === 'large' && a?.presetId === 'royal-purple');
  await shot('08-appearance-royal-large');

  // 7. App icon.
  await go('/settings/app-icon');
  await p.getByTestId('icon-gold').click();
  await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Use this icon' }).click();
  await p.waitForTimeout(2500);
  a = (await look()).appearance;
  check('icon choice saved to the account', a?.appIcon === 'gold');
  await shot('09-app-icon');

  // Back to defaults for later runs.
  await api(
    'PUT',
    '/v1/me/appearance',
    {
      palette: 'sapphire',
      mode: 'dark',
      fontSize: null,
      presetId: null,
      appIcon: null,
      bubbleStyle: null,
    },
    sam,
  );
  await b.close();
  console.log(failures.length ? `FAILED: ${failures.join(', ')}` : 'ALL PASSED');
  process.exit(failures.length ? 1 : 0);
})();
