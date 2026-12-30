import { describe, expect, it } from 'vitest';
import { strToU8, zipSync, gzipSync } from 'fflate';
import {
  DEFAULT_SECURITY_POLICY,
  effectivePolicy,
  type SecurityFindingCode,
} from '@sampledge/contracts';
import type { OneResponse } from '../link-previews/safe-fetch.js';
import { clamFinding } from './clamd.js';
import { inspectBuffer } from './file-inspect.js';
import { levelOf, verdictOf } from './levels.js';
import { inspectLink, isInternal, ownerDomain, readAddress, readPage } from './link-inspect.js';
import { readFeed, webRiskExpressions } from './reputation.service.js';
import { carried } from './isolate.js';

const P = DEFAULT_SECURITY_POLICY;
const look = (b: Uint8Array | string, name: string) =>
  inspectBuffer(typeof b === 'string' ? Buffer.from(b, 'latin1') : Buffer.from(b), name, P.limits);
const level = (b: Uint8Array | string, name: string) => verdictOf(look(b, name).findings, P).level;
const zip = (f: Record<string, string | Uint8Array>) =>
  zipSync(
    Object.fromEntries(
      Object.entries(f).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]),
    ),
  );
const office = (f: Record<string, string | Uint8Array> = {}) =>
  zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': '<w:document/>', ...f });
const pdf = (body = '') =>
  `%PDF-1.7\n1 0 obj\n<< /Type /Catalog ${body} >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF`;
const pe = Buffer.alloc(300);
pe.write('MZ');
pe.writeUInt32LE(0x80, 0x3c);
pe.write('PE\0\0', 0x80, 'latin1');

describe('what a file is', () => {
  it('clean files have no findings', () => {
    expect(look(office(), 'a.docx').findings).toEqual([]);
    expect(look(pdf(), 'a.pdf').findings).toEqual([]);
    expect(look('name;amount\nA;1\n', 'a.csv').findings).toEqual([]);
    expect(look(zip({ 'docs/readme.txt': 'hi', 'a.docx': office() }), 'a.zip').findings).toEqual(
      [],
    );
    expect(
      look(Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), 'photo.jpg').findings,
    ).toEqual([]);
  });

  it('programs are found under any name, at any depth', () => {
    expect(level(pe, 'photo.jpg')).toBe('high');
    expect(level(pe, 'setup')).toBe('high');
    expect(level(Buffer.from('7f454c46020101', 'hex'), 'x.pdf')).toBe('high');
    expect(level(zip({ 'a.zip': zip({ 'b.zip': zip({ 'run.scr': pe }) }) }), 'x.zip')).toBe('high');
    expect(level(office({ 'word/embeddings/x.bin': pe }), 'x.docx')).toBe('high');
    expect(level(gzipSync(pe), 'x.gz')).toBe('high');
    expect(look('x', 'invoice.pdf.exe').findings).toContain('disguised');
  });

  it('PDF actions that start something are dangerous', () => {
    expect(level(pdf('/OpenAction << /S /Launch /F (cmd.exe) >>'), 'a.pdf')).toBe('high');
  });

  it('Office files that load something from outside are dangerous; web links in them are listed', () => {
    const rels = (type: string, target: string) =>
      `<Relationships><Relationship Id="r" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}" TargetMode="External"/></Relationships>`;
    expect(
      level(
        office({
          'word/_rels/settings.xml.rels': rels('attachedTemplate', 'https://x.example/t.dotm'),
        }),
        'a.docx',
      ),
    ).toBe('high');
    const ok = look(
      office({ 'word/_rels/document.xml.rels': rels('hyperlink', 'https://ok.example/') }),
      'a.docx',
    );
    expect(ok.findings).toEqual([]);
    expect(ok.links).toContain('https://ok.example/');
  });

  it('damaged, unknown and too deeply nested files are not called fine', () => {
    expect(look(Buffer.from([1, 0, 2, 0, 255]), 'a.pdf').findings).toContain('damaged');
    expect(look(Buffer.from([1, 0, 2, 0, 255]), 'a.abc').findings).toContain('unknown_type');
    let z = zip({ 'a.txt': 'x' });
    for (let i = 0; i < 6; i++) z = zip({ 'n.zip': z });
    expect(level(z, 'n.zip')).not.toBe('safe');
    const broken = office().slice(0, 60);
    expect(level(broken, 'a.docx')).not.toBe('safe');
  });

  it('never throws on noise', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) & 255;
    const heads = [
      '',
      'PK\x03\x04',
      '%PDF-1.4',
      '\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1',
      '\x1f\x8b\x08',
      '<svg ',
      'MZ',
    ];
    for (let i = 0; i < 400; i++) {
      const b = Buffer.concat([
        Buffer.from(heads[i % heads.length]!, 'latin1'),
        Buffer.from(Array.from({ length: 700 }, rnd)),
      ]);
      for (const n of ['a.pdf', 'a.docx', 'a.zip', 'a.bin']) expect(() => look(b, n)).not.toThrow();
    }
  });
});

describe('links', () => {
  const site = (pages: Record<string, Partial<OneResponse>>) => async (u: URL) => {
    const r = pages[u.href];
    if (!r) throw new Error('no such website');
    return {
      status: 200,
      location: null,
      contentType: 'text/html',
      disposition: '',
      body: Buffer.alloc(0),
      ...r,
    };
  };
  const codes = (u: string) => readAddress(u);

  it('reads addresses', () => {
    expect(codes('https://www.wikipedia.org/wiki/Cat')).toEqual([]);
    expect(codes('https://accounts.google.com/signin')).toEqual([]);
    expect(codes('javascript:alert(1)')).toEqual(['script_link']);
    expect(codes('http://93.184.216.34/x')).toContain('raw_ip');
    expect(codes('https://paypal.com@evil.example/')).toContain('hidden_address');
    expect(codes('https://paypa1.com/')).toContain('lookalike');
    expect(codes('https://bit.ly/x')).toContain('shortened');
    expect(ownerDomain('a.b.co.in')).toBe('b.co.in');
    expect(isInternal('http://10.0.0.4/x')).toBe(true);
    expect(isInternal('https://example.com')).toBe(false);
  });

  it('follows redirects to the end, and never into a private network', async () => {
    const open = site({
      'https://bit.ly/a': { status: 302, location: 'https://b.example/' },
      'https://b.example/': { status: 302, location: 'http://169.254.169.254/latest' },
      'https://loop.example/': { status: 302, location: 'https://loop.example/' },
    });
    expect((await inspectLink('https://bit.ly/a', open)).findings).toContain('private_redirect');
    expect((await inspectLink('https://loop.example/', open)).findings.length).toBeGreaterThan(0);
    expect((await inspectLink('https://gone.example/', open)).findings).toEqual(['unreachable']);
  });

  it('knows a copied sign-in page', () => {
    const page =
      '<title>Microsoft 365 – Sign in</title><form action="https://x.example"><input type="password"></form>';
    expect(readPage(page, new URL('https://office-login.example/'))).toContain('fake_login');
    expect(
      readPage(
        page.replace('https://x.example', '/go'),
        new URL('https://login.microsoftonline.com/'),
      ),
    ).toEqual([]);
  });
});

describe('rules', () => {
  it('every finding has a level, and malware is always critical', () => {
    const loose = {
      ...P,
      rules: Object.fromEntries(Object.keys(P.rules).map((k) => [k, 'allow'])) as typeof P.rules,
    };
    expect(levelOf('malware', loose)).toBe('critical');
    expect(levelOf('program', loose)).toBe('high');
    expect(levelOf('macro', loose)).toBe('safe');
    expect(verdictOf(['mismatch', 'malware'] as SecurityFindingCode[], P)).toEqual({
      level: 'critical',
      codes: ['malware', 'mismatch'],
    });
  });
  it('a workspace can only be stricter', () => {
    const p = effectivePolicy(P, {
      rules: { macros: 'allow', shortLinks: 'block' },
      blockedDomains: ['x.example'],
    });
    expect(p.rules.macros).toBe('hold');
    expect(p.rules.shortLinks).toBe('block');
  });
  it('reads ClamAV answers', () => {
    expect(clamFinding('Win.Test.EICAR_HDB-1')).toBe('malware');
    expect(clamFinding('Heuristics.Encrypted.Zip')).toBe('password');
    expect(clamFinding('Heuristics.Limits.Exceeded.MaxFileSize')).toBe('too_big');
  });
  it('reads lists and requests', () => {
    const into = { hosts: new Set<string>(), urls: new Set<string>() };
    expect(
      readFeed('# list\n0.0.0.0 bad.example\nhttps://www.evil.example/a?b\nnoise here\n', into),
    ).toBe(2);
    expect(into.urls.has('evil.example/a?b')).toBe(true);
    expect(webRiskExpressions('http://a.b.c/1/2.html?p=1')).toEqual(
      expect.arrayContaining(['a.b.c/1/2.html?p=1', 'a.b.c/', 'b.c/1/']),
    );
    const c = carried({
      text: 'see https://a.example/x',
      deep: [{ html: '<a href="https://b.example/?a=1&amp;b=2">x</a>' }],
      website: 'c.example',
      button: { url: 'javascript:alert(1)' },
      photo: 'data:image/png;base64,aGk=',
    });
    expect(c.links.map((l) => l.url)).toEqual([
      'https://a.example/x',
      'https://b.example/?a=1&b=2',
      'https://c.example',
      'javascript:alert(1)',
    ]);
    expect(c.files[0]!.toString()).toBe('hi');
  });
});
