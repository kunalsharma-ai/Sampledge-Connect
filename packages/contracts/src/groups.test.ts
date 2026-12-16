import { describe, expect, it } from 'vitest';
import { SetGroupIconRequestSchema, groupAllows, seenSummary } from './groups.js';

describe('group permissions', () => {
  it('admins can always; members only when allowed', () => {
    expect(groupAllows(undefined, 'moderator', 'editInfo')).toBe(true);
    expect(groupAllows(undefined, 'member', 'editInfo')).toBe(false);
    expect(groupAllows(undefined, 'member', 'sendMessages')).toBe(true);
    expect(groupAllows({ addMembers: 'everyone' }, 'member', 'addMembers')).toBe(true);
    expect(groupAllows({ sendMessages: 'admins' }, 'member', 'sendMessages')).toBe(false);
    expect(groupAllows(undefined, null, 'sendMessages')).toBe(false);
  });
});

describe('group icon', () => {
  it('takes emoji (incl. flags and families), not words', () => {
    for (const emoji of ['🏖️', '🇮🇳', '👨‍👩‍👧‍👦', '❤️'])
      expect(
        SetGroupIconRequestSchema.safeParse({ kind: 'emoji', emoji, color: 'ocean' }).success,
      ).toBe(true);
    expect(
      SetGroupIconRequestSchema.safeParse({ kind: 'emoji', emoji: 'hi', color: 'ocean' }).success,
    ).toBe(false);
    expect(
      SetGroupIconRequestSchema.safeParse({ kind: 'emoji', emoji: '🎉', color: 'pink' }).success,
    ).toBe(false);
  });
});

describe('seen summary', () => {
  it('counts readers', () => {
    expect(seenSummary({ read: [{ userId: 'a', at: null }], delivered: [], waiting: ['b'] })).toBe(
      'Seen by 1 of 2',
    );
    expect(seenSummary({ read: [{ userId: 'a', at: null }], delivered: [], waiting: [] })).toBe(
      'Seen',
    );
  });
});
