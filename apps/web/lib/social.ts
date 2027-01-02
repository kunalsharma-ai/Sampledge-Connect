'use client';
import type { LinkedIdentity, SocialOutcome, SocialProvidersResponse } from '@sampledge/contracts';
import { apiRequest } from './api';
import { API_URL } from './config';
import { deviceInfo } from './auth-store';
import { claimSampledge, LINK_NOTE } from './sampledge';

/**
 * Social sign-in in the browser (docs/social-login.md). The buttons come from the server, which
 * reads them from the platform's OIDC server: nothing about providers is hard-coded here.
 */

const LAST_PROVIDER = 'sampconnect.lastSocialProvider';
const SIGNED_IN_SOCIAL = 'sampconnect.socialSignIn';
/** A verified social sign-in waiting to be linked after a password sign-in. */
const PENDING_CLAIM = 'sampconnect.socialClaim';
export { LINK_NOTE };

let cache: { at: number; value: SocialProvidersResponse } | null = null;

export async function fetchSocialProviders(): Promise<SocialProvidersResponse> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value;
  const value = await apiRequest<SocialProvidersResponse>('GET', '/v1/auth/social/providers');
  cache = { at: Date.now(), value };
  return value;
}

/** Where the browser goes for "Continue with …". Empty provider = the server's own picker. */
export function socialStartUrl(provider: string | null, intent: 'login' | 'signup', page: string) {
  const d = deviceInfo();
  const q = new URLSearchParams({
    intent,
    returnTo: `${window.location.origin}${page}`,
    deviceId: d.deviceId,
    deviceName: d.name,
    platform: d.platform,
  });
  if (provider) q.set('provider', provider);
  try {
    if (provider) localStorage.setItem(LAST_PROVIDER, provider);
  } catch {
    /* storage blocked */
  }
  return `${API_URL}/v1/auth/social/start?${q}`;
}

export function lastSocialProvider(): string | null {
  try {
    return localStorage.getItem(LAST_PROVIDER);
  } catch {
    return null;
  }
}

/** Reads `#social=<code>` or `#social_error=<message>` and clears it from the address bar. */
export function readSocialReturn(): { code: string } | { error: string } | null {
  const h = new URLSearchParams(window.location.hash.slice(1));
  const code = h.get('social');
  const error = h.get('social_error');
  if (!code && !error) return null;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return code ? { code } : { error: error! };
}

export function exchangeSocial(code: string) {
  return apiRequest<SocialOutcome>('POST', '/v1/auth/social/exchange', { body: { code } });
}

export function markSocialSignIn(on: boolean) {
  try {
    if (on) localStorage.setItem(SIGNED_IN_SOCIAL, '1');
    else localStorage.removeItem(SIGNED_IN_SOCIAL);
  } catch {
    /* storage blocked */
  }
}

/** Sign out of the OIDC server too, when the platform turned that on. */
export async function endSocialProviderSession() {
  let was = false;
  try {
    was = localStorage.getItem(SIGNED_IN_SOCIAL) === '1';
    localStorage.removeItem(SIGNED_IN_SOCIAL);
  } catch {
    /* storage blocked */
  }
  if (!was) return;
  const r = await apiRequest<{ url: string | null }>('GET', '/v1/auth/social/logout-url').catch(
    () => ({ url: null }),
  );
  if (r.url) window.location.assign(r.url);
}

export function rememberClaim(ticket: string, providerName: string, sampledge = false) {
  try {
    sessionStorage.setItem(PENDING_CLAIM, JSON.stringify({ ticket, providerName, sampledge }));
  } catch {
    /* storage blocked */
  }
}

interface PendingClaim {
  ticket: string;
  providerName: string;
  /** A Sampledge account (docs/sampledge-account.md). */
  sampledge?: boolean;
}

export function pendingClaim(): PendingClaim | null {
  try {
    const raw = sessionStorage.getItem(PENDING_CLAIM);
    return raw ? (JSON.parse(raw) as PendingClaim) : null;
  } catch {
    return null;
  }
}

export function forgetClaim() {
  try {
    sessionStorage.removeItem(PENDING_CLAIM);
  } catch {
    /* storage blocked */
  }
}

/** After a password sign-in: link the social sign-in that brought the person here. */
export async function claimPendingSocial(token: string | null): Promise<unknown> {
  const p = pendingClaim();
  if (!p || !token) return null;
  forgetClaim();
  if (p.sampledge) return claimSampledge(token, p.ticket);
  const linked = await apiRequest<LinkedIdentity>('POST', '/v1/me/identities/claim', {
    token,
    body: { ticket: p.ticket },
  }).catch(() => null);
  if (linked) {
    try {
      sessionStorage.setItem(LINK_NOTE, `${linked.providerName} is now linked to your account.`);
    } catch {
      /* storage blocked */
    }
  }
  return linked;
}
