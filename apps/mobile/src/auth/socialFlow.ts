import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { challengeFor, makeVerifier } from '../lib/sso';
import { parseSocialReturn, socialStartUrl, type SocialReturn } from '../lib/social';

WebBrowser.maybeCompleteAuthSession();

async function pkce() {
  const codeVerifier = makeVerifier((n) => Crypto.getRandomBytes(n));
  const codeChallenge = await challengeFor(
    codeVerifier,
    async (d) =>
      new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, d as never)),
  );
  return { codeVerifier, codeChallenge };
}

/** sampledge://social in a build, exp://…/--/social in Expo Go (allowed outside production). */
export const socialReturnUrl = () => Linking.createURL('social');

/**
 * "Continue with …" in the system browser. Returns the one-time code with the verifier that
 * proves this app started it, an error, or null when the person closed the browser.
 */
export async function runSocial(opts: {
  serverUrl: string;
  provider: string | null;
  intent: 'login' | 'signup';
  deviceId: string;
  deviceName: string;
  platform: 'ios' | 'android';
}): Promise<{ code: string; codeVerifier: string } | { error: string } | null> {
  const { codeVerifier, codeChallenge } = await pkce();
  const returnTo = socialReturnUrl();
  const url = socialStartUrl(opts.serverUrl, { ...opts, returnTo, codeChallenge });
  const r = await WebBrowser.openAuthSessionAsync(url, returnTo, { preferEphemeralSession: false });
  if (r.type !== 'success') return null;
  const back = parseSocialReturn(r.url);
  if (!back || 'linked' in back) return { error: 'Sign-in did not finish. Try again.' };
  return 'code' in back ? { code: back.code, codeVerifier } : back;
}

/** Settings → Connect: opens the URL the server gave and returns what happened. */
export async function runSocialLink(url: string): Promise<SocialReturn | null> {
  const r = await WebBrowser.openAuthSessionAsync(url, socialReturnUrl(), {
    preferEphemeralSession: false,
  });
  if (r.type !== 'success') return null;
  return parseSocialReturn(r.url);
}

export { pkce as socialPkce };
