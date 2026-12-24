import { describe, expect, it } from 'vitest';
import { accountState, directoryRows, type ManagedAccount } from './account-management.js';
import { orgRoleOf } from './workspace-admins.js';

const person = (p: Partial<ManagedAccount>): ManagedAccount =>
  ({
    userId: p.displayName,
    email: `${p.displayName}@x.test`,
    role: 'member',
    primary: false,
    state: 'active',
    title: null,
    department: null,
    groups: [],
    lastSeenAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...p,
  }) as ManagedAccount;

describe('hierarchy', () => {
  it('reads every stored role as one of the four standings', () => {
    expect(orgRoleOf({ role: 'owner' })).toBe('super_admin');
    expect(orgRoleOf({ role: 'admin', adminAccess: { level: 'full' } })).toBe('super_admin');
    expect(orgRoleOf({ role: 'admin', adminAccess: { level: 'custom' } })).toBe('admin');
    expect(orgRoleOf({ role: 'admin', adminAccess: null })).toBe('admin');
    expect(orgRoleOf({ role: 'member' })).toBe('member');
    expect(orgRoleOf({ role: 'guest' })).toBe('guest');
  });

  it('filters, searches and sorts one user directory', () => {
    const all = [
      person({ displayName: 'Zoe', role: 'super_admin', primary: true }),
      person({ displayName: 'Abe', role: 'super_admin' }),
      person({ displayName: 'Cy', groups: [{ id: 'g', name: 'Field team' }] }),
      person({ displayName: 'Di', state: 'invited' }),
      person({ displayName: 'Ed', state: 'suspended' }),
      person({ displayName: 'Flo', role: 'super_admin', state: 'archived' }),
    ];
    const names = (
      ...a: Parameters<typeof directoryRows> extends [unknown, ...infer R] ? R : never
    ) => directoryRows(all, ...a).map((x) => x.displayName);
    expect(names('all')).toEqual(['Abe', 'Cy', 'Di', 'Ed', 'Zoe']);
    expect(names('super_admin', '', 'role')).toEqual(['Zoe', 'Abe']);
    expect(names('invited')).toEqual(['Di']);
    expect(names('active')).toEqual(['Abe', 'Cy', 'Zoe']);
    expect(names('inactive')).toEqual(['Ed']);
    expect(names('archived')).toEqual(['Flo']);
    expect(names('all', 'field TEAM')).toEqual(['Cy']);
  });

  it('puts archived above every other state', () => {
    expect(accountState({ status: 'deactivated', removedAt: new Date() } as never)).toBe(
      'archived',
    );
    expect(accountState({ status: 'deactivated' })).toBe('deactivated');
  });
});
