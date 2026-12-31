'use client';
/** Full view and normal view, for every game (docs/games-hub.md → Full view and normal). */
import * as React from 'react';
import { AppWindow, Maximize, Minimize } from 'lucide-react';
import { cn } from '@sampledge/ui';
import {
  FIT_SCREEN,
  FULL_SCREEN,
  useEscapeFull,
  useFitScreen,
  usePlayScreen,
  usePlayScreenChoice,
  type PlayScreen,
} from '@/lib/play-screen';

/** In the bar of a running game: into full view, and the way back. */
export function FullViewButton({ full, onClick }: { full: boolean; onClick: () => void }) {
  const label = full ? 'Exit full view' : 'Full view';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={full ? `${label} (Esc)` : label}
      data-testid="game-fullscreen"
      className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-2 text-label font-medium text-slate-900 shadow-sm transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:px-3"
    >
      {full ? (
        <Minimize className="size-4" aria-hidden />
      ) : (
        <Maximize className="size-4" aria-hidden />
      )}
      <span className={cn('whitespace-nowrap', full ? 'max-[22rem]:hidden' : 'max-sm:hidden')}>
        {full ? <span className="max-sm:hidden">Exit full view</span> : 'Full view'}
        {full ? <span className="sm:hidden">Exit</span> : null}
      </span>
    </button>
  );
}

const CHOICES: { id: PlayScreen; title: string; icon: typeof Maximize }[] = [
  { id: 'normal', title: 'Normal view', icon: AppWindow },
  { id: 'full', title: 'Full view', icon: Maximize },
];

/**
 * Full view for a game that runs without the game keys: a guest's page, a watched match, a practice
 * round. Games with `useGameKeys` have it already.
 */
export function useFullView(where: 'page' | 'dialog') {
  const root = React.useRef<HTMLDivElement>(null);
  const { full, toggle } = usePlayScreen();
  useFitScreen(root, full);
  useEscapeFull(full && where === 'page', toggle);
  return {
    full,
    button: <FullViewButton full={full} onClick={toggle} />,
    /** For the game's root: its first child is the bar, the second the board. */
    surfaceProps: {
      ref: root,
      'data-play-full': full || undefined,
      className: cn(
        full && FIT_SCREEN,
        full &&
          (where === 'page'
            ? cn(FULL_SCREEN, 'gap-2 p-1.5 sm:p-2')
            : 'min-h-0 flex-1 overflow-y-auto'),
      ),
    },
    /** For the dialog around it. Escape leaves full view first, then closes. */
    dialogProps: {
      className: full
        ? 'left-0 top-0 flex h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 animate-none! flex-col rounded-none border-0 p-3 sm:p-4'
        : undefined,
      bodyClassName: full ? 'mt-2 flex min-h-0 flex-1 flex-col p-0 sm:p-0' : undefined,
      onEscapeKeyDown: (e: KeyboardEvent) => {
        if (!full) return;
        e.preventDefault();
        if (!document.fullscreenElement) toggle();
      },
    },
  };
}

/** Before a game: how it opens. Kept on this device, for every game. */
export function PlayViewChoice({ className }: { className?: string }) {
  const [view, choose] = usePlayScreenChoice();
  return (
    <div
      role="radiogroup"
      aria-label="How the game opens"
      className={cn(
        'inline-flex self-start rounded-full border border-border bg-surface-raised p-1',
        className,
      )}
      data-testid="play-view"
    >
      {CHOICES.map(({ id, title, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={view === id}
          onClick={() => choose(id)}
          data-testid={`play-view-${id}`}
          className={cn(
            'inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-label transition-colors',
            view === id
              ? 'bg-accent font-medium text-accent-fg'
              : 'text-text-muted hover:text-text',
          )}
        >
          <Icon className="size-4" aria-hidden /> {title}
        </button>
      ))}
    </div>
  );
}
