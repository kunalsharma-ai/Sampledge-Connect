import { createHmac } from 'node:crypto';
import https from 'node:https';
import type { AppConfig } from '../../config/config.js';
import { assertFetchableUrl, safeLookup } from '../../link-previews/safe-fetch.js';

const TIMEOUT_MS = 10_000;

/** The workspace's own signing secret: the same on every server, never stored. */
export function webhookSecret(
  cfg: Pick<AppConfig, 'FILES_URL_SECRET'>,
  tenantId: string,
): string | null {
  if (!cfg.FILES_URL_SECRET) return null;
  const key = createHmac('sha256', cfg.FILES_URL_SECRET).update('workflow-webhooks').digest();
  return `whsec_${createHmac('sha256', key).update(tenantId).digest('base64url')}`;
}

/** `t=<seconds>,v1=<hex>`: HMAC-SHA256 of "<seconds>.<body>". */
export const webhookSignature = (secret: string, body: string, seconds: number) =>
  `t=${seconds},v1=${createHmac('sha256', secret).update(`${seconds}.${body}`).digest('hex')}`;

/**
 * Sends a workflow step to the business's own address. Public https addresses only, checked again
 * when connecting; redirects are not followed. Returns what went wrong, or null.
 */
export async function postWebhook(
  url: string,
  secret: string,
  payload: Record<string, unknown>,
): Promise<string | null> {
  let u: URL;
  try {
    u = assertFetchableUrl(url);
    if (u.protocol !== 'https:') return 'the address must start with https://';
  } catch (e) {
    return (e as Error).message;
  }
  const body = JSON.stringify(payload);
  const signature = webhookSignature(secret, body, Math.floor(Date.now() / 1000));
  return new Promise((resolve) => {
    const req = https.request(
      u,
      {
        method: 'POST',
        lookup: safeLookup,
        timeout: TIMEOUT_MS,
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
          'user-agent': 'SampConnect-Webhooks/1.0',
          'x-sampconnect-id': String(payload.id),
          'x-sampconnect-signature': signature,
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        res.destroy();
        resolve(status >= 200 && status < 300 ? null : `answered with ${status}`);
      },
    );
    // `timeout` only counts silence; this ends a slow drip too.
    const limit = setTimeout(() => req.destroy(new Error('did not answer in time')), TIMEOUT_MS);
    req.on('timeout', () => req.destroy(new Error('did not answer in time')));
    req.on('error', (e) => resolve(e.message.slice(0, 120)));
    req.on('close', () => clearTimeout(limit));
    req.end(body);
  });
}
