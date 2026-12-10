import { describe, expect, it } from 'vitest';
import { decodeEntities, parsePreviewHtml } from './parse-html.js';
import { UnsafeUrlError, assertFetchableUrl, isPrivateAddress, safeFetch } from './safe-fetch.js';

describe('link preview HTML parsing', () => {
  it('reads Open Graph tags, resolving a relative picture', () => {
    const p = parsePreviewHtml(
      `<html><head><title>Fallback</title>
       <meta property="og:title" content="Panel launch &amp; results">
       <meta content="Read how we built it" property='og:description'>
       <meta property="og:image" content="/img/cover.jpg">
       <meta property="og:site_name" content="Sampledge"></head></html>`,
      'https://sampledge.com/blog/x',
    );
    expect(p).toEqual({
      title: 'Panel launch & results',
      description: 'Read how we built it',
      image: 'https://sampledge.com/img/cover.jpg',
      siteName: 'Sampledge',
    });
  });
  it('falls back to <title>, twitter and description tags', () => {
    const p = parsePreviewHtml(
      `<title> Plain  page </title><meta name="description" content="About us"><meta name="twitter:image" content="https://cdn.x/a.png">`,
      'https://x.com',
    );
    expect(p.title).toBe('Plain page');
    expect(p.description).toBe('About us');
    expect(p.image).toBe('https://cdn.x/a.png');
  });
  it('ignores non-http pictures and decodes entities safely', () => {
    expect(
      parsePreviewHtml('<meta property="og:image" content="javascript:x">', 'https://a.b').image,
    ).toBeNull();
    expect(decodeEntities('&#39;a&#x27;&quot;&bogus;')).toBe(`'a'"&bogus;`);
  });
});

describe('safe fetching (no SSRF)', () => {
  it('knows private addresses', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
    ])
      expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111'])
      expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it('refuses private, credentialed, odd-port and non-http links before any request', () => {
    for (const u of [
      'http://127.0.0.1/',
      'http://[::1]/',
      'http://localhost/',
      'http://169.254.169.254/latest',
      'https://a:b@example.com/',
      'https://example.com:8080/',
      'ftp://example.com/',
      'http://db.internal/',
    ])
      expect(() => assertFetchableUrl(u), u).toThrow(UnsafeUrlError);
    expect(assertFetchableUrl('https://example.com/x').hostname).toBe('example.com');
  });
  it('refuses a name that resolves to a private address', async () => {
    await expect(
      safeFetch('http://localtest.me/', { maxBytes: 1000, timeoutMs: 3000 }),
    ).rejects.toThrow();
  });
});
