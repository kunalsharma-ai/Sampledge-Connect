import { z } from 'zod';
import { PartnerAppKeySchema } from './partner-apps.js';

/**
 * A client's own app (docs/client-apps.md). In the SampConnect Console, New client → Connect app gives one client one
 * line for its own app or website; its people then chat with each other inside that app. Every connection belongs to
 * one client, with its own address, switch and (optional) key.
 */

/** Starts every key a client's server uses to sign its people in (optional). */
export const CLIENT_APP_KEY_PREFIX = 'ck_';

const LOCAL = /^(localhost|127\.0\.0\.1)$/;

/** The origin of whatever was typed or pasted ("portal.acme.com/login" → "https://portal.acme.com"), or null. */
export function clientAppOrigin(typed: string): string | null {
  const text = typed.trim();
  if (!text) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    const local = LOCAL.test(u.hostname);
    if (u.username || u.password) return null;
    if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
    if (!local && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(u.hostname)) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** The address with and without `www.`: people open a site either way. */
export function clientAppOrigins(origin: string): string[] {
  const u = new URL(origin);
  if (LOCAL.test(u.hostname) || /^[\d.]+$/.test(u.hostname)) return [u.origin];
  const other = new URL(origin);
  other.hostname = u.hostname.startsWith('www.') ? u.hostname.slice(4) : `www.${u.hostname}`;
  return [u.origin, other.origin];
}

const Name = z.string().trim().min(2).max(60);
const Address = z
  .string()
  .max(500)
  .transform((v, c) => {
    const origin = clientAppOrigin(v);
    if (origin) return origin;
    c.addIssue({ code: 'custom', message: 'an address like https://portal.client.com' });
    return z.NEVER;
  });

/** What New client or "Connect app" asks for: the client's own app, or a Samp app that connects by itself. */
export const ConnectClientAppSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('own'), name: Name, address: Address }),
  z.object({ kind: z.literal('samp'), product: PartnerAppKeySchema }),
]);
export type ConnectClientAppRequest = z.input<typeof ConnectClientAppSchema>;

export const UpdateClientAppSchema = z
  .object({ name: Name, address: Address, on: z.boolean() })
  .partial();
export type UpdateClientAppRequest = z.input<typeof UpdateClientAppSchema>;

export const EmailClientAppSchema = z.object({
  to: z.string().trim().toLowerCase().email().max(254),
});

export interface ClientAppView {
  id: string;
  kind: 'own' | 'samp';
  name: string;
  /** Samp apps only. */
  product: string | null;
  /** Own apps only: where the client opens it. */
  address: string | null;
  /** Own apps only: the one line that goes into the client's pages. */
  line: string | null;
  /** waiting: the line isn't in place yet, or the Samp app hasn't added this client yet. */
  state: 'waiting' | 'connected' | 'off';
  lastSeenAt: string | null;
  /** The start of the automatic sign-in key, when one was made. */
  keyPrefix: string | null;
  /** Samp apps only: whether that app has its own key (Console → Partner links). */
  appReady: boolean;
}

/** Returned once, when a key is made. */
export interface ClientAppKey {
  app: ClientAppView;
  key: string;
}

/** The line a client pastes into its pages; `signInPath` turns automatic sign-in on. */
export function clientAppLine(web: string, publicId: string, signInPath?: string): string {
  const auto = signInPath ? ` data-sign-in="${signInPath}"` : '';
  return `<script src="${web.replace(/\/+$/, '')}/chat.js" data-client="${publicId}"${auto} defer></script>`;
}

/* ---------- Inside the client's page ---------- */

export const OpenClientAppSchema = z.object({ origin: z.string().trim().max(300) });
/** POST /v1/public/client-apps/:publicId/open: what the frame shows before anyone signed in. */
export interface ClientAppWelcome {
  appName: string;
  organizationName: string;
  organizationSlug: string;
  /** The Console lets this app open the full SampConnect (docs/app-layout.md). */
  full: boolean;
}

/** POST /v1/client-apps/launch (Bearer ck_…): the client's server names the signed-in person. */
export const ClientAppSignInSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
});
/** A one-use code, valid for a minute, that the frame swaps for a session. */
export interface ClientAppTicket {
  code: string;
  userId: string;
  expiresAt: string;
}
