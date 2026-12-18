import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const TIMEOUT_MS = 8000;

/** Cloud metadata and link-local addresses are never fetched (they can hold server credentials). */
function blocked(ip: string) {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  return (
    /^169\.254\./.test(v4) || /^fe80:/i.test(ip) || v4 === '0.0.0.0' || /^fd00:ec2::254$/i.test(ip)
  );
}

/**
 * Does this address answer? One GET (no redirects followed, nothing sent but the request
 * itself), with plain-language reasons for an admin when it doesn't.
 */
export async function checkAddress(raw: string): Promise<{ ok: boolean; detail: string }> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, detail: 'This isn’t a valid address.' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    return { ok: false, detail: 'Only http:// and https:// addresses can be tested.' };
  const host = url.hostname.replace(/^\[|\]$/g, '');
  try {
    const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
    if (ips.some(blocked)) return { ok: false, detail: 'That address isn’t allowed.' };
  } catch (e) {
    return { ok: false, detail: explain(e, url.host) };
  }
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'user-agent': 'SampConnect-AppCheck/1' },
    });
    await res.body?.cancel().catch(() => undefined);
    const ms = Date.now() - started;
    const insecure = url.protocol === 'http:' ? ' Not using HTTPS.' : '';
    if (res.status >= 500)
      return { ok: false, detail: `${url.host} answered with a server error (${res.status}).` };
    if (res.status === 404)
      return { ok: false, detail: `${url.host} answered “not found” (404). Check the path.` };
    // 2xx, 3xx (sign-in redirects), 401/403 (needs sign-in) all mean the app is up.
    return { ok: true, detail: `Answered ${res.status} in ${ms} ms.${insecure}` };
  } catch (e) {
    return { ok: false, detail: explain(e, url.host) };
  }
}

function explain(e: unknown, host: string): string {
  const err = e as Error & {
    cause?: { code?: string; message?: string };
    code?: string;
    name?: string;
  };
  if (err.name === 'TimeoutError' || err.name === 'AbortError')
    return `${host} didn’t answer within ${TIMEOUT_MS / 1000} seconds.`;
  const code = err.cause?.code ?? err.code;
  switch (code) {
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return `SampConnect can’t find ${host}. Check the address.`;
    case 'ECONNREFUSED':
      return `${host} refused the connection. The app may be down, or the port is wrong.`;
    case 'ECONNRESET':
    case 'UND_ERR_SOCKET':
      return `${host} closed the connection.`;
    case 'CERT_HAS_EXPIRED':
      return `${host}’s HTTPS certificate has expired.`;
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
    case 'SELF_SIGNED_CERT_IN_CHAIN':
    case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
    case 'ERR_TLS_CERT_ALTNAME_INVALID':
      return `${host}’s HTTPS certificate isn’t trusted (${code}).`;
  }
  const why = code ?? err.cause?.message;
  return `Could not reach ${host}${why ? ` (${why})` : ''}.`;
}

/**
 * A logo given as an https address is downloaded once and kept as a small picture, so it shows
 * under SampConnect's content security rules (no pictures from other sites) and never leaks
 * who opened the hub to that site.
 */
export async function fetchLogo(raw: string): Promise<string> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('That logo address isn’t valid.');
  }
  if (url.protocol !== 'https:') throw new Error('Use an https:// logo address.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (ips.some(blocked)) throw new Error('That logo address isn’t allowed.');
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`The logo address answered ${res.status}.`);
  const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(type))
    throw new Error('The logo must be a PNG, JPEG or WebP picture.');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 200_000) throw new Error('The logo must be 200 KB or smaller.');
  return `data:${type};base64,${buf.toString('base64')}`;
}

/** Back-channel logout: one form POST to the app (no redirects followed, 5-second limit). */
export async function postLogout(
  raw: string,
  logoutToken: string,
): Promise<{ ok: boolean; detail: string }> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, detail: 'The logout address isn’t valid.' };
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  try {
    const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
    if (ips.some(blocked)) return { ok: false, detail: 'That address isn’t allowed.' };
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'user-agent': 'SampConnect-Logout/1',
      },
      body: new URLSearchParams({ logout_token: logoutToken }).toString(),
    });
    await res.body?.cancel().catch(() => undefined);
    return res.ok
      ? { ok: true, detail: `Answered ${res.status}.` }
      : { ok: false, detail: `${url.host} answered ${res.status}.` };
  } catch (e) {
    return { ok: false, detail: explain(e, url.host) };
  }
}
