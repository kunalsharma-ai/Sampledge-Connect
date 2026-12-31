import { API_URL } from '@/lib/config';

/**
 * The visitor's side of Website Chat (docs/website-chat.md): inside the frame webchat.js adds to
 * the business's website, or as a page of its own. Not a page of the app, so a website that shows
 * it loads a few kilobytes. proxy.ts decides which websites may frame it.
 */
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(key)) return new Response('Not found', { status: 404 });
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><title>Chat</title>
<link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/webchat/chat.css"></head>
<body data-key="${key}" data-api="${API_URL.replace(/[&"<>]/g, '')}"><script src="/webchat/chat.js"></script>
<noscript>This chat needs JavaScript.</noscript></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } },
  );
}
