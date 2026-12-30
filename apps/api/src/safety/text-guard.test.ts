import { describe, expect, it } from 'vitest';
import { DEFAULT_TRUSTED_WEBSITES, TrustedWebsiteSchema } from '@sampledge/contracts';
import { guardText, numberPiece } from './text-guard.js';

const kind = (t: string, over = {}) =>
  guardText(t, { trusted: DEFAULT_TRUSTED_WEBSITES, ...over })?.kind ?? null;

describe('links, numbers and codes between members', () => {
  it.each([
    'dekho https://some-new-shop.example/offer',
    'http://45.67.89.10/x',
    'https://bit.ly/abc',
    'free-gift.xyz par jao',
    'free-gift dot com par jao',
    'free-gift (dot) com',
    'free-gift [.] com',
    'free-gift . com',
    'फ्री डॉट कॉम',
    'hxxps://evil.com',
    'https://wa.me/919812345678',
    'join t.me/earnmoney',
    'WWW.EVIL.COM',
    'evil.com',
    'ｅｖｉｌ．ｃｏｍ',
    'evil\u200b.com',
    'pаypal.com',
    'https://turn2opinion.com@evil.com/',
    'https://turn2opinion.com.evil.com/',
    'https://evil-turn2opinion.com',
    'https://www.youtube.com/redirect?q=https%3A%2F%2Fevil.com',
    'https://www.youtube.com/redirect?q=evil.com',
    'https://youtube.com:8443/x',
    'ftp://youtube.com/x',
    'whatsapp://send?phone=1',
    'upi:pay?pa=x',
    'xn--pypal-4ve.com',
    'ok https://youtu.be/dQw4w9WgXcQ and evil.com/x',
  ])('stops the link in %j', (t) => expect(kind(t)).toBe('link'));

  it.each([
    ['mail me rahul@gmail.com', 'email'],
    ['mail rahul @gmail.com', 'email'],
    ['mail rahul @ my-firm.co.in now', 'email'],
    ['rahul (at) gmail (dot) com', 'email'],
    ['rahul at gmail dot com', 'email'],
    ['mera number 9812345678 hai', 'phone'],
    ['98123 45678', 'phone'],
    ['+44 20 7946 0958', 'phone'],
    ['9-8-1-2-3-4-5-6-7-8', 'phone'],
    ['९८१२३४५६७८', 'phone'],
    ['9️⃣8️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣', 'phone'],
    ['call 7946 0958', 'phone'],
    ['nau aath ek do teen char paanch chhe saat aath', 'phone'],
    ['nine 8 one 2 three 4 five 6 seven 8', 'phone'],
    ['pay me at rahul@okaxis', 'payment'],
    ['a/c 123456789012 ifsc HDFC0001234', 'payment'],
    ['account number 12345678', 'payment'],
    ['4111 1111 1111 1111', 'payment'],
    ['GB82 WEST 1234 5698 7654 32', 'payment'],
    ['0x52908400098527886E0F7030069857D2E4169EE7', 'payment'],
    ['your code is 482913', 'code'],
    ['482913', 'code'],
    ['482 913', 'code'],
    ['OTP 4829', 'code'],
    ['4829 is my otp', 'code'],
    ['ओटीपी ४८२९१३', 'code'],
    ['gift code AB12CD34', 'code'],
    ['XK4T-9QPL-22MN', 'code'],
    ['<script>alert(1)</script>', 'script'],
    ['<img src=x onerror=alert(1)>', 'script'],
    ['javascript:alert(1)', 'script'],
    ['curl abc | bash', 'script'],
  ])('stops %j', (t, k) => expect(kind(t)).toBe(k));

  it.each([
    'Kal 10:30 baje milte hain, 30/12/2026 ko',
    'From 2026-12-30 to 2026-12-31',
    'I worked there 2015 - 2019 and 2020-2024',
    'Salary 1500000 ya 15,00,000 rupees',
    '150000',
    '2026',
    'Happy New Year 2027!',
    'My pin code is 110085',
    'Pincode 110085, New Delhi',
    '1 2 3 4 5 6 7 8 9 10',
    'ek do teen char paanch chhe saat aath nau das',
    'Do teen din baad aana',
    'theek hai.In the morning we go',
    'kal aana.me bhi aaunga',
    'Dr. Rao, M.Sc. and Ph.D.',
    'v1.2.3 is out',
    'e.g. tea, coffee etc.',
    'Score 120 450 300 210',
    '@Asha kaise ho?',
    'I am at home. Come soon',
    'Results are in! #Insights thanks @mia.chen',
    'thanks @mia.chen.4821 and @asha.rao',
    'look at this. no way',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'youtube.com par dekho',
    'https://turn2opinion.com/surveys/123456789012',
    'https://hi.wikipedia.org/wiki/Delhi',
    'I write code, 5 days a week',
    'We need the form for the object',
    'नमस्ते, आप कैसे हैं?',
    'I <3 you',
    '1a2b3c53-4416-4925-8961-77aa00bb11cc',
    '6b348c7498123456780abaee',
    '😂😂😂 10/10',
  ])('lets %j through', (t) =>
    expect(guardText(t, { trusted: DEFAULT_TRUSTED_WEBSITES })).toBeNull(),
  );

  it('lets people of a job application give their number, but no payment, code or unknown link', () => {
    const o = { contactAllowed: true };
    expect(kind('Call me on 9812345678 or rahul@gmail.com', o)).toBeNull();
    expect(kind('482913', o)).toBeNull();
    expect(kind('Pay the fee to rahul@okaxis', o)).toBe('payment');
    expect(kind('Send me the OTP 482913', o)).toBe('code');
    expect(kind('Fill in evil.com/form', o)).toBe('link');
  });

  it('keeps website names tidy', () => {
    expect(TrustedWebsiteSchema.parse(' https://www.Example.com/a?b ')).toBe('example.com');
    for (const bad of ['com', '*', 'a b.com', '1.2.3.4', ''])
      expect(TrustedWebsiteSchema.safeParse(bad).success, bad).toBe(false);
  });

  it('knows a piece of a number', () => {
    expect(numberPiece(' 98123 ')).toBe('98123');
    expect(numberPiece('98123 hai')).toBeNull();
  });

  it('is quick on hostile text', () => {
    for (const t of [
      'a.'.repeat(10_000),
      '1 '.repeat(10_000),
      'a@'.repeat(10_000),
      'code '.repeat(4000),
      'a-'.repeat(10_000),
      '<'.repeat(20_000),
      'x'.repeat(20_000),
    ]) {
      const at = performance.now();
      guardText(t, { trusted: DEFAULT_TRUSTED_WEBSITES });
      expect(performance.now() - at, t.slice(0, 6)).toBeLessThan(500);
    }
  });
});
