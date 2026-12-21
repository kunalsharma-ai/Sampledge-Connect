'use client';
import * as React from 'react';
import { Extension, Node, mergeAttributes } from '@tiptap/core';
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
import { TableKit } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import { Download, FileText, ImageOff, Paperclip } from 'lucide-react';
import { khSafeHref } from '@sampledge/contracts';
import { formatBytes } from '@/lib/uploads';

/**
 * The Knowledge Hub editor's building blocks (docs/knowledge-hub.md). Only MIT Tiptap
 * extensions plus three of our own: indentation, pictures stored as Knowledge Hub files, and
 * file cards. The node and mark names match KH_NODE_TYPES / KH_MARK_TYPES in contracts, which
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

function ImageView({ node, updateAttributes, selected, editor }: NodeViewProps) {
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
  return (
    <NodeViewWrapper className="my-2" data-drag-handle>
      <span className="relative inline-block max-w-full align-top">
        {src && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imgRef}
            src={src}
            alt={(node.attrs.alt as string) || ''}
            style={{ width: width ? `${width}px` : undefined }}
            className="block h-auto max-w-full rounded-lg border border-border"
            onError={() => {
              if (fileId) {
                // Links last a few minutes: ask for fresh ones once.
                setBroken(true);
                refresh();
                setTimeout(() => setBroken(false), 1500);
              } else setBroken(true);
            }}
            draggable={false}
          />
        ) : (
          <span className="flex h-28 w-56 max-w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-meta text-text-muted">
            <ImageOff className="size-5" aria-hidden />
            {src === null && fileId ? 'Picture loading…' : 'Picture can’t be shown'}
          </span>
        )}
        {selected && editor.isEditable ? (
          <span
            role="separator"
            aria-label="Resize picture"
            onPointerDown={startResize}
            className="absolute -bottom-1.5 -right-1.5 size-4 cursor-nwse-resize rounded-full border-2 border-surface bg-accent shadow"
          />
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
      fileId: { default: null, parseHTML: (el) => el.getAttribute('data-file-id') },
      width: {
        default: null,
        parseHTML: (el) => Number(el.getAttribute('width')) || null,
        renderHTML: (a) => (a.width ? { width: a.width } : {}),
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
}).configure({ inline: false, allowBase64: false });

function FileCard({ node, selected }: NodeViewProps) {
  const { urls } = React.useContext(KhFilesContext);
  const fileId = node.attrs.fileId as string;
  const url = urls[fileId] ?? null;
  const name = (node.attrs.name as string) || 'File';
  const mime = (node.attrs.mime as string) || '';
  const Icon = mime.startsWith('text/') || /pdf|word|document/.test(mime) ? FileText : Paperclip;
  return (
    <NodeViewWrapper
      className={`my-2 flex max-w-md items-center gap-3 rounded-xl border bg-surface-raised px-3 py-2.5 ${
        selected ? 'border-accent' : 'border-border'
      }`}
      data-drag-handle
      contentEditable={false}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent">
        <Icon className="size-4.5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-semibold text-text">{name}</span>
        <span className="block text-meta text-text-muted">
          {formatBytes(Number(node.attrs.size) || 0)}
          {mime ? ` · ${mime.split('/').pop()}` : ''}
        </span>
      </span>
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          download={name}
          aria-label={`Download ${name}`}
          className="grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface hover:text-text"
        >
          <Download className="size-4" />
        </a>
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
    TableKit.configure({ table: { resizable: true } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    KhImage,
    FileAttachment,
    Indent,
    CharacterCount,
    Placeholder.configure({ placeholder }),
  ];
}
