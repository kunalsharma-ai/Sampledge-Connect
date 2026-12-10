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
