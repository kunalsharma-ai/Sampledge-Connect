'use client';
import * as React from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import { CaseSensitive, ChevronDown, ChevronUp, Replace, WholeWord, X } from 'lucide-react';
import { Button, cn } from '@sampledge/ui';
import { closeFind, findState, replaceAll, replaceOne, setFind, stepFind } from './kh-find';

/** Find (Ctrl+F) and replace in the open note. */
export function FindBar({
  editor,
  canReplace,
  onClose,
}: {
  editor: Editor;
  canReplace: boolean;
  onClose: () => void;
}) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const f = findState(e.state);
      return {
        query: f.query,
        count: f.matches.length,
        current: f.current,
        matchCase: f.matchCase,
        wholeWord: f.wholeWord,
      };
    },
  });
  const [text, setText] = React.useState('');
  const [with_, setWith] = React.useState('');
  const [done, setDone] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    const { from, to } = editor.state.selection;
    const picked = editor.state.doc.textBetween(from, to, ' ');
    if (!findState(editor.state).query && picked && picked.length < 100) {
      setText(picked);
      setFind(editor, { query: picked });
    }
    input.current?.focus();
    input.current?.select();
    return () => closeFind(editor);
  }, [editor]);
  // A comment's quote was looked up from outside.
  React.useEffect(() => {
    if (s.query) setText(s.query);
  }, [s.query]);
  const field =
    'h-9 min-w-0 flex-1 rounded-md border border-border bg-surface px-2.5 text-label text-text placeholder:text-text-subtle focus:border-accent focus:outline-none';
  const tool = (
    label: string,
    icon: React.ReactNode,
    run: () => void,
    on?: boolean,
    off?: boolean,
  ) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      disabled={off}
      onClick={run}
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text disabled:opacity-40',
        on && 'bg-accent/15 text-accent',
      )}
    >
      {icon}
    </button>
  );
  return (
    <div
      role="search"
      aria-label="Find in this note"
      data-testid="kh-find"
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface-raised/60 px-4 py-2 kh-no-print sm:px-6"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="flex min-w-[15rem] flex-1 items-center gap-1">
        <input
          ref={input}
          value={text}
          aria-label="Find"
          placeholder="Find"
          onChange={(e) => {
            setText(e.target.value);
            setDone(null);
            setFind(editor, { query: e.target.value });
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            stepFind(editor, e.shiftKey ? -1 : 1);
          }}
          className={field}
        />
        <span
          className="w-16 shrink-0 text-center text-meta tabular-nums text-text-muted"
          role="status"
        >
          {done ?? (s.query ? (s.count ? `${s.current + 1} of ${s.count}` : 'None') : '')}
        </span>
        {tool(
          'Match capitals',
          <CaseSensitive className="size-4" />,
          () => setFind(editor, { matchCase: !s.matchCase }),
          s.matchCase,
        )}
        {tool(
          'Whole words',
          <WholeWord className="size-4" />,
          () => setFind(editor, { wholeWord: !s.wholeWord }),
          s.wholeWord,
        )}
        {tool(
          'Previous (Shift+Enter)',
          <ChevronUp className="size-4" />,
          () => stepFind(editor, -1),
          undefined,
          !s.count,
        )}
        {tool(
          'Next (Enter)',
          <ChevronDown className="size-4" />,
          () => stepFind(editor, 1),
          undefined,
          !s.count,
        )}
      </div>
      {canReplace ? (
        <div className="flex min-w-[15rem] flex-1 items-center gap-1.5">
          <input
            value={with_}
            aria-label="Replace with"
            placeholder="Replace with"
            onChange={(e) => setWith(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              replaceOne(editor, with_);
            }}
            className={field}
          />
          <Button
            size="sm"
            variant="secondary"
            disabled={!s.count}
            onClick={() => replaceOne(editor, with_)}
          >
            <Replace /> Replace
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!s.count}
            onClick={() => setDone(`${replaceAll(editor, with_)} done`)}
          >
            All
          </Button>
        </div>
      ) : null}
      {tool('Close (Esc)', <X className="size-4" />, onClose)}
    </div>
  );
}
