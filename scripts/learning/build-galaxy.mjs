/**
 * Pictures for Galaxy Explorer (docs/galaxy-explorer.md → Pictures).
 *
 * Reads the pictures named in packages/contracts/src/learning-galaxy.ts, as downloaded by hand or by
 * script from their pages on nasa.gov and Wikimedia Commons into $LEARN_DEPS/galaxy/<id>.img, and makes
 * apps/web/public/learn/galaxy/<id>.webp and sheet.webp, the round signs. No account and no key.
 *
 *   cd /tmp/lh/npm && npm i sharp && cd - && LEARN_DEPS=/tmp/lh node scripts/learning/build-galaxy.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const deps = process.env.LEARN_DEPS ?? '/tmp/lh';
const sharp = createRequire(path.join(deps, 'npm', 'x.js'))('sharp');
const out = new URL('../../apps/web/public/learn/galaxy/', import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });

/** Left, top, width and height that are kept, in parts of the picture; `black` = what counts as dark sky; `calm` takes out
 *  small stars in front, which would be pulled long. */
const CUT = {
  andromeda: { at: [0.16, 0.08, 0.68, 0.84], calm: 9 },
  sombrero: { at: [0, 0.1, 0.93, 0.78] },
  m49: { black: 34 },
  orion: { at: [0.08, 0.22, 0.86, 0.68] },
  pillars: { at: [0, 0.1, 1, 0.7] },
  'cats-eye': { at: [0.2, 0.04, 0.6, 0.94], black: 14 },
};
const src = fs.readFileSync(
  new URL('../../packages/contracts/src/learning-galaxy.ts', import.meta.url),
  'utf8',
);
// The order of the things is the order of the signs on the sheet.
const list = src.slice(src.indexOf('GALAXY_THINGS')).split(/\n {2}\{ id: '/).slice(1); // prettier-ignore
const ids = list.filter((t) => /\n? +photo: /.test(t)).map((t) => t.slice(0, t.indexOf("'")));
const cells = [];
for (const [i, id] of ids.entries()) {
  const file = path.join(deps, 'galaxy', `${id}.img`);
  if (!fs.existsSync(file)) {
    console.log('missing', id);
    continue;
  }
  const c = CUT[id] ?? {};
  const img = sharp(file).removeAlpha();
  const { width: w, height: h } = await img.metadata();
  const [l, t, ww, hh] = c.at ?? [0, 0, 1, 1];
  const cut = await img
    .extract({
      left: Math.round(l * w),
      top: Math.round(t * h),
      width: Math.round(ww * w),
      height: Math.round(hh * h),
    }) // prettier-ignore
    .resize(1080, 1080, { fit: 'inside' })
    .median(c.calm ?? 1)
    .linear(255 / (255 - (c.black ?? 0)), (-255 * (c.black ?? 0)) / (255 - (c.black ?? 0)))
    .png()
    .toBuffer();
  await sharp(cut)
    .webp({ quality: 78 })
    .toFile(path.join(out, `${id}.webp`));
  cells.push({
    input: await sharp(cut).resize(96, 96, { fit: 'cover' }).png().toBuffer(),
    left: (i % 5) * 96,
    top: Math.floor(i / 5) * 96,
  });
}
await sharp({ create: { width: 480, height: 384, channels: 3, background: '#0a0d24' } })
  .composite(cells)
  .webp({ quality: 80 })
  .toFile(path.join(out, 'sheet.webp'));
console.log(ids.length, 'pictures', cells.length, 'made');
