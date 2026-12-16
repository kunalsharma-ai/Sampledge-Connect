import { describe, expect, it } from 'vitest';
import {
  CreateProspectSchema,
  findOutsideLinks,
  formatPlace,
  inviteMessages,
  normalizeLinkedinUrl,
} from './discovery.js';
import { recentSearchKey, searchWords } from './discovery.js';

describe('people discovery helpers', () => {
  it('builds LinkedIn and Google search links from what you know', () => {
    const l = findOutsideLinks({ name: 'Meera Shah', title: 'CFO', company: 'Globex' })!;
    expect(l.linkedin).toBe(
      'https://www.linkedin.com/search/results/people/?keywords=Meera%20Shah%20CFO%20Globex',
    );
    expect(decodeURIComponent(l.google)).toContain('site:linkedin.com/in "Meera Shah" CFO Globex');
    expect(findOutsideLinks({ name: '  ' })).toBeNull();
  });

  it('keeps only LinkedIn profile links', () => {
    expect(normalizeLinkedinUrl('linkedin.com/in/meera-shah/')).toBe(
      'https://www.linkedin.com/in/meera-shah',
    );
    expect(normalizeLinkedinUrl('https://in.linkedin.com/in/ravi?trk=x')).toBe(
      'https://www.linkedin.com/in/ravi',
    );
    expect(normalizeLinkedinUrl('https://linkedin.com/company/globex')).toBeNull();
    expect(normalizeLinkedinUrl('https://evil.example/in/x')).toBeNull();
    expect(
      CreateProspectSchema.safeParse({
        clientActionId: '0190a5b2-7c3e-7b1a-8f00-000000000001',
        name: 'Meera',
        linkedinUrl: '',
      }).success,
    ).toBe(true);
  });

  it('writes invite messages that fit each app', () => {
    const m = inviteMessages('Ava Patel', 'https://sampconnect.example/join/n/abc', 'Meera Shah');
    expect(m.linkedin.length).toBeLessThanOrEqual(300);
    expect(m.linkedin.startsWith('Hi Meera')).toBe(true);
    expect(m.email.subject).toBe('Ava Patel invited you to SampConnect');
    for (const t of [m.whatsapp, m.sms, m.other, m.email.body])
      expect(t).toContain('https://sampconnect.example/join/n/abc');
    expect(m.linkedin.includes('https://sampconnect.example/join/n/abc')).toBe(true);
  });

  it('formats a place', () => {
    expect(formatPlace({ city: 'Pune', region: 'Maharashtra', country: 'IN' })).toBe(
      'Pune, Maharashtra, India',
    );
    expect(formatPlace({ city: null, region: null, country: null })).toBeNull();
  });
});

describe('people search bar words', () => {
  it('splits words, drops @ and one-letter words, keeps at most four', () => {
    expect(searchWords('@ava')).toEqual(['ava']);
    expect(searchWords('Product  Manager, Pune')).toEqual(['product', 'manager', 'pune']);
    expect(searchWords('a b')).toEqual([]);
    expect(searchWords('one two three four five')).toHaveLength(4);
  });
  it('keys recent searches so repeats move to the top', () => {
    expect(recentSearchKey({ query: ' Product  Globex ' })).toBe('q:product globex');
    expect(recentSearchKey({ userId: 'abc' })).toBe('p:abc');
  });
});
