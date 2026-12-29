'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { EMOJI_GROUPS, pushRecentEmoji, searchEmoji } from '@sampledge/contracts';
import { canDraw, useCreativePrefs, useEmojiLibrary } from '@/lib/creative';
import { PlainEmoji } from '../creative/emoji-art';
import { cn, useZoneSurface } from '@sampledge/ui';
import { Search, Smile, Sparkles } from 'lucide-react';

const RECENT_KEY = 'sampconnect.recentEmoji';

function loadRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Emoji picker that opens above the composer. Picks insert at the caret and the picker stays
 * open, so several can be added in a row; Escape or a click outside closes it. Recently used
 * emoji come first and are kept on this device; every other group follows in the same
 * scrolling list, so the full set is always there to browse.
 */
export function EmojiPicker({
  onPick,
  onClose,
  onStudio,
  className,
  style,
}: {
  onPick: (emoji: string) => void;
  onClose: () => void;
  /** Opens the Creative Studio (3D and animated emoji); only where such messages can be sent. */
  onStudio?: () => void;
  /** Replaces where it opens (default: above the chat composer, from the left). */
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  // Read on the first render (the picker only mounts on the client, when it opens), so the
  // list never starts on one group and then jumps to another (issue #204).
  const [recent, setRecent] = React.useState<string[]>(() =>
    typeof window === 'undefined' ? [] : loadRecent(),
  );
  const [tab, setTab] = React.useState<string>(() =>
    recent.length ? 'recent' : EMOJI_GROUPS[0]!.id,
  );
  const [query, setQuery] = React.useState('');
  const searchRef = React.useRef<HTMLInputElement>(null);
  // Opened near the bottom of a page (a comment box), the page moves so all of it shows.
  React.useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  React.useEffect(() => {
    const close = (e: MouseEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t) || t.closest?.('[data-emoji-toggle]')) return;
      onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Used up here: a full screen behind it (a live broadcast) stays open.
      e.preventDefault();
      // First Escape clears a search, the next one closes the picker.
      if (searchRef.current?.value) {
        setQuery('');
        return;
      }
      onClose();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [onClose]);

  // Recently used keeps the order it had when the picker opened, so the emoji under the
  // pointer never moves while several are picked in a row.
  const [shownRecent] = React.useState(recent);
  // The full library loads the first time a picker opens. The short built-in list is only
  // for when it can't load (offline before it was ever used).
  const lib = useEmojiLibrary();
  const { prefs } = useCreativePrefs();
  const [waited, setWaited] = React.useState(false);
  React.useEffect(() => {
    const t = setTimeout(() => setWaited(true), 1500);
    return () => clearTimeout(t);
  }, []);
  const library = React.useMemo(
    () =>
      lib?.EMOJI_CATEGORIES.map((c) => ({
        id: c.id as string,
        label: c.name as string,
        icon: c.icon as string,
        emojis: lib
          .emojiInCategory(c.id)
          .filter(canDraw)
          .map((x) => lib.withTone(x, prefs.tone)),
      })) ?? null,
    [lib, prefs.tone],
  );
  const groups: { id: string; label: string; icon?: string; emojis: string[] }[] = [
    ...(shownRecent.length ? [{ id: 'recent', label: 'Recently used', emojis: shownRecent }] : []),
    ...(library ?? (waited ? EMOJI_GROUPS : [])),
  ];
  const found = query.trim()
    ? lib
      ? lib
          .searchEmojiLibrary(query)
          .filter(canDraw)
          .map((x) => lib.withTone(x, prefs.tone))
      : searchEmoji(query)
    : null;
  const pick = (e: string) => {
    const next = pushRecentEmoji(recent, e);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* private mode: recent list just isn't kept */
    }
    onPick(e);
  };

  // The whole emoji list is one scrolling page with every group in it; the group buttons jump
  // to their section and light up as you scroll past it.
  const jump = (id: string) => {
    setQuery('');
    setTab(id);
    requestAnimationFrame(() => {
      const list = listRef.current;
      const el = list?.querySelector<HTMLElement>(`[data-emoji-group="${id}"]`);
      if (list && el) list.scrollTo({ top: el.offsetTop - list.offsetTop, behavior: 'smooth' });
    });
  };
  const onScroll = () => {
    const list = listRef.current;
    if (!list || found) return;
    const top = list.scrollTop + list.offsetTop + 8;
    let current = groups[0]?.id ?? tab;
    for (const el of list.querySelectorAll<HTMLElement>('[data-emoji-group]'))
      if (el.offsetTop <= top) current = el.dataset.emojiGroup!;
    if (current !== tab) setTab(current);
  };

  const cell = (e: string, key: string) => (
    <button
      key={key}
      type="button"
      aria-label={`Insert ${e}`}
      onMouseDown={(ev) => ev.preventDefault()}
      onClick={() => pick(e)}
      className="flex size-9 items-center justify-center rounded-md text-[22px] leading-none hover:bg-surface-raised focus-visible:bg-surface-raised"
    >
      <PlainEmoji emoji={e} size={22} />
    </button>
  );

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Emoji picker"
      style={style}
      className={cn(
        'absolute z-30 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-border bg-surface shadow-xl',
        className ?? 'bottom-full left-0 mb-2',
      )}
    >
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Search className="size-4 shrink-0 text-text-subtle" aria-hidden />
        <input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search emoji"
          aria-label="Search emoji"
          data-testid="emoji-search"
          className="min-w-0 flex-1 bg-transparent text-body text-text outline-none placeholder:text-text-subtle"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && found?.[0]) {
              e.preventDefault();
              pick(found[0]);
            }
          }}
        />
      </div>
      <div
        role="tablist"
        aria-label="Emoji groups"
        className="flex gap-0.5 overflow-x-auto border-b border-border p-1.5 [scrollbar-width:none]"
      >
        {groups.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={!found && x.id === tab}
            aria-label={x.label}
            title={x.label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => jump(x.id)}
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-md text-[18px] hover:bg-surface-raised',
              !found && x.id === tab && 'bg-accent-soft',
            )}
          >
            {x.id === 'recent' ? '🕘' : (x.icon ?? x.emojis[0])}
          </button>
        ))}
      </div>
      <div
        ref={listRef}
        onScroll={onScroll}
        className="relative h-64 overflow-y-auto overscroll-contain px-2 pb-2"
        data-testid="emoji-list"
      >
        {found ? (
          <section>
            <p className="px-1 pb-1 pt-2 text-meta font-medium uppercase tracking-wide text-text-subtle">
              {found.length ? 'Search results' : 'No emoji found'}
            </p>
            <div className="grid grid-cols-8 gap-0.5" role="grid">
              {found.map((e) => cell(e, e))}
            </div>
          </section>
        ) : (
          groups.map((g) => (
            <section
              key={g.id}
              data-emoji-group={g.id}
              aria-label={g.label}
              // Groups out of view aren't drawn, so the full library opens at once.
              className="[content-visibility:auto]"
              style={{
                containIntrinsicSize: `auto ${Math.ceil(g.emojis.length / 8) * 38 + 30}px`,
              }}
            >
              <p className="sticky top-0 z-[1] bg-surface px-1 pb-1 pt-2 text-meta font-medium uppercase tracking-wide text-text-subtle">
                {g.label}
              </p>
              <div className="grid grid-cols-8 gap-0.5" role="grid">
                {g.emojis.map((e) => cell(e, `${g.id}-${e}`))}
              </div>
            </section>
          ))
        )}
      </div>
      {onStudio ? (
        <button
          type="button"
          data-testid="open-studio"
          onClick={onStudio}
          className="flex h-10 w-full items-center gap-2 border-t border-border px-3 text-label font-semibold text-accent hover:bg-surface-raised"
        >
          <Sparkles className="size-4" /> Creative Studio: 3D and animated emoji
        </button>
      ) : null}
    </div>
  );
}

/**
 * A smiley button that opens the emoji picker for any text box (post comments and replies,
 * issue #199). The emoji goes in at the caret; the box keeps focus so typing carries on.
 */
export function EmojiButton({
  inputRef,
  value,
  onChange,
  maxLength,
  className,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  value: string;
  onChange: (next: string) => void;
  maxLength?: number;
  className?: string;
}) {
  const zone = useZoneSurface();
  const [open, setOpen] = React.useState(false);
  const btn = React.useRef<HTMLButtonElement>(null);
  const [pos, setPos] = React.useState<React.CSSProperties | null>(null);
  const live = React.useRef(value);
  live.current = value;
  const close = React.useCallback(() => setOpen(false), []);
  // Drawn at the page level (fixed), so a post card or a scrolling comment list can't clip it.
  // Opens above the button when there's room, else below.
  React.useLayoutEffect(() => {
    if (!open || !btn.current) return setPos(null);
    const r = btn.current.getBoundingClientRect();
    const h = 360;
    const w = Math.min(352, window.innerWidth - 16);
    const above = r.top - h - 8 > 8;
    setPos({
      position: 'fixed',
      zIndex: 95,
      top: above ? r.top - h - 8 : Math.min(r.bottom + 8, window.innerHeight - h - 8),
      left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)),
    });
  }, [open]);
  React.useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [open, close]);
  const insert = (emoji: string) => {
    const el = inputRef.current;
    const cur = live.current;
    const start = el?.selectionStart ?? cur.length;
    const end = el?.selectionEnd ?? cur.length;
    const next = cur.slice(0, start) + emoji + cur.slice(end);
    if (maxLength && next.length > maxLength) return;
    live.current = next;
    onChange(next);
    const caret = start + emoji.length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(caret, caret);
    });
  };
  return (
    <span className="relative inline-flex shrink-0">
      <button
        ref={btn}
        type="button"
        data-emoji-toggle
        data-testid="comment-emoji"
        aria-label="Add emoji"
        aria-expanded={open}
        title="Emoji"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex size-10 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-raised hover:text-text',
          open && 'bg-surface-raised text-text',
          className,
        )}
      >
        <Smile className="size-5" />
      </button>
      {open && pos
        ? createPortal(
            <EmojiPicker
              onPick={insert}
              onClose={close}
              className=""
              style={{ ...zone.style, ...pos }}
            />,
            document.body,
          )
        : null}
    </span>
  );
}
