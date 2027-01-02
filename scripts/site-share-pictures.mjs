/**
 * Takes the pictures that shared links show (apps/web/public/site/share/<page>.jpg, 1200 x 630):
 * the opening of each public page, without the support button. Run it after the look of a page
 * changed, or for a new page (docs/public-site.md → Search engines):
 *
 *   BASE_URL=http://localhost:8080 node scripts/site-share-pictures.mjs [page …]
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../apps/web/', import.meta.url));
const { chromium } = createRequire(`${web}package.json`)('@playwright/test');
const base = process.env.BASE_URL ?? 'http://localhost:8080';
const source = readFileSync(`${web}components/site/pages.ts`, 'utf8');
const slugs = [...source.matchAll(/slug: '([a-z0-9-]+)'/g)].map((m) => m[1]);
const pages = process.argv.length > 2 ? process.argv.slice(2) : ['home', ...slugs, 'pricing'];
mkdirSync(`${web}public/site/share`, { recursive: true });
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const context = await browser.newContext({
  viewport: { width: 1440, height: 756 },
  deviceScaleFactor: 1200 / 1440,
  colorScheme: 'dark',
});
for (const slug of pages) {
  const page = await context.newPage();
  await page.goto(`${base}/${slug === 'home' ? '' : slug}`);
  await page.addStyleTag({
    content: '.sc-help__button, [data-testid="measure-ask"] { display: none !important }',
  });
  // The last scene of the opening film carries the promise.
  if (slug === 'home') await page.getByRole('button', { name: 'Skip the film' }).click();
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${web}public/site/share/${slug}.jpg`, quality: 82, type: 'jpeg' });
  await page.close();
}
await browser.close();
console.log(`${pages.length} pictures`);
