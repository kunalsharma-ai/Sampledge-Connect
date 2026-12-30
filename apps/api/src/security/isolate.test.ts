import { describe, expect, it } from 'vitest';
import { REMOVED_LINKS } from '@sampledge/contracts';
import { carried, isolate, signFor, withoutLinks } from './isolate.js';

const S = REMOVED_LINKS.fake;
const bad = new Map([
  ['https://evil.example/login', S],
  ['https://evil.example/', S],
]);

describe('taking out only the dangerous link', () => {
  it('leaves every other character as it was', () => {
    const text =
      'Hello, contact me at kunal@example.com or +91 98123 45678.\n  OTP 482913 — see https://evil.example/login, and https://www.instagram.com/mia/ ✅ <b>`rm -rf x`</b>';
    expect(withoutLinks(text, bad)).toBe(text.replace('https://evil.example/login', S));
    expect(withoutLinks(text, new Map())).toBe(text);
  });
  it('finds it behind words, in HTML, without https and more than once', () => {
    expect(withoutLinks('[instagram.com](https://evil.example/login) ok', bad)).toBe(
      `instagram.com ${S} ok`,
    );
    expect(
      withoutLinks('<p><a class="x" href="https://evil.example/login">Open</a> hi</p>', bad),
    ).toBe(`<p>Open ${S} hi</p>`);
    expect(withoutLinks('go to evil.example/login or evil.example', bad)).toBe(
      `go to ${S} or ${S}`,
    );
    expect(withoutLinks('mail a@evil.example', bad)).toBe('mail a@evil.example');
  });
  it('works through a whole request, and says what is nothing but the address', () => {
    const body = {
      content: { text: 'x https://evil.example/login y' },
      options: ['https://evil.example/login', 'no'],
      website: 'evil.example/login',
      photo: 'data:image/png;base64,aGk=',
      n: 3,
    };
    expect(isolate(body, bad)).toEqual(['https://evil.example/login']);
    expect(body).toMatchObject({
      content: { text: `x ${S} y` },
      options: [S, 'no'],
      website: 'evil.example/login',
      photo: 'data:image/png;base64,aGk=',
      n: 3,
    });
  });
  it('a sign says why', () => {
    expect(signFor(['blocklisted'])).toBe(REMOVED_LINKS.listed);
    expect(signFor(['lookalike', 'fake_login'])).toBe(REMOVED_LINKS.fake);
    expect(signFor(['download'])).toBe(REMOVED_LINKS.program);
  });
  it('reads bare addresses, but knows that nothing opens them', () => {
    expect(carried({ text: 'evil.example and https://a.example/' }).links).toEqual([
      { url: 'https://a.example/', bare: false },
      { url: 'https://evil.example/', bare: true },
    ]);
  });
});
