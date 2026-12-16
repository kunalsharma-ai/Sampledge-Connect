import type { WorkflowStep } from '@sampledge/contracts';

/**
 * Editing a workflow's steps (docs/automation.md). Steps are stored flat; each points to the
 * next one, and an If step to the first step of each branch. A "slot" is one of those pointers:
 * where a step can be put.
 */
export type Slot = { kind: 'start' } | { kind: 'next' | 'yes' | 'no'; of: string };
export interface Graph {
  start: string | null;
  steps: WorkflowStep[];
}

export const slotKey = (s: Slot) => (s.kind === 'start' ? 'start' : `${s.kind}:${s.of}`);

export function newStepId(steps: WorkflowStep[]): string {
  const used = new Set(steps.map((s) => s.id));
  for (let i = steps.length + 1; ; i++) if (!used.has(`s${i}`)) return `s${i}`;
}

export function getSlot(g: Graph, slot: Slot): string | null {
  if (slot.kind === 'start') return g.start;
  const s = g.steps.find((x) => x.id === slot.of);
  if (!s) return null;
  if (slot.kind === 'next') return s.next;
  return s.type === 'if' ? s[slot.kind] : null;
}

function setSlot(g: Graph, slot: Slot, id: string | null): Graph {
  if (slot.kind === 'start') return { ...g, start: id };
  return {
    ...g,
    steps: g.steps.map((s) =>
      s.id !== slot.of
        ? s
        : slot.kind === 'next'
          ? { ...s, next: id }
          : s.type === 'if'
            ? { ...s, [slot.kind]: id }
            : s,
    ),
  };
}

/** The slot that points to a step. */
export function slotOf(g: Graph, id: string): Slot | null {
  if (g.start === id) return { kind: 'start' };
  for (const s of g.steps) {
    if (s.next === id) return { kind: 'next', of: s.id };
    if (s.type === 'if' && s.yes === id) return { kind: 'yes', of: s.id };
    if (s.type === 'if' && s.no === id) return { kind: 'no', of: s.id };
  }
  return null;
}

/** The steps in a chain, in order. */
export function chain(g: Graph, from: string | null): WorkflowStep[] {
  const out: WorkflowStep[] = [];
  const seen = new Set<string>();
  let cur = from;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const s = g.steps.find((x) => x.id === cur);
    if (!s) break;
    out.push(s);
    cur = s.next;
  }
  return out;
}

/** A step and everything inside its branches (not the steps after it). */
export function subtree(g: Graph, id: string): Set<string> {
  const out = new Set<string>([id]);
  const s = g.steps.find((x) => x.id === id);
  if (s?.type === 'if')
    for (const b of [s.yes, s.no])
      for (const x of chain(g, b)) for (const y of subtree(g, x.id)) out.add(y);
  return out;
}

export function insert(g: Graph, slot: Slot, step: WorkflowStep): Graph {
  const after = getSlot(g, slot);
  return setSlot({ ...g, steps: [...g.steps, { ...step, next: after }] }, slot, step.id);
}

/** Takes a step out of its chain (its branches stay with it). */
function detach(g: Graph, id: string): Graph {
  const slot = slotOf(g, id);
  const s = g.steps.find((x) => x.id === id);
  if (!slot || !s) return g;
  const g2 = setSlot(g, slot, s.next);
  return { ...g2, steps: g2.steps.map((x) => (x.id === id ? { ...x, next: null } : x)) };
}

/** Deletes a step; an If step goes with its branches. */
export function remove(g: Graph, id: string): Graph {
  const gone = subtree(g, id);
  const d = detach(g, id);
  return { ...d, steps: d.steps.filter((s) => !gone.has(s.id)) };
}

/** Whether a step may be dropped into a slot (not into itself or its own branches). */
export function canMove(g: Graph, id: string, slot: Slot): boolean {
  if (slot.kind !== 'start' && subtree(g, id).has(slot.of)) return false;
  return getSlot(g, slot) !== id;
}

export function move(g: Graph, id: string, slot: Slot): Graph {
  if (!canMove(g, id, slot)) return g;
  const d = detach(g, id);
  const s = d.steps.find((x) => x.id === id)!;
  return insert({ ...d, steps: d.steps.filter((x) => x.id !== id) }, slot, s);
}

export function replace(g: Graph, step: WorkflowStep): Graph {
  return { ...g, steps: g.steps.map((s) => (s.id === step.id ? step : s)) };
}
