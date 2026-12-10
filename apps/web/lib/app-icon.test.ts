import { describe, expect, it } from 'vitest';
import { APP_ICON_COOKIE, appIconFromRequest } from './app-icon';
import { appManifest } from './app-manifest';

const req = (url: string, cookie?: string) =>
  new Request(url, cookie ? { headers: { cookie } } : undefined);

describe('app icon on the desktop', () => {
  it('reads the chosen icon from the cookie', () => {
    expect(
      appIconFromRequest(req('http://x/manifest.webmanifest', `a=1; ${APP_ICON_COOKIE}=gold`)),
    ).toBe('gold');
  });
  it('prefers ?icon= and falls back to the original for unknown ids', () => {
    expect(
      appIconFromRequest(req('http://x/app-icon/svg?icon=black', `${APP_ICON_COOKIE}=gold`)),
    ).toBe('black');
    expect(appIconFromRequest(req('http://x/app-icon/svg', `${APP_ICON_COOKIE}=../etc`))).toBe(
      'original',
    );
    expect(appIconFromRequest(req('http://x/app-icon/svg'))).toBe('original');
  });
  it('keeps one app id so installed apps update their icon in place', () => {
    const a = appManifest('gold');
    const b = appManifest('original');
    expect(a.id).toBe(b.id);
    expect(a.start_url).toBe('/app');
    expect(a.icons.map((i) => i.src)).toContain('/app-icons/gold-512.png');
  });
});
