'use client';
import * as React from 'react';
import { Extension, Node, mergeAttributes, type CommandProps } from '@tiptap/core';
import { TextSelection, type EditorState } from '@tiptap/pm/state';
import type { Node as PmNode } from '@tiptap/pm/model';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
  type Extensions,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { TextStyleKit } from '@tiptap/extension-text-style';
import { TableCell, TableHeader, TableKit } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  ImageOff,
  Paperclip,
  Play,
  Trash2,
} from 'lucide-react';
import { cn } from '@sampledge/ui';
import { khEmbedUrl, khSafeHref } from '@sampledge/contracts';
import { formatBytes } from '@/lib/uploads';
import { FindReplace } from './kh-find';
import { LiveCursors } from './kh-live';

/**
 * The Knowledge Hub editor's building blocks (docs/knowledge-hub.md). Only MIT Tiptap
 * extensions plus our own: indentation, pictures stored as Knowledge Hub files, file cards with a
 * preview, columns, embedded players, find and replace, and other people's carets. The node and mark names match KH_NODE_TYPES / KH_MARK_TYPES in contracts, which
 * the server keeps to when it cleans a saved page.
 */

/** Links to the files of the page being edited (short-lived, refreshed by the page). */
export const KhFilesContext = React.createContext<{
  urls: Record<string, string | null>;
  refresh(): void;
}>({ urls: {}, refresh: () => undefined });

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    khIndent: {
      indent: () => ReturnType;
      outdent: () => ReturnType;
    };
    khFile: {
      setKhColumns: (count: number) => ReturnType;
      unsetKhColumns: () => ReturnType;
      insertKhEmbed: (url: string) => ReturnType;
      insertKhFile: (a: { fileId: string; name: string; size: number; mime: string }) => ReturnType;
    };
  }
}

const INDENT_TYPES = ['paragraph', 'heading'];
const MAX_INDENT = 8;

/** Indent / outdent paragraphs and headings (Tab and Shift+Tab outside lists). */
export const Indent = Extension.create({
  name: 'khIndent',
  addGlobalAttributes() {
    return [
      {
        types: INDENT_TYPES,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => Number(el.getAttribute('data-indent')) || 0,
            renderHTML: (attrs) => (attrs.indent ? { 'data-indent': attrs.indent } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    const shift =
      (by: number) =>
      () =>
      ({
        tr,
        state,
        dispatch,
      }: {
        tr: import('@tiptap/pm/state').Transaction;
        state: import('@tiptap/pm/state').EditorState;
        dispatch?: unknown;
      }) => {
        let changed = false;
        state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
          if (!INDENT_TYPES.includes(node.type.name)) return;
          const cur = Number(node.attrs.indent) || 0;
          const next = Math.max(0, Math.min(MAX_INDENT, cur + by));
          if (next === cur) return;
          tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
          changed = true;
        });
        if (changed && dispatch) (dispatch as (t: typeof tr) => void)(tr);
        return changed;
      };
    return { indent: shift(1), outdent: shift(-1) } as never;
  },
  addKeyboardShortcuts() {
    const inList = () =>
      this.editor.isActive('listItem') ||
      this.editor.isActive('taskItem') ||
      this.editor.isActive('table');
    return {
      Tab: () => (inList() ? false : this.editor.commands.indent()),
      'Shift-Tab': () => (inList() ? false : this.editor.commands.outdent()),
    };
  },
});

function ImageView({ node, updateAttributes, deleteNode, selected, editor }: NodeViewProps) {
  const { urls, refresh } = React.useContext(KhFilesContext);
  const fileId = node.attrs.fileId as string | null;
  const src = fileId ? (urls[fileId] ?? null) : (node.attrs.src as string | null);
  const [broken, setBroken] = React.useState(false);
  const imgRef = React.useRef<HTMLImageElement>(null);
  const width = node.attrs.width as number | null;
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const img = imgRef.current;
    if (!img) return;
    const startX = e.clientX;
    const startW = img.getBoundingClientRect().width;
    const max = img.parentElement?.parentElement?.getBoundingClientRect().width ?? 2000;
    const move = (ev: PointerEvent) => {
      const w = Math.round(Math.max(60, Math.min(max, startW + ev.clientX - startX)));
      img.style.width = `${w}px`;
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const w = Math.round(Math.max(60, Math.min(max, startW + ev.clientX - startX)));
      updateAttributes({ width: w });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const align = node.attrs.align as string | null;
  const tool = (label: string, on: boolean, icon: React.ReactNode, run: () => void) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      className={cn(
        'grid h-7 min-w-7 place-items-center rounded-md px-1 text-[11px] font-semibold text-text-muted hover:bg-surface-raised hover:text-text',
        on && 'bg-accent/15 text-accent',
      )}
    >
      {icon}
    </button>
  );
  // A picture on another website: this app doesn't load those (they could track who reads).
  const elsewhere = !fileId && src && /^https?:/i.test(src);
  return (
    <NodeViewWrapper
      className={cn('my-2', align === 'center' && 'text-center', align === 'right' && 'text-end')}
      data-drag-handle
    >
      <span className="relative inline-block max-w-full align-top">
        {src && !broken && !elsewhere ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imgRef}
            src={src}
            alt={(node.attrs.alt as string) || ''}
            style={{ width: width ? `${width}px` : undefined }}
            className="block h-auto max-w-full rounded-lg border border-border"
            onError={() => {
              setBroken(true);
              // Links last a few minutes: ask for fresh ones.
              if (fileId) {
                refresh();
                setTimeout(() => setBroken(false), 1500);
              }
            }}
            draggable={false}
          />
        ) : elsewhere ? (
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex max-w-full items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-meta !no-underline"
          >
            <ExternalLink className="size-4 shrink-0" aria-hidden />
            <span className="truncate">
              {(node.attrs.alt as string) || 'Picture on another website'}
            </span>
          </a>
        ) : (
          <span className="flex h-28 w-56 max-w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-meta text-text-muted">
            <ImageOff className="size-5" aria-hidden />
            Picture loading…
          </span>
        )}
        {selected && editor.isEditable ? (
          <>
            <span
              contentEditable={false}
              className="absolute left-1/2 top-2 z-10 flex -translate-x-1/2 gap-0.5 rounded-lg border border-border bg-surface p-0.5 shadow-lg"
            >
              {tool('Picture on the left', !align, <AlignLeft className="size-3.5" />, () =>
                updateAttributes({ align: null }),
              )}
              {tool(
                'Picture in the middle',
                align === 'center',
                <AlignCenter className="size-3.5" />,
                () => updateAttributes({ align: 'center' }),
              )}
              {tool(
                'Picture on the right',
                align === 'right',
                <AlignRight className="size-3.5" />,
                () => updateAttributes({ align: 'right' }),
              )}
              {[25, 50, 100].map((pct) => (
                <React.Fragment key={pct}>
                  {tool(`${pct}% wide`, false, `${pct}%`, () => {
                    const room = imgRef.current?.closest('.kh-prose')?.clientWidth ?? 800;
                    updateAttributes({ width: Math.round((room * pct) / 100) });
                  })}
                </React.Fragment>
              ))}
              {tool('Remove picture', false, <Trash2 className="size-3.5" />, deleteNode)}
            </span>
            <span
              role="separator"
              aria-label="Resize picture"
              onPointerDown={startResize}
              className="absolute -bottom-1.5 -right-1.5 size-4 cursor-nwse-resize touch-none rounded-full border-2 border-surface bg-accent shadow"
            />
          </>
        ) : null}
      </span>
    </NodeViewWrapper>
  );
}

/** Pictures: a Knowledge Hub file (`fileId`) or an https address, resizable. */
export const KhImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      // Written out too, so copying a picture inside a note keeps it.
      fileId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-file-id'),
        renderHTML: (a) => (a.fileId ? { 'data-file-id': a.fileId } : {}),
      },
      width: {
        default: null,
        parseHTML: (el) => Number(el.getAttribute('width')) || null,
        renderHTML: (a) => (a.width ? { width: a.width } : {}),
      },
      align: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-align'),
        renderHTML: (a) => (a.align ? { 'data-align': a.align } : {}),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'img[data-file-id]' }, { tag: 'img[src^="https:"]' }];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
}).configure({ inline: false, allowBase64: false });

const PREVIEW_MAX = 25 * 1024 * 1024;
const canPreview = (mime: string, name: string, size: number) =>
  size <= PREVIEW_MAX &&
  (mime === 'application/pdf' ||
    /^text\/(plain|csv|markdown)/.test(mime) ||
    /\.(txt|csv|md)$/i.test(name));

/** The document itself, inside the note. */
function FilePreview({ url, name, mime }: { url: string; name: string; mime: string }) {
  const [shown, setShown] = React.useState<{ pdf?: string; text?: string; error?: string } | null>(
    null,
  );
  React.useEffect(() => {
    let made: string | null = null;
    let off = false;
    void (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('This file can’t be opened right now.');
        const isPdf = mime === 'application/pdf';
        const body = isPdf ? await res.arrayBuffer() : await res.text();
        if (off) return;
        if (typeof body === 'string') return setShown({ text: body.slice(0, 200_000) });
        made = URL.createObjectURL(new Blob([body], { type: 'application/pdf' }));
        setShown({ pdf: made });
      } catch (e) {
        if (!off) setShown({ error: (e as Error).message });
      }
    })();
    return () => {
      off = true;
      if (made) URL.revokeObjectURL(made);
    };
    // A renewed link is the same file: don't load it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, mime]);
  if (!shown) return <p className="p-3 text-meta text-text-muted">Opening {name}…</p>;
  if (shown.error) return <p className="p-3 text-meta text-danger">{shown.error}</p>;
  if (shown.pdf)
    return <iframe src={shown.pdf} title={name} className="h-[70vh] max-h-[52rem] w-full" />;
  return (
    <pre className="!m-0 max-h-[26rem] !rounded-none !border-0 overflow-auto whitespace-pre-wrap">
      {shown.text}
    </pre>
  );
}

function FileCard({ node, selected, updateAttributes, deleteNode, editor }: NodeViewProps) {
  const { urls } = React.useContext(KhFilesContext);
  const fileId = node.attrs.fileId as string;
  const url = urls[fileId] ?? null;
  const name = (node.attrs.name as string) || 'File';
  const mime = (node.attrs.mime as string) || '';
  const size = Number(node.attrs.size) || 0;
  // Readers can open it for themselves; for people who can write, it stays open in the note.
  const [mine, setMine] = React.useState<boolean | null>(null);
  const open = mine ?? node.attrs.preview === true;
  const Icon = mime.startsWith('text/') || /pdf|word|document/.test(mime) ? FileText : Paperclip;
  const btn =
    'grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface hover:text-text';
  return (
    <NodeViewWrapper
      className={cn(
        'my-2 overflow-hidden rounded-xl border bg-surface-raised',
        open ? 'max-w-full' : 'max-w-md',
        selected ? 'border-accent' : 'border-border',
      )}
      data-drag-handle
      contentEditable={false}
      data-testid="kh-file-card"
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent">
          <Icon className="size-4.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-label font-semibold text-text">{name}</span>
          <span className="block text-meta text-text-muted">
            {formatBytes(size)}
            {mime ? ` · ${(name.split('.').pop() ?? '').toUpperCase()}` : ''}
          </span>
        </span>
        {url && canPreview(mime, name, size) ? (
          <button
            type="button"
            aria-label={open ? `Hide ${name}` : `Show ${name} here`}
            title={open ? 'Hide preview' : 'Show it in the note'}
            onClick={() => {
              if (editor.isEditable) updateAttributes({ preview: !open });
              else setMine(!open);
            }}
            className={btn}
          >
            {open ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        ) : null}
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            download={name}
            aria-label={`Download ${name}`}
            className={btn}
          >
            <Download className="size-4" />
          </a>
        ) : null}
        {selected && editor.isEditable ? (
          <button type="button" aria-label={`Remove ${name}`} onClick={deleteNode} className={btn}>
            <Trash2 className="size-4" />
          </button>
        ) : null}
      </div>
      {open && url ? (
        <div className="border-t border-border bg-surface">
          <FilePreview url={url} name={name} mime={mime} />
        </div>
      ) : null}
    </NodeViewWrapper>
  );
}

/** A file card in the text (the file itself is attached to the page). */
export const FileAttachment = Node.create({
  name: 'fileAttachment',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      fileId: { default: null },
      name: { default: 'File' },
      size: { default: 0 },
      mime: { default: '' },
      preview: { default: false },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-kh-file]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-kh-file': '' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FileCard);
  },
  addCommands() {
    return {
      insertKhFile:
        (a: { fileId: string; name: string; size: number; mime: string }) =>
        ({ commands }: { commands: { insertContent: (c: unknown) => boolean } }) =>
          commands.insertContent({ type: this.name, attrs: a }),
    } as never;
  },
});

/** Text side by side in two to four columns. */
export const Column = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-kh-column]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'div',
    mergeAttributes(HTMLAttributes, { 'data-kh-column': '' }),
    0,
  ],
});
export const Columns = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column{2,4}',
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-kh-columns]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'div',
    mergeAttributes(HTMLAttributes, { 'data-kh-columns': '' }),
    0,
  ],
  addCommands() {
    const find = (state: EditorState) => {
      const { $from } = state.selection;
      for (let d = $from.depth; d > 0; d--)
        if ($from.node(d).type.name === 'columns')
          return { node: $from.node(d), pos: $from.before(d) };
      return null;
    };
    return {
      // Around columns: changes how many there are. Anywhere else: adds a set.
      setKhColumns:
        (count: number) =>
        ({ state, tr, dispatch, commands }: CommandProps) => {
          const at = find(state);
          const n = Math.max(2, Math.min(4, Math.round(count)));
          if (!at) {
            const ok = commands.insertContent({
              type: 'columns',
              content: Array.from({ length: n }, () => ({
                type: 'column',
                content: [{ type: 'paragraph' }],
              })),
            });
            // Writing starts in the first column.
            const made = ok && dispatch ? find(state) : null;
            if (made) tr.setSelection(TextSelection.create(tr.doc, made.pos + 3));
            return ok;
          }
          const cols: PmNode[] = [];
          at.node.forEach((c) => cols.push(c));
          while (cols.length < n) cols.push(state.schema.nodes.column!.createAndFill() as PmNode);
          // Fewer: the text of the ones that go moves into the last one that stays.
          while (cols.length > n) {
            const last = cols.pop()!;
            const prev = cols.pop()!;
            cols.push(prev.copy(prev.content.append(last.content)));
          }
          dispatch?.(
            state.tr.replaceWith(
              at.pos,
              at.pos + at.node.nodeSize,
              at.node.type.create(at.node.attrs, cols),
            ),
          );
          return true;
        },
      unsetKhColumns:
        () =>
        ({ state, dispatch }: CommandProps) => {
          const at = find(state);
          if (!at) return false;
          const blocks: PmNode[] = [];
          at.node.forEach((c) => c.forEach((b) => blocks.push(b)));
          dispatch?.(state.tr.replaceWith(at.pos, at.pos + at.node.nodeSize, blocks));
          return true;
        },
    } as never;
  },
});

/** A video or document player. It loads nothing from the other site until someone opens it. */
function EmbedView({ node, selected, deleteNode, editor }: NodeViewProps) {
  const url = node.attrs.url as string;
  const e = khEmbedUrl(url);
  const [open, setOpen] = React.useState(false);
  return (
    <NodeViewWrapper
      className={cn(
        'my-2 overflow-hidden rounded-xl border bg-surface-raised',
        selected ? 'border-accent' : 'border-border',
      )}
      data-drag-handle
      contentEditable={false}
      data-testid="kh-embed"
    >
      {open && e ? (
        <iframe
          src={e.src}
          title={e.label}
          className={cn('w-full', e.label === 'Google Docs' ? 'h-[70vh]' : 'aspect-video')}
          allow="fullscreen; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
        />
      ) : (
        <div className="flex items-center gap-3 px-3 py-3">
          <button
            type="button"
            onClick={() => setOpen(true)}
            disabled={!e}
            aria-label={`Show the ${e?.label ?? 'embedded'} content here`}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-fg disabled:opacity-50"
          >
            <Play className="size-5" />
          </button>
          <span className="min-w-0 flex-1">
            <span className="block text-label font-semibold text-text">{e?.label ?? 'Link'}</span>
            <a
              href={khSafeHref(url) ?? undefined}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="block truncate text-meta"
            >
              {url}
            </a>
          </span>
          {selected && editor.isEditable ? (
            <button
              type="button"
              aria-label="Remove"
              onClick={deleteNode}
              className="grid size-8 place-items-center rounded-md text-text-muted hover:bg-surface hover:text-text"
            >
              <Trash2 className="size-4" />
            </button>
          ) : null}
        </div>
      )}
    </NodeViewWrapper>
  );
}
export const Embed = Node.create({
  name: 'embed',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    url: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('data-kh-embed') },
  }),
  parseHTML: () => [{ tag: 'div[data-kh-embed]' }],
  renderHTML: ({ node }) => ['div', { 'data-kh-embed': node.attrs.url as string }],
  addNodeView: () => ReactNodeViewRenderer(EmbedView),
  addCommands() {
    return {
      insertKhEmbed:
        (url: string) =>
        ({ commands }: CommandProps) =>
          !!khEmbedUrl(url) && commands.insertContent({ type: 'embed', attrs: { url } }),
    } as never;
  },
});

/** One emoji as its own node (written by the phone app). */
const EmojiNode = Node.create({
  name: 'emoji',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ emoji: { default: '' } }),
  parseHTML: () => [{ tag: 'span[data-kh-emoji]' }],
  renderHTML: ({ node }) => ['span', { 'data-kh-emoji': '' }, node.attrs.emoji as string],
  renderText: ({ node }) => node.attrs.emoji as string,
});

/** `rgb(1, 2, 3)` as `#010203`; anything see-through or unknown is no colour. */
const cssHex = (v: string) => {
  const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(v);
  return m
    ? `#${m
        .slice(1)
        .map((n) => Number(n).toString(16).padStart(2, '0'))
        .join('')}`
    : null;
};
const cellColor = {
  backgroundColor: {
    default: null,
    // Word and Excel write the colour as a style.
    parseHTML: (el: HTMLElement) =>
      el.getAttribute('data-bg') || cssHex(el.style.backgroundColor) || null,
    renderHTML: (a: Record<string, unknown>) =>
      a.backgroundColor
        ? {
            'data-bg': a.backgroundColor,
            style: `background-color:${a.backgroundColor as string};color:#111827`,
          }
        : {},
  },
};

export function khExtensions(placeholder = 'Start writing…'): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        isAllowedUri: (url) => !!khSafeHref(url),
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
      },
    }),
    TextStyleKit,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Subscript,
    Superscript,
    TableKit.configure({ table: { resizable: true }, tableCell: false, tableHeader: false }),
    TableCell.extend({
      addAttributes() {
        return { ...this.parent?.(), ...cellColor };
      },
    }),
    TableHeader.extend({
      addAttributes() {
        return { ...this.parent?.(), ...cellColor };
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    KhImage,
    FileAttachment,
    Columns,
    Column,
    Embed,
    EmojiNode,
    Indent,
    FindReplace,
    LiveCursors,
    CharacterCount,
    Placeholder.configure({ placeholder }),
  ];
}
