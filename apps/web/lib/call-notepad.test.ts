import { describe, expect, it } from 'vitest';
import { PAD_MIN, clampGeometry, mergeOp, type NotepadOp } from './call-notepad';

describe('call notepad save queue', () => {
  it('folds typing into one waiting create', () => {
    const create = {
      key: 'c1',
      op: 'create',
      body: { callId: 'call1', clientId: 'c1', kind: 'note', text: 'Hel', shared: true },
    } as unknown as NotepadOp;
    const more = { ...create, body: { text: 'Hello there' } } as unknown as NotepadOp;
    const q = mergeOp(mergeOp([], create), more);
    expect(q).toHaveLength(1);
    expect((q[0] as { body: { text: string; shared: boolean } }).body).toMatchObject({
      text: 'Hello there',
      shared: true,
    });
  });

  it('keeps the first revision an edit was based on', () => {
    const a = {
      key: 'note:n1',
      op: 'update',
      body: { text: 'a', revision: 3 },
    } as unknown as NotepadOp;
    const b = {
      key: 'note:n1',
      op: 'update',
      body: { text: 'ab', revision: 4 },
    } as unknown as NotepadOp;
    const q = mergeOp([a], b);
    expect((q[0] as { body: { text: string; revision: number } }).body).toEqual({
      text: 'ab',
      revision: 3,
    });
  });

  it('keeps separate notes separate', () => {
    const a = { key: 'note:n1', op: 'update', body: { text: 'a' } } as unknown as NotepadOp;
    const b = { key: 'note:n2', op: 'update', body: { text: 'b' } } as unknown as NotepadOp;
    expect(mergeOp([a], b)).toHaveLength(2);
  });
});

describe('notepad window', () => {
  it('stays on screen and never smaller than the minimum', () => {
    const g = clampGeometry({ x: 5000, y: -40, w: 10, h: 10 }, 1280, 800);
    expect(g.w).toBe(PAD_MIN.w);
    expect(g.h).toBe(PAD_MIN.h);
    expect(g.x + g.w).toBeLessThanOrEqual(1280 - 8);
    expect(g.y).toBe(8);
  });
  it('shrinks to a small screen', () => {
    const g = clampGeometry({ x: 0, y: 0, w: 900, h: 900 }, 500, 600);
    expect(g.w).toBe(484);
    expect(g.h).toBe(584);
  });
});
