/**
 * Real photos of places for news without a photo of its own (docs/learning-hub.md → News → Pictures):
 *   apps/web/public/learn/data/news-photos.json   per country: [Wikidata number, name, maker, licence, file]
 * Only sights and nature of one country from the pictures that are here already, all under a free
 * licence. No people, no dishes, no places of worship. No network.
 *   node scripts/learning/build-news-photos.mjs   (after build-pictures.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(process.cwd(), 'apps/web/public/learn');
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, 'data', `${f}.json`), 'utf8'));
const { credits, capitals } = read('pictures');
const KINDS = new Set(['landmark', 'heritage', 'park', 'lake', 'river', 'mountain', 'desert', 'forest', 'volcano']); // prettier-ignore
const WORSHIP = /temple|church|cathedral|mosque|basilica|monaster|abbey|shrine|synagogue|pagoda|stupa|tomb|necropolis|cemeter|church|holy|camp\b|memorial|burial|prison|slave/i; // prettier-ignore
const names = new Map(read('countries').map((c) => [c.code, c.capitals?.[0]?.name]));
const out = {};
const add = (cc, q, name) => {
  const c = credits[q];
  if (!c || !fs.existsSync(path.join(dir, 'pics', `${q}.webp`))) return;
  const list = (out[cc] ??= []);
  if (!list.some((x) => x[0] === q)) list.push([q, name, ...c]);
};
for (const [cc, q] of Object.entries(capitals)) {
  if (names.get(cc)) add(cc, q, names.get(cc));
}
for (const f of ['heritage', 'nature'])
  for (const r of read(f))
    if (KINDS.has(r.kind) && r.cc.length === 1 && !WORSHIP.test(`${r.name} ${r.text}`))
      add(r.cc[0], r.q, r.name);
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(path.join(dir, 'data', 'news-photos.json'), JSON.stringify(sorted));
const n = Object.values(sorted).reduce((k, l) => k + l.length, 0);
console.log(`${n} photos of ${Object.keys(sorted).length} countries`);
