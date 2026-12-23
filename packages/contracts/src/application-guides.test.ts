import { describe, expect, it } from 'vitest';
import {
  APP_GUIDES,
  appGuide,
  appStatus,
  cleanAppAddress,
  guideAddresses,
  guideWorkspaceOf,
  SEEDED_APPLICATIONS,
} from './index.js';

describe('connection guides', () => {
  it('has a guide for every starter app, and a general one for the rest', () => {
    for (const s of SEEDED_APPLICATIONS.filter((x) => x.authType !== 'self'))
      expect(appGuide(s.seedKey).key).toBe(s.seedKey);
    expect(appGuide('anything').key).toBe('other');
    expect(appGuide(null).key).toBe('other');
  });

  it('works out every SampForce address from two details', () => {
    const g = appGuide('sampforce');
    const a = guideAddresses(g, cleanAppAddress(' app.sampforce.com/login ')!, ' MyCompany ');
    expect(a).toEqual({
      websiteUrl: 'https://app.sampforce.com',
      loginUrl: 'https://app.sampforce.com/login',
      redirectUri: 'https://app.sampforce.com/api/v1/auth/sso/callback',
      initiateLoginUri: 'https://app.sampforce.com/api/v1/auth/sso/start?workspace=mycompany',
    });
    expect(guideWorkspaceOf(g, a.initiateLoginUri)).toBe('mycompany');
  });

  it('refuses what is not an address', () => {
    for (const bad of [
      '',
      'sampforce',
      'javascript:alert(1)',
      'ftp://a.com',
      'a b.com',
      'https://u:p@a.com',
    ])
      expect(cleanAppAddress(bad)).toBeNull();
    expect(cleanAppAddress('http://localhost:3001/x')).toBe('http://localhost:3001');
  });

  it('says what the app team must build exactly when one click is not possible yet', () => {
    for (const g of APP_GUIDES.filter(
      (x) => x.support === 'nearly' || x.support === 'needs_team',
    )) {
      expect(g.startPath).toBeNull();
      expect(g.teamMustBuild.length).toBeGreaterThan(0);
    }
    for (const g of APP_GUIDES.filter((x) => x.support === 'ready'))
      expect(g.startPath).toBeTruthy();
  });
});

describe('statuses while setting up', () => {
  const base = {
    authType: 'oidc' as const,
    enabled: true,
    maintenance: false,
    websiteUrl: null as string | null,
    loginUrl: null,
    oidcStarted: false,
    oidcReady: false,
    lastTestOk: null as boolean | null,
    lastTestDetail: null,
    lastSignInAt: null as string | null,
  };
  it('goes not connected → configuration required → pending → connected, or failed', () => {
    const s = (x: Partial<typeof base>) => appStatus({ ...base, ...x }).status;
    const web = { websiteUrl: 'https://a.com', oidcStarted: true };
    expect(s({})).toBe('not_connected');
    expect(s({ ...web, oidcStarted: false })).toBe('not_connected');
    expect(s(web)).toBe('config_required');
    expect(s({ ...web, oidcReady: true })).toBe('pending');
    expect(s({ ...web, oidcReady: true, lastTestOk: false })).toBe('error');
    expect(s({ ...web, oidcReady: true, lastTestOk: true })).toBe('pending');
    expect(s({ ...web, oidcReady: true, lastSignInAt: new Date().toISOString() })).toBe(
      'connected',
    );
    expect(s({ enabled: false })).toBe('disabled');
  });
});
