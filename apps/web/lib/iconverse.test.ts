import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ICON_REGISTRY, menuIconFor } from '@sampledge/contracts';
import { describe, expect, it } from 'vitest';
import {
  MODULES,
  NETWORK_MODULES,
  PERSONAL_SETTINGS,
  WORKSPACE_SETTINGS,
} from '../components/workspace/modules';

const web = join(import.meta.dirname, '..');
const lucide = join(web, 'node_modules/lucide-react/dist/esm');

/** Every Lucide symbol the web app draws, by the name in its CSS class. */
function drawnSymbols() {
  const files = new Map<string, string>();
  const barrel = readFileSync(join(lucide, 'lucide-react.mjs'), 'utf8');
  for (const m of barrel.matchAll(/export \{([^}]*)\} from '\.\/icons\/([a-z0-9-]+)\.mjs'/g))
    for (const n of m[1]!.split(',')) files.set(n.trim().split(' as ').pop()!.trim(), m[2]!);
  const names = new Set<string>();
  for (const dir of ['app', 'components', 'lib'])
    for (const f of readdirSync(join(web, dir), { recursive: true, encoding: 'utf8' })) {
      if (!/\.tsx?$/.test(f)) continue;
      const source = readFileSync(join(web, dir, f), 'utf8');
      for (const m of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'lucide-react'/g))
        for (const part of m[1]!.split(',')) {
          const file = files.get(part.trim().split(' as ')[0]!);
          if (!file || part.trim().startsWith('type ')) continue;
          let icon = readFileSync(join(lucide, 'icons', `${file}.mjs`), 'utf8');
          const alias = /from '\.\/([a-z0-9-]+)\.mjs'/.exec(icon);
          if (alias) icon = readFileSync(join(lucide, 'icons', `${alias[1]}.mjs`), 'utf8');
          names.add(/name: "([^"]+)"/.exec(icon)![1]!);
        }
    }
  return names;
}

describe('every icon can be customized (docs/iconverse.md)', () => {
  it('has an entry for every section and settings page', () => {
    const missing = [...MODULES, ...NETWORK_MODULES, ...PERSONAL_SETTINGS, ...WORKSPACE_SETTINGS]
      .map((m) => m.id)
      // In no menu: Client Inbox was taken out of them, and the Console is an app of its own.
      .filter((id) => id !== 'client-inbox' && id !== 'platform' && !menuIconFor(id));
    expect(missing, 'add these to packages/contracts/src/iconverse-registry.ts').toEqual([]);
  });

  it('has an entry for every symbol the app draws', () => {
    const known = new Set(ICON_REGISTRY.map((e) => e.glyph));
    const missing = [...drawnSymbols()].filter((n) => !known.has(n));
    expect(
      missing,
      'add these to packages/contracts/src/iconverse-symbols.ts, then run scripts/generate-icon-library.mjs',
    ).toEqual([]);
  });
});
