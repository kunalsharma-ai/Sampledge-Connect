'use client';
import * as React from 'react';
import { Keyboard, Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { Button, cn } from '@sampledge/ui';
import {
  openShortcutHelp,
  toggleFullscreen,
  useGameMuted,
  useGameShortcutProfile,
  useShortcut,
  useShortcutMap,
} from '@/lib/shortcuts';

/**
 * The game controls every game screen shares (docs/shortcuts.md): your keys for pause, resume,
 * restart, exit, how to play, full screen, sound and the key list, plus on-screen buttons for
 * the same things (phones and tablets have no keyboard). Pass only what this game can do: an
 * action left out keeps its key free and is not listed in the game's key list.
 *
 * Put `data-game-surface` on the game's root (the returned `surfaceProps`).
 */
export function useGameKeys(opts: {
  /** The game's category: the person's keys for that kind of game apply. */
  category: string | null | undefined;
  onExit: () => void;
  onPause?: (() => void) | null;
  onResume?: (() => void) | null;
  onRestart?: (() => void) | null;
  onUndo?: (() => void) | null;
  onHint?: (() => void) | null;
  /** The game plays sounds: M mutes them (read the setting with useGameMuted). */
  sound?: boolean;
}) {
  const surface = React.useRef<HTMLDivElement>(null);
  const howTo = React.useRef<HTMLDetailsElement>(null);
  const [muted, toggleMute] = useGameMuted();
  const [full, setFull] = React.useState(false);
  React.useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  useGameShortcutProfile(opts.category);
  const call = (f?: (() => void) | null) => (f ? (f(), undefined) : false);
  useShortcut('game.pause', () => call(opts.onPause), { enabled: !!opts.onPause });
  useShortcut('game.resume', () => call(opts.onResume), { enabled: !!opts.onResume });
  useShortcut('game.restart', () => call(opts.onRestart), { enabled: !!opts.onRestart });
  useShortcut('game.undo', () => call(opts.onUndo), { enabled: !!opts.onUndo });
  useShortcut('game.hint', () => call(opts.onHint), { enabled: !!opts.onHint });
  useShortcut('game.exit', () => {
    // Escape leaves full screen first (the browser does that itself).
    if (document.fullscreenElement) return false;
    opts.onExit();
  });
  useShortcut('game.mute', () => toggleMute(), { enabled: !!opts.sound });
  const fullscreen = () => toggleFullscreen(surface.current);
  useShortcut('game.fullscreen', fullscreen);
  const instructions = () => {
    const d = howTo.current;
    if (!d) return false;
    d.open = !d.open;
    if (d.open) d.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  useShortcut('game.instructions', instructions);
  // "?" in a game lists the game's keys first.
  useShortcutMap(['app.shortcuts', 'app.shortcutsQuick'], () => openShortcutHelp('game'));

  const button = 'text-white hover:bg-white/20 hover:text-white';
  /** Full screen, sound and keys buttons for the game header. */
  const buttons = (
    <>
      {opts.sound ? (
        <Button
          size="icon-sm"
          variant="ghost"
          className={button}
          aria-label={muted ? 'Turn sound on' : 'Mute sound'}
          aria-pressed={muted}
          onClick={toggleMute}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </Button>
      ) : null}
      <Button
        size="icon-sm"
        variant="ghost"
        className={button}
        aria-label={full ? 'Leave full screen' : 'Full screen'}
        onClick={fullscreen}
        data-testid="game-fullscreen"
      >
        {full ? <Minimize2 /> : <Maximize2 />}
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        className={cn(button, 'hidden [@media(hover:hover)]:inline-flex')}
        aria-label="Keyboard keys"
        title="Keyboard keys (?)"
        onClick={() => openShortcutHelp('game')}
        data-testid="game-keys"
      >
        <Keyboard />
      </Button>
    </>
  );
  return {
    surfaceProps: {
      ref: surface,
      'data-game-surface': '',
      className: cn(full && 'overflow-y-auto bg-bg'),
    },
    howToRef: howTo,
    buttons,
    muted,
  };
}
