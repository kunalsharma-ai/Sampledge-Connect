import { describe, expect, it } from 'vitest';
import { CREATE_ACTIONS, createActionsFor } from './createActions';

describe('create actions', () => {
  it('has unique ids and routes for every entry', () => {
    const ids = CREATE_ACTIONS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of CREATE_ACTIONS) expect(a.href.startsWith('/')).toBe(true);
  });

  it('keeps work modules out of the personal space and common ones in both', () => {
    const net = createActionsFor('network').map((a) => a.id);
    const work = createActionsFor('work').map((a) => a.id);
    expect(net).not.toContain('meeting');
    expect(net).not.toContain('task');
    expect(net).toContain('chat');
    expect(work).toContain('chat');
    expect(work).toContain('story');
  });

  it('hides server-only entries in the offline demo', () => {
    const demo = createActionsFor('work', true).map((a) => a.id);
    expect(demo).not.toContain('story');
    expect(demo).not.toContain('feedback');
  });
});
