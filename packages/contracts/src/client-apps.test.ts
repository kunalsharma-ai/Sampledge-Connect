import { describe, expect, it } from 'vitest';
import { clientAppOrigin, clientAppOrigins } from './client-apps.js';

describe('client app addresses', () => {
  it.each([
    ['portal.acme.com', 'https://portal.acme.com'],
    [' https://Portal.Acme.com/login?x=1#y ', 'https://portal.acme.com'],
    ['https://acme.com:8443/', 'https://acme.com:8443'],
    ['http://localhost:5500/a', 'http://localhost:5500'],
  ])('%s is %s', (typed, origin) => expect(clientAppOrigin(typed)).toBe(origin));

  it.each([
    '',
    'acme',
    'http://acme.com',
    'javascript:alert(1)',
    'https://a:b@acme.com',
    "https://a';b.com",
  ])('refuses %s', (typed) => expect(clientAppOrigin(typed)).toBeNull());

  it('works with and without www', () => {
    expect(clientAppOrigins('https://acme.com')).toEqual([
      'https://acme.com',
      'https://www.acme.com',
    ]);
    expect(clientAppOrigins('https://www.acme.com')).toEqual([
      'https://www.acme.com',
      'https://acme.com',
    ]);
    expect(clientAppOrigins('http://localhost:5500')).toEqual(['http://localhost:5500']);
  });
});
