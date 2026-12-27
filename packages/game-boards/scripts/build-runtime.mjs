// Bundles src/runtime.ts (with the game rules it needs from contracts) into one IIFE string for
// the phone WebView and writes it into dist/runtime-source.js, replacing the placeholder export.
import { rolldown } from 'rolldown';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Only the boards' part of contracts is needed; skipping the barrel keeps the bundle small.
const contracts = fileURLToPath(import.meta.resolve('@sampledge/contracts')).replace(
  /index\.js$/,
  'games-boards.js',
);

async function build(input, file, name) {
  const bundle = await rolldown({
    input,
    platform: 'browser',
    logLevel: 'warn',
    resolve: { alias: { '@sampledge/contracts': contracts } },
  });
  const { output } = await bundle.generate({ format: 'iife', minify: true });
  const js = output[0].code;
  const src = await readFile(file, 'utf8');
  const next = src.replace(
    `export const ${name} = '';`,
    () => `export const ${name} = ${JSON.stringify(js)};`,
  );
  if (next === src) throw new Error('runtime placeholder not found in ' + file);
  await writeFile(file, next);
  console.log(`${input}: ${(js.length / 1024).toFixed(0)} KB`);
}
await build('src/runtime.ts', 'dist/runtime-source.js', 'BOARD_RUNTIME_JS');
await build('src/runtime-3d.ts', 'dist/runtime-3d-source.js', 'BOARD_RUNTIME_3D_JS');
