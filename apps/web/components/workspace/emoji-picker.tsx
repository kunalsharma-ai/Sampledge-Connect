'use client';
import * as React from 'react';
import { EMOJI_GROUPS, pushRecentEmoji } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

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
 * emoji come first and are kept on this device.
 */
export function EmojiPicker({
  onPick,
  onClose,
}: {
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [recent, setRecent] = React.useState<string[]>([]);
  const [tab, setTab] = React.useState<string>(EMOJI_GROUPS[0]!.id);
  React.useEffect(() => {
    const r = loadRecent();
    setRecent(r);
    if (r.length) setTab('recent');
  }, []);
  React.useEffect(() => {
    const close = (e: MouseEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t) || t.closest?.('[data-emoji-toggle]')) return;
      onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [onClose]);

  const groups = [
    ...(recent.length ? [{ id: 'recent', label: 'Recently used', emojis: recent }] : []),
    ...EMOJI_GROUPS,
  ];
  const current = groups.find((x) => x.id === tab) ?? groups[0]!;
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

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Emoji picker"
      className="absolute bottom-full left-4 z-30 mb-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-border bg-surface shadow-xl sm:left-6"
    >
      <div
        role="tablist"
        aria-label="Emoji groups"
        className="flex gap-0.5 border-b border-border p-1.5"
      >
        {groups.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={x.id === current.id}
            aria-label={x.label}
            title={x.label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setTab(x.id)}
            className={cn(
              'flex size-8 items-center justify-center rounded-md text-[18px] hover:bg-surface-raised',
              x.id === current.id && 'bg-accent-soft',
            )}
          >
            {x.id === 'recent' ? '🕘' : x.emojis[0]}
          </button>
        ))}
      </div>
      <p className="px-3 pt-2 text-meta font-medium uppercase tracking-wide text-text-subtle">
        {current.label}
      </p>
      <div className="grid max-h-56 grid-cols-8 gap-0.5 overflow-y-auto p-2" role="grid">
        {current.emojis.map((e) => (
          <button
            key={e}
            type="button"
            aria-label={`Insert ${e}`}
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => pick(e)}
            className="flex size-9 items-center justify-center rounded-md text-[22px] leading-none hover:bg-surface-raised focus-visible:bg-surface-raised"
          >
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}
