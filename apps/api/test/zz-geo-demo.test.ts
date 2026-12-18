import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { registerTenant, startHarness } from './harness.js';
it('demo server', async () => {
  const h = await startHarness({}, { port: 4000, dbName: 'sc_geo_demo' });
  const t = await registerTenant(h);
  writeFileSync('/tmp/geo/demo.json', JSON.stringify({ slug: t.slug, email: `priya@${t.slug}.test`, password: t.password }));
  console.log('READY', t.slug);
  await new Promise(() => {});
}, 1e9);
