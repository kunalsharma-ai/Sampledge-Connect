import { describe, expect, it } from 'vitest';
import { openNodeDriver } from '../test/nodeDriver';
import { migrate } from './migrations';
import { WorkStore } from './work';

describe('celebrations queue', () => {
  it('keeps every wish, in order, until it is sent', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const work = new WorkStore(db, 'u1');
    const wish = (text: string) =>
      work.enqueue({
        kind: 'celebrations.act',
        method: 'POST',
        path: '/v1/celebrations/birthdays/u2/wishes',
        body: { kind: 'message', text },
        label: 'Birthday wish',
      });
    await wish('Happy birthday!');
    await wish('Have a great year');
    const pending = await work.pendingCelebrations();
    expect(pending.map((a) => (a.body as { text: string }).text)).toEqual([
      'Happy birthday!',
      'Have a great year',
    ]);
    const first = await work.next();
    expect(first?.input).toMatchObject({ kind: 'celebrations.act' });
    await work.complete((await work.claim(first!.id))!);
    expect(await work.pendingCelebrations()).toHaveLength(1);
  });

  it('queues Help center questions too', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const work = new WorkStore(db, 'u1');
    await work.enqueue({
      kind: 'support.act',
      method: 'POST',
      path: '/v1/support/queries',
      body: {},
      label: 'Ask',
    });
    expect(await work.pendingSupport()).toHaveLength(1);
  });
});
