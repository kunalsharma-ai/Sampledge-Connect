import { describe, expect, it } from 'vitest';
import { khEmbedUrl, khSanitize, khText, type KhDoc, type KhNode } from './knowledge.js';
import { mergeKhDocs } from './knowledge-merge.js';
import { KH_NOTE_TEMPLATES } from './knowledge-templates.js';
import { khHtmlPage, khToHtml, khToMarkdown, khToPlainText } from './knowledge-export.js';

const p = (...parts: (string | KhNode)[]): KhNode => ({
  type: 'paragraph',
  ...(parts.length
    ? { content: parts.map((x) => (typeof x === 'string' ? { type: 'text', text: x } : x)) }
    : {}),
});
const d = (...content: KhNode[]): KhDoc => ({ type: 'doc', content });
const lines = (doc: KhDoc) => khText(doc).split('\n');

describe('mergeKhDocs', () => {
  it('keeps edits made to different paragraphs', () => {
    const base = d(p('One'), p('Two'), p('Three'));
    const out = mergeKhDocs(
      base,
      d(p('One, changed by me'), p('Two'), p('Three')),
      d(p('One'), p('Two'), p('Three, changed by them'), p('Four')),
    );
    expect(lines(out)).toEqual([
      'One, changed by me',
      'Two',
      'Three, changed by them',
      'Four',
    ]);
  });

  it('merges different words of one paragraph', () => {
    const out = mergeKhDocs(
      d(p('The meeting is on Monday in Pune.')),
      d(p('The client meeting is on Monday in Pune.')),
      d(p('The meeting is on Monday in Mumbai.')),
    );
    expect(khText(out)).toBe('The client meeting is on Monday in Mumbai.');
  });

  it('keeps both texts typed in the same place, and is the same for everyone', () => {
    const base = d(p());
    const out = mergeKhDocs(base, d(p('mine')), d(p('theirs')));
    expect(khText(out)).toBe('theirsmine');
    const added = mergeKhDocs(d(p('a')), d(p('a'), p('mine')), d(p('a'), p('theirs')));
    expect(lines(added)).toEqual(['a', 'theirs', 'mine']);
  });

  it('an edit beats a delete, a plain delete goes through', () => {
    const base = d(p('Keep'), p('Contested line'), p('Gone'));
    const out = mergeKhDocs(
      base,
      d(p('Keep')),
      d(p('Keep'), p('Contested line, edited'), p('Gone')),
    );
    expect(lines(out)).toEqual(['Keep', 'Contested line, edited']);
  });

  it('merges formatting with text, table cells and ticked items', () => {
    const cell = (t: string): KhNode => ({ type: 'tableCell', content: [p(t)] });
    const table = (a: string, b: string): KhNode => ({
      type: 'table',
      content: [{ type: 'tableRow', content: [cell(a), cell(b)] }],
    });
    const task = (t: string, checked: boolean): KhNode => ({
      type: 'taskList',
      content: [{ type: 'taskItem', attrs: { checked }, content: [p(t)] }],
    });
    const out = mergeKhDocs(
      d(p('Hello world'), table('Name', 'Phone'), task('Call Ana', false)),
      d(
        p({ type: 'text', text: 'Hello', marks: [{ type: 'bold' }] }, ' world'),
        table('Full name', 'Phone'),
        task('Call Ana', true),
      ),
      d(p('Hello world!'), table('Name', 'Phone number'), task('Call Ana today', false)),
    );
    expect(out).toEqual(
      d(
        p({ type: 'text', text: 'Hello', marks: [{ type: 'bold' }] }, ' world!'),
        table('Full name', 'Phone number'),
        task('Call Ana today', true),
      ),
    );
  });

  it('never loses a typed word over many random edits', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let base = d(...Array.from({ length: 12 }, (_, i) => p(`Paragraph number ${i} of the note`)));
    for (let round = 0; round < 60; round++) {
      const edit = (who: string) => {
        const next = structuredClone(base);
        const words: string[] = [];
        for (let k = 0; k < 3; k++) {
          const w = `${who}${round}x${k}`;
          words.push(w);
          const i = rnd(next.content!.length);
          if (rnd(3) === 0) next.content!.splice(i, 0, p(w));
          else {
            const t = next.content![i]!.content![0]!;
            const at = t.text!.split(' ');
            at.splice(rnd(at.length + 1), 0, w);
            t.text = at.join(' ');
          }
        }
        return { next, words };
      };
      const a = edit('A');
      const b = edit('B');
      const out = mergeKhDocs(base, a.next, b.next);
      const text = khText(out);
      for (const w of [...a.words, ...b.words]) expect(text).toContain(w);
      base = d(...out.content!.slice(0, 40));
    }
  });

  it('is quick on a very long note', () => {
    const base = d(...Array.from({ length: 5000 }, (_, i) => p(`Line ${i} of a long note`)));
    const mine = structuredClone(base);
    mine.content![10] = p('Line 10, edited here');
    const theirs = structuredClone(base);
    theirs.content![4900] = p('Line 4900, edited there');
    const t = Date.now();
    const out = lines(mergeKhDocs(base, mine, theirs));
    expect(out[10]).toBe('Line 10, edited here');
    expect(out[4900]).toBe('Line 4900, edited there');
    expect(Date.now() - t).toBeLessThan(1500);
  });
});

describe('templates', () => {
  it('are unique, complete and pass the server’s clean-up unchanged', () => {
    expect(new Set(KH_NOTE_TEMPLATES.map((t) => t.id)).size).toBe(KH_NOTE_TEMPLATES.length);
    expect(KH_NOTE_TEMPLATES.length).toBeGreaterThanOrEqual(40);
    for (const t of KH_NOTE_TEMPLATES) {
      const doc = t.content();
      expect(khText(khSanitize(doc).doc), t.id).toBe(khText(doc));
      expect(khToHtml(doc), t.id).not.toContain('undefined');
    }
  });
});

describe('exports', () => {
  const doc = d(
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Plan <b>' }] },
    p(
      { type: 'text', text: 'Bold ', marks: [{ type: 'bold' }] },
      { type: 'text', text: 'site', marks: [{ type: 'link', attrs: { href: 'https://a.co/x' } }] },
      { type: 'text', text: 'bad', marks: [{ type: 'link', attrs: { href: 'javascript:x' } }] },
    ),
    {
      type: 'taskList',
      content: [
        { type: 'taskItem', attrs: { checked: true }, content: [p('Done')] },
        { type: 'taskItem', attrs: { checked: false }, content: [p('Open')] },
      ],
    },
    {
      type: 'orderedList',
      attrs: { start: 3 },
      content: [
        {
          type: 'listItem',
          content: [
            p('Three'),
            { type: 'bulletList', content: [{ type: 'listItem', content: [p('Inner')] }] },
          ],
        },
      ],
    },
    {
      type: 'table',
      content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', content: [p('A|B')] }] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [p('1')] }] },
      ],
    },
  );
  it('Markdown', () => {
    expect(khToMarkdown(doc)).toBe(
      [
        '## Plan \\<b\\>',
        '',
        '**Bold** [site](https://a.co/x)bad',
        '',
        '- [x] Done',
        '- [ ] Open',
        '',
        '3. Three',
        '   - Inner',
        '',
        '| A\\|B |',
        '| --- |',
        '| 1 |',
        '',
      ].join('\n'),
    );
  });
  it('plain text', () => {
    expect(khToPlainText(doc)).toContain('[x] Done\n[ ] Open');
    expect(khToPlainText(doc)).toContain('3. Three\n  • Inner');
  });
  it('HTML escapes everything and drops unsafe links', () => {
    const html = khHtmlPage('<script>', doc);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('Plan &lt;b&gt;');
  });
});

describe('khEmbedUrl', () => {
  it('allows only known players', () => {
    expect(khEmbedUrl('https://youtu.be/dQw4w9WgXcQ')?.src).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
    expect(khEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1')?.label).toBe('YouTube');
    expect(khEmbedUrl('https://vimeo.com/123456789')?.label).toBe('Vimeo');
    expect(khEmbedUrl('https://evil.example/embed/1')).toBeNull();
    expect(khEmbedUrl('javascript:alert(1)')).toBeNull();
    expect(khEmbedUrl('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
  });
});
