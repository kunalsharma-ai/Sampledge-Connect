import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The id of the web build this server runs (docs/desktop-app.md → Staying up to date). Open
 * pages, the installed app and the desktop app poll it and reload when it changes, so a server
 * update shows up without anyone reinstalling or clearing caches.
 */
export const dynamic = 'force-dynamic';

let cached: string | null = null;

function buildId(): string {
  if (cached) return cached;
  const env = process.env.SAMPCONNECT_BUILD_ID?.trim();
  if (env) return (cached = env);
  // `next start` and the standalone server both run with the app folder as cwd.
  for (const p of [
    join(process.cwd(), '.next', 'BUILD_ID'),
    join(process.cwd(), 'apps', 'web', '.next', 'BUILD_ID'),
  ]) {
    try {
      const id = readFileSync(p, 'utf8').trim();
      if (id) return (cached = id);
    } catch {
      /* try the next place */
    }
  }
  return (cached = 'development');
}

export function GET() {
  return Response.json(
    { buildId: buildId() },
    { headers: { 'Cache-Control': 'no-store, max-age=0', 'X-Robots-Tag': 'noindex' } },
  );
}
