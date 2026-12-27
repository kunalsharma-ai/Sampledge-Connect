import type { Project } from '@sampledge/contracts';
import { describe, expect, it } from 'vitest';
import { canEditProject, filterProjects, isLastAdmin } from './projects';

const p = (over: Partial<Project>): Project => ({
  projectId: 'p',
  name: 'Brand tracker',
  description: '',
  status: 'active',
  source: 'connect',
  externalId: null,
  url: null,
  conversationId: 'c',
  ownerIds: ['me'],
  members: [{ userId: 'me', role: 'admin' }],
  myRole: 'admin',
  canManage: true,
  dueAt: null,
  milestones: [],
  openTasks: 0,
  overdueTasks: 0,
  pendingApprovals: 0,
  createdAt: '2026-12-27T00:00:00.000Z',
  updatedAt: '2026-12-27T00:00:00.000Z',
  ...over,
});

describe('projects', () => {
  it('filters by progress, source and words', () => {
    const all = [
      p({ projectId: '1' }),
      p({ projectId: '2', status: 'completed' }),
      p({ projectId: '3', source: 'samptrek', name: 'Panel refresh' }),
    ];
    const ids = (f: Parameters<typeof filterProjects>[1], q = '') =>
      filterProjects(all, f, q).map((x) => x.projectId);
    expect(ids('open')).toEqual(['1', '3']);
    expect(ids('connect')).toEqual(['1', '2']);
    expect(ids('samptrek')).toEqual(['3']);
    expect(ids('all', ' panel ')).toEqual(['3']);
  });

  it('lets owners and organization admins edit, never a Samptrek project', () => {
    expect(canEditProject(p({}), 'me', false)).toBe(true);
    expect(canEditProject(p({}), 'other', false)).toBe(false);
    expect(canEditProject(p({}), 'other', true)).toBe(true);
    expect(canEditProject(p({ source: 'samptrek' }), 'me', true)).toBe(false);
  });

  it('keeps the last admin in place', () => {
    const two = p({
      members: [
        { userId: 'me', role: 'admin' },
        { userId: 'b', role: 'member' },
      ],
    });
    expect(isLastAdmin(two, 'me')).toBe(true);
    expect(isLastAdmin(two, 'b')).toBe(false);
  });
});
