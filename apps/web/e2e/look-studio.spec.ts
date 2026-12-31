/**
 * Avatar & Cover Studio (docs/avatar-cover-studio.md): click your photo or cover, choose, preview,
 * apply; the picture that is replaced waits in the Wardrobe. In the full app, and as a panel member
 * when PANEL_NETWORK_KEY is set (see connect.spec.ts). LOOK_SHOTS=<folder> saves pictures.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { SAM_TERMS_VERSION } from '@sampledge/contracts';

const API = process.env.API_URL ?? 'http://localhost:8080/api';
const KEY = process.env.PANEL_NETWORK_KEY ?? '';
const SHOTS = process.env.LOOK_SHOTS;
const PASSWORD = 'look studio check 2026';
const RUN = randomUUID().slice(0, 6);
test.setTimeout(120_000);

const post = async <T>(method: string, path: string, body?: unknown, token?: string) => {
  const res = await fetch(`${API}/v1/${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(res.ok, `${method} ${path}: ${res.status}`).toBe(true);
  return (await res.json()) as T;
};

async function enterFull(page: Page, who: string) {
  const slug = `look-${who}-${RUN}`;
  await post('POST', 'auth/register', {
    organizationName: slug,
    tenantSlug: slug,
    ownerName: 'Asha Rao',
    ownerEmail: `asha@${slug}.test`,
    password: PASSWORD,
    device: { deviceId: randomUUID(), name: 'e2e', platform: 'web' },
  });
  await page.goto('/login');
  await page.fill('#workspace', slug);
  await page.fill('#email', `asha@${slug}.test`);
  await page.fill('#password', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/app.*[?&]s=/);
  await page.goto('/app?s=profile');
}

async function enterPanel(page: Page, panel: string, who: string) {
  await post('PATCH', 'panel-network/admin/settings', { enabled: true }, KEY);
  await post(
    'PUT',
    `panel-network/admin/panels/${panel}`,
    {
      name: 'Demo panel',
      origins: ['https://panel.example.invalid'],
      enabled: true,
      listing: 'notice',
    },
    KEY,
  );
  const { key } = await post<{ key: string }>(
    'POST',
    `panel-network/admin/panels/${panel}/key`,
    undefined,
    KEY,
  );
  const id = `demo-look-${panel}-${who}-${RUN}`;
  await post(
    'POST',
    'panel-network/admin/people',
    {
      people: [
        {
          personId: id,
          displayName: 'Asha Demo',
          audience: 'adult',
          accounts: [{ panel, externalUserId: id }],
          noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
        },
      ],
    },
    KEY,
  );
  const { url } = await post<{ url: string }>(
    'POST',
    'panel-network/launch',
    {
      externalUserId: id,
      terms: { version: SAM_TERMS_VERSION, acceptedAt: new Date().toISOString() },
    },
    key,
  );
  await page.goto(url);
  await page.waitForURL('**/app**');
  await page.goto('/app?s=profile');
}

/** Nothing wider than the screen, and every control inside the window. */
async function fits(page: Page, window = 'look-studio') {
  const wide = await page.evaluate((id) => {
    const d = document.querySelector(`[data-testid="${id}"]`)!;
    const r = d.getBoundingClientRect();
    const out = [...d.querySelectorAll('footer button, [role=tab], [data-testid="look-preview"]')]
      .map((e) => [e.textContent, e.getBoundingClientRect()] as const)
      .filter(
        ([, b]) => b.width && (b.left < r.left - 1 || b.right > r.right + 1 || b.bottom > innerHeight + 1), // prettier-ignore
      )
      .map(([t, b]) => `${t}: ${b.left}-${b.right}, down to ${b.bottom} of ${innerHeight}`);
    if (document.documentElement.scrollWidth > innerWidth) out.push('the page');
    return out;
  }, window);
  expect(wide, 'something sticks out').toEqual([]);
}

async function journey(page: Page, phone: boolean, tag: string) {
  const shot = async (n: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/${tag}-${n}.png` });
  };
  const studio = page.getByTestId('look-studio');
  const styles = async (on: boolean) => {
    if (phone)
      await studio
        .getByRole('button', { name: on ? /^Colour, (frame|text)/ : 'Designs', exact: !on })
        .click();
  };
  const face = page.getByTestId('profile-photo').first();
  // The small camera button: it stands still when the photo moves.
  const photo = page.getByRole('button', { name: 'Change your photo', exact: true }).last();

  await photo.click();
  await expect(studio).toBeVisible();
  await expect(studio.getByTestId('look-apply')).toBeDisabled();
  await fits(page);
  await shot('1-open');

  await studio.getByTestId('look-search').fill('fox');
  const first = studio.locator('[data-testid^="look-design-"]').first();
  const fox = (await first.getAttribute('data-testid'))!;
  await first.click();
  await studio
    .getByRole('button', { name: /^Add .* to favourites$/ })
    .first()
    .click();
  await styles(true);
  await studio.getByTestId('look-frame-neon').locator('visible=true').click();
  await studio.getByTestId('look-motion-float').locator('visible=true').click();
  await shot('2-style');
  await styles(false);
  await studio.getByTestId('look-tab-cover').click();
  await studio.locator('[data-testid^="look-cover-"]:not(input)').nth(2).click();
  await styles(true);
  await studio.getByTestId('look-cover-text').locator('visible=true').fill('Asha');
  await fits(page);
  await shot('3-cover');
  await studio.getByTestId('look-apply').click();
  await expect(studio).toHaveCount(0);

  // It is on the profile, for good, and the photo moves there.
  await page.reload();
  await expect(face.locator('img')).toHaveAttribute('src', /avatar/);
  await expect(page.locator('.sc-look-float')).toHaveCount(1);
  await shot('4-profile');

  // A theme over it, then back to the first photo from the Wardrobe.
  await photo.click();
  await studio.getByTestId('look-shelf-favourites').click();
  await expect(studio.getByTestId(fox)).toHaveCount(1);
  await studio.getByTestId('look-tab-identity').click();
  await studio.getByTestId('look-identity-gamer').click();
  await fits(page);
  await shot('5-theme');
  await studio.getByTestId('look-apply').click();
  await expect(studio).toHaveCount(0);
  await photo.click();
  await studio.getByTestId('look-tab-wardrobe').click();
  const kept = studio.getByTestId('look-wardrobe').getByRole('listitem');
  await expect(kept).toHaveCount(2);
  await expect(kept.locator('img')).toHaveCount(2);
  await fits(page);
  await shot('6-wardrobe');
  await kept.first().getByRole('button', { name: 'Use', exact: true }).click();
  await expect(kept.first()).toBeVisible();
  await expect(page.locator('.sc-look-float').first()).toBeVisible();

  // Your own photo: cropped here, framed, and leaving asks first.
  await studio.getByTestId('look-tab-photo').click();
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 360, height: 360 } });
  await studio
    .getByTestId('look-photo-file')
    .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: 'Use photo' }).click();
  await expect(studio.getByTestId('look-apply')).toBeEnabled();
  await expect(page.getByRole('dialog', { name: 'Crop your photo' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(studio.getByRole('alert')).toContainText('Leave without applying?');
  await studio.getByRole('button', { name: 'Keep editing' }).click();
  await studio.getByTestId('look-tab-cover').click();
  await studio
    .getByTestId('look-cover-file')
    .setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: await page.screenshot() });
  await shot('7-crop');
  await page.getByRole('button', { name: 'Use this cover' }).click();
  await studio.getByTestId('look-apply').click();
  await expect(studio).toHaveCount(0);
}

/** A 2D character: made, dressed, undone, saved in two versions, on the photo and on the cover. */
async function character(page: Page, tag: string) {
  const shot = async (n: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/${tag}-${n}.png` });
  };
  const studio = page.getByTestId('character-studio');
  const look = page.getByTestId('look-studio');
  const camera = page.getByRole('button', { name: 'Change your photo', exact: true }).last();
  const tab = (id: string) => studio.getByTestId(`character-tab-${id}`).click();
  const drawn = () => studio.getByTestId('character-preview').locator('img').getAttribute('src');
  const pick = async (id: string) => {
    const before = await drawn();
    await studio.getByTestId(`character-${id}`).click();
    await expect.poll(drawn).not.toBe(before);
  };

  await camera.click();
  await look.getByTestId('look-open-2d').click();
  await expect(studio.getByTestId('character-start')).toBeVisible();
  await shot('c1-start');
  await studio.getByTestId('character-ready-arjun').click();
  await tab('face');
  await pick('skin-9c6238');
  await tab('hair');
  await pick('hair-dreads');
  await shot('c2-hair');
  await tab('outfits');
  await pick('set-sherwani');
  await shot('c3-outfits');
  await tab('low');
  await pick('shoe-boots');
  await tab('extras');
  await pick('hat-crown');
  await tab('pose');
  await pick('pose-victory');
  await shot('c4-pose');
  await studio.getByTestId('character-undo').click();
  await expect(studio.getByTestId('character-preview')).toHaveAttribute('data-pose', 'wave');
  await studio.getByTestId('character-redo').click();
  await expect(studio.getByTestId('character-preview')).toHaveAttribute('data-pose', 'victory');
  // Walking, by hand from any pose.
  await studio.getByTestId('character-walk').click();
  await expect(studio.getByTestId('walking-figure')).toHaveAttribute('data-ready', 'true');
  await studio.getByTestId('character-walk').click();
  await expect(studio.getByTestId('walking-figure')).toHaveCount(0);
  await tab('scene');
  await studio.getByTestId('character-scene-diwali').click();
  await shot('c5-scene');

  await studio.getByTestId('character-save').click();
  await studio.getByTestId('character-name').fill('My party avatar');
  await studio.getByTestId('character-save-now').click();
  await expect(studio.getByTestId('character-save')).toBeVisible();
  await tab('outfits');
  await pick('set-gamer');
  await studio.getByTestId('character-save').click();
  await studio.getByTestId('character-name').fill('My gaming avatar');
  await studio.getByTestId('character-save-new').click();
  await expect(studio.getByTestId('character-save')).toBeVisible();

  // Closed by mistake: the work is still there, and so are both versions.
  await page.keyboard.press('Escape');
  await expect(studio).toHaveCount(0);
  await page.reload();
  await camera.click();
  await look.getByTestId('look-open-2d').click();
  await expect(studio.getByTestId('my-characters').getByRole('listitem')).toHaveCount(2);
  await studio.getByTestId('character-continue').click();
  await studio.getByTestId('character-use').click();
  const file = page.waitForEvent('download');
  await studio.getByTestId('character-download').click();
  expect((await file).suggestedFilename()).toBe('My-gaming-avatar.png');
  await studio.getByTestId('character-photo-half').click();
  await expect(look.getByTestId('look-apply')).toBeEnabled();
  await shot('c6-photo');
  await look.getByTestId('look-apply').click();
  await expect(look).toHaveCount(0);

  await camera.click();
  await look.getByTestId('look-open-2d').click();
  await studio.getByRole('button', { name: 'Edit My party avatar' }).click();
  await studio.getByTestId('character-use').click();
  await studio.getByTestId('character-cover').click();
  await look.getByTestId('look-apply').click();
  await expect(look).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('profile-photo').first().locator('img')).toHaveAttribute(
    'src',
    /avatar/,
  );
  await shot('c7-profile');

  // The Avatar Studio leads to it as well.
  await page.goto('/app?s=avatar');
  await page.getByTestId('avatar-studio').getByRole('button', { name: '2D character' }).click();
  await expect(studio.getByTestId('my-characters').getByRole('listitem')).toHaveCount(2);
}

/** The 3D avatar in the same window: a character, powers, a move, and photos for the profile. */
async function avatar3d(page: Page, tag: string) {
  const shot = async (n: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/${tag}-${n}.png` });
  };
  const studio = page.getByTestId('avatar3d-studio');
  const look = page.getByTestId('look-studio');
  const camera = page.getByRole('button', { name: 'Change your photo', exact: true }).last();
  const stage = studio.getByTestId('avatar-stage');
  const tab = (name: string) => studio.getByRole('tab', { name, exact: true }).click();
  const card = (name: string) => studio.getByRole('radio', { name, exact: true }).click();
  const button = (name: string) => studio.getByRole('button', { name, exact: true }).click();
  const open = async () => {
    await camera.click();
    await look.getByTestId('look-open-3d').click();
  };

  await open();
  await expect(studio.getByText('Or become a character')).toBeVisible();
  await shot('d1-start');
  await card('Seraph');
  await expect(stage).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await tab('Powers');
  await card('Butterfly wings');
  await expect(studio.getByRole('button', { name: 'Take off' })).toBeVisible();
  await shot('d2-wings');
  await tab('Halo, horns and ears');
  await card('Cat ears');
  await tab('Moves');
  await button('Hero stand');
  await shot('d3-moves');
  await studio.getByTestId('avatar-save').click();
  await expect(studio.getByTestId('avatar-save')).toBeDisabled();

  // Changed and closed by mistake: the change is still there.
  await expect(studio.getByRole('button', { name: 'High kick' })).toHaveCount(0); // not in a gown
  await button('Power up');
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await expect(studio).toHaveCount(0);
  await page.reload();
  await open();
  await expect(studio.getByTestId('avatar-save')).toBeEnabled();
  await expect(stage).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  if (!tag.endsWith('phone')) await fits(page, 'avatar3d-studio');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await tab('Photo');
  await button('Turned right');
  await shot('d4-photo');
  await tab('Background');
  await button('No background');
  const file = page.waitForEvent('download');
  await button('Download PNG');
  const got = await file;
  expect(got.suggestedFilename()).toBe('my-avatar-photo.png');
  // See-through at the corner, somebody in the middle.
  const png = `data:image/png;base64,${readFileSync(await got.path()).toString('base64')}`;
  const alpha = await page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [i.width, i.height];
    const g = c.getContext('2d')!;
    g.drawImage(i, 0, 0);
    return [i.width, g.getImageData(4, 4, 1, 1).data[3], g.getImageData(540, 760, 1, 1).data[3]];
  }, png);
  expect(alpha).toEqual([1080, 0, 255]);
  await button('With background');
  await tab('Effects');
  await card('Vivid');
  await shot('d5-effects');
  await button('Use as my profile photo');
  await expect(look.getByTestId('look-apply')).toBeEnabled();
  await shot('d6-photo');
  await look.getByTestId('look-apply').click();
  await expect(look).toHaveCount(0);

  await open();
  await expect(stage).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  await tab('Photo');
  await button('Cover');
  await shot('d7-cover');
  await button('Use as my cover');
  await look.getByTestId('look-apply').click();
  await expect(look).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('profile-photo').first().locator('img')).toHaveAttribute(
    'src',
    /avatar/,
  );
  await shot('d8-profile');
}

/** Sharing: who sees an avatar, the gallery, the public link, pictures and files. */
async function sharing(page: Page, tag: string, network: boolean) {
  const shot = async (n: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/${tag}-${n}.png` });
  };
  const look = page.getByTestId('look-studio');
  const flat = page.getByTestId('character-studio');
  const solid = page.getByTestId('avatar3d-studio');
  const share = page.getByTestId('share-avatar');
  const mine = look.getByTestId('my-shown-avatar');
  const camera = page.getByRole('button', { name: 'Change your photo', exact: true }).last();
  const gallery = async () => {
    await camera.click();
    await look.getByTestId('look-tab-gallery').click();
  };
  const name = `Rooftop ${RUN}`;

  await camera.click();
  await look.getByTestId('look-open-2d').click();
  await flat.locator('[data-testid^="character-ready-"]').first().click();
  await flat.getByTestId('character-share').click();
  await share.getByTestId('share-name').fill(name);
  if (network) await share.getByTestId('share-gallery').click();
  else await expect(share.getByTestId('share-gallery')).toHaveCount(0);
  await share.getByTestId('share-remix').click();
  await share.getByTestId('share-sound-tone-chime').click();
  await fits(page, 'share-avatar');
  await shot('s1-share');
  await share.getByTestId('share-save').click();
  await expect(share).toHaveCount(0);
  await page.keyboard.press('Escape');

  // A 3D one, in the middle of its move.
  await camera.click();
  await look.getByTestId('look-open-3d').click();
  await solid.getByRole('radio', { name: 'Seraph', exact: true }).click();
  await expect(solid.getByTestId('avatar-stage')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 }); // prettier-ignore
  await solid.getByRole('tab', { name: 'Moves', exact: true }).click();
  await solid.getByRole('button', { name: 'Hero stand', exact: true }).click();
  await solid.getByTestId('avatar-share').click();
  await share.getByTestId('share-name').fill('Hero me');
  if (network) await share.getByTestId('share-gallery').click();
  await expect(share.locator('img').first()).toBeVisible({ timeout: 60_000 });
  await shot('s2-share-3d');
  await share.getByTestId('share-save').click();
  await expect(share).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(solid).toHaveCount(0);

  // On the profile.
  await expect(page.getByTestId('avatar-showcase').getByText(name)).toBeVisible();
  await page.getByTestId('avatar-showcase').scrollIntoViewIfNeeded();
  await shot('s3-profile');

  await gallery();
  if (network) {
    const card = look.getByTestId('shown-avatar').filter({ hasText: name });
    await card.getByTestId('shown-play').click();
    await expect(card.getByTestId('walking-figure')).toHaveAttribute('data-ready', 'true');
    await card.getByTestId('shown-play').click();
    await expect(card.getByTestId('walking-figure')).toHaveCount(0);
    await card.getByTestId('shown-like').click();
    await expect(card.getByTestId('shown-like')).toHaveText('1');
    await shot('s4-gallery');
    await look.getByTestId('gallery-mine-liked').click();
    await expect(look.getByTestId('shown-avatar')).toHaveCount(1);
  }
  await look.getByTestId('gallery-mine').click();
  await expect(mine).toHaveCount(2);
  await fits(page);
  await shot('s5-mine');

  // A link that anyone can open, with nothing but the avatar and a first name.
  await mine.filter({ hasText: name }).getByTestId('shown-change').click();
  await share.getByTestId('share-tab-send').click();
  await share.getByTestId('share-make-link').click();
  const url = (await share.getByTestId('share-url').textContent())!.trim();
  expect(url).toMatch(/\/avatar\/[\w-]{16}$/);
  await fits(page, 'share-avatar');
  await shot('s6-send');
  const guest = await page.context().browser()!.newContext();
  const visitor = await guest.newPage();
  await visitor.goto(url);
  await expect(visitor.getByTestId('shared-avatar')).toContainText(name);
  await expect(visitor.getByTestId('shared-avatar')).toContainText('by Asha');
  expect(await visitor.content()).not.toMatch(/Demo panel|Asha (Rao|Demo)/);
  if (SHOTS) await visitor.screenshot({ path: `${SHOTS}/${tag}-s7-public.png` });

  // Pictures and the avatar file.
  await share.getByTestId('share-tab-keep').click();
  await shot('s8-keep');
  const got = async (id: string) => {
    const file = page.waitForEvent('download');
    await share.getByTestId(id).click();
    return file;
  };
  expect((await got('keep-picture')).suggestedFilename()).toMatch(/^Rooftop-.*\.png$/);
  if (SHOTS) await (await got('keep-picture')).saveAs(`${SHOTS}/${tag}-s9-card.png`);
  await share.getByTestId('keep-jpeg').click();
  expect((await got('keep-picture')).suggestedFilename()).toMatch(/\.jpg$/);
  const saved = await (await got('keep-file')).path();
  await page.keyboard.press('Escape');
  await expect(share).toHaveCount(0);
  await look.getByTestId('gallery-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"other"}') }); // prettier-ignore
  await expect(page.getByText('That is not a SampConnect avatar file').first()).toBeVisible();
  await look.getByTestId('gallery-file').setInputFiles({ name: 'mine.avatar.json', mimeType: 'application/json', buffer: readFileSync(saved) }); // prettier-ignore
  await expect(flat.getByTestId('character-preview')).toBeVisible();
  await page.keyboard.press('Escape');

  // Closed again: the page is gone.
  await gallery();
  await look.getByTestId('gallery-mine').click();
  await mine.filter({ hasText: name }).getByTestId('shown-remove').click();
  await mine.getByTestId('shown-remove-sure').click();
  await expect(mine).toHaveCount(1);
  await visitor.reload();
  await expect(visitor.getByText('This link is closed')).toBeVisible();
  await guest.close();
}

test('the full app: photo and cover from the studio', async ({ page }, info) => {
  test.skip(!!KEY, 'this server is for panel members');
  await enterFull(page, info.project.name);
  await journey(page, info.project.name === 'phone', `full-${info.project.name}`);
});

for (const panel of ['t2o', 'mfr', 'mho'])
  test(`a ${panel} member: photo and cover from the studio`, async ({ page }, info) => {
    test.skip(!KEY, 'needs an installation for panel members (PANEL_NETWORK_KEY)');
    await enterPanel(page, `demo-look-${panel}-${info.project.name}`, info.project.name);
    await journey(page, info.project.name === 'phone', `${panel}-${info.project.name}`);
  });

test('the full app: a 2D character', async ({ page }, info) => {
  test.skip(!!KEY, 'this server is for panel members');
  await enterFull(page, `c-${info.project.name}`);
  await character(page, `full-${info.project.name}`);
});

for (const panel of ['t2o', 'mfr', 'mho'])
  test(`a ${panel} member: a 2D character`, async ({ page }, info) => {
    test.skip(!KEY, 'needs an installation for panel members (PANEL_NETWORK_KEY)');
    await enterPanel(page, `demo-char-${panel}-${info.project.name}`, info.project.name);
    await character(page, `${panel}-${info.project.name}`);
  });

test('the full app: a 3D avatar', async ({ page }, info) => {
  test.skip(!!KEY, 'this server is for panel members');
  test.slow();
  await enterFull(page, `d-${info.project.name}`);
  await avatar3d(page, `full-${info.project.name}`);
});

for (const panel of ['t2o', 'mfr', 'mho'])
  test(`a ${panel} member: a 3D avatar`, async ({ page }, info) => {
    test.skip(!KEY, 'needs an installation for panel members (PANEL_NETWORK_KEY)');
    test.slow();
    await enterPanel(page, `demo-3d-${panel}-${info.project.name}`, info.project.name);
    await avatar3d(page, `${panel}-${info.project.name}`);
  });

test('the full app: sharing an avatar', async ({ page }, info) => {
  test.skip(!!KEY, 'this server is for panel members');
  test.slow();
  await enterFull(page, `s-${info.project.name}`);
  await sharing(page, `full-${info.project.name}`, false);
  // Into a chat.
  await page.getByTestId('my-shown-avatar').getByTestId('shown-change').click();
  const share = page.getByTestId('share-avatar');
  await share.getByTestId('share-tab-send').click();
  await share.getByTestId('share-make-link').click();
  await share.getByText('general', { exact: true }).click();
  await share.getByTestId('share-send').click();
  await expect(share).toHaveCount(0);
  await expect(page.getByText('Avatar sent').first()).toBeVisible();
  await page.goto('/app?s=messages');
  await page.getByText('general', { exact: true }).first().click();
  await expect(page.getByText(/Look at my avatar “Hero me”: .*\/avatar\//).first()).toBeVisible();
});

for (const panel of ['t2o', 'mfr', 'mho'])
  test(`a ${panel} member: sharing an avatar`, async ({ page }, info) => {
    test.skip(!KEY, 'needs an installation for panel members (PANEL_NETWORK_KEY)');
    test.slow();
    await enterPanel(page, `demo-share-${panel}-${info.project.name}`, info.project.name);
    await sharing(page, `${panel}-${info.project.name}`, true);
    // Somebody else starts their own from one that allows it.
    await page.getByTestId('look-tab-gallery').waitFor();
    await page.getByTestId('my-shown-avatar').getByTestId('shown-change').click();
    await page.getByTestId('share-remix').click();
    await page.getByTestId('share-save').click();
    const other = await (await page.context().browser()!.newContext()).newPage();
    await enterPanel(other, `demo-other-${panel}-${info.project.name}`, `o${info.project.name}`);
    await other.getByRole('button', { name: 'Change your photo', exact: true }).last().click();
    await other.getByTestId('look-tab-gallery').click();
    await other.getByTestId('shown-remix').first().click();
    await expect(other.getByTestId('avatar-stage')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 }); // prettier-ignore
    await expect(other.getByTestId('avatar-save')).toBeEnabled();
  });
