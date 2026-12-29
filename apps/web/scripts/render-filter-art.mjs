// Draws the pictures of the face filters from their 3D models (lib/filters):
//   public/filters/<id>.webp                  the buttons in the web panel
//   apps/mobile/assets/filters/buttons/...    the same buttons in the phone app
//   apps/mobile/assets/filters/<id>.webp      what the phone's camera puts on the face
// Run it after changing a filter: CHROMIUM=/path/to/chromium node scripts/render-filter-art.mjs [id...]
import { chromium } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rolldown } from 'rolldown';

const web = join(import.meta.dirname, '..');
const phone = join(web, '../mobile');
const only = process.argv.slice(2);

const work = mkdtempSync(join(tmpdir(), 'filter-art-'));
const entry = join(work, 'entry.ts');
writeFileSync(
  entry,
  `import { FilterArt } from ${JSON.stringify(join(web, 'lib/filters/art.ts'))};
   import { FACE_FILTERS, FACE_MORPHS, FILTER_ART } from '@sampledge/contracts';
   Object.assign(window, { FilterArt, FACE_FILTERS, FACE_MORPHS, FILTER_ART });`,
);
const bundle = await rolldown({
  input: entry,
  platform: 'browser',
  logLevel: 'warn',
  resolve: { modules: ['node_modules', join(web, 'node_modules')] },
});
const { output } = await bundle.generate({ format: 'iife', codeSplitting: false });
rmSync(work, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage();
await page.goto('about:blank');
await page.addScriptTag({ content: output[0].code });
await page.evaluate(() => {
  window.art = new window.FilterArt(document.createElement('canvas'));
});
const filters = (await page.evaluate(() => window.FACE_FILTERS)).filter(
  (f) => !only.length || only.includes(f.id),
);
const save = (dir, id, url) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${id}.webp`), Buffer.from(url.split(',')[1], 'base64'));
};
for (const { id, slot } of filters) {
  const made = await page.evaluate(
    ({ id, slot }) => {
      const { art, FACE_MORPHS, FILTER_ART } = window;
      const moving = slot === 'scene';
      return {
        button: art.button(id, slot, 176, FACE_MORPHS[id] ?? []).toDataURL('image/webp', 0.86),
        worn:
          slot === 'morph'
            ? null
            : art
                .picture(id, slot, moving ? 2000 : 1024, moving ? FILTER_ART.cells : 1)
                .toDataURL('image/webp', moving ? 0.7 : 0.86),
      };
    },
    { id, slot },
  );
  save(join(web, 'public/filters'), id, made.button);
  save(join(phone, 'assets/filters/buttons'), id, made.button);
  if (made.worn) save(join(phone, 'assets/filters'), id, made.worn);
}
await browser.close();

if (!only.length) {
  const map = (dir, list) =>
    list.map((f) => `  '${f.id}': require('../../assets/filters/${dir}${f.id}.webp'),`).join('\n');
  writeFileSync(
    join(phone, 'src/filters/filterImages.ts'),
    `import type { FaceFilterId } from '@sampledge/contracts';

/* Made by apps/web/scripts/render-filter-art.mjs. */

/** The filter's button, worn by a mannequin. */
export const FILTER_BUTTONS: Record<FaceFilterId, number> = {
${map('buttons/', filters)}
};

/** What the camera puts on the face (FILTER_ART in contracts). Face shapes have no picture. */
export const FILTER_PICTURES: Partial<Record<FaceFilterId, number>> = {
${map(
  '',
  filters.filter((f) => f.slot !== 'morph'),
)}
};
`,
  );
}
console.log(`${filters.length} filters drawn`);
