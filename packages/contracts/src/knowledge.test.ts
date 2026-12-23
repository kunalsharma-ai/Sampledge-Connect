import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KH_POLICY,
  khCounts,
  khFileAllowed,
  khSafeHref,
  khSanitize,
  khText,
  newKhId,
  type KhDoc,
} from './knowledge.js';
import { KH_NOTE_TEMPLATES } from './knowledge-templates.js';

const FILE = 'a'.repeat(24);

describe('khSafeHref', () => {
  it('keeps web, mail, phone and in-app links only', () => {
    expect(khSafeHref('https://example.com/a')).toBe('https://example.com/a');
    expect(khSafeHref('mailto:a@b.co')).toBe('mailto:a@b.co');
    expect(khSafeHref('tel:+911234')).toBe('tel:+911234');
    expect(khSafeHref('/app?s=knowledge')).toBe('/app?s=knowledge');
    expect(khSafeHref('#top')).toBe('#top');
    expect(khSafeHref('javascript:alert(1)')).toBeNull();
    expect(khSafeHref(' JavaScript:alert(1)')).toBeNull();
    expect(khSafeHref('//evil.example')).toBeNull();
    expect(khSafeHref('data:text/html,x')).toBeNull();
    expect(khSafeHref(42)).toBeNull();
  });
});

describe('khSanitize', () => {
  it('drops unknown nodes, unsafe links and bad styles, keeps the rest', () => {
    const doc: KhDoc = {
      type: 'doc',
      content: [
        { type: 'script', content: [{ type: 'text', text: 'x' }] },
        {
          type: 'paragraph',
          attrs: { textAlign: 'center', indent: 2, onclick: 'x' },
          content: [
            {
              type: 'text',
              text: 'bad',
              marks: [{ type: 'link', attrs: { href: 'javascript:x' } }],
            },
            {
              type: 'text',
              text: 'good',
              marks: [
                { type: 'link', attrs: { href: 'https://ok.example', target: '_self' } },
                { type: 'bold' },
                { type: 'evil' },
                { type: 'textStyle', attrs: { color: 'red;background:url(x)', fontSize: '18px' } },
              ],
            },
          ],
        },
        { type: 'heading', attrs: { level: 9 }, content: [{ type: 'text', text: 'H' }] },
      ],
    };
    const { doc: out } = khSanitize(doc);
    expect(out.content).toHaveLength(2);
    const p = out.content![0]!;
    expect(p.attrs).toEqual({ textAlign: 'center', indent: 2 });
    expect(p.content![0]).toEqual({ type: 'text', text: 'bad' });
    expect(p.content![1]!.marks).toEqual([
      { type: 'link', attrs: { href: 'https://ok.example' } },
      { type: 'bold' },
      { type: 'textStyle', attrs: { fontSize: '18px' } },
    ]);
    expect(out.content![1]!.attrs).toEqual({ level: 2 });
  });

  it('collects attachment ids and drops images without a safe source', () => {
    const { doc, fileIds } = khSanitize({
      type: 'doc',
      content: [
        { type: 'image', attrs: { fileId: FILE, alt: 'Chart', width: 320 } },
        { type: 'image', attrs: { src: 'http://insecure.example/x.png' } },
        { type: 'image', attrs: { src: 'https://cdn.example/x.png' } },
        {
          type: 'fileAttachment',
          attrs: { fileId: FILE, name: 'Plan.pdf', size: 10, mime: 'application/pdf' },
        },
        { type: 'fileAttachment', attrs: { fileId: 'nope' } },
      ],
    });
    expect(doc.content!.map((n) => n.type)).toEqual(['image', 'image', 'fileAttachment']);
    expect(doc.content![0]!.attrs).toEqual({ fileId: FILE, alt: 'Chart', width: 320 });
    expect(fileIds).toEqual([FILE]);
  });

  it('never returns an empty document', () => {
    expect(khSanitize({ type: 'doc', content: [] }).doc).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph' }],
    });
    expect(khSanitize({ type: 'nope' } as unknown as KhDoc).doc.type).toBe('doc');
  });

  it('keeps every built-in template intact', () => {
    for (const t of KH_NOTE_TEMPLATES) {
      const once = khSanitize(t.content()).doc;
      expect(khText(once)).toBe(khText(t.content()));
      expect(khSanitize(once).doc).toEqual(once);
    }
  });
});

describe('khText and khCounts', () => {
  it('extracts readable text for search and counts words', () => {
    const text = khText({
      type: 'doc',
      content: [
        { type: 'heading', content: [{ type: 'text', text: 'Weekly plan' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Call the supplier' }] },
      ],
    });
    expect(text).toContain('Weekly plan');
    expect(text).toContain('Call the supplier');
    expect(khCounts(text).words).toBe(5);
  });
});

describe('policy helpers and ids', () => {
  it('checks file type and size against the rules', () => {
    expect(khFileAllowed(DEFAULT_KH_POLICY, 'report.PDF', 1000)).toBeNull();
    expect(khFileAllowed(DEFAULT_KH_POLICY, 'run.exe', 1000)).toMatch(/can't be attached/);
    expect(khFileAllowed(DEFAULT_KH_POLICY, 'big.zip', 51 * 1024 * 1024)).toMatch(/up to 50 MB/);
  });
  it('makes 24-hex ids that sort by time', () => {
    const a = newKhId(1_000_000_000_000);
    const b = newKhId(1_000_000_100_000);
    expect(a).toMatch(/^[0-9a-f]{24}$/);
    expect(a < b).toBe(true);
  });
});
