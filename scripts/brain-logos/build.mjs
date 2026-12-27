// Copies the Logo Challenge drawings out of the simple-icons package (CC0) and measures them.
//   npm pack simple-icons && tar xzf simple-icons-*.tgz
//   (cd packages/contracts && pnpm build)
//   node scripts/brain-logos/build.mjs <path to the unpacked package>
// Writes apps/web/public/logos/<slug>.svg and packages/contracts/src/brain-logo-art.ts.
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkg = process.argv[2];
if (!pkg) throw new Error('Give the path to the unpacked simple-icons package');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { LOGO_BRANDS } = await import(join(root, 'packages/contracts/dist/brain-logo-data.js'));
const all = JSON.parse(readFileSync(join(pkg, 'data/simple-icons.json'), 'utf8'));
const { version } = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
const icons = await import(join(pkg, 'index.mjs'));
const bySlug = new Map(Object.values(icons).map((i) => [i.slug, i]));
const licence = new Map((Array.isArray(all) ? all : all.icons).map((i) => [i.title, i.license]));

const out = join(root, 'apps/web/public/logos');
for (const f of readdirSync(out)) if (f.endsWith('.svg')) rmSync(join(out, f));
const SIDE = 6;
const browser = await chromium.launch();
const page = await browser.newPage();
const lines = [];
for (const b of LOGO_BRANDS) {
  const icon = bySlug.get(b.slug);
  if (!icon) throw new Error(`No drawing for ${b.slug}`);
  const own = licence.get(icon.title);
  if (own) throw new Error(`${b.slug} has a licence of its own (${own.type}): leave it out`);
  // Ink: how much of each tile of a 6 by 6 grid the drawing fills, 0 to 9.
  const ink = await page.evaluate(
    ([d, side]) => {
      const c = document.createElement('canvas');
      c.width = c.height = side * 16;
      const x = c.getContext('2d');
      x.scale(c.width / 24, c.width / 24);
      x.fill(new Path2D(d));
      const px = x.getImageData(0, 0, c.width, c.width).data;
      let s = '';
      for (let r = 0; r < side; r++)
        for (let q = 0; q < side; q++) {
          let n = 0;
          for (let i = 0; i < 256; i++)
            if (px[((r * 16 + (i >> 4)) * c.width + q * 16 + (i & 15)) * 4 + 3] > 127) n++;
          s += Math.min(9, Math.ceil((n / 256) * 9));
        }
      return s;
    },
    [icon.path, SIDE],
  );
  writeFileSync(
    join(out, `${b.slug}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#${icon.hex}" d="${icon.path}"/></svg>\n`,
  );
  lines.push(`  ${/^[a-z]\w*$/.test(b.slug) ? b.slug : `'${b.slug}'`}: '${icon.hex}${ink}',`);
}
await browser.close();
writeFileSync(
  join(root, 'packages/contracts/src/brain-logo-art.ts'),
  `// Made by scripts/brain-logos/build.mjs from simple-icons ${version}. Do not edit.
/** Tiles across and down in the ink map. */
export const LOGO_SIDE = ${SIDE};
/** Six digits of colour, then how full each tile is (0 to 9), row by row. */
export const LOGO_ART: Readonly<Record<string, string>> = {
${lines.join('\n')}
};
`,
);
console.log(`${lines.length} logos`);
