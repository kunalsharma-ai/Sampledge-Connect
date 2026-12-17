// Bundles src/runtime.ts (with contracts + zod) into one IIFE string for the phone WebView and
// writes it into dist/runtime-source.js, replacing the placeholder export.
import { rolldown } from 'rolldown';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Only the studio part of contracts is needed; skipping the barrel keeps the bundle small.
const contracts = fileURLToPath(import.meta.resolve('@sampledge/contracts')).replace(
  /index\.js$/,
  'text-studio.js',
);

const bundle = await rolldown({
  input: 'src/runtime.ts',
  platform: 'browser',
  logLevel: 'warn',
  resolve: { alias: { '@sampledge/contracts': contracts } },
});
const { output } = await bundle.generate({ format: 'iife', minify: true });
const js = output[0].code;
const file = 'dist/runtime-source.js';
const src = await readFile(file, 'utf8');
const next = src.replace(
  /export const STUDIO_RUNTIME_JS = '';/,
  () => `export const STUDIO_RUNTIME_JS = ${JSON.stringify(js)};`,
);
if (next === src) throw new Error('runtime placeholder not found in ' + file);
await writeFile(file, next);
console.log(`studio runtime: ${(js.length / 1024).toFixed(0)} KB`);
