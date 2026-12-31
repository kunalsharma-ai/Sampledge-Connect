import type { Db } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { copyPlain, withSharedReads } from './shared-reads.js';

/** A stand-in for the driver: counts what reaches it, answers when told. */
function fake() {
  const docs = new Map<string, Record<string, unknown>>([
    ['a', { _id: 'a', n: 1, on: new Date(5) }],
  ]);
  let reads = 0;
  const col = {
    findOne: async (f: { _id: string }) => {
      reads++;
      const d = docs.get(f._id);
      await new Promise((r) => setTimeout(r, 5));
      return d ? { ...d } : null;
    },
    updateOne: async (f: { _id: string }, u: { $set: object }) => {
      await new Promise((r) => setTimeout(r, 2));
      docs.set(f._id, { ...docs.get(f._id)!, ...u.$set });
      return { modifiedCount: 1 };
    },
  };
  const raw = { collection: () => col } as unknown as Db;
  return { raw, reads: () => reads };
}

describe('shared reads', () => {
  it('asks once for the same thing at the same time, and gives everybody their own copy', async () => {
    const f = fake();
    const users = withSharedReads(f.raw, 0).collection<{ _id: string; n: number }>('users');
    const all = await Promise.all([1, 2, 3].map(() => users.findOne({ _id: 'a' })));
    expect(f.reads()).toBe(1);
    all[0]!.n = 99;
    expect(all[1]!.n).toBe(1);
    await users.findOne({ _id: 'a' });
    expect(f.reads()).toBe(2);
  });

  it('forgets as soon as something is written, also what was being read meanwhile', async () => {
    const f = fake();
    const users = withSharedReads(f.raw, 60_000).collection<{ _id: string; n: number }>('users');
    expect((await users.findOne({ _id: 'a' }))!.n).toBe(1);
    const before = users.findOne({ _id: 'a' });
    const write = users.updateOne({ _id: 'a' }, { $set: { n: 2 } });
    const during = users.findOne({ _id: 'a' });
    await write;
    expect((await users.findOne({ _id: 'a' }))!.n).toBe(2);
    await Promise.all([before, during]);
    expect((await users.findOne({ _id: 'a' }))!.n).toBe(2);
    const seen = f.reads();
    await users.findOne({ _id: 'a' });
    expect(f.reads()).toBe(seen);
  });

  it('leaves other collections and other questions alone', async () => {
    const f = fake();
    const db = withSharedReads(f.raw, 60_000);
    const q = { _id: { $in: ['a'] } } as never;
    await Promise.all([db.collection('users').findOne(q), db.collection('users').findOne(q)]);
    await Promise.all([1, 2].map(() => db.collection('messages').findOne({ _id: 'a' as never })));
    expect(f.reads()).toBe(4);
  });

  it('copies dates and refuses what it cannot copy', () => {
    const d = { at: new Date(3), list: [{ x: null }] };
    const c = copyPlain(d);
    expect(c).toEqual(d);
    expect(c.at).not.toBe(d.at);
    expect(() => copyPlain({ b: Buffer.from('x') })).toThrow();
  });
});
