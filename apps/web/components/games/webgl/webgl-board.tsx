'use client';
/**
 * The 3D games' board (docs/games-3d.md). Loaded only when a 3D game opens (React.lazy), and
 * the Three.js scenes (packages/game-boards src/three) are a chunk on top of that, so nothing here
 * weighs on the rest of the app.
 *
 * The board is driven by the same play clock and move log as every hub game: `state` is the
 * checked position (moves applied with the shared rules), `elapsed()` is the play time the
 * moves are stamped with, and `onAction` adds a move. The scene moves a copy of the state on
 * to "now" every frame, so what you see is exactly what the server will replay.
 */
import * as React from 'react';
import { ArrowBigUp, ChevronLeft, ChevronRight, Heart, RefreshCw, Shield, Zap } from 'lucide-react';
import {
  CC_COLORS,
  CC_PATTERNS,
  CC_SHAPES,
  NR_ZONES,
  type CcObj,
  type WebglGameId,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { useShortcutClaim } from '@/lib/shortcuts';
import { LookSwitch, useGameLook } from '../look-picker';
import type { GameView, GameViewOptions } from '@sampledge/game-boards/three';

/** WebGL 2 check without loading Three.js. */
export function hasWebgl(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/** The same runs drawn flat: for 2D, and for devices without WebGL. */
const flat = (game: WebglGameId) =>
  import('@sampledge/game-boards/flat-3d').then(
    (m) =>
      (o: GameViewOptions): GameView =>
        m.mountFlat(game, o),
  );
const three = () => import('@sampledge/game-boards/three');
const loaders: Record<WebglGameId, () => Promise<(o: GameViewOptions) => GameView>> = {
  neonrush: () => three().then((m) => m.mountNeonRush),
  colorclash: () => three().then((m) => m.mountColorClash),
  mindmatrix: () => three().then((m) => m.mountMindMatrix),
};

const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
};

export interface WebglBoardProps {
  game: WebglGameId;
  state: unknown;
  elapsed: () => number;
  onAction: (a: unknown) => void;
  /** Moves aren't taken now (counting down, finishing, paused). */
  locked: boolean;
  /** Extra line under the board (Arena: "Run 2 of 4 in"). */
  footer?: React.ReactNode;
}

export default function WebglBoard(props: WebglBoardProps) {
  const [attempt, setAttempt] = React.useState(0);
  const [support] = React.useState(hasWebgl);
  const look = useGameLook();
  const deep = support && look.view === '3d';
  return (
    <div className="flex w-full flex-col gap-2">
      {support ? <LookSwitch className="self-end" /> : null}
      <Board
        key={`${attempt}.${deep ? look.quality : '2d'}`}
        {...props}
        deep={deep}
        onReload={() => setAttempt((a) => a + 1)}
      />
    </div>
  );
}

function Board({
  game,
  state,
  elapsed,
  onAction,
  locked,
  footer,
  deep,
  onReload,
}: WebglBoardProps & { deep: boolean; onReload: () => void }) {
  const host = React.useRef<HTMLDivElement>(null);
  const view = React.useRef<GameView | null>(null);
  const [hud, setHud] = React.useState<Record<string, unknown>>({});
  const [lost, setLost] = React.useState(false);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [ready, setReady] = React.useState(false);
  // Latest props for the scene's callbacks (the scene lives across renders).
  const live = React.useRef({ elapsed, onAction, locked, state });
  live.current = { elapsed, onAction, locked, state };
  const endedSent = React.useRef(false);

  React.useEffect(() => {
    let gone = false;
    let v: GameView | null = null;
    void (deep ? loaders[game]() : flat(game))
      .then((mount) => {
        if (gone || !host.current) return;
        v = mount({
          host: host.current,
          now: () => live.current.elapsed(),
          act: (a) => {
            if (!live.current.locked) live.current.onAction(a);
          },
          ended: () => {
            if (endedSent.current) return;
            endedSent.current = true;
            // Moves the checked copy to the end too (the same result the device showed).
            live.current.onAction({ tick: true });
          },
          hud: setHud,
          onLost: () => setLost(true),
          locked: () => live.current.locked,
        });
        v.set(live.current.state);
        view.current = v;
        setReady(true);
      })
      .catch(
        (e) => !gone && setFailed((e as Error).message || 'The game’s picture couldn’t start'),
      );
    return () => {
      gone = true;
      view.current = null;
      v?.dispose();
    };
  }, [game, deep]);

  React.useEffect(() => {
    if (view.current && state) view.current.set(state);
  }, [state]);

  // Game keys (arrows, A/D/W, Space, digits). They win over the shared game shortcuts while
  // this board can use them, and never fire while you type (e.g. in the players' chat).
  const claim = React.useCallback(
    (e: KeyboardEvent) => !typing(e) && !!view.current && view.current.key(e) !== null,
    [],
  );
  useShortcutClaim(claim);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || typing(e) || !e.isTrusted || e.altKey || e.ctrlKey || e.metaKey) return;
      const a = view.current?.key(e);
      if (!a) return;
      e.preventDefault();
      if (!live.current.locked) live.current.onAction(a);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const press = (a: unknown) => {
    if (!locked) onAction(a);
  };

  if (failed)
    return (
      <div className="w-full rounded-2xl border border-danger/40 bg-danger/10 p-6 text-center text-danger">
        {failed}
      </div>
    );

  return (
    <div className="flex w-full flex-col gap-3" data-testid={`webgl-board-${game}`}>
      <div
        className="relative w-full overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl"
        style={{ aspectRatio: '16 / 10', minHeight: 360, maxHeight: '72vh' }}
      >
        <div ref={host} className="absolute inset-0" />
        {!ready ? (
          <div className="absolute inset-0 grid place-items-center text-white/80">
            <div className="flex flex-col items-center gap-2">
              <div className="size-10 animate-spin rounded-full border-4 border-white/20 border-t-cyan-300" />
              <span className="text-meta">
                {deep ? 'Building the 3D world…' : 'Getting ready…'}
              </span>
            </div>
          </div>
        ) : null}
        {game === 'neonrush' ? <NeonHud h={hud} /> : null}
        {game === 'colorclash' ? <ClashHud h={hud} /> : null}
        {game === 'mindmatrix' ? <MatrixHud h={hud} /> : null}
        {lost ? (
          <div className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center text-white">
            <div className="flex flex-col items-center gap-3">
              <div className="text-title font-semibold">
                The 3D view was reset by your graphics card
              </div>
              <div className="text-body text-white/70">
                Your game is saved. Reload the view to carry on.
              </div>
              <Button onClick={onReload}>
                <RefreshCw /> Reload 3D view
              </Button>
            </div>
          </div>
        ) : null}
      </div>
      {game === 'neonrush' ? (
        <div className="flex items-center justify-center gap-3" aria-label="Controls">
          <Button
            variant="secondary"
            size="lg"
            aria-label="Steer left"
            onClick={() => press({ move: 'left' })}
            disabled={locked}
          >
            <ChevronLeft />
          </Button>
          <Button
            size="lg"
            aria-label="Jump"
            onClick={() => press({ move: 'jump' })}
            disabled={locked}
          >
            <ArrowBigUp /> Jump
          </Button>
          <Button
            variant="secondary"
            size="lg"
            aria-label="Steer right"
            onClick={() => press({ move: 'right' })}
            disabled={locked}
          >
            <ChevronRight />
          </Button>
        </div>
      ) : null}
      {game === 'colorclash' ? (
        <ClashChoices h={hud} locked={locked} onPick={(i) => press({ pick: i })} />
      ) : null}
      {game === 'mindmatrix' ? (
        <MatrixChoices h={hud} locked={locked} onPick={(i) => press({ pick: i })} />
      ) : null}
      {footer}
    </div>
  );
}

// ---------------------------------------------------------------- overlays

const glass = 'rounded-xl bg-black/45 px-3 py-1.5 text-white backdrop-blur-md ring-1 ring-white/10';

function Lives({ n }: { n: number }) {
  return (
    <span className="flex items-center gap-0.5" aria-label={`${n} lives`}>
      {Array.from({ length: Math.max(0, n) }, (_, i) => (
        <Heart key={i} className="size-4 fill-rose-500 text-rose-500" />
      ))}
    </span>
  );
}

function TimerBar({
  v,
  tone = 'from-cyan-300 to-fuchsia-400',
}: {
  v: number | null;
  tone?: string;
}) {
  if (v === null) return null;
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-white/15"
      role="progressbar"
      aria-valuenow={Math.round(v * 100)}
      aria-label="Time left"
    >
      <div
        className={cn(
          'h-full rounded-full bg-gradient-to-r transition-[width] duration-100',
          v < 0.25 ? 'from-rose-500 to-orange-400' : tone,
        )}
        style={{ width: `${v * 100}%` }}
      />
    </div>
  );
}

function NeonHud({ h }: { h: Record<string, unknown> }) {
  const zone = (h.zone as number) ?? 0;
  const [banner, setBanner] = React.useState<string | null>(null);
  const lastZone = React.useRef(-1);
  React.useEffect(() => {
    if (h.zone === undefined || zone === lastZone.current) return;
    const first = lastZone.current < 0;
    lastZone.current = zone;
    if (first && zone === 0) return;
    setBanner(
      `${NR_ZONES[zone]?.bonus ? '✨ ' : ''}Zone ${zone + 1}: ${NR_ZONES[zone]?.title ?? ''}`,
    );
    const id = setTimeout(() => setBanner(null), 1800);
    return () => clearTimeout(id);
  }, [zone, h.zone]);
  return (
    <div
      className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3"
      data-testid="neon-hud"
    >
      <div className="flex items-start justify-between gap-2">
        <div className={glass}>
          <div className="text-[10px] uppercase tracking-widest text-cyan-200">Score</div>
          <div className="text-2xl font-black tabular-nums" data-testid="neon-score">
            {(h.score as number) ?? 0}
          </div>
        </div>
        <div className={cn(glass, 'flex items-center gap-3 text-meta font-semibold')}>
          {(h.mult as number) > 1 ? (
            <span className="text-amber-300">×{h.mult as number} combo</span>
          ) : null}
          {(h.x2 as number) > 0 ? (
            <span className="flex items-center gap-1 text-fuchsia-300">
              <Zap className="size-4" /> ×2 {h.x2 as number}s
            </span>
          ) : null}
          <span
            className="flex items-center gap-1 text-cyan-200"
            aria-label={`${h.shield ?? 0} shields`}
          >
            <Shield className="size-4" /> {(h.shield as number) ?? 0}
          </span>
          <span className="tabular-nums text-white/80">{(h.speed as number) ?? 0} km/h</span>
        </div>
      </div>
      {banner ? (
        <div className="sc-pop-in self-center rounded-2xl bg-black/55 px-5 py-2 text-xl font-black text-white shadow-lg ring-1 ring-fuchsia-400/60">
          {banner}
        </div>
      ) : null}
      {h.crashed ? (
        <div className="sc-pop-in self-center rounded-2xl bg-rose-600/80 px-6 py-3 text-2xl font-black text-white">
          💥 Crashed!
        </div>
      ) : h.finished ? (
        <div className="sc-pop-in self-center rounded-2xl bg-emerald-600/80 px-6 py-3 text-2xl font-black text-white">
          🏁 Finish line!
        </div>
      ) : null}
      <div className={cn(glass, 'flex flex-col gap-1')}>
        <div className="flex justify-between text-meta">
          <span className="font-semibold">{(h.zoneTitle as string) ?? NR_ZONES[0]!.title}</span>
          <span className="tabular-nums">{(h.metres as number) ?? 0} m</span>
        </div>
        <div className="flex gap-1" aria-label={`Zone ${zone + 1} of ${NR_ZONES.length}`}>
          {NR_ZONES.map((z, i) => (
            <div key={z.id} className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full"
                style={{
                  background: z.look.glow,
                  width: `${i < zone ? 100 : i === zone ? Math.min(100, (((h.progress as number) ?? 0) * NR_ZONES.length - i) * 100) : 0}%`,
                }}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const objName = (x: CcObj) =>
  `${CC_COLORS[x.c]!.symbol} ${CC_COLORS[x.c]!.name} · ${CC_SHAPES[x.s]!.name} · ${CC_PATTERNS[x.p]!.name}`;

function ClashHud({ h }: { h: Record<string, unknown> }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3"
      data-testid="clash-hud"
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className={cn(glass, 'text-meta font-semibold')}>
            Level {(h.level as number) ?? 1} · Round {(h.round as number) ?? 1}/
            {(h.rounds as number) ?? 20}
          </div>
          <div className={cn(glass, 'flex items-center gap-3')}>
            <Lives n={(h.lives as number) ?? 0} />
            <span className="text-xl font-black tabular-nums">{(h.score as number) ?? 0}</span>
            {(h.streak as number) > 1 ? (
              <span className="text-meta text-amber-300">🔥 {h.streak as number}</span>
            ) : null}
          </div>
        </div>
        <div
          className="self-center rounded-2xl bg-black/50 px-4 py-2 text-center text-lg font-bold text-white ring-1 ring-white/10"
          aria-live="polite"
          data-testid="clash-prompt"
        >
          {(h.prompt as string) || ' '}
        </div>
      </div>
      <TimerBar v={(h.timer as number | null) ?? null} tone="from-amber-300 to-fuchsia-500" />
    </div>
  );
}

function ClashChoices({
  h,
  locked,
  onPick,
}: {
  h: Record<string, unknown>;
  locked: boolean;
  onPick: (i: number) => void;
}) {
  const opts = (h.options as CcObj[] | undefined) ?? [];
  return (
    <div className="flex flex-wrap justify-center gap-2" aria-label="Answers">
      {opts.map((x, i) => (
        <button
          key={`${i}-${x.c}.${x.s}.${x.p}`}
          type="button"
          disabled={locked}
          onClick={() => onPick(i)}
          className="flex items-center gap-2 rounded-xl border-2 bg-surface-raised px-3 py-1.5 text-meta font-semibold transition hover:-translate-y-0.5 hover:shadow disabled:opacity-50"
          style={{ borderColor: CC_COLORS[x.c]!.hex }}
          data-testid={`clash-option-${i}`}
        >
          <span className="grid size-6 place-items-center rounded-md bg-surface text-label">
            {i + 1}
          </span>
          {objName(x)}
        </button>
      ))}
    </div>
  );
}

function MatrixHud({ h }: { h: Record<string, unknown> }) {
  const type = h.type as string | null;
  return (
    <div
      className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3"
      data-testid="matrix-hud"
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className={cn(glass, 'text-meta font-semibold')}>
            Level {(h.level as number) ?? 1}/{(h.levels as number) ?? 4} · Challenge{' '}
            {(h.index as number) ?? 1}/{(h.total as number) ?? 16}
          </div>
          <div className={cn(glass, 'flex items-center gap-3')}>
            <Lives n={(h.lives as number) ?? 0} />
            <span className="text-xl font-black tabular-nums">{(h.score as number) ?? 0}</span>
          </div>
        </div>
        <div
          className="self-center rounded-2xl bg-black/50 px-4 py-2 text-center text-lg font-bold text-white ring-1 ring-white/10"
          aria-live="polite"
          data-testid="matrix-prompt"
        >
          {h.watching ? '👀 Watch closely…' : (h.prompt as string) || ' '}
        </div>
        {(type === 'sequence' || type === 'pattern') && !h.watching && (h.need as number) > 0 ? (
          <div className="flex justify-center gap-1" aria-label={`${h.tapped} of ${h.need}`}>
            {Array.from({ length: h.need as number }, (_, i) => (
              <span
                key={i}
                className={cn(
                  'size-2.5 rounded-full',
                  i < (h.tapped as number) ? 'bg-emerald-400' : 'bg-white/25',
                )}
              />
            ))}
          </div>
        ) : null}
      </div>
      {h.watching ? (
        <TimerBar v={(h.watchLeft as number | null) ?? null} tone="from-sky-300 to-indigo-400" />
      ) : (
        <TimerBar v={(h.timer as number | null) ?? null} />
      )}
    </div>
  );
}

function MatrixChoices({
  h,
  locked,
  onPick,
}: {
  h: Record<string, unknown>;
  locked: boolean;
  onPick: (i: number) => void;
}) {
  const numbers = (h.numbers as number[] | undefined) ?? [];
  const choices = (h.choices as number | undefined) ?? 0;
  if (!numbers.length && !choices) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2" aria-label="Answers">
      {numbers.length
        ? numbers.map((n, i) => (
            <Button
              key={i}
              variant="secondary"
              size="lg"
              disabled={locked || !!h.watching}
              onClick={() => onPick(i)}
              data-testid={`matrix-number-${i}`}
            >
              <span className="text-meta text-text-muted">{i + 1}</span> {n} cubes
            </Button>
          ))
        : Array.from({ length: choices }, (_, i) => (
            <Button
              key={i}
              variant="secondary"
              disabled={locked}
              onClick={() => onPick(i)}
              data-testid={`matrix-shape-${i}`}
            >
              Shape {i + 1}
            </Button>
          ))}
    </div>
  );
}
