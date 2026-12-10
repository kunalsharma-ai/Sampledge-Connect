import { apiBaseFor } from '@sampledge/contracts';
/**
 * Social sign-in helpers for the app (docs/social-login.md). The flow lives in
 * auth/socialFlow.ts; these stay pure so they can be tested.
 */

export function socialStartUrl(
  serverUrl: string,
  q: {
    provider: string | null;
    intent: 'login' | 'signup';
    returnTo: string;
    codeChallenge: string;
    deviceId: string;
    deviceName: string;
    platform: 'ios' | 'android';
  },
): string {
  const p = new URLSearchParams({
    intent: q.intent,
    returnTo: q.returnTo,
    codeChallenge: q.codeChallenge,
    deviceId: q.deviceId,
    deviceName: q.deviceName,
    platform: q.platform,
  });
  if (q.provider) p.set('provider', q.provider);
  return `${apiBaseFor(serverUrl)}/v1/auth/social/start?${p.toString()}`;
}

export type SocialReturn = { code: string } | { error: string } | { linked: string };

/** Reads `#social=<code>`, `#social_error=<message>` or `#social_linked=<name>`. */
export function parseSocialReturn(url: string): SocialReturn | null {
  const hash = url.indexOf('#');
  if (hash < 0) return null;
  const p = new URLSearchParams(url.slice(hash + 1));
  const code = p.get('social');
  if (code) return { code };
  const linked = p.get('social_linked');
  if (linked) return { linked };
  const error = p.get('social_error');
  if (error) return { error };
  return null;
}
