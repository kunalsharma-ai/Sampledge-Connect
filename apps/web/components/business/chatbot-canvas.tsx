'use client';
import * as React from 'react';
import {
  CircleCheck,
  GitBranch,
  Headset,
  MessageSquareText,
  Minus,
  Play,
  Plus,
  SquarePen,
  Wand2,
} from 'lucide-react';
import {
  BOT_END,
  BOT_HOME,
  BOT_HUMAN,
  BOT_STEP_LABELS,
  botExits,
  type BotFlow,
  type BotStep,
  type BotStepKind,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';

/** Every card has the same measures, so lines are worked out instead of measured. */
const W = 236;
const HEAD = 36;
const TEXT = 52;
const ROW = 30;
const PAD = 8;

export const STEP_META: Record<
  BotStepKind,
  { icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  say: { icon: MessageSquareText, color: '#0f766e' },
  ask: { icon: SquarePen, color: '#15803d' },
  check: { icon: GitBranch, color: '#a16207' },
  human: { icon: Headset, color: '#c2410c' },
  end: { icon: CircleCheck, color: '#475569' },
};
export const PLACE_LABEL: Record<string, string> = {
  [BOT_HOME]: 'First message',
  [BOT_HUMAN]: 'Executive',
  [BOT_END]: 'Finish',
};

const height = (s: BotStep) => HEAD + TEXT + botExits(s).length * ROW + PAD;
const outOf = (s: BotStep, i: number) => ({
  x: s.at.x + W,
  y: s.at.y + HEAD + TEXT + i * ROW + ROW / 2,
});
const into = (s: BotStep) => ({ x: s.at.x, y: s.at.y + HEAD / 2 });
const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const d = Math.max(50, Math.min(220, Math.abs(b.x - a.x) / 2));
  return `M${a.x},${a.y} C${a.x + d},${a.y} ${b.x - d},${b.y} ${b.x},${b.y}`;
};
export const stepText = (s: BotStep) =>
  'text' in s && s.text
    ? s.text
    : s.kind === 'check'
      ? 'Goes one way or the other'
      : 'Your usual words';

/** Puts steps in columns by how far they are from the first message. */
export function tidy(flow: BotFlow): BotFlow {
  const steps = new Map(flow.steps.map((s) => [s.id, s]));
  const column = new Map<string, number>([[flow.start, 0]]);
  const todo = [flow.start];
  while (todo.length) {
    const id = todo.shift()!;
    const s = steps.get(id);
    if (!s) continue;
    for (const e of botExits(s))
      if (e.to && steps.has(e.to) && !column.has(e.to)) {
        column.set(e.to, column.get(id)! + 1);
        todo.push(e.to);
      }
  }
  const last = Math.max(0, ...column.values()) + 1;
  const bottom: number[] = [];
  const order = [...column.keys(), ...flow.steps.map((s) => s.id).filter((id) => !column.has(id))];
  const at = new Map<string, { x: number; y: number }>();
  for (const id of order) {
    const s = steps.get(id);
    if (!s) continue;
    const c = column.get(id) ?? last;
    const y = bottom[c] ?? 40;
    at.set(id, { x: 40 + c * (W + 110), y });
    bottom[c] = y + height(s) + 36;
  }
  return { ...flow, steps: flow.steps.map((s) => ({ ...s, at: at.get(s.id) ?? s.at })) };
}

type Drag =
  | { kind: 'move'; id: string; dx: number; dy: number; at: { x: number; y: number } }
  | { kind: 'line'; id: string; port: string; index: number; at: { x: number; y: number } }
  | { kind: 'pan'; x: number; y: number; left: number; top: number };

/**
 * The drag-and-drop view of a chatbot (docs/chatbot.md). Cards are dragged by their head; a line
 * is pulled from the dot of a choice to the card it leads to. Everything can also be done from
 * the list and the form beside it, with the keyboard.
 */
export function ChatbotCanvas({
  flow,
  selected,
  problems,
  numbers,
  editable,
  onSelect,
  onMove,
  onConnect,
  onAdd,
  onTidy,
}: {
  flow: BotFlow;
  selected: string | null;
  problems: Set<string>;
  numbers: Record<string, number>;
  editable: boolean;
  onSelect: (id: string | null) => void;
  onMove: (id: string, at: { x: number; y: number }) => void;
  onConnect: (id: string, port: string, to: string) => void;
  /** Dropped on an empty place: a new message there, with the line already connected. */
  onAdd: (id: string, port: string, at: { x: number; y: number }) => void;
  onTidy: () => void;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = React.useState(0.85);
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const steps = React.useMemo(
    () =>
      flow.steps.map((s) =>
        drag?.kind === 'move' && drag.id === s.id ? { ...s, at: drag.at } : s,
      ),
    [flow.steps, drag],
  );
  const byId = new Map(steps.map((s) => [s.id, s]));
  const minX = Math.min(0, ...steps.map((s) => s.at.x)) - 40;
  const minY = Math.min(0, ...steps.map((s) => s.at.y)) - 40;
  const width = Math.max(...steps.map((s) => s.at.x)) + W + 400 - minX;
  const tall = Math.max(...steps.map((s) => s.at.y + height(s))) + 300 - minY;

  const point = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return {
      x: (e.clientX - r.left + box.current!.scrollLeft) / zoom + minX,
      y: (e.clientY - r.top + box.current!.scrollTop) / zoom + minY,
    };
  };
  const over = (e: React.PointerEvent) =>
    document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('[data-step]')
      ?.getAttribute('data-step') ?? null;

  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    if (drag.kind === 'pan') {
      box.current!.scrollLeft = drag.left - (e.clientX - drag.x);
      box.current!.scrollTop = drag.top - (e.clientY - drag.y);
      return;
    }
    const p = point(e);
    setDrag(
      drag.kind === 'move'
        ? { ...drag, at: { x: Math.round(p.x - drag.dx), y: Math.round(p.y - drag.dy) } }
        : { ...drag, at: p },
    );
  };
  const drop = (e: React.PointerEvent) => {
    if (!drag) return;
    if (drag.kind === 'move') {
      const s = flow.steps.find((x) => x.id === drag.id)!;
      if (s.at.x !== drag.at.x || s.at.y !== drag.at.y) onMove(drag.id, drag.at);
    } else if (drag.kind === 'line') {
      const to = over(e);
      const from = byId.get(drag.id)!;
      const pulled = Math.hypot(drag.at.x - (from.at.x + W), drag.at.y - outOf(from, drag.index).y);
      if (to && to !== drag.id) onConnect(drag.id, drag.port, to);
      else if (!to && pulled > 40)
        onAdd(drag.id, drag.port, {
          x: Math.round(drag.at.x),
          y: Math.round(drag.at.y - HEAD / 2),
        });
    }
    setDrag(null);
  };
  const start = (e: React.PointerEvent, d: Drag) => {
    if (e.button !== 0) return;
    box.current!.setPointerCapture(e.pointerId);
    setDrag(d);
  };

  return (
    <div className="relative min-h-0 min-w-0 flex-1">
      <div
        ref={box}
        className={cn(
          'absolute inset-0 touch-none overflow-auto bg-surface-sunken/50 bg-[radial-gradient(var(--sc-color-border)_1px,transparent_1px)] [background-size:22px_22px]',
          drag?.kind === 'pan' && 'cursor-grabbing',
        )}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('[data-step]')) return;
          onSelect(null);
          start(e, {
            kind: 'pan',
            x: e.clientX,
            y: e.clientY,
            left: box.current!.scrollLeft,
            top: box.current!.scrollTop,
          });
        }}
        onPointerMove={move}
        onPointerUp={drop}
        onPointerCancel={() => setDrag(null)}
        data-testid="chatbot-canvas"
      >
        <div style={{ width: width * zoom, height: tall * zoom }}>
          <div
            className="relative origin-top-left"
            style={{ width, height: tall, transform: `scale(${zoom})` }}
          >
            <svg
              width={width}
              height={tall}
              viewBox={`${minX} ${minY} ${width} ${tall}`}
              className="pointer-events-none absolute inset-0"
              aria-hidden
            >
              {steps.flatMap((s) =>
                botExits(s).map((e, i) => {
                  const to = e.to ? byId.get(e.to) : undefined;
                  if (!to) return null;
                  const hot = selected === s.id || selected === to.id;
                  return (
                    <path
                      key={`${s.id}:${e.port}`}
                      d={curve(outOf(s, i), into(to))}
                      fill="none"
                      stroke={STEP_META[s.kind].color}
                      strokeWidth={hot ? 3 : 2}
                      strokeOpacity={hot || !selected ? 0.8 : 0.3}
                    />
                  );
                }),
              )}
              {drag?.kind === 'line' ? (
                <path
                  d={curve(outOf(byId.get(drag.id)!, drag.index), drag.at)}
                  fill="none"
                  stroke="var(--sc-color-accent)"
                  strokeWidth={3}
                  strokeDasharray="7 5"
                />
              ) : null}
            </svg>
            {steps.map((s) => {
              const meta = STEP_META[s.kind];
              const Icon = meta.icon;
              const n = numbers[s.id];
              return (
                <div
                  key={s.id}
                  data-step={s.id}
                  className={cn(
                    'absolute select-none rounded-xl border bg-surface shadow-md transition-shadow',
                    selected === s.id
                      ? 'border-accent shadow-lg ring-2 ring-accent/40'
                      : problems.has(s.id)
                        ? 'border-warning'
                        : 'border-border',
                    drag?.kind === 'line' && drag.id !== s.id && 'hover:ring-2 hover:ring-accent',
                  )}
                  style={{ left: s.at.x - minX, top: s.at.y - minY, width: W, height: height(s) }}
                >
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-t-[11px] px-2.5 text-left text-white"
                    style={{
                      height: HEAD,
                      background: meta.color,
                      cursor: editable ? 'grab' : 'pointer',
                    }}
                    onClick={() => onSelect(s.id)}
                    onPointerDown={(e) => {
                      onSelect(s.id);
                      if (!editable) return;
                      const p = point(e);
                      start(e, {
                        kind: 'move',
                        id: s.id,
                        dx: p.x - s.at.x,
                        dy: p.y - s.at.y,
                        at: s.at,
                      });
                    }}
                  >
                    {s.id === flow.start ? (
                      <Play className="size-3.5 shrink-0 fill-current" />
                    ) : (
                      <Icon className="size-3.5 shrink-0" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-label">
                      {s.title || BOT_STEP_LABELS[s.kind].label}
                    </span>
                    {n ? (
                      <span
                        className="rounded-full bg-white/25 px-1.5 text-meta tabular-nums"
                        title={`${n} chats came here in the last 30 days`}
                      >
                        {n}
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => onSelect(s.id)}
                    className="block w-full px-2.5 pt-1.5 text-left"
                    style={{ height: TEXT }}
                  >
                    <span className="line-clamp-2 text-meta text-text-muted">{stepText(s)}</span>
                  </button>
                  {botExits(s).map((e, i) => (
                    <div
                      key={e.port}
                      className="relative mx-2 flex items-center gap-1.5 border-t border-border/60 text-meta text-text"
                      style={{ height: ROW }}
                    >
                      <span className="min-w-0 flex-1 truncate">{e.label}</span>
                      {e.to && PLACE_LABEL[e.to] ? (
                        <span className="shrink-0 rounded-full bg-accent-soft px-1.5 text-accent">
                          {PLACE_LABEL[e.to]}
                        </span>
                      ) : !e.to ? (
                        <span className="shrink-0 text-warning">not set</span>
                      ) : null}
                      <span
                        className={cn(
                          'absolute -right-[17px] top-1/2 grid size-[18px] -translate-y-1/2 place-items-center rounded-full border-2 border-surface',
                          editable && 'cursor-crosshair hover:scale-125',
                        )}
                        style={{ background: e.to ? meta.color : 'var(--sc-color-warning)' }}
                        title={editable ? 'Pull a line to the next step' : undefined}
                        data-port={`${s.id}:${e.port}`}
                        onPointerDown={(ev) => {
                          if (!editable) return;
                          ev.stopPropagation();
                          onSelect(s.id);
                          start(ev, {
                            kind: 'line',
                            id: s.id,
                            port: e.port,
                            index: i,
                            at: point(ev),
                          });
                        }}
                      />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-lg border border-border bg-surface p-1 shadow-md">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Zoom out"
          onClick={() => setZoom((z) => Math.max(0.35, Math.round((z - 0.15) * 100) / 100))}
        >
          <Minus />
        </Button>
        <span className="w-10 text-center text-meta tabular-nums text-text-muted">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Zoom in"
          onClick={() => setZoom((z) => Math.min(1.45, Math.round((z + 0.15) * 100) / 100))}
        >
          <Plus />
        </Button>
        {editable ? (
          <Button size="sm" variant="ghost" onClick={onTidy}>
            <Wand2 /> Tidy up
          </Button>
        ) : null}
      </div>
    </div>
  );
}
