import { describe, expect, it } from 'vitest';
import { withAbsoluteMedia } from './transport';

describe('withAbsoluteMedia', () => {
  it('makes relative status media links absolute, deep in a feed', () => {
    const feed = {
      mine: [{ statusId: 's1', media: { url: '/v1/files/a?sig=1', mimeType: 'image/jpeg' } }],
      people: [{ statuses: [{ media: { url: 'https://cdn.example/b' } }, { media: null }] }],
    };
    const r = withAbsoluteMedia(feed, 'https://connect.test/api');
    expect(r.mine[0]!.media.url).toBe('https://connect.test/api/v1/files/a?sig=1');
    expect(r.people[0]!.statuses[0]!.media!.url).toBe('https://cdn.example/b');
    expect(r.people[0]!.statuses[1]!.media).toBeNull();
  });

  it('makes network profile photos absolute (issue #143)', () => {
    const page = {
      items: [{ actorAvatarUrl: '/v1/avatars/t/k', author: { avatarUrl: '/v1/avatars/t/a' } }],
      person: { avatarUrl: null },
    };
    const r = withAbsoluteMedia(page, 'https://connect.test/api');
    expect(r.items[0]!.actorAvatarUrl).toBe('https://connect.test/api/v1/avatars/t/k');
    expect(r.items[0]!.author.avatarUrl).toBe('https://connect.test/api/v1/avatars/t/a');
    expect(r.person.avatarUrl).toBeNull();
  });
});

describe('ownServerLink (issue #199)', () => {
  it('takes file links from the server the phone signed in to', async () => {
    const { ownServerLink } = await import('./transport');
    const base = 'https://connect.test/api';
    expect(ownServerLink('http://localhost:8080/api/v1/files/t/a?exp=1&sig=x', base)).toBe(
      'https://connect.test/api/v1/files/t/a?exp=1&sig=x',
    );
    expect(ownServerLink('/v1/avatars/t/k', base)).toBe('https://connect.test/api/v1/avatars/t/k');
    expect(ownServerLink('https://youtube.com/watch?v=1', base)).toBe(
      'https://youtube.com/watch?v=1',
    );
  });

  it('rewrites post media links in a feed', () => {
    const r = withAbsoluteMedia(
      { items: [{ post: { media: [{ url: 'http://10.0.0.5/api/v1/files/t/a?sig=1' }] } }] },
      'https://connect.test/api',
    );
    expect(r.items[0]!.post.media[0]!.url).toBe('https://connect.test/api/v1/files/t/a?sig=1');
  });
});
