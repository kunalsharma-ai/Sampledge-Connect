'use client';
import {
  SAMPLEDGE_ACCOUNT,
  type SampledgeOutcome,
  type SocialProvidersResponse,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { deviceInfo } from './auth-store';
import { API_URL } from './config';

/** One Sampledge account for every Samp app, in the browser (docs/sampledge-account.md). */

/** Shown once in Settings → Sign-in methods after connecting. A leading "!" marks a failure. */
export const LINK_NOTE = 'sampconnect.socialLinkNote';
/** Tells the open Settings card to read its list and note again. */
export const LINK_CHANGED = 'sampconnect:sign-in-methods';
/** Proves that the browser which finishes a sign-in is the one that started it. */
const VERIFIER = 'sampconnect.sampledgeVerifier';
const RESTARTED = 'sampconnect.sampledgeRestarted';

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** Keeps a new secret in this tab and returns its S256 hash, which may travel. */
async function newChallenge(): Promise<string> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  sessionStorage.setItem(VERIFIER, verifier);
  return base64url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
  );
}

/** Leaves for the identity server. `button`: straight to Google or another one on it. */
export async function startSampledge(o: { button?: string | null; loginHint?: string | null }) {
  const d = deviceInfo();
  const q = new URLSearchParams({
    deviceId: d.deviceId,
    deviceName: d.name,
    codeChallenge: await newChallenge(),
  });
  if (o.button) q.set('provider', o.button);
  if (o.loginHint) q.set('login_hint', o.loginHint);
  window.location.replace(`${API_URL}/v1/auth/sampledge/start?${q}`);
}

/** From the invitation page: the emailed link stands in for a password. */
export async function acceptWithSampledge(token: string) {
  const r = await apiRequest<{ url: string }>('POST', '/v1/auth/sampledge/invitation', {
    body: { token, device: deviceInfo(), codeChallenge: await newChallenge() },
  });
  window.location.assign(r.url);
}

/** Null: this browser did not start it (the link was opened elsewhere), so it starts once more. */
export async function finishSampledge(code: string): Promise<SampledgeOutcome | null> {
  const codeVerifier = sessionStorage.getItem(VERIFIER);
  sessionStorage.removeItem(VERIFIER);
  if (!codeVerifier) return null;
  return apiRequest<SampledgeOutcome>('POST', '/v1/auth/social/exchange', {
    body: { code, codeVerifier },
  });
}

/** True once per tab, so a browser that keeps nothing never goes round in circles. */
export function mayRestart(): boolean {
  if (sessionStorage.getItem(RESTARTED)) return false;
  sessionStorage.setItem(RESTARTED, '1');
  return true;
}
export const sampledgeDone = () => sessionStorage.removeItem(RESTARTED);

/** Connects a waiting Sampledge account to the signed-in account and leaves a note for Settings. */
export async function claimSampledge(
  token: string,
  ticket: string,
  fromSettings = false,
): Promise<boolean> {
  let note = `${SAMPLEDGE_ACCOUNT} is now linked to your account.`;
  let ok = true;
  try {
    await apiRequest('POST', '/v1/me/identities/sampledge/claim', {
      token,
      body: { ticket, fromSettings },
    });
  } catch (e) {
    ok = false;
    note = `!${e instanceof ApiFailure ? e.error.message : 'Couldn’t connect the Sampledge account. Try again.'}`;
  }
  try {
    sessionStorage.setItem(LINK_NOTE, note);
  } catch {
    /* storage blocked */
  }
  return ok;
}

/** Asked before signing out: where to end the Sampledge session too, or null. */
export async function sampledgeLogoutUrl(tokens: (string | undefined)[]): Promise<string | null> {
  for (const token of tokens) {
    if (!token) continue;
    const r = await apiRequest<{ url: string | null }>(
      'GET',
      '/v1/me/identities/sampledge/logout-url',
      { token },
    ).catch(() => null);
    if (r?.url) return r.url;
  }
  return null;
}

export const offersSampledge = (r: SocialProvidersResponse | null) => !!r?.enabled && r.sampledge;
