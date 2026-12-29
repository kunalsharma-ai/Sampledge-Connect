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
  Columns2,
  Columns3,
  Eraser,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Mic,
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
  PaintBucket,
  Search,
  SquarePlay,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import { Button, Dialog, DialogContent, Input, cn } from '@sampledge/ui';
import { khEmbedUrl, khSafeHref } from '@sampledge/contracts';
import { EmojiPicker } from '../workspace/emoji-picker';
import { MenuRow, Pop } from './kh-pop';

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
/** A tool that opens a panel (drawn above everything, see kh-pop.tsx). */
function ToolPop({
  label,
  active,
  icon,
  children,
  testId,
  className,
}: {
  label: string;
  active?: boolean;
  icon: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  testId?: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLSpanElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  return (
    <span ref={ref} className="inline-flex">
      <Tb label={label} active={active || open} onClick={() => setOpen((o) => !o)} testId={testId}>
        {icon}
      </Tb>
      {open ? (
        <Pop anchor={ref} label={label} onClose={close} className={className}>
          {children(close)}
        </Pop>
      ) : null}
    </span>
  );
}
const Sep = () => <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-border" />;
const selectCls =
  'h-8 shrink-0 rounded-md border border-border bg-surface px-1.5 text-meta text-text focus:outline-none focus:ring-2 focus:ring-accent/40';

/**
 * The formatting bar. Wraps onto more rows on narrow screens instead of overflowing; its panels
 * open next to their button, above everything else, and stay inside the screen.
 */
export function KhToolbar({
  editor,
  onPickImage,
  onPickFile,
  onFind,
  onVoice,
  canAttach,
}: {
  editor: Editor;
  onPickImage: () => void;
  onPickFile: () => void;
  onFind: () => void;
  onVoice: () => void;
  canAttach: boolean;
}) {
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [embedOpen, setEmbedOpen] = React.useState(false);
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
      columns: e.isActive('columns'),
      back: (e.getAttributes('textStyle').backgroundColor as string | undefined) ?? '',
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
              : e.isActive('heading', { level: 5 })
                ? 'h5'
                : e.isActive('heading', { level: 6 })
                  ? 'h6'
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

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="relative flex flex-wrap items-center gap-0.5 border-b border-border bg-surface/90 px-2 py-1.5 backdrop-blur kh-no-print max-md:py-1"
      data-testid="kh-toolbar"
    >
      <Tb label="Undo (Ctrl+Z)" disabled={!s.canUndo} onClick={() => c().undo().run()}>
        <Undo2 className="size-4" />
      </Tb>
      <Tb label="Redo (Ctrl+Y)" disabled={!s.canRedo} onClick={() => c().redo().run()}>
        <Redo2 className="size-4" />
      </Tb>
      <Sep />
      <Tb label="Speak instead of typing" onClick={onVoice} testId="kh-voice-tool">
        <Mic className="size-4" />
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
              .setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6 })
              .run();
        }}
      >
        <option value="p">Normal text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
        <option value="h4">Heading 4</option>
        <option value="h5">Heading 5</option>
        <option value="h6">Heading 6</option>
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
      <ToolPop
        label="Font colour"
        active={!!s.color}
        icon={<Baseline className="size-4" style={s.color ? { color: s.color } : undefined} />}
      >
        {(close) => (
          <Swatches
            colors={KH_TEXT_COLORS}
            value={s.color}
            onPick={(col) => {
              if (col) c().setColor(col).run();
              else c().unsetColor().run();
            }}
            onClose={close}
          />
        )}
      </ToolPop>
      <ToolPop label="Highlight" icon={<Highlighter className="size-4" />}>
        {(close) => (
          <Swatches
            colors={KH_HIGHLIGHTS}
            onPick={(col) => {
              if (col) c().setHighlight({ color: col }).run();
              else c().unsetHighlight().run();
            }}
            onClose={close}
          />
        )}
      </ToolPop>
      <ToolPop
        label="Background colour"
        active={!!s.back}
        icon={<PaintBucket className="size-4" />}
      >
        {(close) => (
          <Swatches
            colors={[...KH_TEXT_COLORS.slice(0, -1), ...KH_HIGHLIGHTS]}
            value={s.back}
            onPick={(col) => {
              if (col) c().setBackgroundColor(col).run();
              else c().unsetBackgroundColor().run();
            }}
            onClose={close}
          />
        )}
      </ToolPop>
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
        <ToolPop
          label="Table"
          active={s.table}
          testId="kh-table"
          icon={<TableIcon className="size-4" />}
        >
          {(close) => <TableMenu editor={editor} inTable={s.table} onClose={close} />}
        </ToolPop>
        <ToolPop
          label="Columns"
          active={s.columns}
          testId="kh-columns"
          icon={<Columns2 className="size-4" />}
          className="w-52 p-1.5"
        >
          {(close) => (
            <>
              {[2, 3, 4].map((n) => (
                <MenuRow
                  key={n}
                  onDone={close}
                  it={{
                    label: `${n} columns`,
                    icon: n === 2 ? Columns2 : Columns3,
                    run: () => c().setKhColumns(n).run(),
                  }}
                />
              ))}
              <MenuRow
                onDone={close}
                it={{
                  label: 'Back to one column',
                  icon: AlignJustify,
                  disabled: !s.columns,
                  run: () => c().unsetKhColumns().run(),
                }}
              />
            </>
          )}
        </ToolPop>
        <Tb label="Picture" disabled={!canAttach} onClick={onPickImage}>
          <ImagePlus className="size-4" />
        </Tb>
        <Tb label="Attach a file" disabled={!canAttach} onClick={onPickFile}>
          <Paperclip className="size-4" />
        </Tb>
        <Tb
          label="Video or online document"
          onClick={() => setEmbedOpen(true)}
          testId="kh-embed-add"
        >
          <SquarePlay className="size-4" />
        </Tb>
        <ToolPop label="Emoji" icon={<Smile className="size-4" />} className="p-0">
          {(close) => (
            <EmojiPicker
              className="static w-[min(22rem,calc(100vw-2rem))] border-0 shadow-none"
              onPick={(em) => {
                c().insertContent(em).run();
              }}
              onClose={close}
            />
          )}
        </ToolPop>
        <ToolPop label="Special characters" icon={<Omega className="size-4" />}>
          {() => (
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
          )}
        </ToolPop>
        <Sep />
        <Tb label="Find and replace (Ctrl+F)" onClick={onFind} testId="kh-find-open">
          <Search className="size-4" />
        </Tb>
      </div>
      <EmbedDialog editor={editor} open={embedOpen} onOpenChange={setEmbedOpen} />
      <LinkDialog editor={editor} open={linkOpen} onOpenChange={setLinkOpen} />
    </div>
  );
}

function Swatches({
  colors,
  value,
  onPick,
  onClose,
}: {
  colors: string[];
  value?: string;
  onPick: (c: string | null) => void;
  onClose: () => void;
}) {
  const [own, setOwn] = React.useState(/^#[0-9a-f]{6}$/i.test(value ?? '') ? value! : '#6366f1');
  const pick = (c: string | null) => {
    onPick(c);
    onClose();
  };
  return (
    <>
      <div className="grid w-44 grid-cols-6 gap-1.5">
        {colors.map((col) => (
          <button
            key={col}
            type="button"
            aria-label={`Colour ${col}`}
            aria-pressed={value === col}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(col)}
            className={cn(
              'size-6 rounded-full border border-border shadow-sm',
              value === col && 'ring-2 ring-accent ring-offset-1 ring-offset-surface',
            )}
            style={{ background: col }}
          />
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2 border-t border-border pt-2 text-meta text-text-muted">
        <input
          type="color"
          aria-label="Any colour"
          value={own}
          onChange={(e) => setOwn(e.target.value)}
          className="h-7 w-9 cursor-pointer rounded border border-border bg-transparent"
        />
        <button
          type="button"
          onClick={() => pick(own)}
          className="flex-1 rounded-md px-2 py-1 text-start hover:bg-surface-raised"
        >
          Use this colour
        </button>
      </div>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => pick(null)}
        className="mt-1 w-full rounded-md px-2 py-1 text-start text-meta text-text-muted hover:bg-surface-raised"
      >
        Remove colour
      </button>
    </>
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
        'Add row above',
        <Rows3 className="size-3.5" />,
        () => c().addRowBefore().run(),
        inTable,
      )}
      {item(
        'Add row below',
        <Rows3 className="size-3.5" />,
        () => c().addRowAfter().run(),
        inTable,
      )}
      {item(
        'Add column left',
        <Columns3 className="size-3.5" />,
        () => c().addColumnBefore().run(),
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
      {inTable ? (
        <div
          className="flex items-center gap-1.5 px-2 py-1.5"
          role="group"
          aria-label="Cell colour"
        >
          {[null, ...CELL_COLORS].map((col) => (
            <button
              key={col ?? 'none'}
              type="button"
              aria-label={col ? `Cell colour ${col}` : 'No cell colour'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                c().setCellAttribute('backgroundColor', col).run();
                onClose();
              }}
              className={cn('size-5 rounded border border-border', !col && 'border-dashed')}
              style={{ background: col ?? undefined }}
            />
          ))}
        </div>
      ) : null}
      {item(
        'Delete table',
        <Trash2 className="size-3.5" />,
        () => c().deleteTable().run(),
        inTable,
      )}
    </div>
  );
}

const CELL_COLORS = ['#fef9c3', '#dcfce7', '#e0f2fe', '#ede9fe', '#fce7f3', '#ffedd5', '#f3f4f6'];

/** A YouTube or Vimeo video, or a Google document, shown inside the note. */
function EmbedDialog({
  editor,
  open,
  onOpenChange,
}: {
  editor: Editor;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [url, setUrl] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setUrl('');
    setError(null);
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Video or online document"
        description="Works with YouTube, Vimeo, and Google Docs, Sheets and Slides links. A Google document shows only to people who may open it there."
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!khEmbedUrl(url))
              return setError(
                'This link can’t be shown inside a note. Add it as a normal link instead.',
              );
            editor.chain().focus().insertKhEmbed(url.trim()).run();
            onOpenChange(false);
          }}
        >
          <Input
            autoFocus
            aria-label="Address"
            placeholder="https://www.youtube.com/watch?v=…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          {error ? <p className="text-meta text-danger">{error}</p> : null}
          <div className="flex justify-end">
            <Button type="submit">Add</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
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
