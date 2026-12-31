'use client';
import * as React from 'react';
import { LEARN_HUBS, type LearnHubId } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

/**
 * The menu of one hub of My Library (docs/learning-hub.md → Two hubs). Which entries there are comes
 * from the categories the console has switched on.
 */
export interface HubEntry {
  id: string;
  label: string;
  go: () => void;
}
export function HubBar({
  hub,
  label,
  entries,
  at,
}: {
  entries: HubEntry[];
  at: string;
} & ({ hub: LearnHubId; label?: never } | { hub?: never; label: string })) {
  const row = React.useRef<HTMLUListElement>(null);
  React.useEffect(() => {
    const on = row.current?.querySelector<HTMLElement>('[aria-current]');
    if (row.current && on) row.current.scrollLeft = on.offsetLeft - (row.current.clientWidth - on.clientWidth) / 2; // prettier-ignore
  }, [at]);
  return (
    <nav aria-label={hub ? LEARN_HUBS[hub].label : label} data-testid="hub-bar" className="shrink-0 border-b border-border bg-surface">
      <ul ref={row} className="scrollbar-none relative mx-auto flex max-w-7xl gap-1 overflow-x-auto px-2 md:px-4">
        {entries.map((e) => (
          <li key={e.id} className="shrink-0">
            <button
              type="button"
              onClick={e.go}
              aria-current={e.id === at ? 'page' : undefined}
              data-testid={`hub-go-${e.id}`}
              className={cn('relative flex h-12 items-center whitespace-nowrap px-3 text-label outline-offset-[-4px] transition-colors', e.id === at ? 'text-text' : 'font-normal text-text-muted hover:text-text')}
            >
              {e.label}
              {e.id === at ? <span aria-hidden className="lh-line absolute inset-x-3 bottom-0 h-[3px] rounded-full" /> : null}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  ); // prettier-ignore
}
