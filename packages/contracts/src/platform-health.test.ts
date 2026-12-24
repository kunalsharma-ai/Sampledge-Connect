import { describe, expect, it } from 'vitest';
import { healthErrorShare, healthModuleOf, healthStateOf, healthTime } from './platform-health.js';

describe('which part of the app a request belongs to', () => {
  it.each([
    ['/api/v1/conversations/:id/messages', 'chat'],
    ['/api/v1/conversations/:id/calls', 'calls'],
    ['/api/v1/messages/:id/game', 'games'],
    ['/api/v1/calls/:callId/join', 'calls'],
    ['/api/v1/uploads/:id/content', 'files'],
    ['/api/v1/files/:tenantId/:id', 'files'],
    ['/api/v1/vault', 'vault'],
    ['/api/v1/calendy/events', 'calendar'],
    ['/api/v1/meetings/:id', 'calendar'],
    ['/api/v1/m/:token', 'calendar'],
    ['/api/v1/brain/performance', 'brain'],
    ['/api/v1/search', 'search'],
    ['/api/v1/notification-prefs', 'alerts'],
    ['/api/v1/auth/login', 'signin'],
    ['/api/v1/network/posts', 'social'],
    ['/api/v1/social-publishing/posts', 'social'],
    ['/api/v1/me/entitlements', 'other'],
    ['/api/v1/platform/overview', 'console'],
    ['/api/v1/admin/integrations', 'admin'],
    ['unmatched', 'other'],
  ])('%s → %s', (route, id) => expect(healthModuleOf(route)).toBe(id));
});

describe('slow or failing', () => {
  const f = { requests: 100, errors: 0, avgMs: 40, p95Ms: 120 };
  it('needs enough requests to judge', () => {
    expect(healthStateOf({ ...f, requests: 5, errors: 5 })).toBe('ok');
    expect(healthStateOf(f)).toBe('ok');
    expect(healthStateOf({ ...f, p95Ms: 1500 })).toBe('slow');
    expect(healthStateOf({ ...f, p95Ms: 4000 }, 'ai')).toBe('ok');
    expect(healthStateOf({ ...f, errors: 2, p95Ms: 9000 })).toBe('failing');
  });
});

describe('how figures read', () => {
  it('never hides failures behind a rounded zero', () => {
    const f = { requests: 10_000, errors: 1, avgMs: 10, p95Ms: 20 };
    expect(healthErrorShare(f)).toBe('<0.1%');
    expect(healthErrorShare({ ...f, errors: 0 })).toBe('0%');
    expect(healthErrorShare({ ...f, errors: 250 })).toBe('2.5%');
    expect([healthTime(85), healthTime(1240), healthTime(null)]).toEqual(['85 ms', '1.2 s', '–']);
  });
});
