#!/usr/bin/env node
/**
 * Rasterises the SampConnect app icon variations (packages/design-tokens appIconSvg) into the PNGs
 * the apps ship:
 *   apps/mobile/assets/app-icons/<id>.png              1024 full-bleed (iOS alternate icon)
 *   apps/mobile/assets/app-icons/<id>-foreground.png   1024 Android adaptive foreground (safe zone)
 *   apps/web/public/app-icons/<id>-{180,192,512}.png   web apple-touch-icon / PWA icons
 *   apps/web/public/app-icons/<id>-maskable-512.png    PWA maskable icon
 * Run after `pnpm build` in packages/design-tokens:
 *   node scripts/generate-app-icons.mjs
 * Needs Playwright (Chromium) on the machine: set PLAYWRIGHT_MODULE if it isn't resolvable.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const tokens = await import(path.join(root, 'packages/design-tokens/dist/index.js'));
const contracts = await import(path.join(root, 'packages/contracts/dist/index.js'));

const mobileDir = path.join(root, 'apps/mobile/assets/app-icons');
const webDir = path.join(root, 'apps/web/public/app-icons');
mkdirSync(mobileDir, { recursive: true });
mkdirSync(webDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

async function render(svg, size, file) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  await page.locator('svg').first().screenshot({ path: file, omitBackground: true });
}

for (const icon of contracts.APP_ICONS) {
  const id = icon.id;
  const square = tokens.appIconSvg(id, { rounded: false });
  await render(square, 1024, path.join(mobileDir, `${id}.png`));
  await render(
    tokens.appIconSvg(id, { rounded: false, safe: true, transparent: true }),
    1024,
    path.join(mobileDir, `${id}-foreground.png`),
  );
  const rounded = tokens.appIconSvg(id, { rounded: true });
  await render(square, 180, path.join(webDir, `${id}-180.png`));
  await render(rounded, 192, path.join(webDir, `${id}-192.png`));
  await render(rounded, 512, path.join(webDir, `${id}-512.png`));
  await render(
    tokens.appIconSvg(id, { rounded: false, safe: true }),
    512,
    path.join(webDir, `${id}-maskable-512.png`),
  );
  console.log('icon', id);
}
await browser.close();

// Shrink the files when sharp is available (set SHARP_MODULE to its path if needed): phone icons
// keep full colour (gradients band otherwise), web icons use a dithered 256-colour palette.
let sharp = null;
try {
  sharp = require(process.env.SHARP_MODULE ?? 'sharp');
} catch {
  console.log('sharp not found: PNGs left uncompressed');
}
if (sharp) {
  const { readdirSync, writeFileSync } = await import('node:fs');
  for (const [dir, opts] of [
    [mobileDir, { compressionLevel: 9, adaptiveFiltering: true }],
    [webDir, { palette: true, quality: 100, colours: 256, dither: 1, compressionLevel: 9 }],
  ]) {
    for (const f of readdirSync(dir)) {
      const file = path.join(dir, f);
      writeFileSync(file, await sharp(file).png(opts).toBuffer());
    }
  }
}
