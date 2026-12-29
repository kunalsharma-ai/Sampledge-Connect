import { describe, expect, it } from 'vitest';
import {
  InviteMemberRequestSchema,
  UpdateNetworkProfileSchema,
  UpdateProfileRequestSchema,
  UpdateRichProfileSchema,
  nameWithoutInternalRole,
  publicRole,
  withoutInternalRole,
} from './index.js';

describe('internal roles stay private', () => {
  it.each([
    ['Super Admin', ''],
    ['Primary Super Admin', ''],
    ['super-admin', ''],
    ['SUPERADMIN', ''],
    ['Admin', ''],
    ['Administrator', ''],
    ['Manager', ''],
    ['Executive', ''],
    ['Workspace owner', ''],
    ['Manager Workspace', ''],
    ['Super Admin Workspace · Sales', 'Sales'],
    ['Founder | Super Admin', 'Founder'],
    ['Super Admin, Founder', 'Founder'],
    ['Founder & Super Admin', 'Founder'],
    ['Founder (Super Admin)', 'Founder'],
    ['Super Admin at Frequent Research', 'Frequent Research'],
    ['Research lead · Admin · Delhi', 'Research lead · Delhi'],
  ])('%s → “%s”', (from, to) => expect(withoutInternalRole(from)).toBe(to));

  it.each([
    'Sales manager',
    'Account Executive',
    'Office administrator',
    'Manager, Retail',
    'Business owner',
    'I love admin work',
    'Chief Executive Officer (CEO)',
    '',
  ])('a profession stays: %s', (t) => expect(withoutInternalRole(t)).toBe(t));

  it('cleans names and never empties one', () => {
    expect(nameWithoutInternalRole('Kunal Sharma Super Admin')).toBe('Kunal Sharma');
    expect(nameWithoutInternalRole('Kunal Sharma (Super Admin)')).toBe('Kunal Sharma');
    expect(nameWithoutInternalRole('Kunal Sharma - Admin')).toBe('Kunal Sharma');
    expect(nameWithoutInternalRole('Admin')).toBe('Admin');
  });

  it('every way to save a title, headline or name goes through it', () => {
    expect(UpdateProfileRequestSchema.parse({ title: 'Super Admin' }).title).toBeNull();
    expect(UpdateRichProfileSchema.parse({ headline: 'Super Admin' }).headline).toBeNull();
    expect(UpdateNetworkProfileSchema.parse({ headline: 'Super Admin' }).headline).toBe('');
    expect(
      InviteMemberRequestSchema.parse({
        email: 'a@example.invalid',
        displayName: 'Asha Super Admin',
        title: 'Admin',
        role: 'admin',
      }),
    ).toMatchObject({ displayName: 'Asha', title: null, role: 'admin' });
  });

  it('others learn at most that somebody is a guest', () => {
    expect(['owner', 'admin', 'member', 'guest', null].map(publicRole)).toEqual([
      'member',
      'member',
      'member',
      'guest',
      'member',
    ]);
  });
});
