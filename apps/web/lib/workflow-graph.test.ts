import { describe, expect, it } from 'vitest';
import { stepProblems, type WorkflowStep } from '@sampledge/contracts';
import { chain, insert, move, remove, subtree, type Graph } from './workflow-graph';

const wait = (id: string): WorkflowStep => ({
  id,
  next: null,
  type: 'wait',
  amount: 1,
  unit: 'days',
});
const ifs = (id: string): WorkflowStep => ({
  id,
  next: null,
  type: 'if',
  match: 'all',
  conditions: [{ kind: 'has_owner', value: '', negate: false }],
  yes: null,
  no: null,
});
const ids = (g: Graph, from = g.start) => chain(g, from).map((s) => s.id);

describe('workflow graph', () => {
  let g: Graph = { start: null, steps: [] };
  it('inserts at the start, after a step and inside branches', () => {
    g = insert(g, { kind: 'start' }, wait('a'));
    g = insert(g, { kind: 'next', of: 'a' }, ifs('b'));
    g = insert(g, { kind: 'next', of: 'b' }, wait('c'));
    g = insert(g, { kind: 'yes', of: 'b' }, wait('y1'));
    g = insert(g, { kind: 'no', of: 'b' }, wait('n1'));
    g = insert(g, { kind: 'next', of: 'y1' }, wait('y2'));
    expect(ids(g)).toEqual(['a', 'b', 'c']);
    expect(ids(g, 'y1')).toEqual(['y1', 'y2']);
    expect([...subtree(g, 'b')].sort()).toEqual(['b', 'n1', 'y1', 'y2']);
    expect(stepProblems(g.start, g.steps)).toEqual([]);
  });
  it('moves a step (and an If with its branches), never into itself', () => {
    let m = move(g, 'c', { kind: 'start' });
    expect(ids(m)).toEqual(['c', 'a', 'b']);
    m = move(m, 'y2', { kind: 'no', of: 'b' });
    expect(ids(m, 'y1')).toEqual(['y1']);
    expect(ids(m, 'y2')).toEqual(['y2', 'n1']);
    expect(move(g, 'b', { kind: 'next', of: 'y1' })).toBe(g);
    expect(stepProblems(m.start, m.steps)).toEqual([]);
  });
  it('removes an If with everything in its branches', () => {
    const r = remove(g, 'b');
    expect(ids(r)).toEqual(['a', 'c']);
    expect(r.steps.map((s) => s.id).sort()).toEqual(['a', 'c']);
    expect(stepProblems(r.start, r.steps)).toEqual([]);
  });
});
