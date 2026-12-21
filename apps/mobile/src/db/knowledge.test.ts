import { describe, expect, it } from 'vitest';
import { openNodeDriver } from '../test/nodeDriver';
import { migrate } from './migrations';
import { WorkStore } from './work';

describe('Knowledge Hub queue', () => {
  it('keeps a quick note and its later edits, in order, until they are sent', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const work = new WorkStore(db, 'u1');
    const id = 'a'.repeat(24);
    const act = (body: Record<string, unknown>, label: string) =>
      work.enqueue({
        kind: 'kh.act',
        method: 'PUT',
        path: `/v1/knowledge/items/${id}`,
        body,
        label,
        itemId: id,
      });
    await act({ kind: 'note', title: 'Groceries', create: true }, 'New note');
    await act({ kind: 'note', title: 'Shopping' }, 'Rename');
    const pending = await work.pendingKnowledge();
    expect(pending.map((a) => a.label)).toEqual(['New note', 'Rename']);
    expect(pending.every((a) => a.itemId === id)).toBe(true);
    const first = await work.next();
    expect(first?.input).toMatchObject({ kind: 'kh.act', label: 'New note' });
    await work.complete((await work.claim(first!.id))!);
    expect(await work.pendingKnowledge()).toHaveLength(1);
  });
});
