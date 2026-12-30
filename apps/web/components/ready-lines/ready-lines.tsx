'use client';
/**
 * Ready-made messages (docs/ready-messages.md), the same parts in every chat: the strip above the
 * box ("Break the ice" in a new chat), the small button that opens it, and the one-tap row of a
 * game. Pressing the words puts them in the box; only the arrow sends.
 */
import * as React from 'react';
import { Lightbulb, RefreshCw, SendHorizontal, X } from 'lucide-react';
import {
  readyGroupsFor,
  readyPage,
  type ReadyGroup,
  type ReadyLang,
  type ReadyLine,
  type ReadyPlace,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { cn } from '@sampledge/ui';
import { isConnect } from '@/lib/connect-mode';
import { useReadyLang, useReadyLines, useSendOnce } from '@/lib/ready-lines';

/** The groups of a place, the one that is open, and its lines, a few at a time. */
export function useReadyPicker(place: ReadyPlace, size: number, first?: string) {
  const lines = useReadyLines();
  const [lang, setLang] = useReadyLang();
  const groups = readyGroupsFor(place, lines, isConnect());
  const [picked, setPicked] = React.useState<string | null>(null);
  const [turn, setTurn] = React.useState(0);
  const group =
    groups.find((g) => g.id === picked) ?? groups.find((g) => g.id === first) ?? groups[0] ?? null;
  const all = group ? lines.filter((l) => l.group === group.id) : [];
  return {
    lines,
    lang,
    setLang,
    groups,
    group,
    turn,
    shown: readyPage(all, turn, size),
    more: all.length > size,
    others: () => setTurn((n) => n + 1),
    open: (id: string) => {
      setPicked(id);
      setTurn(0);
    },
  };
}

export function ReadyGroups({
  groups,
  active,
  lang,
  onPick,
  dark,
}: {
  groups: ReadyGroup[];
  active: string | undefined;
  lang: ReadyLang;
  onPick: (id: string) => void;
  dark?: boolean;
}) {
  const t = useT();
  if (groups.length < 2) return null;
  return (
    <div
      role="group"
      aria-label={t('Kinds of messages')}
      className="scroll-fade-x flex gap-1.5 overflow-x-auto pb-1"
    >
      {groups.map((g) => (
        <button
          key={g.id}
          type="button"
          aria-pressed={g.id === active}
          onClick={() => onPick(g.id)}
          className={cn(
            'flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta font-semibold transition-colors',
            g.id === active
              ? 'border-accent bg-accent text-accent-fg'
              : dark
                ? 'border-white/20 text-white hover:bg-white/10'
                : 'border-border bg-surface text-text hover:border-accent',
          )}
        >
          <span aria-hidden>{g.emoji}</span>
          {g[lang]}
        </button>
      ))}
    </div>
  );
}

/** English and Hindi, side by side. */
export function ReadyLangSwitch({
  lang,
  onChange,
  dark,
}: {
  lang: ReadyLang;
  onChange: (l: ReadyLang) => void;
  dark?: boolean;
}) {
  const t = useT();
  const next = lang === 'en' ? 'hi' : 'en';
  return (
    <button
      type="button"
      onClick={() => onChange(next)}
      aria-label={next === 'hi' ? t('Show in Hindi') : t('Show in English')}
      title={next === 'hi' ? t('Show in Hindi') : t('Show in English')}
      data-testid="ready-lang"
      className={cn(
        'flex h-8 shrink-0 items-center rounded-full px-2.5 text-meta font-semibold',
        dark ? 'text-white/85 hover:bg-white/10' : 'text-text-muted hover:bg-surface-raised',
      )}
    >
      {next === 'hi' ? 'हिंदी' : 'English'}
    </button>
  );
}

export function ReadyStrip({
  place,
  first,
  fresh,
  onPick,
  onSend,
  onClose,
  dark,
  className,
}: {
  place: ReadyPlace;
  /** The kind that is open to begin with. */
  first?: string;
  /** Nothing was written here yet: say what the strip is for. */
  fresh?: boolean;
  /** The words go to the box. `lines` tells a ready line from somebody's own words (withReadyLine). */
  onPick: (text: string, lines: readonly ReadyLine[]) => void;
  onSend: (text: string) => unknown;
  onClose: () => void;
  /** On the dark screens: calls and Vibe Live. */
  dark?: boolean;
  className?: string;
}) {
  const t = useT();
  const p = useReadyPicker(place, 4, first);
  const { busy, fire } = useSendOnce(onSend);
  if (!p.group) return null;
  const tool = cn(
    'grid size-8 shrink-0 place-items-center rounded-full',
    dark ? 'text-white/85 hover:bg-white/10' : 'text-text-muted hover:bg-surface-raised',
  );
  return (
    <section
      aria-label={t('Ready-made messages')}
      data-testid="ready-strip"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
      className={cn(
        'animate-[sc-ready-in_220ms_ease-out] rounded-2xl border p-2.5 motion-reduce:animate-none',
        dark ? 'border-white/15 bg-white/5' : 'border-border bg-surface shadow-sm',
        className,
      )}
    >
      <div className="mb-1.5 flex items-center gap-0.5">
        <h3
          className={cn(
            'min-w-0 flex-1 truncate ps-1 font-display text-label font-extrabold',
            dark ? 'text-white' : 'text-text',
          )}
        >
          {fresh ? t('Break the ice: start a conversation') : t('Ready-made messages')}
        </h3>
        <ReadyLangSwitch lang={p.lang} onChange={p.setLang} dark={dark} />
        {p.more ? (
          <button
            type="button"
            onClick={p.others}
            aria-label={t('Show others')}
            title={t('Show others')}
            data-testid="ready-others"
            className={tool}
          >
            <RefreshCw
              className="size-4 transition-transform duration-500 motion-reduce:transition-none"
              style={{ transform: `rotate(${p.turn * 360}deg)` }}
              aria-hidden
            />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Close ready-made messages')}
          title={t('Close')}
          className={tool}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <ReadyGroups
        groups={p.groups}
        active={p.group.id}
        lang={p.lang}
        onPick={p.open}
        dark={dark}
      />
      <ul
        key={`${p.group.id}:${p.turn}:${p.lang}`}
        className="scroll-fade-x mt-1 flex gap-1.5 overflow-x-auto pb-1"
      >
        {p.shown.map((l, i) => (
          <li
            key={l.id}
            className={cn(
              'flex max-w-[min(20rem,80%)] shrink-0 animate-[sc-ready-in_240ms_ease-out_both] items-stretch rounded-2xl motion-reduce:animate-none',
              dark ? 'bg-white/10 text-white' : 'bg-accent-soft text-text',
            )}
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <button
              type="button"
              lang={p.lang}
              onClick={() => onPick(l[p.lang], p.lines)}
              title={t('Put it in the box')}
              data-testid="ready-line"
              className="min-h-10 min-w-0 rounded-s-2xl py-2 ps-3 pe-2 text-start text-meta font-medium leading-snug hover:underline"
            >
              {l[p.lang]}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => fire(l[p.lang])}
              aria-label={t('Send now: {message}', { message: l[p.lang] })}
              title={t('Send now')}
              data-testid="ready-send"
              className={cn(
                'grid w-10 shrink-0 place-items-center rounded-e-2xl border-s transition-colors disabled:opacity-40',
                dark
                  ? 'border-white/15 hover:bg-white/15'
                  : 'border-surface text-accent hover:bg-accent hover:text-accent-fg',
              )}
            >
              <SendHorizontal className="size-4 rtl:-scale-x-100" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The one small button of a chat that opens the strip. */
export function ReadyButton({
  open,
  onToggle,
  className,
}: {
  open: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const t = useT();
  return (
    <button
      type="button"
      aria-label={t('Ready-made messages')}
      title={t('Ready-made messages')}
      aria-expanded={open}
      data-testid="ready-button"
      onClick={onToggle}
      className={className}
    >
      <Lightbulb className={cn('size-[18px]', open && 'fill-current')} aria-hidden />
    </button>
  );
}

/** One tap in a game: no typing in the middle of a move. */
export function ReadyQuick({
  onSend,
  disabled,
  className,
}: {
  onSend: (text: string) => unknown;
  disabled?: boolean;
  className?: string;
}) {
  const t = useT();
  const lines = useReadyLines();
  const [lang, setLang] = useReadyLang();
  const { busy, fire } = useSendOnce(onSend);
  const play = lines.filter((l) => l.group === 'play');
  if (!play.length) return null;
  return (
    <div className={cn('flex items-center gap-1', className)}>
      <div
        role="group"
        aria-label={t('Ready-made messages')}
        className="scroll-fade-x flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1"
        data-testid="ready-quick"
      >
        {play.map((l) => (
          <button
            key={l.id}
            type="button"
            lang={lang}
            disabled={disabled || busy}
            onClick={() => fire(l[lang])}
            className="shrink-0 rounded-full border border-border bg-surface-raised px-3 py-1 text-meta font-semibold transition hover:border-accent hover:bg-accent-soft active:scale-95 disabled:opacity-60"
          >
            {l[lang]}
          </button>
        ))}
      </div>
      <ReadyLangSwitch lang={lang} onChange={setLang} />
    </div>
  );
}
