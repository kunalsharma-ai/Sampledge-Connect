'use client';
import { AvatarNameBadge } from '@/components/avatar/status';
import * as React from 'react';
import { ArrowUpRight, Clock, Search, X } from 'lucide-react';
import {
  PEOPLE_MATCH_LABELS,
  searchWords,
  type DiscoverPerson,
  type PeopleTypeahead,
  type RecentPeopleSearch,
} from '@sampledge/contracts';
import { Avatar, Badge, cn, PersonLink } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { newActionId, useNet, useNetwork } from '@/lib/network';
import { useProfileViewer } from '../profile/profile-viewer';
import { errorText } from './ui';

/** Records a recent search (words, or a person opened). Quiet when it fails. */
export function useRecordRecent() {
  const net = useNetwork();
  return React.useCallback(
    (r: { query?: string; userId?: string }) => {
      if (r.query && searchWords(r.query).length === 0) return;
      void net
        .act({
          method: 'POST',
          path: '/v1/network/recent-searches',
          body: { clientActionId: newActionId(), ...r },
          label: r.query ? `Remember search “${r.query}”` : 'Remember person',
          scopes: ['recentSearches'],
        })
        .catch(() => undefined);
    },
    [net],
  );
}

/** One line under a person: designation · company · city, from what they share with you. */
export function cardSummary(p: DiscoverPerson): string {
  const c = p.card;
  const job = [c.title, c.company].filter(Boolean).join(' at ');
  return [job || p.person.headline, c.city].filter(Boolean).join(' · ');
}

type Option =
  | { kind: 'person'; person: DiscoverPerson }
  | { kind: 'recent'; recent: RecentPeopleSearch }
  | { kind: 'all'; q: string };

/**
 * The People search bar (docs/discovery.md → Search bar), LinkedIn/Instagram style: one big box
 * that finds anyone on SampConnect, in any organization, by name, @Connect ID, designation,
 * company, skill, school or city. Suggestions as you type, recent searches when empty, a profile
 * card on pick, and "See all results" for the full search with filters.
 */
export function PeopleSearchBar({
  value,
  onChange,
  onSubmit,
}: {
  value: string;
  onChange: (q: string) => void;
  /** Enter or "See all results": run the full search. */
  onSubmit: (q: string) => void;
}) {
  const { getAccessToken } = useAuth();
  const net = useNetwork();
  const { previewProfile } = useProfileViewer();
  const record = useRecordRecent();
  const recent = useNet<RecentPeopleSearch[]>('/v1/network/recent-searches', ['recentSearches']);
  const [open, setOpen] = React.useState(false);
  const [found, setFound] = React.useState<PeopleTypeahead | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Nothing highlighted until the arrow keys move: Enter then searches everyone (LinkedIn style).
  const [active, setActive] = React.useState(-1);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const typed = searchWords(value).length > 0;

  // Suggestions as you type (debounced; the server also rate-limits).
  React.useEffect(() => {
    if (!typed) {
      setFound(null);
      setError(null);
      return;
    }
    let live = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await apiRequest<PeopleTypeahead>(
          'GET',
          `/v1/network/discover/typeahead?q=${encodeURIComponent(value.trim())}`,
          { token: await getAccessToken() },
        );
        if (live) {
          setFound(r);
          setError(null);
        }
      } catch (e) {
        if (live) setError(errorText(e));
      } finally {
        if (live) setBusy(false);
      }
    }, 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [value, typed, getAccessToken]);

  // Close when clicking outside.
  React.useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);

  const options: Option[] = typed
    ? [
        ...(found?.items ?? []).map((person) => ({ kind: 'person' as const, person })),
        { kind: 'all' as const, q: value.trim() },
      ]
    : (recent.data ?? []).map((r) => ({ kind: 'recent' as const, recent: r }));
  React.useEffect(() => setActive(-1), [value, open]);

  const submit = (q: string) => {
    const t = q.trim();
    if (!searchWords(t).length) return;
    record({ query: t });
    setOpen(false);
    inputRef.current?.blur();
    onSubmit(t);
  };
  const pick = (o: Option) => {
    if (o.kind === 'all') return submit(o.q);
    if (o.kind === 'person') {
      record({ userId: o.person.person.userId });
      setOpen(false);
      previewProfile(o.person.person.userId);
      return;
    }
    if (o.recent.person) {
      record({ userId: o.recent.person.userId });
      setOpen(false);
      previewProfile(o.recent.person.userId);
    } else if (o.recent.query) {
      onChange(o.recent.query);
      submit(o.recent.query);
    }
  };
  const removeRecent = (id: string) =>
    void net
      .act({
        method: 'DELETE',
        path: `/v1/network/recent-searches/${id}`,
        label: 'Remove recent search',
        scopes: ['recentSearches'],
      })
      .catch(() => undefined);
  const clearRecent = () =>
    void net
      .act({
        method: 'DELETE',
        path: '/v1/network/recent-searches',
        label: 'Clear recent searches',
        scopes: ['recentSearches'],
      })
      .catch(() => undefined);

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = open && active >= 0 ? options[active] : undefined;
      if (o) pick(o);
      else submit(value);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const listId = 'people-search-list';
  return (
    <div ref={boxRef} className="relative w-full" data-testid="people-search">
      <div
        className={cn(
          'flex items-center gap-3 rounded-full border bg-surface px-4 shadow-sm transition-shadow',
          open ? 'border-accent shadow-lg ring-4 ring-accent/15' : 'border-border',
        )}
      >
        <Search className="size-[18px] shrink-0 text-text-subtle" aria-hidden />
        <input
          ref={inputRef}
          id="people-search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label="Search people on SampConnect"
          autoComplete="off"
          value={value}
          maxLength={120}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          placeholder="Search people by name, @Connect ID, company, designation or skill"
          data-shortcut="app.findHere"
          className="h-11 min-w-0 flex-1 bg-transparent text-label font-normal text-text placeholder:text-text-subtle focus:outline-none"
        />
        {value ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
            className="rounded-full p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          id={listId}
          role="listbox"
          aria-label={typed ? 'People suggestions' : 'Recent searches'}
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(70vh,560px)] overflow-y-auto rounded-2xl border border-border bg-surface p-2 shadow-xl"
          data-testid="people-search-list"
        >
          {typed ? (
            <>
              {error ? <p className="px-3 py-3 text-meta text-danger">{error}</p> : null}
              {!found && busy ? (
                <p className="px-3 py-3 text-meta text-text-subtle">Searching…</p>
              ) : null}
              {found && !found.items.length && !busy ? (
                <p className="px-3 py-3 text-meta text-text-subtle">
                  No one on SampConnect matches “{value.trim()}” yet. Press Enter to search with
                  filters, or invite them.
                </p>
              ) : null}
              {options.map((o, i) =>
                o.kind === 'person' ? (
                  <SuggestionRow
                    key={o.person.person.userId}
                    p={o.person}
                    active={i === active}
                    onHover={() => setActive(i)}
                    onPick={() => pick(o)}
                  />
                ) : o.kind === 'all' ? (
                  <button
                    key="all"
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(o)}
                    className={cn(
                      'mt-1 flex w-full items-center gap-2 rounded-xl border-t border-border px-3 py-3 text-left text-label text-accent',
                      i === active && 'bg-accent-soft',
                    )}
                    data-testid="people-search-all"
                  >
                    <Search className="size-4" />
                    See all results for “{o.q}”
                    {found?.total ? (
                      <span className="text-meta text-text-subtle">
                        · {found.total}
                        {found.total >= 500 ? '+' : ''} {found.total === 1 ? 'person' : 'people'}
                      </span>
                    ) : null}
                    <ArrowUpRight className="ml-auto size-4" />
                  </button>
                ) : null,
              )}
            </>
          ) : (
            <>
              <div className="flex items-center px-3 pb-1 pt-2">
                <p className="text-meta font-semibold uppercase tracking-wide text-text-subtle">
                  Recent
                </p>
                {recent.data?.length ? (
                  <button
                    type="button"
                    onClick={clearRecent}
                    className="ml-auto text-meta text-accent hover:underline"
                  >
                    Clear all
                  </button>
                ) : null}
              </div>
              {recent.data?.length ? (
                options.map((o, i) =>
                  o.kind === 'recent' ? (
                    <div
                      key={o.recent.id}
                      role="option"
                      aria-selected={i === active}
                      onMouseEnter={() => setActive(i)}
                      className={cn(
                        'group flex items-center gap-3 rounded-xl px-3 py-2',
                        i === active && 'bg-surface-raised',
                      )}
                      data-testid="people-recent"
                    >
                      <button
                        type="button"
                        onClick={() => pick(o)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        {o.recent.person ? (
                          <Avatar
                            name={o.recent.person.displayName}
                            src={
                              o.recent.person.avatarUrl ? toApiUrl(o.recent.person.avatarUrl) : null
                            }
                            size="sm"
                            userId={o.recent.person.userId}
                          />
                        ) : (
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-raised text-text-subtle">
                            <Clock className="size-4" />
                          </span>
                        )}
                        <span className="min-w-0">
                          <span className="block truncate text-label text-text">
                            {o.recent.person ? o.recent.person.displayName : o.recent.query}
                          </span>
                          {o.recent.person ? (
                            <span className="block truncate text-meta text-text-subtle">
                              @{o.recent.person.handle}
                              {o.recent.person.headline ? ` · ${o.recent.person.headline}` : ''}
                            </span>
                          ) : null}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label="Remove from recent"
                        onClick={() => removeRecent(o.recent.id)}
                        className="rounded-full p-1 text-text-subtle opacity-60 hover:bg-surface hover:text-text group-hover:opacity-100"
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                  ) : null,
                )
              ) : (
                <p className="px-3 pb-3 pt-1 text-meta text-text-subtle">
                  Search anyone on SampConnect, inside or outside your organization. Try a name, an
                  @Connect ID, or words like “product manager pune”.
                </p>
              )}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function SuggestionRow({
  p,
  active,
  onHover,
  onPick,
}: {
  p: DiscoverPerson;
  active: boolean;
  onHover: () => void;
  onPick: () => void;
}) {
  const r = p.relationship;
  const line = cardSummary(p);
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      onMouseEnter={onHover}
      onClick={onPick}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left',
        active && 'bg-surface-raised',
      )}
      data-testid="people-suggestion"
    >
      <Avatar
        name={p.person.displayName}
        src={p.person.avatarUrl ? toApiUrl(p.person.avatarUrl) : null}
        size="md"
        userId={p.person.userId}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-label text-text">
            <PersonLink userId={p.person.userId} name={p.person.displayName} />
          </span>
          <AvatarNameBadge userId={p.person.userId} />
          {r.degree ? (
            <span className="shrink-0 text-meta text-text-subtle">
              · {r.degree === 1 ? '1st' : r.degree === 2 ? '2nd' : '3rd'}
            </span>
          ) : null}
        </span>
        <span className="block truncate text-meta text-text-subtle">
          @{p.person.handle}
          {line ? ` · ${line}` : ''}
        </span>
      </span>
      <span className="flex shrink-0 flex-wrap justify-end gap-1">
        {r.colleague ? <Badge tone="accent">Colleague</Badge> : null}
        {r.connection === 'connected' ? (
          <Badge tone="accent">Connected</Badge>
        ) : r.following ? (
          <Badge>Following</Badge>
        ) : r.followsYou ? (
          <Badge>Follows you</Badge>
        ) : null}
        {p.matchedOn && p.matchedOn !== 'name' ? (
          <Badge tone="neutral">Matches {PEOPLE_MATCH_LABELS[p.matchedOn].toLowerCase()}</Badge>
        ) : null}
      </span>
    </button>
  );
}
