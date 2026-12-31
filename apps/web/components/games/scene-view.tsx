'use client';
import * as React from 'react';
import type { Scene, SceneButton, SceneCell, SceneGrid, SceneMark } from '@sampledge/contracts';
import { SHORTCUT_ACTIONS, sceneHasTable, type ShortcutActionId } from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { useShortcutClaim, useShortcutMap } from '@/lib/shortcuts';
import { LookSwitch, useGameLook } from './look-picker';
import { SceneSound } from './scene-sound';
import type { SceneParts } from './scene-table';

const SceneTable = React.lazy(() => import('./scene-table'));
/** What the 3D table takes over until it says otherwise. */
const ALL: SceneParts = { prompt: false, hero: true, grids: true, buttons: true };

/** Game actions that stand for a key in a game's own key map (arrows, Space, Enter, R). */
const SCENE_KEY: Partial<Record<ShortcutActionId, string>> = Object.fromEntries(
  SHORTCUT_ACTIONS.flatMap((a) => ('sceneKey' in a ? [[a.id, a.sceneKey]] : [])),
);
const SCENE_ACTIONS = Object.keys(SCENE_KEY) as ShortcutActionId[];
/**
 * Keys that only work through the person's shortcuts (so moving or removing one really does).
 * Letters stay with the game as typed (a word game needs every letter).
 */
const MAPPED_KEYS = new Set(Object.values(SCENE_KEY).filter((k) => !/^[a-z]$/i.test(k!)));

/** A logo, whole or partly covered (Logo Challenge). The covers lie on top, so nothing is cut. */
function SceneMarkView({ mark }: { mark: SceneMark }) {
  return (
    <div
      className="relative aspect-square w-[min(68vw,17rem)] overflow-hidden rounded-3xl p-7 shadow-lg ring-1 ring-black/10"
      style={{ background: mark.bg }}
      role="img"
      aria-label={mark.alt}
      data-testid="scene-mark"
    >
      <div className="relative h-full w-full">
        <div
          className="h-full w-full"
          style={{
            background: mark.color,
            mask: `url(${mark.src}) center / contain no-repeat`,
            WebkitMask: `url(${mark.src}) center / contain no-repeat`,
          }}
        />
        {mark.gaps?.map((g, i) => (
          <span
            key={i}
            className="absolute rounded-full"
            style={{
              left: `${(g.x - g.r) * 100}%`,
              top: `${(g.y - g.r) * 100}%`,
              width: `${g.r * 200}%`,
              aspectRatio: 1,
              background: mark.bg,
            }}
          />
        ))}
        {mark.cover?.cells.map((c) => {
          const side = mark.cover!.side;
          return (
            <span
              key={c}
              className="absolute border border-white/15 bg-gradient-to-br from-indigo-500 to-violet-700"
              style={{
                left: `${((c % side) / side) * 100}%`,
                top: `${(Math.floor(c / side) / side) * 100}%`,
                width: `${100 / side}%`,
                height: `${100 / side}%`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

/**
 * Draws any hub game scene (docs/games-hub.md): grids, buttons, inputs, text lines and a big
 * hero. Taps call `onAction` with the scene's action; the caller sends it to the rules.
 */
export function SceneView({
  scene,
  onAction,
  disabled,
  now,
  canvas,
  game,
  flat,
  deep: always,
}: {
  scene: Scene;
  /** The game's own flat board, for games that don't use the scene in 2D. */
  flat?: React.ReactNode;
  /** 3D whatever the player's setting (a chat card opened in 3D). */
  deep?: boolean;
  /** Game id: gives the scene its 3D table and the 3D or 2D switch. */
  game?: string;
  onAction: (action: unknown) => void;
  disabled?: boolean;
  /** Clock for countdowns (server time in rooms). */
  now?: () => number;
  /** Rendered where the scene asks for a drawing canvas. */
  canvas?: React.ReactNode;
}) {
  const act = React.useCallback(
    (a: unknown) => {
      if (!disabled && a !== undefined) onAction(a);
    },
    [disabled, onAction],
  );

  // In 3D the table shows the boards, answers and signs. They stay on the page as well, out of
  // sight, so the keyboard and screen readers play the same game.
  const look = useGameLook();
  const [flatOnly, setFlatOnly] = React.useState(false);
  const table = !!game && !flatOnly && !scene.canvas && sceneHasTable(scene);
  const deep = table && (always ?? look.view === '3d');
  const [parts, setParts] = React.useState<SceneParts>(ALL);
  const [spot, setSpot] = React.useState<string | null>(null);
  const hide = (part: keyof SceneParts) => (deep && parts[part] ? 'sr-only' : 'contents');
  const spots = {
    onFocusCapture: (e: React.FocusEvent) => {
      const el = e.target as HTMLElement;
      if (el.matches(':focus-visible')) setSpot(el.closest<HTMLElement>('[data-spot]')?.dataset.spot ?? null); // prettier-ignore
    },
    onBlurCapture: () => setSpot(null),
  };

  // Keyboard (docs/shortcuts.md): a game's key map is written for the default keys (arrows,
  // Space, Enter, R). Moves follow the person's own keys from Settings → Keyboard shortcuts;
  // other keys the game maps (numbers, a word game's letters) reach it as typed.
  const keysRef = React.useRef(scene.keys);
  keysRef.current = scene.keys;
  useShortcutMap(
    SCENE_ACTIONS,
    (id) => {
      const k = SCENE_KEY[id];
      const a = k === undefined ? undefined : keysRef.current?.[k];
      if (a === undefined || disabled) return false;
      act(a);
    },
    { enabled: !!scene.keys },
  );
  const raw = React.useCallback((e: KeyboardEvent): unknown => {
    const keys = keysRef.current;
    if (!keys || e.ctrlKey || e.metaKey || e.altKey) return undefined;
    if (MAPPED_KEYS.has(e.key) || MAPPED_KEYS.has(e.key.toLowerCase())) return undefined;
    return keys[e.key] ?? keys[e.key.toLowerCase()];
  }, []);
  // Those keys go to the game, not to a game shortcut on the same key (H in a word game).
  useShortcutClaim((e) => raw(e) !== undefined);
  React.useEffect(() => {
    if (!scene.keys) return;
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.defaultPrevented) return;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const a = raw(e);
      if (a === undefined) return;
      e.preventDefault();
      act(a);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [scene.keys, act, raw]);

  if (flat && !deep) return <>{flat}</>;
  return (
    <div className="flex w-full flex-col items-center gap-4" data-testid="game-scene">
      {scene.sound ? <SceneSound sound={scene.sound} /> : null}
      {scene.status || scene.deadline ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {scene.status ? (
            <div
              className={cn(
                'rounded-full px-4 py-1.5 text-label font-semibold',
                scene.statusTone === 'good' && 'bg-success/15 text-success',
                scene.statusTone === 'bad' && 'bg-danger/15 text-danger',
                scene.statusTone === 'warn' && 'bg-warning/15 text-warning',
                (!scene.statusTone || scene.statusTone === 'info') && 'bg-accent-soft text-accent',
              )}
              aria-live="polite"
            >
              {scene.status}
            </div>
          ) : null}
          {scene.deadline ? <Countdown deadline={scene.deadline} now={now} /> : null}
        </div>
      ) : null}
      {scene.stats?.length ? (
        <div className="flex flex-wrap justify-center gap-2">
          {scene.stats.map((s, i) => (
            <div
              key={i}
              className="min-w-20 rounded-xl border border-border bg-surface-raised px-3 py-1.5 text-center"
            >
              <div className="text-meta uppercase tracking-wide text-text-subtle">{s.label}</div>
              <div className="text-title font-bold tabular-nums" style={{ color: s.color }}>
                {s.value}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {table && always === undefined ? <LookSwitch className="-my-1 self-end" /> : null}
      {scene.prompt ? (
        <div className={cn('max-w-2xl text-center', deep && parts.prompt && 'sr-only')}>
          {scene.promptLabel ? (
            <div className="mb-1 text-meta font-semibold uppercase tracking-wider text-accent">
              {scene.promptLabel}
            </div>
          ) : null}
          <div className="text-heading font-semibold leading-snug text-text">{scene.prompt}</div>
        </div>
      ) : null}
      {scene.clues?.length ? (
        <ul
          className="w-full max-w-2xl space-y-1.5 rounded-2xl border border-border bg-surface-raised px-5 py-3 text-body text-text"
          data-testid="scene-clues"
        >
          {scene.clues.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      ) : null}
      {scene.mark ? <SceneMarkView mark={scene.mark} /> : null}
      {deep && game ? (
        <React.Suspense
          fallback={<div className="h-72 w-full animate-pulse rounded-3xl bg-surface-raised" />}
        >
          <SceneTable
            game={game}
            scene={scene}
            disabled={!!disabled}
            onAction={act}
            onShows={setParts}
            onFailed={() => setFlatOnly(true)}
            focus={spot}
          />
        </React.Suspense>
      ) : null}
      {scene.hero ? (
        <button
          type="button"
          data-spot="hero"
          onFocus={(e) => e.currentTarget.matches(':focus-visible') && setSpot('hero')}
          onBlur={() => setSpot(null)}
          disabled={disabled || scene.hero.action === undefined}
          onPointerDown={(e) => {
            // Reaction games: count the press, not the release.
            if (scene.hero?.action === undefined) return;
            e.preventDefault();
            act(scene.hero.action);
          }}
          className={cn(
            'flex min-h-40 w-full max-w-md select-none flex-col items-center justify-center gap-2 rounded-3xl text-6xl font-black shadow-lg transition active:scale-[0.98]',
            deep && parts.hero && 'sr-only',
          )}
          style={{
            background: scene.hero.bg ?? 'var(--color-surface-raised)',
            color: scene.hero.fg,
          }}
          data-testid="game-hero"
        >
          <span>{scene.hero.text}</span>
          {scene.hero.caption ? (
            <span className="text-body font-semibold">{scene.hero.caption}</span>
          ) : null}
        </button>
      ) : null}
      {canvas && scene.canvas ? canvas : null}
      <div className={hide('grids')} {...spots}>
        {scene.grids?.some((g) => !g.choice) ? (
          <div className="flex w-full flex-wrap items-start justify-center gap-6">
            {scene.grids.map((g, i) =>
              g.choice ? null : (
                <Grid
                  key={i}
                  index={i}
                  grid={g}
                  onAction={act}
                  disabled={disabled}
                  max={scene.grids!.some((x) => x.choice) ? 190 : undefined}
                />
              ),
            )}
          </div>
        ) : null}
        {scene.grids?.some((g) => g.choice) ? (
          <div className="grid w-full max-w-3xl grid-cols-2 gap-3 md:grid-cols-4">
            {scene.grids.map((g, i) =>
              g.choice ? (
                <ChoiceBoard key={i} index={i} grid={g} onAction={act} disabled={disabled} />
              ) : null,
            )}
          </div>
        ) : null}
      </div>
      <div className={hide('buttons')} {...spots}>
        {scene.buttons?.length ? (
          <Buttons
            buttons={scene.buttons}
            layout={scene.buttonLayout}
            onAction={act}
            disabled={disabled}
          />
        ) : null}
      </div>
      {scene.input ? (
        <SceneInputBox input={scene.input} onAction={act} disabled={disabled} />
      ) : null}
      {scene.controls?.length ? (
        <div className="flex flex-wrap justify-center gap-2">
          {scene.controls.map((b, i) => (
            <Button
              key={`${b.label}-${i}`}
              size="sm"
              variant={b.tone === 'primary' ? 'primary' : b.tone === 'bad' ? 'danger' : 'secondary'}
              disabled={disabled || b.disabled}
              onClick={() => act(b.action)}
            >
              {b.label}
            </Button>
          ))}
        </div>
      ) : null}
      {scene.lines?.length ? (
        <div className="w-full max-w-xl space-y-1 rounded-xl bg-surface-raised/60 p-3">
          {scene.lines.slice(-8).map((l, i) => (
            <div
              key={i}
              className={cn(
                'text-body',
                l.tone === 'good' && 'text-success',
                l.tone === 'bad' && 'text-danger',
                l.tone === 'muted' && 'text-text-subtle',
                (!l.tone || l.tone === 'info') && 'text-text',
              )}
            >
              {l.text}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Countdown({ deadline, now }: { deadline: number; now?: () => number }) {
  const [, tick] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => {
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((deadline - (now ? now() : Date.now())) / 1000));
  return (
    <div
      className={cn(
        'rounded-full px-3 py-1.5 text-label font-bold tabular-nums',
        left <= 5 ? 'bg-danger/15 text-danger' : 'bg-surface-raised text-text',
      )}
    >
      ⏱ {left}s
    </div>
  );
}

/** A board that is itself an answer: the whole picture is the button. */
function ChoiceBoard({
  index,
  grid,
  onAction,
  disabled,
}: {
  index: number;
  grid: SceneGrid;
  onAction: (a: unknown) => void;
  disabled?: boolean;
}) {
  const { action, tone } = grid.choice!;
  const open = action !== undefined && !disabled;
  return (
    <div
      role="button"
      tabIndex={open ? 0 : -1}
      aria-disabled={!open}
      aria-label={`Answer ${grid.label ?? ''}`}
      data-testid="choice-board"
      data-spot={`p${index}`}
      onClick={() => open && onAction(action)}
      onKeyDown={(e) => {
        if (!open || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        e.stopPropagation();
        onAction(action);
      }}
      className={cn(
        'flex min-w-0 flex-col items-center rounded-2xl border-2 bg-surface p-3 transition',
        open && 'cursor-pointer hover:-translate-y-0.5 hover:border-accent active:scale-95',
        tone === 'good'
          ? 'border-success bg-success/15'
          : tone === 'bad'
            ? 'border-danger bg-danger/15'
            : 'border-border',
        !open && !tone && 'opacity-60',
      )}
    >
      <div className="pointer-events-none w-full" aria-hidden>
        <Grid grid={grid} onAction={onAction} disabled max={150} />
      </div>
    </div>
  );
}

function Grid({
  index = 0,
  grid,
  onAction,
  disabled,
  max: widest = 560,
}: {
  grid: SceneGrid;
  onAction: (a: unknown) => void;
  disabled?: boolean;
  /** Which board of the scene this is. */
  index?: number;
  /** Widest the board may get (px). */
  max?: number;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [w, setW] = React.useState(0);
  React.useEffect(() => {
    // The space around the board, not the board's own wrapper: that one is as wide as the board.
    const el = ref.current?.parentElement?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const gap = grid.gap ?? 4;
  const most = grid.big ? 92 : 56;
  // Fit the board: at most 56px cells (92 for `big`), never wider than the screen. Rows of small
  // lights (a rev counter) may go finer than cells that people tap.
  const max = Math.min(widest, 480, w || 480);
  // Tall boards (falling blocks) also fit the window's height.
  const tall = typeof window === 'undefined' ? 900 : window.innerHeight;
  const byHeight =
    grid.rows > 10 ? Math.floor((tall * 0.62 - gap * (grid.rows + 1)) / grid.rows) : most;
  const cell = Math.max(
    grid.rows === 1 ? 6 : 14,
    Math.min(most, byHeight, Math.floor((max - gap * (grid.cols + 1)) / grid.cols)),
  );
  const radius = gap <= 2 ? 2 : cell < 28 ? 4 : 8;
  return (
    <div className="flex max-w-full flex-col items-center gap-1.5">
      {grid.label ? (
        <div className="text-label font-semibold text-text-muted">{grid.label}</div>
      ) : null}
      <div
        ref={ref}
        className="grid rounded-xl shadow-inner"
        style={{
          gridTemplateColumns: `repeat(${grid.cols}, ${cell}px)`,
          gap,
          padding: gap,
          background: grid.bg ?? 'var(--color-surface-raised)',
        }}
        data-testid="game-grid"
        onContextMenu={(e) => e.preventDefault()}
      >
        {grid.cells.map((c, i) => (
          <Cell
            key={i}
            spot={`g${index}:${i}`}
            c={c}
            size={cell}
            radius={radius}
            font={grid.fontScale ?? 0.5}
            onAction={onAction}
            disabled={disabled}
          />
        ))}
      </div>
    </div>
  );
}

function Cell({
  spot,
  c,
  size,
  radius,
  font,
  onAction,
  disabled,
}: {
  spot: string;
  c: SceneCell;
  size: number;
  radius: number;
  font: number;
  onAction: (a: unknown) => void;
  disabled?: boolean;
}) {
  const tappable = c.action !== undefined && !disabled;
  const e = c.edges;
  return (
    <button
      type="button"
      data-spot={spot}
      disabled={!tappable && c.alt === undefined}
      onClick={() => tappable && onAction(c.action)}
      onContextMenu={(ev) => {
        if (c.alt === undefined || disabled) return;
        ev.preventDefault();
        onAction(c.alt);
      }}
      className={cn(
        'relative flex items-center justify-center overflow-hidden leading-none transition',
        c.round && 'rounded-full',
        tappable && 'cursor-pointer hover:brightness-110 active:scale-95',
        c.dim && 'opacity-40',
        c.bold && 'font-bold',
      )}
      style={{
        width: size,
        height: size,
        borderRadius: c.round ? undefined : radius,
        fontSize: Math.round(size * font),
        background: c.bg ?? 'transparent',
        color: c.fg,
        boxShadow:
          [
            c.ring ? `inset 0 0 0 3px ${c.ring}` : '',
            e?.t ? 'inset 0 2px 0 #0F172A' : '',
            e?.l ? 'inset 2px 0 0 #0F172A' : '',
            e?.b ? 'inset 0 -2px 0 #0F172A' : '',
            e?.r ? 'inset -2px 0 0 #0F172A' : '',
          ]
            .filter(Boolean)
            .join(', ') || undefined,
      }}
    >
      {c.corner ? (
        <span className="absolute left-0.5 top-0 text-[9px] font-semibold leading-tight opacity-70">
          {c.corner}
        </span>
      ) : null}
      {c.text}
    </button>
  );
}

function Buttons({
  buttons,
  layout = 'grid',
  onAction,
  disabled,
}: {
  buttons: SceneButton[];
  layout?: Scene['buttonLayout'];
  onAction: (a: unknown) => void;
  disabled?: boolean;
}) {
  if (layout === 'wheel')
    return (
      <div
        className="relative size-60 rounded-full bg-white/90 shadow-inner ring-4 ring-white/40 dark:bg-white/10"
        data-testid="letter-wheel"
      >
        {buttons.map((b, i) => {
          const a = (i / buttons.length) * Math.PI * 2 - Math.PI / 2;
          return (
            <button
              key={i}
              type="button"
              data-spot={`b${i}`}
              disabled={disabled || b.disabled}
              onClick={() => onAction(b.action)}
              className={cn(
                'absolute grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-2xl font-extrabold shadow-md transition active:scale-90',
                b.selected
                  ? 'bg-amber-400 text-slate-900 scale-110'
                  : 'bg-surface text-text hover:scale-105',
              )}
              style={{ left: `${50 + Math.cos(a) * 36}%`, top: `${50 + Math.sin(a) * 36}%` }}
              aria-pressed={!!b.selected}
            >
              {b.label}
            </button>
          );
        })}
      </div>
    );
  if (layout === 'pads')
    return (
      <div className="grid w-full max-w-xs grid-cols-2 gap-3">
        {buttons.map((b, i) => (
          <button
            key={i}
            type="button"
            data-spot={`b${i}`}
            disabled={disabled || b.disabled}
            onPointerDown={() => !(disabled || b.disabled) && onAction(b.action)}
            className={cn(
              'aspect-square rounded-2xl shadow-md transition active:scale-95',
              b.selected && 'ring-4 ring-white',
            )}
            style={{
              background: b.color,
              opacity: b.disabled ? 0.6 : 1,
              filter: b.selected ? 'brightness(1.4)' : undefined,
            }}
            aria-label={b.label}
          />
        ))}
      </div>
    );
  return (
    <div
      className={cn(
        'w-full max-w-2xl',
        layout === 'list' && 'flex flex-col gap-2',
        layout === 'row' && 'flex flex-wrap justify-center gap-2',
        layout === 'grid' && 'grid grid-cols-1 gap-2 sm:grid-cols-2',
      )}
    >
      {buttons.map((b, i) => (
        <button
          key={`${b.label}-${i}`}
          type="button"
          data-spot={`b${i}`}
          disabled={disabled || b.disabled}
          onClick={() => onAction(b.action)}
          className={cn(
            'min-h-11 rounded-xl border px-4 py-2 text-left text-body font-medium transition',
            layout === 'row' && 'min-w-11 text-center',
            'border-border bg-surface-raised hover:-translate-y-px hover:border-accent hover:shadow-sm',
            b.tone === 'primary' && 'border-accent bg-accent text-accent-fg',
            b.tone === 'good' && 'border-success bg-success/15 text-success',
            b.tone === 'bad' && 'border-danger bg-danger/15 text-danger',
            b.selected && 'ring-2 ring-accent',
            (disabled || b.disabled) &&
              'cursor-not-allowed opacity-60 hover:translate-y-0 hover:shadow-none',
          )}
          style={b.color ? { background: b.color, color: '#fff' } : undefined}
        >
          <div>{b.label}</div>
          {b.hint ? <div className="text-meta font-normal opacity-80">{b.hint}</div> : null}
        </button>
      ))}
    </div>
  );
}

function SceneInputBox({
  input,
  onAction,
  disabled,
}: {
  input: NonNullable<Scene['input']>;
  onAction: (a: unknown) => void;
  disabled?: boolean;
}) {
  const n = input.count ?? 1;
  const [vals, setVals] = React.useState<string[]>(() => Array(n).fill(''));
  const [pick, setPick] = React.useState<number | null>(null);
  React.useEffect(() => setVals(Array(n).fill('')), [n, input.key, input.placeholder]);
  const ready = vals.every((v) => v.trim()) && (!input.pickLabel || pick !== null);
  const submit = () => {
    if (!ready || disabled) return;
    const value = input.count ? vals.map((v) => v.trim()) : vals[0]!.trim();
    onAction({ ...(input.extra ?? {}), [input.key]: value, ...(input.pickLabel ? { pick } : {}) });
    setVals(Array(n).fill(''));
    setPick(null);
  };
  return (
    <form
      className="flex w-full max-w-xl flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {vals.map((v, i) => (
        <div key={i} className="flex items-center gap-2">
          {input.pickLabel ? (
            <input
              type="radio"
              name="scene-pick"
              aria-label={`${input.pickLabel}: ${input.labels?.[i] ?? i + 1}`}
              checked={pick === i}
              onChange={() => setPick(i)}
              className="size-4 accent-[var(--color-accent)]"
            />
          ) : null}
          {input.multiline ? (
            <textarea
              value={v}
              maxLength={input.maxLength}
              disabled={disabled}
              placeholder={input.labels?.[i] ?? input.placeholder}
              onChange={(e) => setVals((x) => x.map((y, j) => (j === i ? e.target.value : y)))}
              className="min-h-16 flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-body outline-none focus:border-accent"
            />
          ) : (
            <input
              value={v}
              autoFocus={i === 0}
              maxLength={input.maxLength}
              disabled={disabled}
              placeholder={input.labels?.[i] ?? input.placeholder}
              onChange={(e) => setVals((x) => x.map((y, j) => (j === i ? e.target.value : y)))}
              className="h-11 flex-1 rounded-xl border border-border bg-surface px-3 text-body outline-none focus:border-accent"
              data-testid="game-input"
            />
          )}
        </div>
      ))}
      {input.pickLabel ? <div className="text-meta text-text-muted">{input.pickLabel}</div> : null}
      <Button type="submit" disabled={!ready || disabled} className="self-center">
        {input.submitLabel ?? 'Send'}
      </Button>
    </form>
  );
}
