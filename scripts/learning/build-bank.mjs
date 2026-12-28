/**
 * What the Learning Hub's quizzes are made of (docs/learning-hub.md → Quizzes), from the files the
 * other scripts built: apps/web/public/learn/data/bank.json for practice without an account, and
 * the same as apps/api/src/learning/bank.ts for the rounds the server marks.
 */
import fs from 'node:fs';
import path from 'node:path';
import { learnFacts, learnThe, readWorld, whatIsAt } from '../../packages/contracts/dist/index.js';
import { SUBJECTS } from './subjects/index.mjs';

const root = process.cwd();
const data = path.join(root, 'apps/web/public/learn/data');
const read = (f) => JSON.parse(fs.readFileSync(path.join(data, `${f}.json`), 'utf8'));
const countries = read('countries').filter((c) => c.status !== 'none' && c.code !== 'AQ');
const nameOf = new Map(countries.map((c) => [c.code, c.name]));
/** A name that gives the answer away, or that isn't one place's, makes no question. */
const fair = (r) =>
  r.cc.length === 1 &&
  nameOf.has(r.cc[0]) &&
  !`${r.name} `.toLowerCase().includes(nameOf.get(r.cc[0]).toLowerCase().slice(0, 5)) &&
  r.name.length < 60;
const world = readWorld(JSON.parse(fs.readFileSync(path.join(data, '../geo/world.json'), 'utf8')));
/** On our neutral map it lies in that country: nothing in a disputed area becomes a question. */
const settled = (r) => r.at && whatIsAt(world, ...r.at).code === r.cc[0];
/** The description itself says where it is from ("Japanese noodle soup"). */
const plainOrigin = (r) => r.text.toLowerCase().includes(nameOf.get(r.cc[0]).toLowerCase().slice(0, 4)); // prettier-ignore
const languages = new Map();
for (const c of countries)
  for (const l of c.langs.official)
    languages.set(l.name, [...(languages.get(l.name) ?? []), c.code]);
const bank = {
  countries: countries.map((c) => [
    c.code,
    learnThe(c.name),
    c.capitals.length === 1 ? c.capitals[0].name : '',
    c.cur.length === 1 ? c.cur[0].code : '',
    c.cur.length === 1 ? c.cur[0].name : '',
    c.continents[0] ?? '',
    Math.round((c.pop?.v ?? 0) / 1000),
    c.map && (c.area ?? 0) > 2000 ? 1 : 0,
  ]),
  languages: [...languages].map(([l, w]) => [l, w]),
  heritage: read('heritage').filter((r) => fair(r) && settled(r)).slice(0, 500).map((r) => [r.q, r.name, r.cc[0]]), // prettier-ignore
  food: read('food').filter((r) => r.kind === 'food' && fair(r) && plainOrigin(r)).slice(0, 260).map((r) => [r.q, r.name, r.cc[0]]), // prettier-ignore
  inventions: read('inventions').filter((r) => r.from >= 1400 && r.name.length < 50 && !/shit|syndrome|torture/i.test(r.name)).slice(0, 160).map((r) => [r.q, r.name, r.from, r.by.length === 1 ? r.by[0] : '']), // prettier-ignore
  elements: read('science').map((r) => [r.no, r.sym, r.name]),
  subjects: Object.fromEntries(SUBJECTS.map((s) => [s.id, s.quiz])),
};
const text = JSON.stringify(bank);
fs.writeFileSync(path.join(data, 'bank.json'), text);
fs.mkdirSync(path.join(root, 'apps/api/src/learning'), { recursive: true });
fs.writeFileSync(
  path.join(root, 'apps/api/src/learning/bank.ts'),
  `// Made by scripts/learning/build-bank.mjs. Do not edit.\n/* eslint-disable */\n// prettier-ignore\nexport const BANK_JSON = ${JSON.stringify(text)};\n`,
);
console.log(Object.entries(bank).map(([k, v]) => `${k} ${v.length ?? Object.keys(v).length}`).join(', '), Math.round(text.length / 1024), 'KB'); // prettier-ignore

// ─── small files made of the large ones ─────────────────────────────────────
const shelf = (k) => read(k);
const SHELVES = ['heritage', 'food', 'culture', 'history', 'people', 'nature', 'inventions', 'space', 'science']; // prettier-ignore
const all = Object.fromEntries(SHELVES.map((k) => [k, shelf(k)]));
const save = (name, v) => {
  const t = JSON.stringify(v);
  fs.writeFileSync(path.join(data, `${name}.json`), t);
  console.log(name, Math.round(t.length / 1024), 'KB');
};
// Amazing Facts, worked out from the records.
save('facts', learnFacts({ countries, ...all }));
// Search: number, name, shelf, kind, first country.
save('search', [
  ...SHELVES.flatMap((k) => all[k].map((t) => [t.q, t.name, k, t.kind, t.cc[0] ?? ''])),
  ...read('topics').map((t) => [t.id, t.name, 'topic', t.field, '']),
]);
// The best known of each shelf, no country more than twice, for the first page.
save(
  'highlights',
  Object.fromEntries(
    ['heritage', 'food', 'culture', 'nature', 'people'].map((k) => {
      const n = new Map();
      const list = all[k].filter((t) => {
        if (t.cc.length !== 1 || t.kind === 'holiday' || !t.text) return false;
        n.set(t.cc[0], (n.get(t.cc[0]) ?? 0) + 1);
        return n.get(t.cc[0]) <= 2;
      });
      return [k, list.slice(0, 48)];
    }),
  ),
);
