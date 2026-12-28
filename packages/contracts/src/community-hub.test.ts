import { describe, expect, it } from 'vitest';
import {
  CreateHubChannelSchema,
  DEFAULT_HUB_SETTINGS,
  HUB_TYPE_VISIBILITY,
  findHubChannels,
  hubAllows,
  hubHotness,
  hubMenu,
  hubMentionQuery,
  hubPostProblem,
  hubTextParts,
  hubTypeFits,
  type HubChannel,
} from './community-hub.js';

describe('community hub rules', () => {
  it('a type can only have the access it allows', () => {
    const make = (type: string, visibility: string) =>
      CreateHubChannelSchema.safeParse({ clientId: 'abcdefgh', type, visibility, name: 'News' });
    expect(make('company', 'invite').success).toBe(false);
    expect(make('private', 'open').success).toBe(false);
    expect(make('department', 'invite').success).toBe(true);
    expect(hubTypeFits('company', 'channel_private')).toBe(false);
    for (const v of Object.values(HUB_TYPE_VISIBILITY)) expect(v.length).toBeGreaterThan(0);
  });

  it('guests post only where they are members, and nobody when it is off', () => {
    const me = { member: false, admin: false, manager: false, guest: false };
    expect(hubAllows('everyone', me)).toBe(true);
    expect(hubAllows('everyone', { ...me, guest: true })).toBe(false);
    expect(hubAllows('members', { ...me, guest: true, member: true })).toBe(true);
    expect(hubAllows('admins', { ...me, member: true })).toBe(false);
    expect(hubAllows('off', { ...me, admin: true })).toBe(false);
  });

  it('says why a post can’t go out', () => {
    const p = { title: '', text: '', files: 0, poll: null, people: 0, repost: false };
    expect(hubPostProblem({ ...p, kind: 'update' })).toBeTruthy();
    expect(hubPostProblem({ ...p, kind: 'update', files: 1 })).toBeNull();
    expect(hubPostProblem({ ...p, kind: 'update', repost: true })).toBeNull();
    expect(
      hubPostProblem({ ...p, kind: 'poll', text: 'A?', poll: { options: ['a', ' '] } }),
    ).toMatch(/two choices/);
    expect(hubPostProblem({ ...p, kind: 'appreciation', text: 'Thanks' })).toMatch(/who/);
  });

  it('a newer post beats an old popular one after a while', () => {
    const now = Date.now();
    const none = { reactions: 0, comments: 0, reposts: 0 };
    const loved = { reactions: 9, comments: 0, reposts: 0 };
    expect(hubHotness(loved, new Date(now - 3_600_000))).toBeGreaterThan(
      hubHotness(none, new Date(now)),
    );
    expect(hubHotness(loved, new Date(now - 2 * 86_400_000))).toBeLessThan(
      hubHotness(none, new Date(now)),
    );
  });

  it('the menu follows the settings and hides what a person can’t use', () => {
    const plain = hubMenu(DEFAULT_HUB_SETTINGS, { manager: false, moderator: false });
    expect(plain.map((m) => m.id)).not.toContain('settings');
    expect(plain.map((m) => m.id)).not.toContain('moderation');
    const sections = [
      { id: 'home' as const, label: 'News', hidden: true, who: 'everyone' as const },
      { id: 'saved' as const, label: null, hidden: false, who: 'admins' as const },
    ];
    const set = hubMenu({ sections }, { manager: false, moderator: false });
    expect(set[0]).toMatchObject({ id: 'home', label: 'News' }); // can't be hidden
    expect(set.map((m) => m.id)).not.toContain('saved');
  });

  it('finds channels by words, tags and category', () => {
    const c = (name: string, more: Partial<HubChannel> = {}) =>
      ({ name, about: '', tags: [], category: 'other', followers: 1, me: {}, ...more }) as never;
    const all = [c('Alpha', { tags: ['books'] }), c('Beta', { category: 'finance' }), c('Gamma')];
    const names = (f: Parameters<typeof findHubChannels>[1]) =>
      findHubChannels(all, f).map((x) => x.name);
    expect(names({ q: '#books' })).toEqual(['Alpha']);
    expect(names({ q: 'finance' })).toEqual(['Beta']);
    expect(names({ category: 'finance', q: 'alpha' })).toEqual([]);
  });
});

describe('words of a post', () => {
  const people = [
    { userId: '1', name: 'Asha' },
    { userId: '2', name: 'Asha Mehta' },
  ];
  it('finds people, hashtags and links, and keeps every letter', () => {
    const text = 'Hi @Asha Mehta and @Asha, see https://a.co/x#y. #Win #1 a@b.c';
    const parts = hubTextParts(text, people);
    expect(parts.map((p) => p.text).join('')).toBe(text);
    expect(parts.filter((p) => p.t !== 'text')).toEqual([
      { t: 'person', text: '@Asha Mehta', userId: '2' },
      { t: 'person', text: '@Asha', userId: '1' },
      { t: 'link', text: 'https://a.co/x#y' },
      { t: 'tag', text: '#Win' },
    ]);
  });
  it('knows when a name is being typed', () => {
    expect(hubMentionQuery('Hi @as', 6)).toEqual({ start: 3, query: 'as' });
    expect(hubMentionQuery('a@b', 3)).toBeNull();
  });
});
