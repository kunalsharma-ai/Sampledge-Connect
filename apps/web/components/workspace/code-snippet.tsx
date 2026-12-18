'use client';
import * as React from 'react';
import { Check, ChevronDown, Code2, Copy, MoreHorizontal, WrapText } from 'lucide-react';
import {
  CODE_LANGUAGES,
  codeLanguageLabel,
  highlightCode,
  type CodeTokenKind,
} from '@sampledge/contracts';
import { Tooltip, cn } from '@sampledge/ui';
import { useChatDisplay, useSetChatDisplay } from '@/lib/chat-display';

/** Closes a popover on an outside click or Escape. */
function useDismiss(open: boolean, ref: React.RefObject<HTMLElement | null>, close: () => void) {
  React.useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key, true);
    };
  }, [open, ref, close]);
}

/**
 * The snippet's language: "◇ Plain Text ⌄" opening the list (Plain Text, Bash, C, C++, …).
 * `auto` marks a language that Auto-detect chose.
 */
export function CodeLanguagePicker({
  value,
  auto,
  onPick,
}: {
  value: string;
  auto: boolean;
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, ref, close);
  React.useEffect(() => {
    if (!open) return;
    const el = list.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    el?.focus();
    el?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? items.length - 1
          : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Snippet language: ${codeLanguageLabel(value)}${auto ? ' (detected)' : ''}`}
        data-testid="code-language"
        onClick={() => setOpen((o) => !o)}
        className="flex h-7 items-center gap-1.5 rounded-md px-1.5 text-label text-accent hover:bg-accent-soft"
      >
        <span className="flex size-4 items-center justify-center rounded-[4px] bg-accent text-accent-fg">
          <Code2 className="size-3" />
        </span>
        {codeLanguageLabel(value)}
        {auto && value !== 'text' ? (
          <span className="rounded-full bg-accent-soft px-1.5 text-[10px] font-medium uppercase tracking-wide">
            auto
          </span>
        ) : null}
        <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <ul
          ref={list}
          role="listbox"
          aria-label="Snippet language"
          onKeyDown={move}
          className="absolute bottom-full start-0 z-40 mb-2 max-h-72 w-48 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-xl"
        >
          {CODE_LANGUAGES.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                role="option"
                aria-selected={l.id === value}
                onClick={() => {
                  onPick(l.id);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between rounded-lg px-3 py-2 text-start text-label text-text hover:bg-surface-raised focus-visible:bg-surface-raised focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent',
                  l.id === value && 'bg-accent-soft',
                )}
              >
                {l.label}
                {l.id === value ? <Check className="size-3.5 text-accent" /> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** "…" → Display option: Wrap text, Auto-detect language. Synced personal settings. */
export function CodeDisplayMenu() {
  const display = useChatDisplay();
  const set = useSetChatDisplay();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, ref, close);
  const items = [
    {
      key: 'wrap',
      label: 'Wrap text',
      icon: WrapText,
      on: display.wrapText,
      toggle: () => set({ wrapText: !display.wrapText }),
    },
    {
      key: 'detect',
      label: 'Auto-detect language',
      icon: Code2,
      on: display.autoDetectCode,
      toggle: () => set({ autoDetectCode: !display.autoDetectCode }),
    },
  ];
  return (
    <div ref={ref} className="relative">
      <Tooltip content="Display options" side="top">
        <button
          type="button"
          aria-label="Display options"
          aria-haspopup="menu"
          aria-expanded={open}
          data-testid="code-display-options"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'flex size-7 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-text',
            open && 'bg-surface text-accent',
          )}
        >
          <MoreHorizontal className="size-4" />
        </button>
      </Tooltip>
      {open ? (
        <div
          role="menu"
          aria-label="Display option"
          className="absolute bottom-full end-0 z-40 mb-2 w-60 rounded-xl border border-border bg-surface p-1.5 shadow-xl"
        >
          <p className="px-2.5 pb-1 pt-1 text-meta font-medium text-text-subtle">Display option</p>
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              role="menuitemcheckbox"
              aria-checked={it.on}
              onClick={it.toggle}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-label text-text hover:bg-surface-raised focus-visible:bg-surface-raised focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            >
              <span className="flex w-4 justify-center">
                {it.on ? <Check className="size-4 text-accent" /> : null}
              </span>
              <it.icon className="size-4 text-text-muted" />
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const TOKEN_CLASS: Record<CodeTokenKind, string> = {
  plain: '',
  keyword: 'text-[#c792ea]',
  string: 'text-[#c3e88d]',
  comment: 'italic text-[#8a96b0]',
  number: 'text-[#f78c6c]',
  tag: 'text-[#f07178]',
  attr: 'text-[#ffcb6b]',
};

/** Coloured code (no wrapper), shared by the composer preview and sent snippets. */
export function HighlightedCode({ code, language }: { code: string; language: string }) {
  const tokens = React.useMemo(() => highlightCode(code, language), [code, language]);
  return (
    <>
      {tokens.map((t, i) =>
        t.kind === 'plain' ? (
          <React.Fragment key={i}>{t.text}</React.Fragment>
        ) : (
          <span key={i} className={TOKEN_CLASS[t.kind]}>
            {t.text}
          </span>
        ),
      )}
    </>
  );
}

/**
 * A snippet in a message: language, Copy, and the coloured code. Long lines wrap or scroll
 * sideways inside the snippet (Wrap text), never widening the chat.
 */
export function CodeBlock({ code, language }: { code: string; language: string }) {
  const { wrapText } = useChatDisplay();
  const [copied, setCopied] = React.useState(false);
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the text can still be selected */
    }
  };
  return (
    <div
      data-testid="code-block"
      data-language={language}
      className="my-1 w-full min-w-0 max-w-full overflow-hidden rounded-lg border border-white/10 bg-[#141826] text-left not-italic shadow-inner"
      dir="ltr"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.04] px-3 py-1">
        <span className="flex items-center gap-1.5 text-meta font-medium text-[#aab4cf]">
          <Code2 className="size-3.5" aria-hidden />
          {codeLanguageLabel(language)}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label="Copy code"
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-meta text-[#aab4cf] hover:bg-white/10 hover:text-white"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre
        tabIndex={0}
        aria-label={`${codeLanguageLabel(language)} code`}
        className={cn(
          'm-0 max-h-[28rem] overflow-auto px-3 py-2.5 font-mono text-[0.8125rem] leading-relaxed text-[#e6e9f2]',
          wrapText ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'whitespace-pre',
        )}
      >
        <code>
          <HighlightedCode code={code} language={language} />
        </code>
      </pre>
    </div>
  );
}
