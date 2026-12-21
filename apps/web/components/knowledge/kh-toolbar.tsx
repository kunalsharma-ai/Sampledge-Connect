'use client';
import * as React from 'react';
import type { Editor } from '@tiptap/react';
import { useEditorState } from '@tiptap/react';
import {
  Ellipsis,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  CheckSquare,
  Code,
  Code2,
  Columns3,
  Eraser,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Omega,
  Paperclip,
  Quote,
  Redo2,
  Rows3,
  Smile,
  Strikethrough,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Table as TableIcon,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import { Button, Dialog, DialogContent, Input, cn } from '@sampledge/ui';
import { khSafeHref } from '@sampledge/contracts';
import { EmojiPicker } from '../workspace/emoji-picker';

export const KH_FONTS: { label: string; value: string | null }[] = [
  { label: 'Default (Inter)', value: null },
  { label: 'Plus Jakarta Sans', value: "'Plus Jakarta Sans Variable', sans-serif" },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Tahoma', value: 'Tahoma, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: "'Trebuchet MS', sans-serif" },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: "'Times New Roman', Times, serif" },
  { label: 'Garamond', value: 'Garamond, Georgia, serif' },
  { label: 'Courier New', value: "'Courier New', Courier, monospace" },
  { label: 'Monospace', value: 'ui-monospace, Menlo, Consolas, monospace' },
];
export const KH_SIZES = [
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '18',
  '20',
  '24',
  '28',
  '32',
  '36',
  '48',
];
const LINE_HEIGHTS = ['1', '1.15', '1.5', '1.75', '2', '2.5', '3'];
export const KH_TEXT_COLORS = [
  '#111827',
  '#6b7280',
  '#dc2626',
  '#ea580c',
  '#ca8a04',
  '#16a34a',
  '#0891b2',
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#ffffff',
];
export const KH_HIGHLIGHTS = [
  '#fef08a',
  '#bbf7d0',
  '#bae6fd',
  '#ddd6fe',
  '#fbcfe8',
  '#fed7aa',
  '#e5e7eb',
];
const SPECIAL = [
  '©',
  '®',
  '™',
  '§',
  '¶',
  '†',
  '‡',
  '•',
  '…',
  '–',
  '—',
  '±',
  '×',
  '÷',
  '≠',
  '≈',
  '≤',
  '≥',
  '∞',
  '√',
  '∑',
  '∏',
  '∫',
  'π',
  'µ',
  '°',
  '‰',
  '€',
  '£',
  '¥',
  '₹',
  '¢',
  '$',
  '←',
  '→',
  '↑',
  '↓',
  '↔',
  '⇒',
  '✓',
  '✗',
  '★',
  '☆',
  '♥',
  '♦',
  '♣',
  '♠',
  'α',
  'β',
  'γ',
  'δ',
  'λ',
  'θ',
  'Ω',
  'Σ',
  'Δ',
  '½',
  '¼',
  '¾',
  '²',
  '³',
  '¹',
  '«',
  '»',
  '‹',
  '›',
  '“',
  '”',
  '‘',
  '’',
  '№',
  '¿',
  '¡',
];

type Pop = 'color' | 'highlight' | 'emoji' | 'special' | 'table' | null;

function Tb({
  label,
  active,
  disabled,
  onClick,
  children,
  testId,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      data-testid={testId}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-md text-text-muted transition-colors hover:bg-surface-raised hover:text-text disabled:opacity-40 disabled:hover:bg-transparent',
        active && 'bg-accent/15 text-accent hover:bg-accent/20 hover:text-accent',
      )}
    >
      {children}
    </button>
  );
}
const Sep = () => <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-border" />;
const selectCls =
  'h-8 shrink-0 rounded-md border border-border bg-surface px-1.5 text-meta text-text focus:outline-none focus:ring-2 focus:ring-accent/40';

/**
 * The formatting bar. Wraps onto more rows on narrow screens instead of overflowing; popovers
 * open below their button and stay inside the screen.
 */
export function KhToolbar({
  editor,
  onPickImage,
  onPickFile,
  canAttach,
}: {
  editor: Editor;
  onPickImage: () => void;
  onPickFile: () => void;
  canAttach: boolean;
}) {
  const [pop, setPop] = React.useState<Pop>(null);
  const [linkOpen, setLinkOpen] = React.useState(false);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      sub: e.isActive('subscript'),
      sup: e.isActive('superscript'),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      task: e.isActive('taskList'),
      quote: e.isActive('blockquote'),
      codeBlock: e.isActive('codeBlock'),
      link: e.isActive('link'),
      table: e.isActive('table'),
      align: (['left', 'center', 'right', 'justify'] as const).find((a) =>
        e.isActive({ textAlign: a }),
      ),
      block: e.isActive('heading', { level: 1 })
        ? 'h1'
        : e.isActive('heading', { level: 2 })
          ? 'h2'
          : e.isActive('heading', { level: 3 })
            ? 'h3'
            : e.isActive('heading', { level: 4 })
              ? 'h4'
              : 'p',
      font: (e.getAttributes('textStyle').fontFamily as string | undefined) ?? '',
      size: ((e.getAttributes('textStyle').fontSize as string | undefined) ?? '').replace('px', ''),
      lineHeight: (e.getAttributes('textStyle').lineHeight as string | undefined) ?? '',
      color: (e.getAttributes('textStyle').color as string | undefined) ?? '',
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const c = () => editor.chain().focus();
  // Narrow screens: the first tools show, the rest behind More tools (no four-row toolbar).
  const [more, setMore] = React.useState(false);
  const toggle = (p: Exclude<Pop, null>) => setPop((x) => (x === p ? null : p));

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="relative flex flex-wrap items-center gap-0.5 border-b border-border bg-surface/90 px-2 py-1.5 backdrop-blur kh-no-print"
      data-testid="kh-toolbar"
    >
      <Tb label="Undo (Ctrl+Z)" disabled={!s.canUndo} onClick={() => c().undo().run()}>
        <Undo2 className="size-4" />
      </Tb>
      <Tb label="Redo (Ctrl+Y)" disabled={!s.canRedo} onClick={() => c().redo().run()}>
        <Redo2 className="size-4" />
      </Tb>
      <Sep />
      <select
        aria-label="Paragraph style"
        className={cn(selectCls, 'w-[7.5rem]')}
        value={s.block}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'p') c().setParagraph().run();
          else
            c()
              .setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 | 4 })
              .run();
        }}
      >
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
        <option value="h4">Heading 4</option>
      </select>
      <select
        aria-label="Font"
        className={cn(selectCls, 'w-[8.5rem]')}
        value={s.font}
        onChange={(e) =>
          e.target.value ? c().setFontFamily(e.target.value).run() : c().unsetFontFamily().run()
        }
      >
        {KH_FONTS.map((f) => (
          <option key={f.label} value={f.value ?? ''}>
            {f.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Font size"
        className={cn(selectCls, 'w-[4.25rem]')}
        value={s.size}
        onChange={(e) =>
          e.target.value ? c().setFontSize(`${e.target.value}px`).run() : c().unsetFontSize().run()
        }
      >
        <option value="">Size</option>
        {KH_SIZES.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
      <Sep />
      <Tb
        label="Bold (Ctrl+B)"
        active={s.bold}
        onClick={() => c().toggleBold().run()}
        testId="kh-bold"
      >
        <Bold className="size-4" />
      </Tb>
      <Tb label="Italic (Ctrl+I)" active={s.italic} onClick={() => c().toggleItalic().run()}>
        <Italic className="size-4" />
      </Tb>
      <Tb
        label="Underline (Ctrl+U)"
        active={s.underline}
        onClick={() => c().toggleUnderline().run()}
      >
        <Underline className="size-4" />
      </Tb>
      <Tb label="Strikethrough" active={s.strike} onClick={() => c().toggleStrike().run()}>
        <Strikethrough className="size-4" />
      </Tb>
      <Tb label="Subscript" active={s.sub} onClick={() => c().toggleSubscript().run()}>
        <SubIcon className="size-4" />
      </Tb>
      <Tb label="Superscript" active={s.sup} onClick={() => c().toggleSuperscript().run()}>
        <SupIcon className="size-4" />
      </Tb>
      <span className="relative">
        <Tb label="Font colour" active={pop === 'color'} onClick={() => toggle('color')}>
          <Baseline className="size-4" style={s.color ? { color: s.color } : undefined} />
        </Tb>
        {pop === 'color' ? (
          <Swatches
            colors={KH_TEXT_COLORS}
            onPick={(col) => {
              if (col) c().setColor(col).run();
              else c().unsetColor().run();
              setPop(null);
            }}
            onClose={() => setPop(null)}
          />
        ) : null}
      </span>
      <span className="relative">
        <Tb label="Highlight" active={pop === 'highlight'} onClick={() => toggle('highlight')}>
          <Highlighter className="size-4" />
        </Tb>
        {pop === 'highlight' ? (
          <Swatches
            colors={KH_HIGHLIGHTS}
            onPick={(col) => {
              if (col) c().setHighlight({ color: col }).run();
              else c().unsetHighlight().run();
              setPop(null);
            }}
            onClose={() => setPop(null)}
          />
        ) : null}
      </span>
      <Tb label="Clear formatting" onClick={() => c().unsetAllMarks().clearNodes().run()}>
        <Eraser className="size-4" />
      </Tb>
      <Sep />
      <Tb label="Bulleted list" active={s.bullet} onClick={() => c().toggleBulletList().run()}>
        <List className="size-4" />
      </Tb>
      <Tb label="Numbered list" active={s.ordered} onClick={() => c().toggleOrderedList().run()}>
        <ListOrdered className="size-4" />
      </Tb>
      <Tb
        label="Checklist"
        active={s.task}
        onClick={() => c().toggleTaskList().run()}
        testId="kh-checklist"
      >
        <CheckSquare className="size-4" />
      </Tb>
      <Tb
        label="Decrease indent (Shift+Tab)"
        onClick={() => {
          if (editor.isActive('listItem')) c().liftListItem('listItem').run();
          else if (editor.isActive('taskItem')) c().liftListItem('taskItem').run();
          else c().outdent().run();
        }}
      >
        <IndentDecrease className="size-4" />
      </Tb>
      <Tb
        label="Increase indent (Tab)"
        onClick={() => {
          if (editor.isActive('listItem')) c().sinkListItem('listItem').run();
          else if (editor.isActive('taskItem')) c().sinkListItem('taskItem').run();
          else c().indent().run();
        }}
      >
        <IndentIncrease className="size-4" />
      </Tb>
      <select
        aria-label="Line spacing"
        title="Line spacing"
        className={cn(selectCls, 'w-[4.5rem]')}
        value={s.lineHeight}
        onChange={(e) =>
          e.target.value ? c().setLineHeight(e.target.value).run() : c().unsetLineHeight().run()
        }
      >
        <option value="">Line</option>
        {LINE_HEIGHTS.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
      <span className="sm:hidden">
        <Tb
          label={more ? 'Fewer tools' : 'More tools'}
          active={more}
          onClick={() => setMore((v) => !v)}
        >
          <Ellipsis className="size-4" />
        </Tb>
      </span>
      <div className={cn('contents', !more && 'max-sm:hidden')}>
        <Sep />
        <Tb
          label="Align left"
          active={s.align === 'left'}
          onClick={() => c().setTextAlign('left').run()}
        >
          <AlignLeft className="size-4" />
        </Tb>
        <Tb
          label="Centre"
          active={s.align === 'center'}
          onClick={() => c().setTextAlign('center').run()}
        >
          <AlignCenter className="size-4" />
        </Tb>
        <Tb
          label="Align right"
          active={s.align === 'right'}
          onClick={() => c().setTextAlign('right').run()}
        >
          <AlignRight className="size-4" />
        </Tb>
        <Tb
          label="Justify"
          active={s.align === 'justify'}
          onClick={() => c().setTextAlign('justify').run()}
        >
          <AlignJustify className="size-4" />
        </Tb>
        <Sep />
        <Tb label="Link (Ctrl+K)" active={s.link} onClick={() => setLinkOpen(true)}>
          <Link2 className="size-4" />
        </Tb>
        <Tb label="Quote" active={s.quote} onClick={() => c().toggleBlockquote().run()}>
          <Quote className="size-4" />
        </Tb>
        <Tb label="Inline code" active={s.code} onClick={() => c().toggleCode().run()}>
          <Code className="size-4" />
        </Tb>
        <Tb label="Code block" active={s.codeBlock} onClick={() => c().toggleCodeBlock().run()}>
          <Code2 className="size-4" />
        </Tb>
        <Tb label="Divider" onClick={() => c().setHorizontalRule().run()}>
          <Minus className="size-4" />
        </Tb>
        <span className="relative">
          <Tb
            label="Table"
            active={s.table || pop === 'table'}
            onClick={() => toggle('table')}
            testId="kh-table"
          >
            <TableIcon className="size-4" />
          </Tb>
          {pop === 'table' ? (
            <TableMenu editor={editor} inTable={s.table} onClose={() => setPop(null)} />
          ) : null}
        </span>
        <Tb label="Picture" disabled={!canAttach} onClick={onPickImage}>
          <ImagePlus className="size-4" />
        </Tb>
        <Tb label="Attach a file" disabled={!canAttach} onClick={onPickFile}>
          <Paperclip className="size-4" />
        </Tb>
        <span className="relative">
          <Tb label="Emoji" active={pop === 'emoji'} onClick={() => toggle('emoji')}>
            <Smile className="size-4" />
          </Tb>
          {pop === 'emoji' ? (
            <EmojiPicker
              className="absolute right-0 top-9 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-border bg-surface shadow-xl sm:left-0 sm:right-auto"
              onPick={(em) => {
                c().insertContent(em).run();
              }}
              onClose={() => setPop(null)}
            />
          ) : null}
        </span>
        <span className="relative">
          <Tb
            label="Special characters"
            active={pop === 'special'}
            onClick={() => toggle('special')}
          >
            <Omega className="size-4" />
          </Tb>
          {pop === 'special' ? (
            <PopPanel onClose={() => setPop(null)} label="Special characters">
              <div className="grid grid-cols-9 gap-0.5">
                {SPECIAL.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    aria-label={`Insert ${ch}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => c().insertContent(ch).run()}
                    className="grid size-8 place-items-center rounded-md text-body text-text hover:bg-surface-raised"
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </PopPanel>
          ) : null}
        </span>
      </div>
      <LinkDialog editor={editor} open={linkOpen} onOpenChange={setLinkOpen} />
    </div>
  );
}

function PopPanel({
  children,
  onClose,
  label,
}: {
  children: React.ReactNode;
  onClose: () => void;
  label: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as globalThis.Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);
  // Keep inside the screen: open to the left when there is no room on the right.
  const [alignRight, setAlignRight] = React.useState(false);
  React.useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (r && r.right > window.innerWidth - 8) setAlignRight(true);
  }, []);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      className={cn(
        'absolute top-9 z-40 max-w-[calc(100vw-1rem)] rounded-xl border border-border bg-surface p-2 shadow-xl',
        alignRight ? 'right-0' : 'left-0',
      )}
    >
      {children}
    </div>
  );
}

function Swatches({
  colors,
  onPick,
  onClose,
}: {
  colors: string[];
  onPick: (c: string | null) => void;
  onClose: () => void;
}) {
  return (
    <PopPanel onClose={onClose} label="Colours">
      <div className="grid w-44 grid-cols-6 gap-1.5">
        {colors.map((col) => (
          <button
            key={col}
            type="button"
            aria-label={`Colour ${col}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(col)}
            className="size-6 rounded-full border border-border shadow-sm"
            style={{ background: col }}
          />
        ))}
      </div>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onPick(null)}
        className="mt-2 w-full rounded-md px-2 py-1 text-start text-meta text-text-muted hover:bg-surface-raised"
      >
        Remove colour
      </button>
    </PopPanel>
  );
}

function TableMenu({
  editor,
  inTable,
  onClose,
}: {
  editor: Editor;
  inTable: boolean;
  onClose: () => void;
}) {
  const [rows, setRows] = React.useState(3);
  const [cols, setCols] = React.useState(3);
  const c = () => editor.chain().focus();
  const item = (label: string, icon: React.ReactNode, run: () => void, enabled = true) => (
    <button
      type="button"
      disabled={!enabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        run();
        onClose();
      }}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-meta text-text hover:bg-surface-raised disabled:opacity-40"
    >
      {icon}
      {label}
    </button>
  );
  return (
    <PopPanel onClose={onClose} label="Table">
      <div className="w-56">
        <p className="px-2 pb-1 text-meta font-semibold text-text-muted">Insert a table</p>
        <div className="flex items-center gap-2 px-2 pb-2">
          <label className="flex items-center gap-1 text-meta text-text-muted">
            Rows
            <input
              type="number"
              min={1}
              max={50}
              value={rows}
              onChange={(e) => setRows(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
              className="h-7 w-12 rounded border border-border bg-surface px-1 text-text"
            />
          </label>
          <label className="flex items-center gap-1 text-meta text-text-muted">
            Columns
            <input
              type="number"
              min={1}
              max={12}
              value={cols}
              onChange={(e) => setCols(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
              className="h-7 w-12 rounded border border-border bg-surface px-1 text-text"
            />
          </label>
        </div>
        {item('Insert table', <TableIcon className="size-3.5" />, () =>
          c().insertTable({ rows, cols, withHeaderRow: true }).run(),
        )}
        <div className="my-1 h-px bg-border" />
        {item(
          'Add row below',
          <Rows3 className="size-3.5" />,
          () => c().addRowAfter().run(),
          inTable,
        )}
        {item(
          'Add column right',
          <Columns3 className="size-3.5" />,
          () => c().addColumnAfter().run(),
          inTable,
        )}
        {item('Delete row', <Trash2 className="size-3.5" />, () => c().deleteRow().run(), inTable)}
        {item(
          'Delete column',
          <Trash2 className="size-3.5" />,
          () => c().deleteColumn().run(),
          inTable,
        )}
        {item(
          'Merge cells',
          <TableCellsMerge className="size-3.5" />,
          () => c().mergeCells().run(),
          inTable,
        )}
        {item(
          'Split cell',
          <TableCellsSplit className="size-3.5" />,
          () => c().splitCell().run(),
          inTable,
        )}
        {item(
          'Header row on/off',
          <Rows3 className="size-3.5" />,
          () => c().toggleHeaderRow().run(),
          inTable,
        )}
        {item(
          'Delete table',
          <Trash2 className="size-3.5" />,
          () => c().deleteTable().run(),
          inTable,
        )}
      </div>
    </PopPanel>
  );
}

function LinkDialog({
  editor,
  open,
  onOpenChange,
}: {
  editor: Editor;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [href, setHref] = React.useState('');
  const [text, setText] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setHref((editor.getAttributes('link').href as string | undefined) ?? '');
    const { from, to } = editor.state.selection;
    setText(editor.state.doc.textBetween(from, to, ' '));
    setError(null);
  }, [open, editor]);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && editor.isFocused) {
        e.preventDefault();
        onOpenChange(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editor, onOpenChange]);
  const apply = () => {
    let url = href.trim();
    if (url && !/^[a-z]+:/i.test(url) && !url.startsWith('/') && !url.startsWith('#'))
      url = `https://${url}`;
    if (url && !khSafeHref(url)) return setError('Use a web, email or phone link.');
    const chain = editor.chain().focus().extendMarkRange('link');
    if (!url) chain.unsetLink().run();
    else if (editor.state.selection.empty && text.trim())
      chain
        .insertContent({
          type: 'text',
          text: text.trim(),
          marks: [{ type: 'link', attrs: { href: url } }],
        })
        .run();
    else chain.setLink({ href: url }).run();
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Link" description="Add a web address, email or phone link.">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
        >
          {editor.state.selection.empty ? (
            <label className="block text-meta text-text-muted">
              Text to show
              <Input value={text} onChange={(e) => setText(e.target.value)} className="mt-1" />
            </label>
          ) : null}
          <label className="block text-meta text-text-muted">
            Address
            <Input
              autoFocus
              value={href}
              placeholder="https://example.com"
              onChange={(e) => setHref(e.target.value)}
              className="mt-1"
            />
          </label>
          {error ? <p className="text-meta text-danger">{error}</p> : null}
          <div className="flex justify-end gap-2">
            {editor.isActive('link') ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  editor.chain().focus().extendMarkRange('link').unsetLink().run();
                  onOpenChange(false);
                }}
              >
                Remove link
              </Button>
            ) : null}
            <Button type="submit">Apply</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
