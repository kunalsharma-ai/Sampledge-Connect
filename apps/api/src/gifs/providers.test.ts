import { describe, expect, it } from 'vitest';
import { parseGiphyPage, parseKlipyGif, parseKlipyPage, safeMediaUrl } from './providers.js';
import { GifMediaSigner } from './gif-media.js';

describe('GIPHY parsing', () => {
  it('picks a light full GIF, a grid preview and a still, and strips "GIF by"', () => {
    const page = parseGiphyPage(
      {
        data: [
          {
            id: 'abc123',
            title: 'Happy Dance GIF by Studio',
            url: 'https://giphy.com/gifs/abc123',
            images: {
              original: {
                url: 'https://media2.giphy.com/media/abc123/giphy.gif',
                width: '800',
                height: '600',
                size: '20000000',
              },
              downsized_medium: {
                url: 'https://media2.giphy.com/media/abc123/giphy-downsized-medium.gif',
                width: '400',
                height: '300',
                size: '3000000',
              },
              fixed_width: {
                url: 'https://media2.giphy.com/media/abc123/200w.gif',
                width: '200',
                height: '150',
              },
              fixed_width_still: { url: 'https://media2.giphy.com/media/abc123/200w_s.gif' },
            },
          },
          {
            id: 'evil',
            images: { original: { url: 'http://evil.test/x.gif', width: '1', height: '1' } },
          },
        ],
        pagination: { total_count: 30, count: 2, offset: 0 },
      },
      0,
      24,
    );
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      providerId: 'abc123',
      title: 'Happy Dance',
      width: 400,
      height: 300,
      url: 'https://media2.giphy.com/media/abc123/giphy-downsized-medium.gif',
      preview: 'https://media2.giphy.com/media/abc123/200w.gif',
      still: 'https://media2.giphy.com/media/abc123/200w_s.gif',
    });
    expect(page.next).toBe(1);
  });
});

describe('KLIPY parsing', () => {
  it('reads file sizes and formats, skips ads and other hosts', () => {
    const page = parseKlipyPage(
      {
        result: true,
        data: {
          data: [
            {
              slug: 'thank-you-42',
              title: 'Thank you',
              type: 'gif',
              file: {
                md: {
                  gif: {
                    url: 'https://static.klipy.com/ii/md/thanks.gif',
                    width: 320,
                    height: 240,
                    size: 500000,
                  },
                  mp4: {
                    url: 'https://static.klipy.com/ii/md/thanks.mp4',
                    width: 320,
                    height: 240,
                  },
                },
                sm: {
                  gif: {
                    url: 'https://static.klipy.com/ii/sm/thanks.gif',
                    width: 160,
                    height: 120,
                  },
                  jpg: {
                    url: 'https://static.klipy.com/ii/sm/thanks.jpg',
                    width: 160,
                    height: 120,
                  },
                },
              },
            },
            { type: 'ad', slug: 'ad-1', file: {} },
            {
              slug: 'other',
              file: { md: { gif: { url: 'https://cdn.example.com/x.gif', width: 1, height: 1 } } },
            },
          ],
          current_page: 1,
          has_next: true,
        },
      },
      0,
    );
    expect(page.items.map((i) => i.providerId)).toEqual(['thank-you-42']);
    expect(page.items[0]).toMatchObject({
      width: 320,
      preview: 'https://static.klipy.com/ii/sm/thanks.gif',
      mp4: 'https://static.klipy.com/ii/md/thanks.mp4',
      still: 'https://static.klipy.com/ii/sm/thanks.jpg',
      pageUrl: 'https://klipy.com/gifs/thank-you-42',
    });
    expect(page.next).toBe(1);
    expect(parseKlipyGif({ slug: '../../etc', file: {} })).toBeNull();
  });
});

describe('media links', () => {
  it('only allow https on the provider hosts, signed by us', () => {
    expect(safeMediaUrl('https://user:pw@media.giphy.com/x.gif', () => true)).toBeNull();
    expect(safeMediaUrl('https://media.giphy.com:8443/x.gif', () => true)).toBeNull();
    const s = new GifMediaSigner('secret-1');
    const path = s.path('giphy', 'https://media1.giphy.com/media/a/giphy.gif');
    expect(s.verifyPath(path)).toBe(true);
    const [, , , , sig, payload] = path.split('/');
    expect(s.open(sig!, payload!)?.url.hostname).toBe('media1.giphy.com');
    expect(new GifMediaSigner('secret-2').verifyPath(path)).toBe(false);
    // Signed, but for a host that isn't the provider's: refused.
    const odd = s.path('giphy', 'https://evil.test/a.gif');
    expect(s.verifyPath(odd)).toBe(false);
  });
});
