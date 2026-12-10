// Read and write the TypeScript catalogs in src/catalogs (one per language).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CATALOGS = join(ROOT, 'src', 'catalogs');

export function readCatalog(code) {
  const file = join(CATALOGS, `${code}.ts`);
  if (!existsSync(file)) return {};
  const src = readFileSync(file, 'utf8');
  const start = src.indexOf('= {');
  const end = src.lastIndexOf('};');
  // The catalogs are plain object literals of strings written by this script.
  return Function(`return ${src.slice(start + 2, end + 1)}`)();
}

export function writeCatalog(code, name, entries) {
  const sorted = Object.keys(entries)
    .sort((a, b) => a.localeCompare(b, 'en'))
    .map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(entries[k])},`);
  const out = [
    `// ${name}. Keys are the English text used in t('…'); see packages/i18n/README.md.`,
    `import type { Catalog } from '../translate.js';`,
    ``,
    `const catalog: Catalog = {`,
    ...sorted,
    `};`,
    ``,
    `export default catalog;`,
    ``,
  ].join('\n');
  writeFileSync(join(CATALOGS, `${code}.ts`), out);
}
