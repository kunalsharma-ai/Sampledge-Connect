import { describe, expect, it } from 'vitest';
import {
  LOOP_TEMPLATES,
  LOOP_TYPES,
  LoopOpError,
  applyLoopOps,
  canDoLoopOp,
  loopNextCheck,
  loopOf,
  loopPlainText,
  loopProgress,
  loopRecordFromDraft,
  loopTableToText,
  newLoopDraft,
  overlayLoop,
  parsePastedGrid,
  publicLoop,
  type LoopRecord,
} from './loop.js';

const now = new Date('2026-12-21T10:00:00Z');
const later = (s: number) => new Date(now.getTime() + s * 1000);
const A = 'alice';
const B = 'bob';
const C = 'cara';
const members = [A, B, C];

function make(
  type: Parameters<typeof newLoopDraft>[0],
  patch: Record<string, unknown> = {},
): LoopRecord {
  return loopRecordFromDraft({ ...newLoopDraft(type), ...patch } as never, {
    componentId: 'comp1',
    userId: A,
    now,
    members,
  });
}

function err(fn: () => unknown): LoopOpError {
  try {
    fn();
  } catch (e) {
    if (e instanceof LoopOpError) return e;
    throw e;
  }
  throw new Error('expected a LoopOpError');
}

describe('loop components', () => {
  it('every type builds from its starter and round-trips through the public view', () => {
    for (const t of LOOP_TYPES) {
      const r = make(t);
      expect(r.version).toBe(1);
      const v = publicLoop(r, now);
      expect(loopOf({ metadata: { loop: v } })?.type).toBe(t);
      expect(loopPlainText(v)).toContain('🧩');
    }
    for (const tpl of LOOP_TEMPLATES)
      expect(() =>
        loopRecordFromDraft(tpl.build(), { componentId: 'x', userId: A, now }),
      ).not.toThrow();
  });

  it('table: rows, columns, cells, sort and copy', () => {
    let r = make('table');
    const [c1, c2] = r.columns;
    const rows = r.items.map((i) => i.id);
    r = applyLoopOps(
      r,
      [
        { op: 'set', item: rows[0]!, key: c1!.id, value: 'Pear' },
        { op: 'set', item: rows[1]!, key: c1!.id, value: 'apple' },
        { op: 'set', item: rows[2]!, key: c1!.id, value: 'Fig' },
        { op: 'col_set', col: c2!.id, name: 'Qty' },
        { op: 'col_add', col: 'c9', name: 'Notes', after: null },
        { op: 'insert', item: 'r4', after: rows[0]!, cells: { [c1!.id]: 'banana' } },
      ],
      B,
      later(1),
    ).record;
    expect(r.columns[0]!.id).toBe('c9');
    expect(r.items.map((i) => i.cells[c1!.id])).toEqual(['Pear', 'banana', 'apple', 'Fig']);
    expect(r.items[1]!.cells.c9).toBe('');
    r = applyLoopOps(r, [{ op: 'sort', key: c1!.id, dir: 'asc' }], B, later(2)).record;
    expect(r.items.map((i) => i.cells[c1!.id])).toEqual(['apple', 'banana', 'Fig', 'Pear']);
    r = applyLoopOps(r, [{ op: 'col_delete', col: 'c9' }], B, later(3)).record;
    expect(loopTableToText(publicLoop(r)).split('\n')[0]).toBe('Column 1\tQty\tColumn 3');
    expect(r.contributors).toEqual([A, B]);
    expect(
      err(() =>
        applyLoopOps(
          r,
          [
            { op: 'col_delete', col: c1!.id },
            { op: 'col_delete', col: c2!.id },
            { op: 'col_delete', col: r.columns[2]!.id },
          ],
          B,
          now,
        ),
      ).code,
    ).toBe('invalid');
  });

  it('text edits from a stale version are refused as conflicts; toggles merge', () => {
    let r = make('checklist');
    const id = r.items[0]!.id;
    const base = r.items[0]!.v.text ?? 0;
    r = applyLoopOps(
      r,
      [{ op: 'set', item: id, key: 'text', value: 'Bob’s words', base }],
      B,
      later(1),
    ).record;
    const e = err(() =>
      applyLoopOps(
        r,
        [{ op: 'set', item: id, key: 'text', value: 'Cara’s words', base }],
        C,
        later(2),
      ),
    );
    expect(e.code).toBe('conflict');
    expect(e.details).toMatchObject({ item: id, key: 'text', value: 'Bob’s words', by: B });
    // Bob keeps typing from the same starting point: his own edits never conflict.
    r = applyLoopOps(
      r,
      [{ op: 'set', item: id, key: 'text', value: 'Bob’s words 2', base }],
      B,
      later(1),
    ).record;
    expect(r.items[0]!.cells.text).toBe('Bob’s words 2');
    // Same value is not a conflict; toggles don't need a base.
    r = applyLoopOps(r, [{ op: 'set', item: id, key: 'done', value: true }], C, later(3)).record;
    expect(r.items[0]!.cells.done).toBe(true);
    // Nothing applies from a refused batch.
    const before = r.version;
    expect(() =>
      applyLoopOps(
        r,
        [
          { op: 'insert', item: 'n1', after: id },
          { op: 'set', item: id, key: 'text', value: 'x', base: 0 },
        ],
        C,
        later(4),
      ),
    ).toThrow();
    expect(r.version).toBe(before);
    expect(loopProgress(publicLoop(r))).toEqual({ done: 1, total: 1 });
  });

  it('retried batches apply once', () => {
    const r = make('bulleted');
    const once = applyLoopOps(
      r,
      [{ op: 'insert', item: 'x1', after: r.items[0]!.id, cells: { text: 'hi' } }],
      B,
      now,
      { opId: 'op-123456' },
    );
    const twice = applyLoopOps(once.record, [{ op: 'insert', item: 'x2', after: null }], B, now, {
      opId: 'op-123456',
    });
    expect(twice.duplicate).toBe(true);
    expect(twice.record.items).toHaveLength(2);
  });

  it('lists nest, move, delete and restore', () => {
    let r = make('bulleted');
    const a = r.items[0]!.id;
    r = applyLoopOps(
      r,
      [
        { op: 'insert', item: 'b', after: a, cells: { text: 'B' } },
        { op: 'insert', item: 'c', after: 'b', cells: { text: 'C' } },
        { op: 'indent', item: 'b', indent: 3 },
        { op: 'indent', item: a, indent: 2 },
        { op: 'bullet', value: 'arrow' },
      ],
      A,
      now,
    ).record;
    expect(r.items.map((i) => i.indent)).toEqual([0, 1, 0]);
    r = applyLoopOps(
      r,
      [
        { op: 'move', item: 'c', after: null },
        { op: 'delete', item: 'b' },
      ],
      B,
      now,
    ).record;
    expect(r.items.map((i) => i.id)).toEqual(['c', a]);
    expect(publicLoop(r).deleted[0]).toMatchObject({ id: 'b', label: 'B', deletedBy: B });
    r = applyLoopOps(r, [{ op: 'restore', item: 'b' }], C, now).record;
    expect(r.items.map((i) => i.id)).toEqual(['c', a, 'b']);
    expect(
      err(() => applyLoopOps(r, [{ op: 'set', item: 'zzz', key: 'text', value: '' }], C, now)).code,
    ).toBe('gone');
  });

  it('permissions: selected, creator, view; assignees and tickers can still take part', () => {
    let r = make('tasks');
    const t = r.items[0]!.id;
    r = applyLoopOps(r, [{ op: 'set', item: t, key: 'assignee', value: B }], A, now).record;
    r = applyLoopOps(r, [{ op: 'perm', mode: 'creator', editors: [] }], A, now).record;
    expect(
      err(() => applyLoopOps(r, [{ op: 'set', item: t, key: 'title', value: 'x' }], B, now)).code,
    ).toBe('forbidden');
    // The assignee updates their own task's status.
    r = applyLoopOps(r, [{ op: 'set', item: t, key: 'status', value: 'completed' }], B, now).record;
    expect(r.items[0]!.cells.done).toBe(true);
    expect(
      err(() => applyLoopOps(r, [{ op: 'set', item: t, key: 'status', value: 'on_hold' }], C, now))
        .code,
    ).toBe('forbidden');
    expect(
      err(() => applyLoopOps(r, [{ op: 'perm', mode: 'everyone', editors: [] }], B, now)).code,
    ).toBe('forbidden');
    r = applyLoopOps(r, [{ op: 'perm', mode: 'selected', editors: [C, 'stranger'] }], A, now, {
      members,
    }).record;
    expect(r.permissions.editors).toEqual([C]);
    expect(canDoLoopOp(r, C, { op: 'insert', item: 'z', after: null })).toBe(true);
    r = applyLoopOps(r, [{ op: 'perm', mode: 'view', editors: [] }], A, now).record;
    expect(canDoLoopOp(r, A, { op: 'insert', item: 'z', after: null })).toBe(false);
    expect(canDoLoopOp(r, A, { op: 'perm', mode: 'everyone' })).toBe(true);
    // Only people in the chat can be assigned.
    r = applyLoopOps(r, [{ op: 'perm', mode: 'everyone', editors: [] }], A, now).record;
    expect(
      err(() =>
        applyLoopOps(r, [{ op: 'set', item: t, key: 'assignee', value: 'stranger' }], A, now, {
          members,
        }),
      ).code,
    ).toBe('invalid');
  });

  it('task events: assignment, completion and status', () => {
    const r = make('tasks');
    const t = r.items[0]!.id;
    const res = applyLoopOps(
      r,
      [
        { op: 'set', item: t, key: 'title', value: 'Ship it' },
        { op: 'set', item: t, key: 'assignee', value: B },
        { op: 'set', item: t, key: 'done', value: true },
      ],
      A,
      now,
    );
    expect(res.events.map((e) => e.kind)).toEqual(['edited', 'assigned', 'checked']);
    expect(res.record.items[0]!.cells.status).toBe('completed');
    expect(res.changes[1]).toMatchObject({
      label: 'changed Assigned to',
      subject: 'Ship it',
      before: null,
      after: B,
    });
  });

  it('voting: single/multiple, change rules, anonymous, deadline, close', () => {
    let r = make('voting', {
      voting: { anonymous: true, allowChange: false, deadline: later(3600).toISOString() },
    });
    const [o1, o2] = r.items.map((i) => i.id);
    r = applyLoopOps(r, [{ op: 'vote', options: [o1!] }], B, now).record;
    r = applyLoopOps(r, [{ op: 'vote', options: [o2!] }], C, now).record;
    expect(err(() => applyLoopOps(r, [{ op: 'vote', options: [o1!, o2!] }], A, now)).message).toBe(
      'Pick one option',
    );
    expect(err(() => applyLoopOps(r, [{ op: 'vote', options: [o2!] }], B, now)).message).toMatch(
      /can’t be changed/,
    );
    const v = publicLoop(r, now).voting!;
    expect(v.counts).toEqual({ [o1!]: 1, [o2!]: 1 });
    expect(v.voters[o1!]).toEqual([]);
    expect(v.totalVoters).toBe(2);
    // After the deadline it's closed.
    expect(publicLoop(r, later(4000)).voting!.closedAt).toBe(later(3600).toISOString());
    expect(err(() => applyLoopOps(r, [{ op: 'vote', options: [o1!] }], A, later(4000))).code).toBe(
      'closed',
    );
    // Hidden results until close.
    r = make('voting', { voting: { showResults: 'after_close' } });
    r = applyLoopOps(r, [{ op: 'vote', options: [r.items[0]!.id] }], B, now).record;
    expect(publicLoop(r, now).voting!.counts).toBeNull();
    r = applyLoopOps(r, [{ op: 'close' }], A, now).record;
    expect(publicLoop(r, now).voting!.counts![r.items[0]!.id]).toBe(1);
    expect(err(() => applyLoopOps(r, [{ op: 'close' }], B, now)).code).toBe('forbidden');
    // Removing an option drops its votes.
    r = applyLoopOps(r, [{ op: 'reopen' }], A, now).record;
    r = applyLoopOps(r, [{ op: 'delete', item: r.items[0]!.id }], A, now).record;
    expect(publicLoop(r, now).voting!.totalVoters).toBe(0);
  });

  it('voting: who can add options', () => {
    let r = make('voting', {
      permissions: { mode: 'creator', editors: [] },
      voting: { addOptions: 'everyone' },
    });
    expect(canDoLoopOp(r, B, { op: 'insert', item: 'n', after: null })).toBe(true);
    r = applyLoopOps(r, [{ op: 'vote_rules', rules: { addOptions: 'creator' } }], A, now).record;
    expect(canDoLoopOp(r, B, { op: 'insert', item: 'n', after: null })).toBe(false);
    expect(canDoLoopOp(r, B, { op: 'vote', options: [] })).toBe(true);
  });

  it('forms: answers, required questions, private results', () => {
    let r = make('form', { form: { results: 'creator' } });
    const q = r.items[0]!.id;
    r = applyLoopOps(
      r,
      [
        { op: 'set', item: q, key: 'question', value: 'Colour?' },
        { op: 'set', item: q, key: 'kind', value: 'choice' },
        { op: 'set', item: q, key: 'choices', value: 'Red, Green' },
        { op: 'set', item: q, key: 'required', value: true },
      ],
      A,
      now,
    ).record;
    expect(err(() => applyLoopOps(r, [{ op: 'respond', answers: {} }], B, now)).message).toMatch(
      /Answer/,
    );
    expect(
      err(() => applyLoopOps(r, [{ op: 'respond', answers: { [q]: 'Blue' } }], B, now)).code,
    ).toBe('invalid');
    r = applyLoopOps(r, [{ op: 'respond', answers: { [q]: 'Green' } }], B, now).record;
    const v = publicLoop(r, now).form!;
    expect(v.responses).toBeNull();
    expect(v.respondents).toEqual([B]);
  });

  it('reminders: next check for due tasks and voting deadlines', () => {
    let r = make('tasks');
    expect(loopNextCheck(r, now)).toBeNull();
    const t = r.items[0]!.id;
    r = applyLoopOps(
      r,
      [
        { op: 'set', item: t, key: 'assignee', value: B },
        { op: 'set', item: t, key: 'due', value: '2026-12-23' },
      ],
      A,
      now,
    ).record;
    expect(loopNextCheck(r, now)?.toISOString()).toBe('2026-12-22T23:59:59.000Z');
    r.reminded.push(`due:${t}:2026-12-23`);
    expect(loopNextCheck(r, now)).toBeNull();
    const v = make('voting', { voting: { deadline: later(7200).toISOString() } });
    expect(loopNextCheck(v, now)?.getTime()).toBe(later(3600).getTime());
  });

  it('overlay shows queued changes on top of the server view', () => {
    const r = make('checklist');
    const id = r.items[0]!.id;
    const view = publicLoop(r, now);
    const shown = overlayLoop(
      view,
      [
        { ops: [{ op: 'set', item: id, key: 'done', value: true }] },
        { ops: [{ op: 'set', item: 'gone', key: 'text', value: 'x' }] },
      ],
      B,
      now,
    );
    expect(shown.items[0]!.cells.done).toBe(true);
    expect(view.items[0]!.cells.done).toBe(false);
  });

  it('pasted grids split on tabs, then commas', () => {
    expect(parsePastedGrid('a\tb\r\nc\td\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(parsePastedGrid('a, b\nc,d')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(parsePastedGrid('hello, world')).toEqual([['hello, world']]);
  });

  it('refuses oversized content', () => {
    let r = make('table');
    const big = 'x'.repeat(2000);
    const ops = Array.from({ length: 80 }, (_, i) => ({
      op: 'insert' as const,
      item: `r${i}`,
      after: null,
      cells: { [r.columns[0]!.id]: big, [r.columns[1]!.id]: big, [r.columns[2]!.id]: big },
    }));
    r = applyLoopOps(r, ops, A, now).record;
    expect(
      err(() =>
        applyLoopOps(
          r,
          ops.map((o) => ({ ...o, item: `s${o.item}` })),
          A,
          now,
        ),
      ).message,
    ).toMatch(/full/);
  });
});
