/**
 * One small file per country with everything the library has for it, so a country page never loads
 * the whole world: apps/web/public/learn/data/places/<code>.json
 *   { symbols, shelves: { heritage: [...], food: [...], … } }
 * and counts for the console's coverage table: data/library.json { <code>: { heritage: 12, … } }.
 * Run after build-culture.mjs and build-knowledge.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';

const out = path.join(process.cwd(), 'apps/web/public/learn/data');
const read = (f) => JSON.parse(fs.readFileSync(path.join(out, `${f}.json`), 'utf8'));
const SHELVES = [
  'heritage', 'food', 'culture', 'history', 'people', 'nature', 'inventions', 'space',
]; // prettier-ignore
const symbols = read('symbols');
const files = Object.fromEntries(read('countries').map((c) => [c.code, { symbols: symbols[c.code], shelves: {} }])); // prettier-ignore
for (const shelf of SHELVES)
  for (const r of read(shelf)) for (const c of r.cc) (files[c].shelves[shelf] ??= []).push(r);
fs.rmSync(path.join(out, 'places'), { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'places'));
const counts = {};
let size = 0;
for (const [code, file] of Object.entries(files)) {
  const text = JSON.stringify(file);
  size += text.length;
  fs.writeFileSync(path.join(out, 'places', `${code}.json`), text);
  counts[code] = Object.fromEntries(Object.entries(file.shelves).map(([k, v]) => [k, v.length]));
}
fs.writeFileSync(path.join(out, 'library.json'), JSON.stringify(counts));
console.log(Object.keys(files).length, 'files', Math.round(size / 1024), 'KB');
