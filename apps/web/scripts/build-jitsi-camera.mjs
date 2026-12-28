// Builds the camera effects for the Jitsi page (lib/jitsi-camera-engine.ts) into the folder given:
//   node scripts/build-jitsi-camera.mjs out
// deploy/jitsi/web.Dockerfile runs it and puts the result, with /vision beside it, in the image.
import { resolve } from 'node:path';
import { rolldown } from 'rolldown';

const web = resolve(import.meta.dirname, '..');
const bundle = await rolldown({
  input: { engine: resolve(web, 'lib/jitsi-camera-engine.ts') },
  platform: 'browser',
  // Only the filter lists are needed of the shared package, not every schema in it.
  treeshake: { moduleSideEffects: (id) => !id.includes('/packages/contracts/') },
  transform: { define: { 'process.env.NODE_ENV': '"production"' } },
  resolve: { modules: ['node_modules', resolve(web, 'node_modules')] },
});
await bundle.write({ dir: resolve(process.argv[2] ?? 'out'), format: 'esm', minify: true });
