import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRUSTED_WEBSITES,
  REMOVED_LINKS,
  asksForSecret,
  bareAddresses,
  isTrustedLink,
  misleadingText,
  splitRemoved,
} from './link-safety.js';
import { DEFAULT_SECURITY_POLICY, SecurityPolicySchema, WebsiteNameSchema } from './security.js';

const trusted = (u: string) => isTrustedLink(u, DEFAULT_TRUSTED_WEBSITES);

describe('trusted links open without a question', () => {
  it.each([
    'https://www.instagram.com/mia.chen/',
    'https://www.instagram.com/p/C1abcdEFgh/?igsh=MzRlODBiNWFlZA==&utm_source=qr',
    'https://www.facebook.com/permalink.php?story_fbid=pfbid02&id=1000&__cft__[0]=AZX',
    'https://m.facebook.com/story.php?id=12',
    'https://www.linkedin.com/in/mia-chen-1a2b/?originalSubdomain=in',
    'https://in.linkedin.com/company/example?trk=public',
    'https://x.com/mia/status/1234567890?s=20&t=abc',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=43s',
    'https://youtu.be/dQw4w9WgXcQ?si=Abc_1',
    'https://wa.me/919812345678?text=Hello%20there',
    'https://api.whatsapp.com/send?phone=919812345678',
    'https://t.me/s/some_channel',
    'https://www.india.gov.in/topics',
    'https://uidai.gov.in/',
    'https://www.cdc.gov/flu',
    'https://www.iitd.ac.in/',
    'https://www.amazon.in/dp/B0ABCDEF?tag=x-21',
    'https://www.myhealthopinions.com/login',
  ])('%s', (u) => expect(trusted(u)).toBe(true));

  it.each([
    'https://example-shop.in/offers',
    'https://instagram.com.login-check.top/',
    'https://instagram.com@evil.example/',
    'https://notinstagram.com/',
    'https://www.facebook.com/l.php?u=https%3A%2F%2Fevil.example%2F',
    'https://www.facebook.com/flx/warn/?u=evil.example',
    'https://l.instagram.com/?u=https%253A%252F%252Fevil.example',
    'https://www.linkedin.com/redir/redirect?url=evil.example%2Fx',
    'https://t.me/share/url?url=https://evil.example',
    'https://instagram.com:8443/',
    'https://sites.google.com/view/free-gift',
    'https://gov.example.com/',
    'javascript:alert(1)',
    'not a link',
  ])('not: %s', (u) => expect(trusted(u)).toBe(false));
});

describe('addresses without https', () => {
  it('finds websites and leaves the rest of the text alone', () => {
    const urls = (t: string) => bareAddresses(t).map((b) => b.url);
    expect(urls('go to evil.example/login?a=1, now')).toEqual(['https://evil.example/login?a=1']);
    for (const t of [
      'ravi.kumar@example.com',
      '+91 98123 45678',
      'version 1.2.3 is out',
      '@mia.chen',
      'https://evil.example/x.html',
      'price is 3.50',
      'const a = window?.b.c_d',
    ])
      expect(urls(t), t).toEqual([]);
  });
  it('is quick on hostile text', () => {
    for (const t of ['a.'.repeat(40_000), 'a-'.repeat(40_000), 'a'.repeat(80_000)]) {
      const at = performance.now();
      bareAddresses(t);
      expect(performance.now() - at).toBeLessThan(1500);
    }
  });
});

describe('what people read', () => {
  it('knows words that name another website than the link opens', () => {
    expect(misleadingText('www.instagram.com/mia', 'https://evil.example/')).toBe('instagram.com');
    expect(misleadingText('https://paypal.com', 'https://pay-pal.top/x')).toBe('paypal.com');
    expect(misleadingText('https://example.com/a…', 'https://www.example.com/abc')).toBeNull();
    expect(misleadingText('Click here', 'https://evil.example/')).toBeNull();
  });
  it('splits the signs of removed links from the words', () => {
    expect(splitRemoved(`Call 98123 45678 ${REMOVED_LINKS.fake} bye`)).toEqual([
      { text: 'Call 98123 45678 ' },
      { text: REMOVED_LINKS.fake, removed: 'fake' },
      { text: ' bye' },
    ]);
    expect(splitRemoved('hi')).toEqual([{ text: 'hi' }]);
  });
  it('reminds only when somebody asks for a code', () => {
    for (const t of [
      'please share the OTP',
      'otp batao',
      'What is the verification code?',
      'ओटीपी भेजो',
    ])
      expect(asksForSecret(t), t).toBe(true);
    for (const t of [
      'Your OTP is 482913',
      'never share your otp with anyone',
      'send me the file',
      'my pin code is 110085',
    ])
      expect(asksForSecret(t), t).toBe(false);
  });
});

describe('settings', () => {
  it('starts with the trusted websites and the free lists, and never holds a link', () => {
    const p = DEFAULT_SECURITY_POLICY;
    expect(p.links).toEqual({ scan: true, warn: true, reports: true, keepDays: 365 });
    expect(p.feeds).toHaveLength(2);
    expect(p.rules).toMatchObject({ shortLinks: 'warn', unreachable: 'warn', newDomains: 'warn' });
    for (const d of DEFAULT_TRUSTED_WEBSITES) expect(WebsiteNameSchema.parse(d)).toBe(d);
    expect(SecurityPolicySchema.parse({ trustedDomains: [] }).trustedDomains).toEqual([]);
  });
});
