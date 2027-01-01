'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, TextSelect, X } from 'lucide-react';
import { useT } from '@sampledge/i18n/react';
import {
  countWords,
  findSelectScope,
  isEditable,
  isSelectAllKey,
  scopeLabel,
  selectionText,
} from '@/lib/select-all';
import { copyProtected } from '@/lib/copy-protection';

type Pill =
  | { kind: 'selected'; label: string; words: number; id: number }
  | { kind: 'copied'; words: number; id: number };

const COPIED_MS = 1800;

/**
 * Premium Select all and copy (docs/select-all.md). One listener for the whole app:
 * - Ctrl+A / ⌘A outside a text field selects just the pane you are in, then shows a small
 *   "Selected" pill with Copy and Clear.
 * - Copying outside a text field puts clean text on the clipboard and the pill says "Copied".
 * With copy protection on (docs/copy-protection.md) both work in messages only.
 * Text fields, the composer and code editors keep the browser's own behaviour.
 */
export function SelectAllManager() {
  const t = useT();
  const [pill, setPill] = React.useState<Pill | null>(null);
  const anchor = React.useRef<Element | null>(null);
  const ours = React.useRef<Range | null>(null);
  const hideTimer = React.useRef<number>(0);
  const seq = React.useRef(0);

  const showCopied = React.useCallback((words: number) => {
    window.clearTimeout(hideTimer.current);
    setPill({ kind: 'copied', words, id: ++seq.current });
    hideTimer.current = window.setTimeout(() => setPill(null), COPIED_MS);
  }, []);

  // While a Select all is ours, text fields in the pane are left out of it (no box around
  // "Search calls" and no field text on the clipboard). Cleared as soon as the selection goes.
  const mark = (on: boolean) => document.documentElement.toggleAttribute('data-selecting-all', on);

  const clear = React.useCallback(() => {
    mark(false);
    window.getSelection()?.removeAllRanges();
    ours.current = null;
    setPill(null);
  }, []);

  const copyNow = React.useCallback(async () => {
    const text = selectionText(window.getSelection());
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API blocked (older browser or no permission): fall back to the copy command,
      // which our copy listener below turns into the same clean text.
      document.execCommand('copy');
    }
    showCopied(countWords(text));
  }, [showCopied]);

  React.useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (e.target instanceof Element && !e.target.closest('[data-select-pill]'))
        anchor.current = e.target;
    };
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Element) anchor.current = e.target;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && ours.current) {
        clear();
        return;
      }
      if (!e.isTrusted || !isSelectAllKey(e) || e.defaultPrevented) return;
      const target = e.target instanceof Element ? e.target : null;
      if (isEditable(target) || isEditable(document.activeElement)) return;
      const scope = findSelectScope(anchor.current ?? target);
      // Copy protection: outside the messages nothing is selected, not even by the browser.
      if (!scope && !copyProtected()) return;
      e.preventDefault();
      if (!scope) return;
      const sel = window.getSelection();
      if (!sel) return;
      sel.removeAllRanges();
      const range = document.createRange();
      range.selectNodeContents(scope);
      sel.addRange(range);
      ours.current = range;
      mark(true);
      const text = selectionText(sel);
      window.clearTimeout(hideTimer.current);
      setPill({
        kind: 'selected',
        label: scopeLabel(scope),
        words: countWords(text),
        id: ++seq.current,
      });
    };
    const onCopy = (e: ClipboardEvent) => {
      if (!e.clipboardData) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      const target = e.target instanceof Element ? e.target : null;
      if (isEditable(target) || isEditable(document.activeElement)) return;
      const from =
        sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
      if (isEditable(from ?? null)) return;
      const text = selectionText(sel);
      if (!text) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', text);
      showCopied(countWords(text));
    };
    const onSelection = () => {
      if (!ours.current) return;
      const sel = window.getSelection();
      const same =
        sel &&
        sel.rangeCount === 1 &&
        !sel.isCollapsed &&
        sel.getRangeAt(0).compareBoundaryPoints(Range.START_TO_START, ours.current) === 0 &&
        sel.getRangeAt(0).compareBoundaryPoints(Range.END_TO_END, ours.current) === 0;
      if (!same) {
        ours.current = null;
        mark(false);
        setPill((p) => (p?.kind === 'selected' ? null : p));
      }
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('focusin', onFocus, true);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('copy', onCopy);
    document.addEventListener('selectionchange', onSelection);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('focusin', onFocus, true);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('selectionchange', onSelection);
      window.clearTimeout(hideTimer.current);
      mark(false);
    };
  }, [clear, showCopied]);

  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const words = (n: number) => (n === 1 ? t('1 word') : t('{n} words', { n: n.toLocaleString() }));

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[120] flex justify-center px-3 md:bottom-6"
      aria-live="polite"
    >
      <AnimatePresence mode="wait">
        {pill ? (
          <motion.div
            key={pill.kind}
            data-select-pill={pill.kind}
            data-testid="select-pill"
            // Pressing Copy or Clear must not drop the selection first.
            onMouseDown={(e) => e.preventDefault()}
            initial={{ opacity: 0, y: 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 520, damping: 32 }}
            className="sc-select-pill pointer-events-auto flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-2 text-sm"
          >
            <span className="sc-select-pill-icon grid size-8 shrink-0 place-items-center rounded-full">
              {pill.kind === 'copied' ? (
                <Check className="size-4" strokeWidth={3} />
              ) : (
                <TextSelect className="size-4" />
              )}
            </span>
            {pill.kind === 'copied' ? (
              <span className="pr-2 font-semibold">
                {t('Copied')}
                <span className="ml-1.5 font-normal text-text-muted">· {words(pill.words)}</span>
              </span>
            ) : (
              <>
                <span className="min-w-0 pr-1">
                  <span className="block truncate font-semibold leading-tight">
                    {pill.label
                      ? t('All text in {name} selected', { name: t(pill.label) })
                      : t('All text selected')}
                  </span>
                  <span className="block text-xs leading-tight text-text-muted">
                    {words(pill.words)} · {t('only text is copied')}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void copyNow()}
                  className="sc-select-pill-copy flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold"
                  aria-keyshortcuts={isMac ? 'Meta+C' : 'Control+C'}
                >
                  <Copy className="size-3.5" />
                  {t('Copy')}
                  <kbd className="rounded bg-black/15 px-1 text-[10px] font-medium">
                    {isMac ? '⌘C' : 'Ctrl+C'}
                  </kbd>
                </button>
                <button
                  type="button"
                  onClick={clear}
                  aria-label={t('Clear selection')}
                  title={t('Clear selection (Esc)')}
                  className="grid size-8 place-items-center rounded-full text-text-muted transition hover:bg-surface-raised hover:text-text"
                >
                  <X className="size-4" />
                </button>
              </>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
