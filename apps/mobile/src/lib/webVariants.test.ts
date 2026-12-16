import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A `.web.ts` file replaces its native twin in the web build. A missing export there is
// undefined at runtime, which once left the whole web app on a blank screen.
const root = join(__dirname, '..');
const exportsOf = (file: string) =>
  [
    ...readFileSync(file, 'utf8').matchAll(
      /^export (?:async )?(?:function|const|class|let) (\w+)/gm,
    ),
  ]
    .map((m) => m[1]!)
    .sort();

function webVariants(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? webVariants(join(dir, e.name))
      : /\.web\.tsx?$/.test(e.name)
        ? [join(dir, e.name)]
        : [],
  );
}

describe('web variants', () => {
  for (const web of webVariants(root)) {
    const native = web.replace(/\.web\.(tsx?)$/, '.$1');
    it(`${web.slice(root.length + 1)} exports everything its native twin does`, () => {
      let nativeExports: string[];
      try {
        nativeExports = exportsOf(native);
      } catch {
        return; // web-only file
      }
      const missing = nativeExports.filter((n) => !exportsOf(web).includes(n));
      expect(missing).toEqual([]);
    });
  }
});
