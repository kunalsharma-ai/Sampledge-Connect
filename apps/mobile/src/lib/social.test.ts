import { describe, expect, it } from 'vitest';
import { parseSocialReturn, socialStartUrl } from './social';

describe('social sign-in helpers', () => {
  it('builds the start URL with the provider hint and PKCE challenge', () => {
    const u = new URL(
      socialStartUrl('https://connect.example.com', {
        provider: 'google',
        intent: 'signup',
        returnTo: 'sampledge://social',
        codeChallenge: 'c'.repeat(43),
        deviceId: 'd1',
        deviceName: 'Pixel',
        platform: 'android',
      }),
    );
    expect(u.pathname).toBe('/api/v1/auth/social/start');
    expect(u.searchParams.get('provider')).toBe('google');
    expect(u.searchParams.get('intent')).toBe('signup');
    expect(u.searchParams.get('returnTo')).toBe('sampledge://social');
  });

  it('leaves the provider out for "More ways to sign in"', () => {
    const u = new URL(
      socialStartUrl('https://connect.example.com', {
        provider: null,
        intent: 'login',
        returnTo: 'sampledge://social',
        codeChallenge: 'c'.repeat(43),
        deviceId: 'd1',
        deviceName: 'iPhone',
        platform: 'ios',
      }),
    );
    expect(u.searchParams.has('provider')).toBe(false);
  });

  it('reads what the server sent back', () => {
    expect(parseSocialReturn('sampledge://social#social=abc123')).toEqual({ code: 'abc123' });
    expect(parseSocialReturn('sampledge://social#social_linked=LinkedIn')).toEqual({
      linked: 'LinkedIn',
    });
    expect(parseSocialReturn('sampledge://social#social_error=Turned%20off')).toEqual({
      error: 'Turned off',
    });
    expect(parseSocialReturn('sampledge://social')).toBeNull();
  });
});
