'use client';
import * as React from 'react';
import {
  Calendar,
  Clock,
  FileText,
  FileType,
  Hash,
  NotebookText,
  Paperclip,
  Repeat,
  Search,
  User,
} from 'lucide-react';
import type { SearchResponse, SearchSuggestion, SuggestionKind } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Badge, cn } from '@sampledge/ui';
import { formatDay } from './helpers';

/** Wraps matched ranges in <mark>. */
export function Highlight({ text, ranges }: { text: string; ranges: [number, number][] }) {
  if (!ranges.length) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([a, b], i) => {
    if (a > at) out.push(text.slice(at, a));
    out.push(
      <mark key={i} className="rounded-[3px] bg-accent/20 px-0.5 font-medium text-text">
        {text.slice(a, b)}
      </mark>,
    );
    at = b;
  });
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

/** One result. */
export const card =
  'group flex w-full items-start gap-3 rounded-xl border border-border bg-surface p-3.5 text-left transition-[border-color,transform,box-shadow] duration-[var(--sc-duration-fast)] hover:-translate-y-px hover:border-border-strong hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

export const fmtBytes = (n: number) =>
  n < 1024
    ? `${n} B`
    : n < 1048576
      ? `${(n / 1024).toFixed(0)} KB`
      : `${(n / 1048576).toFixed(1)} MB`;

const SUGGESTION_ICON: Record<SuggestionKind, typeof Search> = {
  recent: Clock,
  person: User,
  place: Hash,
  type: FileType,
  has: Paperclip,
  date: Calendar,
};

/**
 * The keyboard and screen reader side of the suggestions under the search box (a combobox):
 * arrows move, Enter picks, Escape closes. Nothing is chosen until an arrow is pressed, so Enter
 * alone always searches for what was typed.
 */
export function useSuggestionList(
  items: SearchSuggestion[],
  onPick: (s: SearchSuggestion) => void,
) {
  const id = React.useId();
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  const shown = open && items.length > 0;
  const at = active < items.length ? active : -1;
  const pick = (s: SearchSuggestion) => {
    setActive(-1);
    onPick(s);
  };
  const input: React.InputHTMLAttributes<HTMLInputElement> = {
    role: 'combobox',
    'aria-expanded': shown,
    'aria-controls': shown ? id : undefined,
    'aria-autocomplete': 'list',
    'aria-activedescendant': shown && at >= 0 ? `${id}-${at}` : undefined,
    autoComplete: 'off',
    onBlur: () => setOpen(false),
    onKeyDown: (e) => {
      if (e.key === 'Escape' && shown) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      } else if (shown && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const step = e.key === 'ArrowDown' ? 1 : -1;
        setActive(((at < 0 && step < 0 ? 0 : at) + step + items.length) % items.length);
      } else if (shown && e.key === 'Enter' && at >= 0) {
        e.preventDefault();
        pick(items[at]!);
      }
    },
  };
  const list = shown ? (
    <SuggestionList id={id} items={items} active={at} onActive={setActive} onPick={pick} />
  ) : null;
  return {
    input,
    list,
    typed: () => {
      setOpen(true);
      setActive(-1);
    },
    close: () => setOpen(false),
  };
}

function SuggestionList({
  id,
  items,
  active,
  onActive,
  onPick,
}: {
  id: string;
  items: SearchSuggestion[];
  active: number;
  onActive: (i: number) => void;
  onPick: (s: SearchSuggestion) => void;
}) {
  const t = useT();
  const hint: Record<SuggestionKind, string> = {
    recent: t('Recent search'),
    person: t('From this person'),
    place: t('In this chat'),
    type: t('File type'),
    has: t('Has'),
    date: t('Date'),
  };
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={t('Suggestions')}
      data-testid="search-suggestions"
      className="absolute inset-x-0 top-full z-20 mt-2 max-h-80 overflow-y-auto rounded-xl border border-border bg-surface p-1.5 shadow-lg"
    >
      {items.map((s, i) => {
        const Icon = SUGGESTION_ICON[s.kind];
        return (
          <li
            key={s.value}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === active}
            // The box keeps the focus, so the list doesn't close before the click lands.
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => onActive(i)}
            onClick={() => onPick(s)}
            className={cn(
              'flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-label font-normal text-text',
              i === active && 'bg-surface-raised',
            )}
          >
            <Icon className="size-4 shrink-0 text-text-subtle" aria-hidden />
            <span className="min-w-0 flex-1 truncate">
              {s.kind === 'type' || s.kind === 'has' || s.kind === 'date' ? t(s.label) : s.label}
            </span>
            <span className="shrink-0 text-meta text-text-subtle">{hint[s.kind]}</span>
          </li>
        );
      })}
    </ul>
  );
}

const lead = 'flex size-10 shrink-0 items-center justify-center rounded-lg';

export function NoteRows({
  items,
  me,
  personName,
  onOpen,
}: {
  items: SearchResponse['notes']['items'];
  me: string;
  personName: (userId: string) => string;
  onOpen: (itemId: string) => void;
}) {
  const t = useT();
  return (
    <ul className="flex flex-col gap-2" data-testid="search-notes">
      {items.map((n) => (
        <li key={n.itemId}>
          <button className={card} onClick={() => onOpen(n.itemId)}>
            <span className={cn(lead, 'bg-accent-soft text-h4 text-accent')} aria-hidden>
              {n.icon ?? <NotebookText className="size-5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label text-text">
                {n.title ? <Highlight text={n.title} ranges={n.titleMatches} /> : t('Untitled')}
              </span>
              {n.snippet ? (
                <span className="mt-0.5 line-clamp-2 block text-label font-normal text-text-muted">
                  <Highlight text={n.snippet} ranges={n.matches} />
                </span>
              ) : null}
              <span className="mt-0.5 block truncate text-meta text-text-subtle">
                {n.ownerId === me
                  ? t('Your note')
                  : t('Shared by {name}', { name: personName(n.ownerId) })}{' '}
                · {formatDay(n.updatedAt)}
              </span>
            </span>
            {n.archived ? <Badge>{t('Archived')}</Badge> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function EventRows({
  items,
  me,
  personName,
  onOpen,
}: {
  items: SearchResponse['events']['items'];
  me: string;
  personName: (userId: string) => string;
  onOpen: (e: { eventId: string; date: string }) => void;
}) {
  const t = useT();
  return (
    <ul className="flex flex-col gap-2" data-testid="search-events">
      {items.map((e) => {
        const day = new Date(`${e.date}T${e.time ?? '00:00'}:00`);
        return (
          <li key={e.eventId}>
            <button
              className={cn(card, 'items-center')}
              onClick={() => onOpen({ eventId: e.eventId, date: e.date })}
            >
              <span className="flex w-11 shrink-0 flex-col items-center rounded-lg border border-border bg-surface-sunken py-1">
                <span className="text-[10px] font-medium uppercase text-accent">
                  {day.toLocaleString(undefined, { month: 'short' })}
                </span>
                <span className="font-display text-h3 leading-none text-text">{day.getDate()}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-label text-text">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: e.color }}
                    aria-hidden
                  />
                  <span className="truncate">
                    <Highlight text={e.title} ranges={e.matches} />
                  </span>
                  {e.repeats ? (
                    <Repeat
                      className="size-3.5 shrink-0 text-text-subtle"
                      aria-label={t('Repeats')}
                    />
                  ) : null}
                </span>
                <span className="block truncate text-meta text-text-subtle">
                  {[
                    day.toLocaleDateString(undefined, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    }),
                    e.time
                      ? day.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
                      : t('All day'),
                    e.location,
                    e.ownerId === me ? '' : t('From {name}', { name: personName(e.ownerId) }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function VaultRows({
  items,
  onOpen,
}: {
  items: SearchResponse['vault']['items'];
  onOpen: (fileId: string) => void;
}) {
  const t = useT();
  return (
    <ul className="grid gap-2 sm:grid-cols-2" data-testid="search-vault">
      {items.map((f) => (
        <li key={f.attachmentId}>
          <button className={cn(card, 'items-center')} onClick={() => onOpen(f.attachmentId)}>
            <span className={cn(lead, 'bg-accent-soft text-accent')}>
              <FileText className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label text-text">
                <Highlight text={f.fileName} ranges={f.matches} />
              </span>
              <span className="block truncate text-meta text-text-subtle">
                {fmtBytes(f.sizeBytes)} · {t('In your Vault')} · {formatDay(f.createdAt)}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Games and achievements: a picture, a name and a line about it. */
export function EmojiRows({
  items,
  testId,
}: {
  items: {
    id: string;
    emoji: string;
    title: string;
    matches: [number, number][];
    text: string;
    onOpen: () => void;
  }[];
  testId: string;
}) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2" data-testid={testId}>
      {items.map((x) => (
        <li key={x.id}>
          <button className={cn(card, 'items-center')} onClick={x.onOpen}>
            <span className={cn(lead, 'bg-surface-raised text-h3')} aria-hidden>
              {x.emoji}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label text-text">
                <Highlight text={x.title} ranges={x.matches} />
              </span>
              <span className="block truncate text-meta text-text-subtle">{x.text}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
