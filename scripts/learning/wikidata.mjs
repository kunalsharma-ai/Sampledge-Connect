/**
 * Questions to Wikidata (CC0) for the Learning Hub's scripts. Every answer is kept in
 * LEARN_DEPS/wd, so running a script again asks nothing twice; delete that folder to refresh.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

export const deps = process.env.LEARN_DEPS ?? '/tmp/lh';
export const kept = path.join(deps, 'wd');
fs.mkdirSync(kept, { recursive: true });

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** One question to Wikidata, asked once and then kept. curl, because it follows the proxy. */
export async function ask(name, query) {
  const file = path.join(kept, `${name}.json`);
  for (let i = 0; !fs.existsSync(file); i++) {
    try {
      const body = await new Promise((ok, no) => {
        const p = execFile(
          'curl',
          ['-sf', '-m', '75', '-H', 'Accept: application/sparql-results+json']
            .concat(['-A', 'learning-data-builder/1.0', '--data-urlencode', 'query@-'])
            .concat('https://query.wikidata.org/sparql'),
          { maxBuffer: 1e9 },
          (e, text) => (e ? no(e) : ok(text)),
        );
        p.stdin.end(query);
      });
      JSON.parse(body);
      fs.writeFileSync(file, body);
    } catch (e) {
      if (i > 2) throw new Error(`No answer to ${name}`, { cause: e });
      await sleep(3000 * (i + 1));
    }
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')).results.bindings.map((b) =>
    Object.fromEntries(
      Object.entries(b).map(([k, v]) => [
        k,
        v.value.replace('http://www.wikidata.org/entity/', ''),
      ]),
    ),
  );
}
