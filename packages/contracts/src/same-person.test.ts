import { describe, expect, it } from 'vitest';
import {
  clashingNames,
  colleagueKey,
  foldSamePerson,
  laterOf,
  type PersonChatRef,
} from './same-person.js';

const work = (id: string, other: string, kind = 'dm'): PersonChatRef => ({
  space: 'work',
  conversationId: id,
  kind,
  memberIds: ['w-me', other],
  me: 'w-me',
});
const net = (id: string, other: string, kind = 'dm'): PersonChatRef => ({
  space: 'network',
  conversationId: id,
  kind,
  memberIds: ['n-me', other],
  me: 'n-me',
});
// Om's and Simran's Network identities are linked from our organization; Riya is outside.
const colleagues = new Map([
  ['n-om', 'w-om'],
  ['n-simran', 'w-simran'],
]);

describe('one chat per person (docs/unified-app.md)', () => {
  it('keys work DMs on the person and Network DMs only for colleagues', () => {
    expect(colleagueKey(work('a', 'w-om'), colleagues)).toBe('w-om');
    expect(colleagueKey(net('b', 'n-om'), colleagues)).toBe('w-om');
    expect(colleagueKey(net('c', 'n-riya'), colleagues)).toBeNull();
    expect(colleagueKey(work('d', 'w-om', 'group'), colleagues)).toBeNull();
  });

  it('folds the Network chat of a colleague under their work chat', () => {
    const rows = [net('net-om', 'n-om'), work('work-om', 'w-om'), net('net-riya', 'n-riya')];
    const folded = foldSamePerson(rows, (r) => r, colleagues);
    expect(folded.map((f) => f.primary.conversationId)).toEqual(['work-om', 'net-riya']);
    expect(folded[0]!.twins.map((t) => t.conversationId)).toEqual(['net-om']);
  });

  it('keeps a colleague’s Network chat on its own when there is no work chat yet', () => {
    const folded = foldSamePerson([net('net-simran', 'n-simran')], (r) => r, colleagues);
    expect(folded).toHaveLength(1);
    expect(folded[0]!.twins).toEqual([]);
  });

  it('never merges two different people, even with no colleagues known', () => {
    const rows = [work('a', 'w-om'), net('b', 'n-om')];
    expect(foldSamePerson(rows, (r) => r, new Map())).toHaveLength(2);
  });

  it('folds the Social side of a group under its work group', () => {
    const social = { ...net('g-social', 'n-om', 'group'), socialOf: { conversationId: 'g-work' } };
    const rows = [social, work('g-other', 'w-om', 'group'), work('g-work', 'w-om', 'group')];
    const folded = foldSamePerson(rows, (r) => r, colleagues);
    expect(folded.map((f) => f.primary.conversationId)).toEqual(['g-work', 'g-other']);
    expect(folded[0]!.twins.map((t) => t.conversationId)).toEqual(['g-social']);
    // You left the work group: the Social side stands on its own.
    expect(foldSamePerson([social], (r) => r, colleagues)[0]!.primary).toBe(social);
  });

  it('marks names shared by two different people', () => {
    const clash = clashingNames([
      { title: 'Kunal Sharma', personKey: 'w-kunal' },
      { title: 'kunal sharma ', personKey: 'n-other-kunal' },
      { title: 'Om Prakash', personKey: 'w-om' },
      { title: 'Design team', personKey: null },
    ]);
    expect([...clash]).toEqual(['kunal sharma']);
  });

  it('picks the later time', () => {
    expect(laterOf('2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z')).toBe('2026-12-02T00:00:00Z');
    expect(laterOf(null, '2026-12-02T00:00:00Z')).toBe('2026-12-02T00:00:00Z');
    expect(laterOf(undefined, null)).toBeNull();
  });
});
