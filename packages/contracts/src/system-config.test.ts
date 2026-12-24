import { describe, expect, it } from 'vitest';
import { movedIds, previewMenu } from './system-config.js';

describe('movedIds', () => {
  it('marks only what was moved', () => {
    expect([...movedIds(['a', 'b', 'c', 'd'], ['a', 'd', 'b', 'c'])]).toEqual(['d']);
    expect([...movedIds(['a', 'b', 'c'], ['a', 'b', 'c'])]).toEqual([]);
    // Something gone or new moved nothing.
    expect([...movedIds(['a', 'b', 'c'], ['a', 'c', 'x'])]).toEqual([]);
  });
});

describe('previewMenu', () => {
  it('uses the console’s names and order, and leaves out what is hidden or off', () => {
    const off = { access: 'off' as const };
    const menu = previewMenu(
      { 'professional.contacts': off },
      {
        calls: { label: 'Phone', order: 1, hidden: false },
        projects: { label: null, order: null, hidden: true },
        messages: { label: null, order: 2, hidden: true },
      },
    ).filter((s) => s.side === 'work');
    expect(menu.slice(0, 2).map((s) => s.label)).toEqual(['Phone', 'Messages']);
    expect(menu.map((s) => s.id)).not.toContain('contacts');
    expect(menu.map((s) => s.id)).not.toContain('projects');
  });
});
