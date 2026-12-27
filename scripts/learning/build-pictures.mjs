/**
 * Pictures for the Learning Hub (docs/learning-hub.md → Pictures):
 *   apps/web/public/learn/pics/<Wikidata number>.webp   small copies, 480 × 320 (people 320 × 320)
 *   apps/web/public/learn/data/pictures.json            maker, licence and file of each, and capitals
 * Only free licences (public domain, CC0, CC BY, CC BY-SA). For every country one sight, one dish
 * and one natural place, plus its capital; then the best known things of each kind. Wikimedia limits how much one address may ask: this goes one request at a time, waits
 * when it is told to, and keeps what it has, so it can be stopped and run again.
 *   LEARN_DEPS=/tmp/lh node scripts/learning/build-pictures.mjs   (after the other scripts)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { ask, deps, kept, sleep } from './wikidata.mjs';

const out = path.join(process.cwd(), 'apps/web/public/learn/data');
const read = (f) => JSON.parse(fs.readFileSync(path.join(out, `${f}.json`), 'utf8'));
const known = new Set(read('countries').map((c) => c.code));
const SHELVES = ['heritage', 'food', 'culture', 'nature', 'people', 'inventions', 'space'];
/** What every country gets one of. */
const EACH = ['heritage', 'food', 'nature'];
const NO_PICTURE = ['holiday', 'music', 'agency'];

const wantPics = new Map();
const pool = new Map(); // what may fill one place, best first
for (const shelf of SHELVES)
  for (const [i, r] of read(shelf).entries()) {
    if (NO_PICTURE.includes(r.kind)) continue;
    const into = (k) => pool.set(k, [...(pool.get(k) ?? []), r.q]);
    if (EACH.includes(shelf)) for (const c of r.cc) into(`${shelf} ${c}`);
    // The best known of the whole world, each with its own place.
    if (i < 40) pool.set(`top ${shelf} ${r.q}`, [r.q]);
  }
for (const [k, l] of pool) pool.set(k, l.slice(0, 3));
const candidates = [...new Set([...pool.values()].flat())].sort();
const images = new Map();
for (let i = 0; i < candidates.length; i += 400)
  for (const r of await ask(
    `p-${candidates[i]}-${Math.min(400, candidates.length - i)}`,
    `SELECT ?d (SAMPLE(?p) AS ?img) WHERE { VALUES ?d { ${candidates
      .slice(i, i + 400)
      .map((x) => `wd:${x}`)
      .join(' ')} } ?d wdt:P18 ?p } GROUP BY ?d`,
  ))
    images.set(r.d, r.img);
const capitals = await ask(
  'capitals',
  `SELECT ?cc ?d ?n (SAMPLE(?p) AS ?img) WHERE { ?c wdt:P297 ?cc ; wdt:P36 ?d . ?d wdt:P18 ?p .
    ?d rdfs:label ?n . FILTER(LANG(?n) = "en") } GROUP BY ?cc ?d ?n`,
);
const cityOf = {};
for (const r of capitals)
  if (known.has(r.cc) && !cityOf[r.cc]) {
    cityOf[r.cc] = r.d;
    images.set(r.d, r.img);
  }
const fileOf = (url) => decodeURIComponent(url.split('/').pop()).replaceAll('_', ' ');
const plain = (h) =>
  (h ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&quot;|&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** One request at a time, a pause after each, and the wait Wikimedia asks for when it says no. */
let queue = Promise.resolve();
const headFile = path.join(kept, 'head.txt');
const fetchText = (url, file, post) => {
  const once = () =>
    new Promise((ok, no) => {
      const args = ['-sfL', '-m', '40', '-A', 'learning-data-builder/1.0', '-D', headFile];
      if (file) args.push('-o', file);
      if (post) args.push('--data', '@-');
      const p = execFile('curl', [...args, url], { maxBuffer: 1e8 }, (e, text) =>
        e ? no(e) : ok(text),
      );
      p.stdin.end(post ?? '');
    });
  const run = queue.then(async () => {
    for (let i = 0; ; i++) {
      try {
        const text = await once();
        await sleep(file ? 500 : 2500);
        return text;
      } catch (e) {
        const head = fs.existsSync(headFile) ? fs.readFileSync(headFile, 'utf8') : '';
        if (i > 20 || / 404/.test(head)) throw e;
        const wait = Number(/retry-after: *(\d+)/i.exec(head)?.[1] ?? 30);
        await sleep((wait + 2 + i * 2) * 1000);
      }
    }
  });
  queue = run.catch(() => undefined);
  return run;
};
const licences = new Map(); // file name: maker, licence and address of the small copy
const licenceFile = path.join(kept, 'licences.json');
if (fs.existsSync(licenceFile))
  for (const [k, v] of JSON.parse(fs.readFileSync(licenceFile, 'utf8'))) licences.set(k, v);
const toAsk = [...new Set([...images.values()].map(fileOf))].filter((x) => !licences.has(x));
for (let i = 0; i < toAsk.length; i += 50) {
  const titles = toAsk.slice(i, i + 50);
  const body = JSON.parse(
    await fetchText(
      'https://commons.wikimedia.org/w/api.php',
      null,
      new URLSearchParams({
        action: 'query',
        format: 'json',
        prop: 'imageinfo',
        iiprop: 'extmetadata|url|size',
        iiurlwidth: '500',
        iiextmetadatafilter: 'LicenseShortName|Artist',
        titles: titles.map((t) => `File:${t}`).join('|'),
      }).toString(),
    ),
  );
  const renamed = new Map((body.query.normalized ?? []).map((n) => [n.to, n.from]));
  for (const p of Object.values(body.query.pages)) {
    const info = p.imageinfo?.[0];
    const t = (renamed.get(p.title) ?? p.title).slice(5);
    licences.set(
      t,
      info
        ? {
            thumb: info.thumburl,
            w: info.width,
            h: info.height,
            by: plain(info.extmetadata?.Artist?.value).slice(0, 80),
            licence: plain(info.extmetadata?.LicenseShortName?.value),
          }
        : null,
    );
  }
  fs.writeFileSync(licenceFile, JSON.stringify([...licences]));
}
const people = new Set(read('people').map((p) => p.q));
const free = (q) => {
  const l = images.has(q) && licences.get(fileOf(images.get(q)));
  return l &&
    l.thumb &&
    l.w >= 500 &&
    l.w / l.h > (people.has(q) ? 0.55 : 0.9) &&
    l.w / l.h < 2.4 &&
    /^(public domain|cc0|cc by(-sa)? \d)/i.test(l.licence) &&
    (l.by || /public|cc0/i.test(l.licence))
    ? l
    : null;
};
for (const list of pool.values()) {
  const q = list.find(free);
  if (q) wantPics.set(q, free(q));
}
for (const q of Object.values(cityOf)) if (free(q)) wantPics.set(q, free(q));
console.log('pictures', wantPics.size, 'of', images.size);

const picDir = path.join(out, '../pics');
fs.mkdirSync(picDir, { recursive: true });
const sharp = createRequire(path.join(deps, 'npm', 'x.js'))('sharp');
const todo = [...wantPics].filter(([q]) => !fs.existsSync(path.join(picDir, `${q}.webp`)));
const missed = [];
let at = 0;
await Promise.all(
  [0, 1].map(async () => {
    while (at < todo.length) {
      const [q, l] = todo[at++];
      const tmp = path.join(kept, `${q}.img`);
      try {
        if (!fs.existsSync(tmp)) await fetchText(l.thumb, tmp);
        await sharp(tmp)
          .resize(people.has(q) ? 320 : 480, 320, {
            fit: 'cover',
            position: people.has(q) ? 'top' : 'attention',
          })
          .webp({ quality: 58 })
          .toFile(path.join(picDir, `${q}.webp`));
      } catch {
        missed.push(q);
        await sleep(1500);
      }
    }
  }),
);
for (const f of fs.readdirSync(picDir))
  if (!wantPics.has(f.replace('.webp', ''))) fs.rmSync(path.join(picDir, f));
const credits = {};
for (const [q, l] of wantPics)
  if (fs.existsSync(path.join(picDir, `${q}.webp`)))
    credits[q] = [l.by || 'Unknown', l.licence, fileOf(images.get(q))];
fs.writeFileSync(path.join(out, 'pictures.json'), JSON.stringify({ credits, capitals: cityOf }));
console.log('kept', Object.keys(credits).length, 'missed', missed.length);
