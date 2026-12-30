import { describe, expect, it } from 'vitest';
import type { LiveNowPerson } from '@sampledge/contracts';
import { NO_FILTERS, afterBeat, joined, liveQuery } from './live-now';

const one = (id: string, status = 'available') =>
  ({
    person: { userId: id },
    live: { status, activity: null, recent: false },
  }) as never as LiveNowPerson;
const ids = (l: LiveNowPerson[]) => l.map((p) => p.person.userId);

describe('LIVE NOW on the screen', () => {
  it('asks only for what was chosen', () => {
    expect(liveQuery(NO_FILTERS)).toBe('group=all');
    expect(liveQuery({ ...NO_FILTERS, q: 'ä b', country: 'in' })).toBe(
      'group=all&q=%C3%A4+b&country=in',
    );
  });
  it('shows nobody twice when people move between pages', () => {
    expect(ids(joined([one('a'), one('b')], [one('b'), one('c')]))).toEqual(['a', 'b', 'c']);
  });
  it('a beat changes who changed, names who is gone, and leaves the rest alone', () => {
    const list = [one('a'), one('b'), one('c'), one('d')];
    const r = afterBeat(
      list,
      {
        a: { status: 'busy', activity: null, recent: false },
        b: null,
        c: { status: 'offline', activity: null, recent: true },
      },
      'all',
    );
    expect(r.items[0]!.live.status).toBe('busy');
    expect(r.gone).toEqual(['b', 'c']);
    expect(r.items[3]).toBe(list[3]);
  });
});
