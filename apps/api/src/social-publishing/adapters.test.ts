import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { blueskyFacets, normalizeServer } from './adapters.js';
import { multipart, httpError, type MediaHandle } from './http.js';

const media = (bytes: Buffer): MediaHandle => ({
  attachmentId: 'a',
  mimeType: 'image/jpeg',
  size: bytes.length,
  fileName: 'p.jpg',
  width: 1,
  height: 1,
  durationMs: null,
  open: () => Readable.from([bytes]),
  publicUrl: async () => 'https://x',
});

describe('social publishing adapters', () => {
  it('streams multipart bodies with an exact Content-Length', async () => {
    const f = multipart([
      { name: 'caption', value: 'héllo' },
      { name: 'photo', file: { media: media(Buffer.alloc(5000, 1)) } },
    ]);
    const chunks: Buffer[] = [];
    for await (const c of f.body) chunks.push(Buffer.from(c as Buffer));
    expect(Buffer.concat(chunks).length).toBe(Number(f.headers['content-length']));
    expect(f.headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
  });

  it('Bluesky facets use byte offsets for links and hashtags', () => {
    const text = 'Café launch 🚀 https://a.co/x #news';
    const f = blueskyFacets(text) as {
      index: { byteStart: number; byteEnd: number };
      features: { uri?: string; tag?: string }[];
    }[];
    const bytes = Buffer.from(text);
    const link = f.find((x) => x.features[0]!.uri)!;
    expect(bytes.subarray(link.index.byteStart, link.index.byteEnd).toString()).toBe(
      'https://a.co/x',
    );
    const tag = f.find((x) => x.features[0]!.tag)!;
    expect(bytes.subarray(tag.index.byteStart, tag.index.byteEnd).toString()).toBe('#news');
  });

  it('turns platform errors into plain words', () => {
    expect(httpError('X', 401, {}).reconnect).toBe(true);
    expect(httpError('X', 429, { title: 'Too Many Requests' }).retryable).toBe(true);
    expect(
      httpError('Instagram', 400, { error: { message: 'Invalid aspect ratio' } }).message,
    ).toBe('Instagram: Invalid aspect ratio');
  });

  it('accepts Mastodon server addresses the way people type them', () => {
    expect(normalizeServer('https://Mastodon.Social/@me')).toBe('mastodon.social');
    expect(() => normalizeServer('not a server')).toThrow(/mastodon.social/);
  });
});
