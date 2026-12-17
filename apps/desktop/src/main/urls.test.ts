import { describe, expect, it } from 'vitest';
import {
  decideNavigation,
  deepLinkToUrl,
  findDeepLink,
  isAppUrl,
  isInAppTarget,
  normalizeServerUrl,
  resolveAppLink,
} from './urls';
import { muteLabel, unreadLabel } from './labels';

const S = 'https://connect.example.com';

describe('normalizeServerUrl', () => {
  it('adds https and keeps only the origin', () => {
    expect(normalizeServerUrl('connect.example.com/app?x=1')).toEqual({ ok: true, origin: S });
    expect(normalizeServerUrl('  https://Connect.Example.com/  ')).toEqual({ ok: true, origin: S });
  });
  it('allows http only on this computer or the local network', () => {
    expect(normalizeServerUrl('http://localhost:8080')).toEqual({
      ok: true,
      origin: 'http://localhost:8080',
    });
    expect(normalizeServerUrl('http://192.168.1.20').ok).toBe(true);
    expect(normalizeServerUrl('http://10.0.0.5:8080').ok).toBe(true);
    expect(normalizeServerUrl('http://connect.example.com').ok).toBe(false);
  });
  it('refuses other schemes, credentials and junk', () => {
    expect(normalizeServerUrl('file:///etc/passwd').ok).toBe(false);
    expect(normalizeServerUrl('javascript:alert(1)').ok).toBe(false);
    expect(normalizeServerUrl('https://user:pw@connect.example.com').ok).toBe(false);
    expect(normalizeServerUrl('').ok).toBe(false);
    expect(normalizeServerUrl('https://').ok).toBe(false);
  });
});

describe('navigation', () => {
  const origins = [S, 'https://meet.example.com'];
  it('keeps app pages inside', () => {
    expect(decideNavigation(`${S}/app?c=1`, origins)).toBe('allow');
    expect(decideNavigation('https://meet.example.com/room', origins)).toBe('allow');
    expect(isAppUrl(`${S}.evil.com/app`, origins)).toBe(false);
    expect(isAppUrl('http://connect.example.com/app', origins)).toBe(false);
  });
  it('sends web, mail and phone links to the system', () => {
    expect(decideNavigation('https://example.org', origins)).toBe('external');
    expect(decideNavigation('mailto:a@example.com', origins)).toBe('external');
    expect(decideNavigation('tel:+911234567890', origins)).toBe('external');
  });
  it('refuses other schemes', () => {
    for (const u of [
      'file:///C:/x',
      'javascript:alert(1)',
      'ms-settings:',
      'smb://x/y',
      'nonsense',
    ])
      expect(decideNavigation(u, origins)).toBe('deny');
  });
});

describe('deep links', () => {
  it('maps app paths onto the server', () => {
    expect(deepLinkToUrl('sampconnect://app?c=123&m=9', S)).toBe(`${S}/app?c=123&m=9`);
    expect(deepLinkToUrl('sampconnect:///app?c=1', S)).toBe(`${S}/app?c=1`);
    expect(deepLinkToUrl('sampconnect://p/ab3k9mxq2z', S)).toBe(`${S}/p/ab3k9mxq2z`);
    expect(deepLinkToUrl('sampconnect://join/m/tok', S)).toBe(`${S}/join/m/tok`);
  });
  it('never leaves the server or opens unknown paths', () => {
    expect(deepLinkToUrl('sampconnect://evil.com/app', S)).toBeNull();
    expect(deepLinkToUrl('sampconnect://console', S)).toBeNull();
    // The URL parser folds the dots first, so the link stays under /app.
    expect(deepLinkToUrl('sampconnect://app/../console', S)).toBe(`${S}/app/console`);
    expect(deepLinkToUrl('sampconnect:///../console', S)).toBeNull();
    expect(deepLinkToUrl('https://connect.example.com/app', S)).toBeNull();
    expect(deepLinkToUrl('not a url', S)).toBeNull();
  });
  it('finds the link in a command line', () => {
    expect(findDeepLink(['app.exe', '--flag', 'sampconnect://app?c=1'])).toBe(
      'sampconnect://app?c=1',
    );
    expect(findDeepLink(['app.exe'])).toBeNull();
  });
});

describe('app links from the page', () => {
  it('resolves only links on the server', () => {
    expect(resolveAppLink('/app?c=1', S)).toBe(`${S}/app?c=1`);
    expect(resolveAppLink('https://evil.com/app', S)).toBeNull();
    expect(resolveAppLink('//evil.com/x', S)).toBeNull();
    expect(resolveAppLink(undefined, S)).toBeNull();
  });
  it('knows which open inside the running app', () => {
    expect(isInAppTarget(`${S}/app?c=1`, S)).toBe(true);
    expect(isInAppTarget(`${S}/app`, S)).toBe(false);
    expect(isInAppTarget(`${S}/join/m/x`, S)).toBe(false);
  });
});

describe('tray labels', () => {
  const now = new Date('2026-12-17T10:00:00');
  it('says how many are unread', () => {
    expect(unreadLabel(0)).toBe('No unread messages');
    expect(unreadLabel(5)).toBe('5 unread');
    expect(unreadLabel(1500)).toBe('999+ unread');
  });
  it('describes the mute', () => {
    expect(muteLabel({ until: null, forever: false }, now)).toBeNull();
    expect(muteLabel({ until: '2026-12-17T09:00:00', forever: false }, now)).toBeNull();
    expect(muteLabel({ until: '2031-12-17T09:00:00', forever: true }, now)).toBe(
      'Muted until you turn it back on',
    );
    expect(muteLabel({ until: '2026-12-17T11:00:00', forever: false }, now)).toMatch(
      /^Muted until /,
    );
  });
});
