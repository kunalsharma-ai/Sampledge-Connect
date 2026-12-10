#!/usr/bin/env node
// Finds every string the apps translate and writes src/keys.json (the English source list).
//   pnpm --filter @sampledge/i18n extract          update keys.json, report missing translations
//   pnpm --filter @sampledge/i18n extract --check  report only (exit 1 if keys.json is stale)
// Found: t('…'), t("…"), t(`…` without ${}), msg('…'), <T>…</T>, plus dynamic-keys.json for
// labels that live in tables and are translated where they render (t(m.label)).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT, readCatalog } from './catalog-io.mjs';

const REPO = join(ROOT, '..', '..');
const DIRS = [
  'apps/web/app',
  'apps/web/components',
  'apps/web/lib',
  'apps/mobile/src',
  'packages/i18n/src',
  'packages/ui/src',
];
const SKIP = new Set(['node_modules', 'dist', '.next', 'catalogs']);

function* files(dir) {
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const e of entries) {
    if (SKIP.has(e)) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(tsx?|mjs)$/.test(e) && !/\.test\.tsx?$/.test(e)) yield p;
  }
}

const unescape = (s, q) =>
  s
    .replace(/\\n/g, '\n')
    .replace(new RegExp(`\\\\${q}`, 'g'), q)
    .replace(/\\\\/g, '\\');

const CALL =
  /(?<![\w.$])(?:t|msg)\(\s*(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\$])*)`)\s*[,)]/g;
const TAG = /<T(?:\s[^>]*)?>([^<{]+)<\/T>/g;

const found = new Map();
for (const d of DIRS)
  for (const f of files(join(REPO, d))) {
    // Comments hold examples, not UI text.
    const src = readFileSync(f, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    if (!/\b(?:t|msg)\(|<T[\s>]/.test(src)) continue;
    for (const m of src.matchAll(CALL)) {
      const key =
        m[1] != null
          ? unescape(m[1], "'")
          : m[2] != null
            ? unescape(m[2], '"')
            : unescape(m[3], '`');
      if (!found.has(key)) found.set(key, relative(REPO, f));
    }
    for (const m of src.matchAll(TAG)) {
      const key = m[1].trim();
      if (key && !found.has(key)) found.set(key, relative(REPO, f));
    }
  }
for (const k of JSON.parse(readFileSync(join(ROOT, 'dynamic-keys.json'), 'utf8')))
  if (!found.has(k)) found.set(k, 'dynamic-keys.json');

const keys = [...found.keys()].sort((a, b) => a.localeCompare(b, 'en'));
const keysFile = join(ROOT, 'src', 'keys.json');
const before = readFileSync(keysFile, 'utf8');
const after = JSON.stringify(keys, null, 2) + '\n';
const check = process.argv.includes('--check');

const { LANGUAGES } = await import('@sampledge/contracts');
let gaps = 0;
for (const l of LANGUAGES) {
  if (l.code === 'en') continue;
  const c = readCatalog(l.code);
  const missing = keys.filter((k) => !c[k]);
  gaps += missing.length;
  const pct = keys.length ? Math.round(((keys.length - missing.length) / keys.length) * 100) : 100;
  console.log(`${l.code.padEnd(6)} ${String(pct).padStart(3)}%  ${missing.length} missing`);
}
console.log(`${keys.length} strings; ${gaps} translations missing in total.`);

if (check) {
  if (before !== after) {
    console.error('src/keys.json is out of date: run pnpm --filter @sampledge/i18n extract');
    process.exit(1);
  }
} else writeFileSync(keysFile, after);
