#!/usr/bin/env node
/**
 * Bundles the main process and the preloads into dist/ (CommonJS, one file each, so the
 * packaged app ships no node_modules) and copies the local pages. Packaging is separate:
 * `pnpm dist:<os>` runs electron-builder on the result.
 */
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'rolldown';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });

const external = ['electron', /^node:/];
const common = { platform: 'node', external, logLevel: 'warn' };
const out = (input, file) =>
  build({
    ...common,
    input: join(root, input),
    output: { file: join(dist, file), format: 'cjs', sourcemap: false, minify: false },
  });

await out('src/main/main.ts', 'main/main.cjs');
for (const p of ['preload', 'setup', 'picker', 'find'])
  await out(`src/preload/${p}.ts`, `preload/${p}.cjs`);

mkdirSync(join(dist, 'renderer'), { recursive: true });
cpSync(join(root, 'src/renderer'), join(dist, 'renderer'), { recursive: true });
cpSync(join(root, 'resources/app.png'), join(dist, 'renderer/logo.png'));
console.log('desktop: built dist/');
