/**
 * Draws the pictures the studio ships with (docs/avatar-3d-assets.md):
 *   node run.cjs places <folder with the .exr photos>
 *   node run.cjs thumbs [part of an id]
 * Needs `esbuild` and `playwright` where Node finds them; not part of any build.
 */
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../../..');
const out = path.join(root, 'apps/web/public/avatar3d');
const [, , what, arg = '', part = '0/1'] = process.argv;
const entry =
  what === 'places'
    ? `import { PLACES, place } from './places'; window.ids = Object.keys(PLACES); window.make = place;`
    : `import { ITEMS, PLACES, placeThumb, thumb } from './thumbs'; window.ids = [...ITEMS.map((i) => i.id), ...PLACES]; window.make = (id) => (id.startsWith('place-') ? placeThumb(id) : thumb(ITEMS.find((i) => i.id === id)));`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avatar3d-'));
require('esbuild').buildSync({
  stdin: { contents: entry, resolveDir: __dirname, loader: 'ts' },
  bundle: true,
  outfile: path.join(tmp, 'page.js'),
  logLevel: 'error',
  alias: { '@sampledge/contracts': path.join(root, 'packages/contracts/src/index.ts') },
  nodePaths: [path.join(root, 'apps/web/node_modules'), path.join(root, 'packages/contracts/node_modules')], // prettier-ignore
});
const serve = (base, u) => {
  const f = path.join(base, path.normalize(u));
  return f.startsWith(base) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null;
};
const server = http.createServer((q, s) => {
  const u = q.url.split('?')[0];
  if (u === '/') return s.setHeader('content-type', 'text/html').end('<script src="/page.js"></script>'); // prettier-ignore
  const f = serve(tmp, u) ?? serve(path.dirname(out), u) ?? (u.startsWith('/source/') ? serve(path.resolve(arg), u.slice(8)) : null); // prettier-ignore
  if (!f) return s.writeHead(404).end();
  if (f.endsWith('.js')) s.setHeader('content-type', 'text/javascript');
  s.end(fs.readFileSync(f));
});
server.listen(0, async () => {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error(e.message));
    await page.goto(`http://localhost:${server.address().port}/`);
    const [k, n] = part.split('/').map(Number);
    let ids = await page.evaluate(() => window.ids);
    if (what !== 'places') ids = ids.filter((id) => id.includes(arg));
    const dir = path.join(out, what);
    fs.mkdirSync(dir, { recursive: true });
    for (const [i, id] of ids.entries()) {
      if (i % n !== k) continue;
      const url = await page.evaluate((x) => window.make(x), id);
      fs.writeFileSync(path.join(dir, `${id}.webp`), Buffer.from(url.split(',')[1], 'base64'));
    }
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmp, { recursive: true });
  }
});
