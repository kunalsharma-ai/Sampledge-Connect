import { describe, expect, it } from 'vitest';
import {
  contactCounts,
  contactMatches,
  contactSourceText,
  groupContacts,
  normaliseAddressBook,
  phoneMatches,
  type Contact,
} from './contacts.js';
import { profilePrivacyOf } from './profile.js';
import { toE164 } from './phone.js';

const c = (over: Partial<Contact>): Contact => ({
  userId: 'a'.repeat(24),
  displayName: 'Ravi Kumar',
  handle: 'ravi',
  avatarUrl: null,
  avatarColor: null,
  headline: null,
  department: null,
  mood: null,
  phone: '+919876543210',
  phoneHidden: false,
  sources: ['friend'],
  favourite: false,
  canMessage: true,
  canConnect: false,
  pending: null,
  ...over,
});

describe('contacts', () => {
  it('normalises numbers to E.164', () => {
    expect(toE164('+91 98765-43210')).toBe('+919876543210');
    expect(toE164('0091 98765 43210')).toBe('+919876543210');
    expect(toE164('098765 43210', 'IN')).toBe('+919876543210');
    expect(toE164('(415) 555-0100', 'US')).toBe('+14155550100');
    expect(toE164('12345')).toBeNull();
    expect(toE164('hello')).toBeNull();
    expect(normaliseAddressBook(['98765 43210', '+919876543210', 'x'], 'IN')).toEqual([
      '+919876543210',
    ]);
  });

  it('matches by name, Connect ID and the digits of a visible number', () => {
    const r = c({});
    expect(contactMatches(r, 'ravi')).toBe(true);
    expect(contactMatches(r, '@rav')).toBe(true);
    expect(contactMatches(r, '98765')).toBe(true);
    expect(contactMatches(r, '+91 98765 43210')).toBe(true);
    expect(contactMatches(r, '098765')).toBe(true);
    expect(contactMatches(r, '11111')).toBe(false);
    // A hidden number never matches.
    expect(contactMatches(c({ phone: null, phoneHidden: true }), '98765')).toBe(false);
    expect(phoneMatches('+919876543210', '98')).toBe(false);
  });

  it('groups A-Z with # last and counts filters', () => {
    const list = [
      c({ displayName: 'zoe', sources: ['follower'], phone: null }),
      c({ displayName: '9 Lives' }),
      c({ displayName: 'Ana', favourite: true, sources: ['connection', 'following'] }),
    ];
    expect(groupContacts(list).map((g) => g.letter)).toEqual(['A', 'Z', '#']);
    const n = contactCounts(list);
    expect(n.all).toBe(3);
    expect(n.favourites).toBe(1);
    expect(n.followers).toBe(1);
    expect(n.connections).toBe(2);
    expect(n.withPhone).toBe(2);
    expect(contactSourceText(c({ sources: ['friend', 'connection', 'follower'] }))).toBe(
      'Friend · Follows you',
    );
  });

  it('keeps the old "Email and phone" choice for the phone number', () => {
    expect(profilePrivacyOf({ contact: 'everyone' }).phone).toBe('everyone');
    expect(profilePrivacyOf({ contact: 'everyone', phone: 'nobody' }).phone).toBe('nobody');
    expect(profilePrivacyOf(null).phone).toBe('connections');
  });
});
