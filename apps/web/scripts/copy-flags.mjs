// Copies the country flag SVGs (country-flag-icons, 3:2) into public/flags so the country and
// phone pickers load them from this server, one small cached file per flag, only when shown.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const pkg = dirname(
  require.resolve('country-flag-icons/package.json', { paths: [join(here, '..')] }),
);
const src = join(pkg, '3x2');
const out = join(here, '..', 'public', 'flags');
mkdirSync(out, { recursive: true });
let n = 0;
for (const f of readdirSync(src))
  if (/^[A-Z]{2}\.svg$/.test(f)) {
    cpSync(join(src, f), join(out, f));
    n++;
  }
console.log(`${n} country flags copied to ${out}`);
