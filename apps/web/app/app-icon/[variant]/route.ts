import { DEFAULT_APP_ICON } from '@sampledge/contracts';
import { appIconSvg } from '@sampledge/design-tokens';
import { PER_PERSON_HEADERS, appIconFromRequest } from '@/lib/app-icon';

/**
 * Your app icon at a fixed address: `/app-icon/svg` (tab icon) and `/app-icon/180`, `/192`,
 * `/512` (PNG: Apple touch icon, desktop shortcuts). See lib/app-icon.ts.
 */
export const dynamic = 'force-dynamic';

const PNG_SIZES = new Set(['180', '192', '512']);

export async function GET(req: Request, ctx: { params: Promise<{ variant: string }> }) {
  const { variant } = await ctx.params;
  const id = appIconFromRequest(req);
  if (variant === 'svg') {
    if (id === DEFAULT_APP_ICON) return redirect(req, '/icon.svg');
    return new Response(appIconSvg(id, { size: 64 }), {
      headers: { 'content-type': 'image/svg+xml', ...PER_PERSON_HEADERS },
    });
  }
  if (PNG_SIZES.has(variant)) return redirect(req, `/app-icons/${id}-${variant}.png`);
  return new Response('Not found', { status: 404 });
}

function redirect(req: Request, path: string) {
  return new Response(null, {
    status: 307,
    headers: { location: new URL(path, req.url).pathname, ...PER_PERSON_HEADERS },
  });
}
