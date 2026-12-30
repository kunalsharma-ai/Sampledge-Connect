'use client';
import * as React from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
import type { JSONContent } from '@tiptap/core';
import { Bold, Heading, Link2, List, ListOrdered, Unlink } from 'lucide-react';
import { jobLink, type JobText, type JobTextSpan } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { field, mainBtn, sideBtn } from './looks';

/** The words of a job as they were formatted. Drawn from data, never from HTML. */
export function JobWords({ text }: { text: JobText }) {
  const line = (spans: JobTextSpan[]) =>
    spans.map((s, i) => {
      const words = s.b ? <strong>{s.t}</strong> : s.t;
      const href = s.href && jobLink(s.href);
      return href ? (
        <a key={i} href={href} target="_blank" rel="noopener noreferrer nofollow">
          {words}
        </a>
      ) : (
        <React.Fragment key={i}>{words}</React.Fragment>
      );
    });
  return (
    <div className="jb-text max-w-prose break-words text-[15.5px] leading-relaxed text-text">
      {text.map((b, i) => {
        if (b.k === 'h') return <h4 key={i}>{b.lines.map(line)}</h4>;
        if (b.k === 'p')
          return (
            <p key={i}>
              {b.lines.map((l, n) => (
                <React.Fragment key={n}>
                  {n ? <br /> : null}
                  {line(l)}
                </React.Fragment>
              ))}
            </p>
          );
        const List = b.k;
        return (
          <List key={i}>
            {b.lines.map((l, n) => (
              <li key={n}>{line(l)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

const spansOf = (nodes: JSONContent[] = []): JobTextSpan[][] => {
  const lines: JobTextSpan[][] = [[]];
  for (const n of nodes) {
    if (n.type === 'hardBreak') lines.push([]);
    if (n.type !== 'text' || !n.text) continue;
    const raw = n.marks?.find((m) => m.type === 'link')?.attrs?.href as string | undefined;
    const href = raw ? jobLink(raw) : null;
    lines.at(-1)!.push({
      t: n.text,
      ...(n.marks?.some((m) => m.type === 'bold') ? { b: true as const } : {}),
      ...(href ? { href } : {}),
    });
  }
  return lines;
};
/** What stands in the editor, as it is kept. A list inside a list becomes one list. */
export function fromEditor(doc: JSONContent): JobText {
  const items = (list: JSONContent): JobTextSpan[][] =>
    (list.content ?? []).flatMap((li) =>
      (li.content ?? []).flatMap((x) =>
        x.type === 'paragraph' ? [spansOf(x.content).flat()] : items(x),
      ),
    );
  const out = (doc.content ?? []).flatMap((n): JobText => {
    if (n.type === 'heading') return [{ k: 'h', lines: [spansOf(n.content).flat()] }];
    if (n.type === 'paragraph') return [{ k: 'p', lines: spansOf(n.content) }];
    if (n.type === 'bulletList') return [{ k: 'ul', lines: items(n) }];
    if (n.type === 'orderedList') return [{ k: 'ol', lines: items(n) }];
    return [];
  });
  return out.filter((b) => b.lines.some((l) => l.length));
}
function toEditor(text: JobText): JSONContent {
  const inline = (l: JobTextSpan[]): JSONContent[] =>
    l
      .filter((s) => s.t)
      .map((s) => ({
        type: 'text',
        text: s.t,
        marks: [
          ...(s.b ? [{ type: 'bold' }] : []),
          ...(s.href ? [{ type: 'link', attrs: { href: s.href } }] : []),
        ],
      }));
  return {
    type: 'doc',
    content: text.length
      ? text.map((b): JSONContent => {
          if (b.k === 'h')
            return { type: 'heading', attrs: { level: 3 }, content: b.lines.flatMap(inline) };
          if (b.k === 'p')
            return {
              type: 'paragraph',
              content: b.lines.flatMap((l, i) => [
                ...(i ? [{ type: 'hardBreak' }] : []),
                ...inline(l),
              ]),
            };
          return {
            type: b.k === 'ul' ? 'bulletList' : 'orderedList',
            content: b.lines.map((l) => ({
              type: 'listItem',
              content: [{ type: 'paragraph', content: inline(l) }],
            })),
          };
        })
      : [{ type: 'paragraph' }],
  };
}

/** Headings, lists, bold and links, and nothing a job does not need. */
export function JobWordsEditor({
  id,
  label,
  value,
  onChange,
  placeholder,
  error,
  tall,
}: {
  id: string;
  label: string;
  value: JobText;
  onChange: (v: JobText) => void;
  placeholder?: string;
  error?: string;
  tall?: boolean;
}) {
  const latest = React.useRef(onChange);
  latest.current = onChange;
  const [link, setLink] = React.useState<string | null>(null);
  const [bad, setBad] = React.useState(false);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [3] },
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        italic: false,
        strike: false,
        underline: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: 'https',
          isAllowedUri: (url) => !!jobLink(url),
        },
      }),
      Placeholder.configure({ placeholder: placeholder ?? '' }),
    ],
    content: toEditor(value),
    editorProps: {
      attributes: {
        id: `job-${id}`,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        'data-testid': `job-${id}`,
      },
    },
    onUpdate: ({ editor: e }) => latest.current(fromEditor(e.getJSON())),
  });
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h: !!e?.isActive('heading'),
      b: !!e?.isActive('bold'),
      ul: !!e?.isActive('bulletList'),
      ol: !!e?.isActive('orderedList'),
      a: !!e?.isActive('link'),
    }),
  });
  const tools = [
    { k: 'h', label: 'Heading', icon: Heading, run: () => editor?.chain().focus().toggleHeading({ level: 3 }).run() }, // prettier-ignore
    { k: 'b', label: 'Bold', icon: Bold, run: () => editor?.chain().focus().toggleBold().run() },
    { k: 'ul', label: 'Bullet list', icon: List, run: () => editor?.chain().focus().toggleBulletList().run() }, // prettier-ignore
    { k: 'ol', label: 'Numbered list', icon: ListOrdered, run: () => editor?.chain().focus().toggleOrderedList().run() }, // prettier-ignore
  ] as const;
  const tool =
    'grid size-10 place-items-center rounded-lg text-text-muted transition-colors hover:bg-surface hover:text-text aria-pressed:bg-[var(--jm)] aria-pressed:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-[18px]';
  const setHref = () => {
    const href = jobLink(link ?? '');
    if (!href) return setBad(true);
    const e = editor?.chain().focus().extendMarkRange('link');
    if (editor?.state.selection.empty && !on?.a)
      e?.insertContent({
        type: 'text',
        text: href.replace(/^https?:\/\//, '').replace(/\/$/, ''),
        marks: [{ type: 'link', attrs: { href } }],
      }).run();
    else e?.setLink({ href }).run();
    setLink(null);
  };
  return (
    <div
      className={cn(
        'jb-editor overflow-hidden rounded-xl border border-border-strong bg-surface text-[15.5px] leading-relaxed text-text focus-within:border-[var(--jm)] focus-within:ring-2 focus-within:ring-ring',
        error && 'border-danger',
      )}
      style={tall ? ({ '--jb-editor-height': '11rem' } as React.CSSProperties) : undefined}
    >
      <div
        role="toolbar"
        aria-label={`Format: ${label}`}
        className="flex flex-wrap gap-1 border-b border-border bg-surface-sunken p-1"
      >
        {tools.map((t) => (
          <button
            key={t.k}
            type="button"
            title={t.label}
            aria-label={t.label}
            aria-pressed={!!on?.[t.k]}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void t.run()}
            className={tool}
          >
            <t.icon aria-hidden />
          </button>
        ))}
        <button
          type="button"
          title={on?.a ? 'Take the link away' : 'Link'}
          aria-label={on?.a ? 'Take the link away' : 'Link'}
          aria-pressed={!!on?.a}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setBad(false);
            if (on?.a) editor?.chain().focus().extendMarkRange('link').unsetLink().run();
            else setLink(link === null ? '' : null);
          }}
          className={tool}
        >
          {on?.a ? <Unlink aria-hidden /> : <Link2 aria-hidden />}
        </button>
      </div>
      {link !== null ? (
        <div className="jb-drop flex flex-wrap gap-2 border-b border-border p-2">
          <input
            autoFocus
            value={link}
            aria-label="Address of the link"
            aria-invalid={bad || undefined}
            placeholder="company.com/page"
            onChange={(e) => {
              setLink(e.target.value);
              setBad(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setHref();
              }
              if (e.key === 'Escape') setLink(null);
            }}
            className={cn(field, 'min-h-11 flex-1 basis-40')}
          />
          <button type="button" className={mainBtn} onClick={setHref}>
            Add
          </button>
          <button type="button" className={sideBtn} onClick={() => setLink(null)}>
            Cancel
          </button>
          {bad ? (
            <p role="alert" className="basis-full text-[14px] font-semibold text-danger">
              Write an address like company.com
            </p>
          ) : null}
        </div>
      ) : null}
      <EditorContent editor={editor} />
    </div>
  );
}
