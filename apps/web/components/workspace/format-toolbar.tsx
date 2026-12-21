'use client';
import * as React from 'react';
import {
  Bold,
  Code,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  RemoveFormatting,
  SquareCode,
  Strikethrough,
  TextQuote,
  Underline,
  X,
} from 'lucide-react';
import { normalizeLinkUrl, type FormatMarker, type LineFormat } from '@sampledge/contracts';
import { Tooltip, cn } from '@sampledge/ui';

/** What the toolbar asks the composer to do with the selection. */
export type FormatAction =
  | { kind: 'wrap'; marker: FormatMarker }
  | { kind: 'lines'; format: LineFormat }
  | { kind: 'link'; url: string; words: string }
  | { kind: 'snippet' }
  | { kind: 'clear' };

const WRAP: { marker: FormatMarker; icon: typeof Bold; label: string; keys?: string }[] = [
  { marker: '**', icon: Bold, label: 'Bold', keys: 'Ctrl+B' },
  { marker: '_', icon: Italic, label: 'Italic', keys: 'Ctrl+I' },
  { marker: '++', icon: Underline, label: 'Underline', keys: 'Ctrl+U' },
  { marker: '~~', icon: Strikethrough, label: 'Strikethrough', keys: 'Ctrl+Shift+X' },
  { marker: '==', icon: Highlighter, label: 'Highlight' },
];
const LINES: { format: LineFormat; icon: typeof List; label: string }[] = [
  { format: 'bullets', icon: List, label: 'Bulleted list' },
  { format: 'numbers', icon: ListOrdered, label: 'Numbered list' },
  { format: 'quote', icon: TextQuote, label: 'Quote' },
];

const BTN =
  'flex size-7 items-center justify-center rounded-sm text-text-muted transition-colors hover:bg-surface hover:text-text focus-visible:outline-2 focus-visible:outline-accent';

/**
 * The expandable formatting row above the message box (the composer's "Aa" button), Teams
 * style. Formatting is stored as light markers in the text (packages/contracts formatting.ts),
 * so it looks the same after sending, forwarding, on phones and in exports.
 */
export function FormatToolbar({
  onAction,
  selectedText,
  onClose,
}: {
  onAction: (a: FormatAction) => void;
  /** The words selected in the box when the link form opens (pre-filled as the link's words). */
  selectedText: () => string;
  onClose: () => void;
}) {
  const [link, setLink] = React.useState<{ url: string; words: string } | null>(null);
  const urlRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (link) urlRef.current?.focus();
  }, [link !== null]); // eslint-disable-line react-hooks/exhaustive-deps
  const url = link ? normalizeLinkUrl(link.url) : null;
  const tool = (key: string, label: string, Icon: typeof Bold, run: () => void, keys?: string) => (
    <Tooltip key={key} content={keys ? `${label} (${keys})` : label} side="top">
      <button
        type="button"
        aria-label={label}
        data-format={key}
        onMouseDown={(e) => e.preventDefault()}
        onClick={run}
        className={BTN}
      >
        <Icon className="size-4" />
      </button>
    </Tooltip>
  );
  return (
    <div data-testid="format-toolbar" className="border-b border-border">
      <div
        role="toolbar"
        aria-label="Formatting"
        className="flex flex-wrap items-center gap-0.5 px-2 py-1"
      >
        {WRAP.map((t) =>
          tool(
            t.marker,
            t.label,
            t.icon,
            () => onAction({ kind: 'wrap', marker: t.marker }),
            t.keys,
          ),
        )}
        <span aria-hidden className="mx-1 h-5 w-px bg-border" />
        {LINES.map((t) =>
          tool(t.format, t.label, t.icon, () => onAction({ kind: 'lines', format: t.format })),
        )}
        <span aria-hidden className="mx-1 h-5 w-px bg-border" />
        {tool('link', 'Insert link', Link2, () =>
          setLink((l) => (l ? null : { url: '', words: selectedText() })),
        )}
        {tool('`', 'Inline code', Code, () => onAction({ kind: 'wrap', marker: '`' }))}
        {tool('snippet', 'Code snippet', SquareCode, () => onAction({ kind: 'snippet' }))}
        <span aria-hidden className="mx-1 h-5 w-px bg-border" />
        {tool('clear', 'Clear formatting', RemoveFormatting, () => onAction({ kind: 'clear' }))}
        <span className="flex-1" />
        <Tooltip content="Hide formatting" side="top">
          <button type="button" aria-label="Hide formatting" onClick={onClose} className={BTN}>
            <X className="size-4" />
          </button>
        </Tooltip>
      </div>
      {link ? (
        <form
          data-testid="format-link-form"
          className="flex flex-wrap items-center gap-2 px-3 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!url) return;
            onAction({ kind: 'link', url, words: link.words });
            setLink(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setLink(null);
            }
          }}
        >
          <input
            aria-label="Words to show"
            placeholder="Words to show (optional)"
            value={link.words}
            onChange={(e) => setLink({ ...link, words: e.target.value })}
            className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2.5 text-label font-normal text-text outline-none focus:border-accent"
          />
          <input
            ref={urlRef}
            aria-label="Link address"
            placeholder="https://"
            value={link.url}
            onChange={(e) => setLink({ ...link, url: e.target.value })}
            className={cn(
              'h-8 min-w-0 flex-[2] rounded-md border bg-surface px-2.5 text-label font-normal text-text outline-none',
              link.url && !url ? 'border-danger' : 'border-border focus:border-accent',
            )}
          />
          <button
            type="submit"
            disabled={!url}
            className="h-8 rounded-md bg-accent px-3 text-label text-accent-fg disabled:opacity-40"
          >
            Insert
          </button>
        </form>
      ) : null}
    </div>
  );
}
