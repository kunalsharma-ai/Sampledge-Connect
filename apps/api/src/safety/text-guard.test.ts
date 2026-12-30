import { describe, expect, it } from 'vitest';
import { DEFAULT_TRUSTED_WEBSITES, TrustedWebsiteSchema } from '@sampledge/contracts';
import { guardText } from './text-guard.js';

const kind = (t: string) => guardText(t, { trusted: DEFAULT_TRUSTED_WEBSITES })?.kind ?? null;

describe('unknown links between members', () => {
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
    'https://instagram.com.login-now.xyz/verify',
    'https://instagram-login.com',
    'https://faceb00k.com/login',
    'https://l.facebook.com/l.php?u=https%3A%2F%2Fevil.com',
    'https://www.facebook.com/sharer.php?u=evil.com',
    'https://www.linkedin.com/redir/redirect?url=https%3A%2F%2Fevil.com',
    'https://t.co/abc123',
    'https://chat.whatsapp.com/AbCdEf',
    'me@evil.com/win',
    'go to @evil.com',
    'look @ evil.com',
    'rahul@gmail.com ne bola evil.com dekho',
    'meet at evil dot com',
    '9812345678 par call karo ya free-gift.xyz',
  ])('stops the shady link in %j', (t) => expect(kind(t)).toBe('link'));

  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    'javascript:alert(1)',
    'curl abc | bash',
  ])('stops the program code in %j', (t) => expect(kind(t)).toBe('script'));

  it.each([
    'Mera number 98123 45678 hai',
    '+91-9812345678 par call karo',
    'tel:+919812345678',
    'rahul@gmail.com',
    'Mail me: rahul.sharma@my-firm.co.in.',
    'john.co@evil.com, asha@firm.in',
    'rahul at gmail dot com',
    'rahul (at) gmail (dot) com',
    'rahul @ gmail.com',
    'rahul @gmail.com',
    'rahul@okaxis par bhej do',
    'A/c 123456789012 IFSC SBIN0001234',
    'your code is 482913',
    '482913',
    'gift code AB12CD34',
    'XK4T-9QPL-22MN',
    'https://www.instagram.com/asha.demo/?igsh=MzRlODBiNWFlZA==',
    'instagram.com/reel/C1a2B3c4D5e/',
    'https://www.facebook.com/share/p/1AbCdEfGhI/?mibextid=wwXIfr',
    'https://m.facebook.com/story.php?story_fbid=123&id=456',
    'https://www.linkedin.com/in/asha-demo-123456/',
    'https://x.com/asha/status/1800000000000000001?s=20',
    'https://youtu.be/dQw4w9WgXcQ?si=abc_DEF-123',
    'https://in.pinterest.com/pin/123456789/',
  ])('lets %j be shared', (t) => expect(kind(t)).toBeNull());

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

  it('keeps website names tidy', () => {
    expect(TrustedWebsiteSchema.parse(' https://www.Example.com/a?b ')).toBe('example.com');
    for (const bad of ['com', '*', 'a b.com', '1.2.3.4', ''])
      expect(TrustedWebsiteSchema.safeParse(bad).success, bad).toBe(false);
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
      'AB1-'.repeat(5000),
      'a.a@'.repeat(5000),
      'www.a '.repeat(3000),
      'ab dot '.repeat(3000),
      `ab${' '.repeat(20_000)}`,
      `<${' '.repeat(20_000)}`,
    ]) {
      const at = performance.now();
      guardText(t, { trusted: DEFAULT_TRUSTED_WEBSITES });
      expect(performance.now() - at, t.slice(0, 6)).toBeLessThan(500);
    }
  });
});
