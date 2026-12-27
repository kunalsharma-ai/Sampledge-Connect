'use client';
import * as React from 'react';
import { ArrowRight, Check, Flame, Heart, Lightbulb, Timer, X } from 'lucide-react';
import {
  GEO_BY_CODE,
  GEO_LANDMARK_ART,
  GEO_LEVELS,
  geoFlagEmoji,
  type GeoQuestion,
  type GeoState,
  type GeoTwist,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { LookSwitch, useGameLook } from '../../games/look-picker';
import { ExhibitBox, type Exhibit } from '../exhibit-box';
import { useFlagSvgs, useGeoOutlines, useGeoWorld } from './geo-assets';
import { WorldMap, ZoomButtons } from './world-map';
import { Flag, LandmarkArt, Outline } from './geo-visuals';
import './geo.css';

/**
 * The Geography & Flags board (docs/brain-geography.md). Draws one GeoState and sends actions
 * back; the rules (contracts brain-geo.ts) decide everything and the server replays them.
 */
export function GeoBoard({
  state: s,
  onAction,
  now,
  disabled,
}: {
  state: GeoState;
  onAction: (a: Record<string, unknown>) => void;
  /** Milliseconds of play so far (the runner's clock). */
  now: () => number;
  disabled?: boolean;
}) {
  const arena = s.game.startsWith('brain-flag') ? 'flags' : 'geography';
  const L = GEO_LEVELS[s.d];
  const reviewing = s.review && s.last;
  const qi = reviewing ? s.last!.q : Math.min(s.i, s.qs.length - 1);
  const q = s.qs[qi];
  const [, tick] = React.useReducer((x: number) => x + 1, 0);
  const timed = !s.over && !s.review && (L.limitMs !== null || s.endT !== null);
  React.useEffect(() => {
    if (!timed || disabled) return;
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [timed, disabled]);

  const act = (a: Record<string, unknown>) => {
    if (!disabled) onAction(a);
  };

  // Keys: 1-9 choose, Enter = next.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (disabled || e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey)
        return;
      if (s.review && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        onAction({ next: true });
        return;
      }
      const n = Number(e.key);
      if (!s.review && q?.input === 'choice' && n >= 1 && n <= (q.options?.length ?? 0))
        onAction({ pick: n - 1 });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s.review, q, disabled, onAction]);

  if (!q) return <div className="p-8 text-center text-text-muted">No questions in this game.</div>;
  if (s.over) return <GeoSummary s={s} arena={arena} />;

  const t = now();
  const total = s.endT !== null ? null : L.limitMs;
  const left =
    s.endT !== null ? Math.max(0, s.endT - t) : total ? Math.max(0, total - (t - s.qStart)) : null;
  const frac =
    s.endT !== null
      ? (left ?? 0) / Math.max(1, s.endT)
      : total && left !== null
        ? left / total
        : null;

  return (
    <div className={cn('geo-board w-full', `geo-${arena}`)} data-testid="geo-board">
      <div className="geo-backdrop" aria-hidden />
      <div className="relative flex flex-col gap-4 p-3 sm:p-5">
        <TopBar s={s} left={left} frac={frac} />
        <LookSwitch className="-my-1 self-end" />
        <Stage q={q} s={s} act={act} reviewing={!!reviewing} />
        <div className="text-center">
          <div className="text-meta font-semibold uppercase tracking-wider text-white/70">
            {q.label}
          </div>
          <h2
            className="mx-auto max-w-2xl text-heading font-bold leading-snug text-white"
            data-testid="geo-question"
          >
            {q.ask}
          </h2>
        </div>
        {reviewing ? (
          <Review s={s} q={q} onNext={() => act({ next: true })} />
        ) : (
          <Answer q={q} s={s} act={act} disabled={disabled} />
        )}
      </div>
    </div>
  );
}

function TopBar({ s, left, frac }: { s: GeoState; left: number | null; frac: number | null }) {
  const pairs = s.game === 'brain-flag-pairs';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-center gap-2 text-white">
        <Chip label="Score" value={s.score.toLocaleString()} />
        {s.endT === null ? (
          <Chip
            label={pairs ? 'Board' : 'Question'}
            value={`${Math.min(s.i + 1, s.qs.length)}/${s.qs.length}`}
          />
        ) : (
          <Chip label="Flags" value={String(s.correct)} />
        )}
        <Chip
          label="Streak"
          value={
            <span className="inline-flex items-center gap-1">
              <Flame className="h-4 w-4 text-amber-300" />
              {s.streak}
            </span>
          }
        />
        {s.lives !== null ? (
          <Chip
            label="Lives"
            value={
              <span className="inline-flex gap-0.5" aria-label={`${s.lives} lives`}>
                {Array.from({ length: GEO_LEVELS[s.d].lives ?? 0 }, (_, i) => (
                  <Heart
                    key={i}
                    className={cn(
                      'h-4 w-4',
                      i < s.lives! ? 'fill-rose-500 text-rose-500' : 'text-white/30',
                    )}
                  />
                ))}
              </span>
            }
          />
        ) : null}
        {left !== null ? (
          <Chip
            label="Time"
            value={
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Timer className="h-4 w-4" />
                {(left / 1000).toFixed(s.endT !== null ? 0 : 1)}s
              </span>
            }
          />
        ) : null}
      </div>
      {frac !== null ? (
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-white/15"
          role="progressbar"
          aria-valuenow={Math.round(frac * 100)}
        >
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-200',
              frac < 0.25 ? 'bg-rose-400' : frac < 0.5 ? 'bg-amber-300' : 'bg-emerald-300',
            )}
            style={{ width: `${Math.max(0, Math.min(1, frac)) * 100}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

function Chip({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-16 rounded-xl bg-white/12 px-3 py-1 text-center ring-1 ring-white/15 backdrop-blur">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-white/65">
        {label}
      </div>
      <div className="text-body font-bold">{value}</div>
    </div>
  );
}

/** The picture part: clues, flag, outline, landmark or map. */
function Stage({
  q,
  s,
  act,
  reviewing,
}: {
  q: GeoQuestion;
  s: GeoState;
  act: (a: Record<string, unknown>) => void;
  reviewing: boolean;
}) {
  const show = q.show;
  const look = useGameLook();
  // Questions in words: the world turns, and flies to the country once you have answered.
  const spin =
    look.view === '3d' && GEO_BY_CODE[q.subject] && !s.game.startsWith('brain-flag') ? (
      <Globe
        id={String(s.i)}
        right={reviewing ? [q.subject] : undefined}
        flat={null}
        className="mx-auto max-w-xl"
      />
    ) : null;
  const answers = Array.isArray(q.answer)
    ? (q.answer as string[])
    : typeof q.answer === 'string'
      ? [q.answer]
      : [];
  if (q.input === 'map' || q.input === 'multi' || show.map) {
    const wrongPick = reviewing && q.input === 'map' && !s.last!.ok ? codeOf(s.last!.given) : null;
    const onPick = reviewing
      ? undefined
      : q.input === 'map'
        ? (code: string) => act({ map: code })
        : q.input === 'multi'
          ? (code: string) => code !== q.subject && act({ toggle: code })
          : undefined;
    const reveal =
      reviewing && (q.input === 'map' || q.input === 'multi')
        ? { right: answers, wrong: wrongPick }
        : undefined;
    const selected = q.input === 'multi' && !reviewing ? s.picks : [];
    return (
      <Globe
        id={String(s.i)}
        highlight={show.map?.highlight}
        pin={show.map?.pin}
        focus={show.map?.focus ?? null}
        noBorders={show.twist?.noBorders}
        selected={selected}
        right={reveal?.right}
        wrong={reveal?.wrong}
        onPick={onPick}
        flat={
          <WorldMap
            key={`${s.i}-${reviewing}`}
            highlight={show.map?.highlight}
            pin={show.map?.pin}
            focus={show.map?.focus ?? null}
            noBorders={show.twist?.noBorders}
            selected={selected}
            reveal={reveal}
            onPick={onPick}
          />
        }
      />
    );
  }
  if (show.clues) {
    const shown = reviewing ? show.clues : show.clues.slice(0, s.clues);
    return (
      <>
        {spin}
        <div className="mx-auto grid w-full max-w-3xl gap-2 sm:grid-cols-2" data-testid="geo-clues">
          {shown.map((c, i) => (
            <div
              key={i}
              className="geo-pop flex items-center gap-3 rounded-2xl bg-white/12 p-3 text-white ring-1 ring-white/15"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/20 text-label font-bold">
                {i + 1}
              </span>
              {c === '#outline' ? (
                <Outline code={q.subject} className="h-24 w-24" />
              ) : c === '#flag' ? (
                <Flag code={q.subject} className="w-24" />
              ) : (
                <span className="text-body">{c}</span>
              )}
            </div>
          ))}
          {!reviewing && s.clues < show.clues.length ? (
            <button
              type="button"
              onClick={() => act({ clue: true })}
              className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-white/30 p-3 text-body font-semibold text-white/85 transition hover:border-white/60 hover:bg-white/5"
              data-testid="geo-more-clue"
            >
              <Lightbulb className="h-5 w-5 text-amber-300" /> Another clue{' '}
              <span className="text-label text-white/60">(−12 points)</span>
            </button>
          ) : null}
        </div>
      </>
    );
  }
  if (show.flag)
    return (
      <FlagStage
        code={show.flag}
        twist={show.twist}
        flat={<Flag code={show.flag} twist={show.twist} className="geo-pop mx-auto w-64 sm:w-80" />}
      />
    );
  if (show.outline)
    return (
      <OutlineStage
        code={show.outline}
        rotate={show.twist?.rotate}
        flat={
          <Outline
            code={show.outline}
            twist={show.twist}
            className="geo-pop mx-auto h-56 w-56 sm:h-64 sm:w-64"
          />
        }
      />
    );
  if (show.landmark)
    return (
      <LandmarkStage
        id={show.landmark}
        flat={<LandmarkArt id={show.landmark} className="geo-pop mx-auto max-w-md" />}
      />
    );
  return q.input === 'choice' || q.input === 'text' ? spin : null;
}

const STAGE = 'mx-auto max-w-2xl';

/** The globe you turn and tap, or the flat map. */
function Globe({
  flat,
  onPick,
  id,
  highlight,
  pin,
  focus,
  noBorders,
  selected,
  right,
  wrong,
  className,
}: {
  flat: React.ReactNode;
  onPick?: (code: string) => void;
  id: string;
  highlight?: string;
  pin?: [number, number];
  focus?: string | null;
  noBorders?: boolean;
  selected?: readonly string[];
  right?: readonly string[];
  wrong?: string | null;
  className?: string;
}) {
  const { data: map, error } = useGeoWorld();
  const pickable = !!onPick;
  const show = React.useMemo<Exhibit | null | undefined>(
    () =>
      map
        ? {
            kind: 'globe',
            id,
            map,
            highlight,
            pin,
            focus,
            noBorders,
            pickable,
            selected,
            right,
            wrong,
          }
        : error
          ? null
          : undefined,
    [map, error, id, highlight, pin, focus, noBorders, pickable, selected, right, wrong],
  );
  return (
    <ExhibitBox
      show={show}
      flat={flat}
      label="Globe"
      ratio={0.66}
      maxHeight={460}
      onPick={onPick}
      className={className ?? 'mx-auto max-w-3xl'}
      tools={(view) => (
        <ZoomButtons zoom={(k) => view()?.zoom(k)} home={() => view()?.home()} what="globe" />
      )}
    />
  );
}
function FlagStage({
  code,
  twist,
  flat,
}: {
  code: string;
  twist?: GeoTwist;
  flat: React.ReactNode;
}) {
  const svgs = useFlagSvgs(React.useMemo(() => [code], [code]));
  const { crop, gray } = twist ?? {};
  const show = React.useMemo<Exhibit | null | undefined>(
    () => svgs && { kind: 'flag', svg: svgs[0]!, crop, gray },
    [svgs, crop, gray],
  );
  return <ExhibitBox show={show} flat={flat} label="Flag" maxHeight={340} className={STAGE} />;
}
function OutlineStage({
  code,
  rotate,
  flat,
}: {
  code: string;
  rotate?: number;
  flat: React.ReactNode;
}) {
  const { data, error } = useGeoOutlines();
  const d = data?.[code];
  const show = React.useMemo<Exhibit | null | undefined>(
    () => (d ? { kind: 'outline', d, rotate } : data || error ? null : undefined),
    [d, data, error, rotate],
  );
  return (
    <ExhibitBox show={show} flat={flat} label="Country outline" maxHeight={340} className={STAGE} />
  );
}
function LandmarkStage({ id, flat }: { id: string; flat: React.ReactNode }) {
  const show = React.useMemo<Exhibit | null>(
    () => (GEO_LANDMARK_ART[id] ? { kind: 'picture', svg: GEO_LANDMARK_ART[id] } : null),
    [id],
  );
  return <ExhibitBox show={show} flat={flat} label="Landmark" maxHeight={360} className={STAGE} />;
}
/** Flags to tap, standing in a row. Buttons for them stay on the page for keys and readers. */
function FlagRow({
  items,
  onPick,
  buttons,
}: {
  items: { code: string; open: boolean; state?: 'on' | 'good' | 'bad' | 'gone' }[];
  onPick: (code: string) => void;
  /** The flat flags. */
  buttons: React.ReactNode;
}) {
  const look = useGameLook();
  const [spot, setSpot] = React.useState<number | null>(null);
  const key = JSON.stringify(items);
  const codes = React.useMemo(() => (JSON.parse(key) as typeof items).map((i) => i.code), [key]);
  const svgs = useFlagSvgs(codes);
  const show = React.useMemo<Exhibit | null | undefined>(
    () =>
      svgs && {
        kind: 'flags',
        items: (JSON.parse(key) as typeof items).map((x, i) => ({
          id: x.code,
          svg: svgs[i]!,
          open: x.open,
          state: x.state ?? (i === spot ? 'on' : undefined),
        })),
      },
    [svgs, key, spot],
  );
  const box = React.useRef<HTMLDivElement>(null);
  return (
    <div className="w-full">
      <ExhibitBox
        show={show}
        flat={buttons}
        label="Flags to choose from"
        ratio={0.6}
        maxHeight={380}
        onPick={onPick}
        className="mx-auto max-w-3xl"
      />
      {look.view === '3d' && show !== null ? (
        <div
          ref={box}
          className="sr-only"
          onFocus={(e) => {
            if (!e.target.matches(':focus-visible')) return;
            const all = [...box.current!.querySelectorAll('button')];
            setSpot(all.indexOf(e.target as unknown as HTMLButtonElement));
          }}
          onBlur={() => setSpot(null)}
        >
          {buttons}
        </div>
      ) : null}
    </div>
  );
}

const codeOf = (name: string) =>
  Object.values(GEO_BY_CODE).find((c) => c.name === name)?.code ?? null;

function Answer({
  q,
  s,
  act,
  disabled,
}: {
  q: GeoQuestion;
  s: GeoState;
  act: (a: Record<string, unknown>) => void;
  disabled?: boolean;
}) {
  const [text, setText] = React.useState('');
  React.useEffect(() => setText(''), [s.i]);
  if (q.input === 'choice') {
    const flags = q.options!.some((o) => o.flag);
    const list = (
      <div
        className={cn(
          'mx-auto grid w-full max-w-3xl gap-2',
          flags
            ? q.options!.length <= 4
              ? 'grid-cols-2 max-w-xl'
              : 'grid-cols-2 sm:grid-cols-3'
            : 'sm:grid-cols-2',
        )}
        data-testid="geo-choices"
      >
        {q.options!.map((o, i) => (
          <button
            key={`${s.i}-${i}`}
            type="button"
            disabled={disabled}
            onClick={() => act({ pick: i })}
            className="geo-choice geo-pop group flex items-center gap-3 rounded-2xl bg-white p-3 text-left text-body font-semibold text-slate-900 shadow-md ring-2 ring-transparent transition hover:-translate-y-0.5 hover:ring-white/70 focus-visible:ring-amber-300 disabled:opacity-60"
            style={{ animationDelay: `${i * 35}ms` }}
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900/10 text-meta font-bold text-slate-600">
              {i + 1}
            </span>
            {o.flag ? (
              <Flag code={o.flag} className="w-full" alt={`Choice ${i + 1}`} />
            ) : (
              <span>{o.label}</span>
            )}
          </button>
        ))}
      </div>
    );
    if (!flags) return list;
    return (
      <FlagRow
        items={q.options!.map((o) => ({ code: o.flag!, open: !disabled }))}
        onPick={(c) => act({ pick: q.options!.findIndex((o) => o.flag === c) })}
        buttons={list}
      />
    );
  }
  if (q.input === 'text') {
    return (
      <form
        className="mx-auto flex w-full max-w-lg gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) act({ text: text.trim() });
        }}
      >
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={60}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          placeholder={q.textKind === 'capital' ? 'Type the capital city' : 'Type the country'}
          className="h-12 flex-1 rounded-xl border-0 bg-white px-4 text-body text-slate-900 shadow-md outline-none ring-2 ring-transparent focus:ring-amber-300"
          data-testid="geo-text"
          aria-label={q.textKind === 'capital' ? 'Capital city' : 'Country'}
        />
        <Button type="submit" size="lg" disabled={disabled || !text.trim()}>
          Answer
        </Button>
      </form>
    );
  }
  if (q.input === 'multi') {
    return (
      <div className="flex flex-col items-center gap-2">
        <div className="flex min-h-8 flex-wrap justify-center gap-1.5">
          {s.picks.length ? (
            s.picks.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => act({ toggle: c })}
                className="inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1 text-label font-semibold text-slate-900"
              >
                {GEO_BY_CODE[c]?.name} <X className="h-3.5 w-3.5" />
              </button>
            ))
          ) : (
            <span className="text-label text-white/70">Tap the countries on the map.</span>
          )}
        </div>
        <Button
          size="lg"
          onClick={() => act({ done: true })}
          disabled={disabled || !s.picks.length}
          data-testid="geo-done"
        >
          Done
        </Button>
      </div>
    );
  }
  if (q.input === 'pairs') return <Pairs q={q} s={s} act={act} />;
  return (
    <p className="text-center text-label text-white/80">
      Tap the country on the map. Drag to move, scroll or pinch to zoom.
    </p>
  );
}

/** Flag Pairs: tap a flag, then its country. */
function Pairs({
  q,
  s,
  act,
}: {
  q: GeoQuestion;
  s: GeoState;
  act: (a: Record<string, unknown>) => void;
}) {
  const codes = q.answer as string[];
  const [flag, setFlag] = React.useState<string | null>(null);
  const [miss, setMiss] = React.useState<string | null>(null);
  React.useEffect(() => setFlag(null), [s.i]);
  // Names in a fixed order that isn't the flags' order.
  const names = React.useMemo(
    () => [...codes].sort((a, b) => GEO_BY_CODE[a]!.name.localeCompare(GEO_BY_CODE[b]!.name)),
    [codes],
  );
  const pick = (name: string) => {
    if (!flag) return;
    if (flag !== name) {
      setMiss(name);
      setTimeout(() => setMiss(null), 450);
    }
    act({ pair: [flag, name] });
    setFlag(null);
  };
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-4 sm:grid-cols-2" data-testid="geo-pairs">
      <FlagRow
        items={codes.map((c) => {
          const done = s.matched.includes(c);
          return { code: c, open: !done, state: done ? 'gone' : flag === c ? 'on' : undefined };
        })}
        onPick={setFlag}
        buttons={
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {codes.map((c) => {
              const done = s.matched.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  disabled={done}
                  onClick={() => setFlag(c)}
                  className={cn(
                    'rounded-xl bg-white/90 p-1.5 shadow transition',
                    flag === c && 'ring-4 ring-amber-300',
                    done && 'opacity-30',
                  )}
                  aria-label="Flag"
                >
                  <Flag code={c} />
                </button>
              );
            })}
          </div>
        }
      />
      <div className="grid grid-cols-2 gap-2 content-start">
        {names.map((c) => {
          const done = s.matched.includes(c);
          return (
            <button
              key={c}
              type="button"
              disabled={done || !flag}
              onClick={() => pick(c)}
              className={cn(
                'rounded-xl bg-white px-3 py-3 text-body font-semibold text-slate-900 shadow transition enabled:hover:-translate-y-0.5',
                done && 'bg-emerald-200 opacity-60',
                miss === c && 'geo-shake bg-rose-200',
                !flag && !done && 'opacity-80',
              )}
            >
              {done ? <Check className="mr-1 inline h-4 w-4 text-emerald-700" /> : null}
              {GEO_BY_CODE[c]!.name}
            </button>
          );
        })}
      </div>
      <p className="text-center text-label text-white/75 sm:col-span-2">
        {flag ? 'Now tap its country.' : 'Tap a flag first.'}
      </p>
    </div>
  );
}

function Review({ s, q, onNext }: { s: GeoState; q: GeoQuestion; onNext: () => void }) {
  const l = s.last!;
  return (
    <div
      className={cn(
        'geo-pop mx-auto flex w-full max-w-2xl flex-col gap-3 rounded-2xl p-4 shadow-lg ring-1',
        l.ok ? 'bg-emerald-50 ring-emerald-300' : 'bg-rose-50 ring-rose-300',
      )}
      data-testid="geo-review"
      aria-live="polite"
    >
      <div className="flex items-center gap-2 text-title font-bold text-slate-900">
        {l.ok ? (
          <Check className="h-6 w-6 text-emerald-600" />
        ) : (
          <X className="h-6 w-6 text-rose-600" />
        )}
        {l.ok ? 'Right!' : l.given === 'Timed out' ? 'Out of time' : 'Not quite'}
        <span
          className={cn(
            'ml-auto text-body font-bold',
            l.points >= 0 ? 'text-emerald-700' : 'text-rose-700',
          )}
        >
          {l.points > 0 ? `+${l.points}` : l.points}
        </span>
      </div>
      {!l.ok ? (
        <div className="text-body text-slate-700">
          {l.given !== 'Timed out' ? (
            <>
              You said <b>{l.given}</b>.{' '}
            </>
          ) : null}
          The answer is <b>{q.answerText}</b>.
        </div>
      ) : null}
      <div className="text-body text-slate-700">{q.explain}</div>
      <Button onClick={onNext} className="self-end" data-testid="geo-next" autoFocus>
        Next <ArrowRight className="ml-1 h-4 w-4" />
      </Button>
    </div>
  );
}

/** After the game: every question with what you answered and the explanation. */
export function GeoSummary({ s, arena }: { s: GeoState; arena: string }) {
  return (
    <div className={cn('geo-board w-full', `geo-${arena}`)} data-testid="geo-summary">
      <div className="geo-backdrop" aria-hidden />
      <div className="relative flex flex-col gap-3 p-4">
        <h3 className="text-center text-title font-bold text-white">Your answers</h3>
        <ol className="mx-auto flex w-full max-w-3xl flex-col gap-2">
          {s.hist.map((h, i) => {
            const q = s.qs[i];
            if (!q) return null;
            return (
              <li
                key={i}
                className="flex items-start gap-3 rounded-xl bg-white/95 p-3 text-slate-800 shadow-sm"
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                    h.ok ? 'bg-emerald-500' : 'bg-rose-500',
                  )}
                >
                  {h.ok ? (
                    <Check className="h-4 w-4 text-white" />
                  ) : (
                    <X className="h-4 w-4 text-white" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-label font-semibold">
                    {q.show.flag ? <span className="mr-1">{geoFlagEmoji(q.show.flag)}</span> : null}
                    {q.ask}
                  </div>
                  <div className="text-label text-slate-600">
                    {h.ok ? (
                      q.answerText
                    ) : (
                      <>
                        You: {h.given} · Answer: <b>{q.answerText}</b>
                      </>
                    )}
                  </div>
                  <div className="text-meta text-slate-500">{q.explain}</div>
                </div>
                <span className="text-label font-bold tabular-nums">
                  {h.points > 0 ? `+${h.points}` : h.points}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
