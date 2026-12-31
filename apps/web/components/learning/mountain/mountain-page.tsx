'use client';
import * as React from 'react';
import {
  ArrowLeft, ChevronDown, ChevronUp, Footprints, Info, Layers, List, Minus, MountainSnow, PanelRight, Pause, Play,
  Plus, RotateCcw, SlidersHorizontal, Sun, X, type LucideIcon,
} from 'lucide-react'; // prettier-ignore
import {
  MOUNTAIN_CHECKED, MOUNTAIN_MAKINGS, MOUNTAIN_PLACES, MOUNTAIN_SOURCES, MOUNTAIN_STOPS, MOUNTAIN_TOP, learnFile,
  mountainAir, mountainColder, mountainMaking, mountainPlace, mountainStop, type LearnItem, type MountainFact,
} from '@sampledge/contracts'; // prettier-ignore
import { webglSupport } from '@sampledge/game-boards/three';
import { cn } from '@sampledge/ui';
import { HideTool, HudCard, Immersive, ShowTools, Tool, ViewTools, useInset, useTour } from '../immersive'; // prettier-ignore
import { useKit } from '../kit';
import { useMine } from '../me';
import { Choices, Head, Para, dateText } from '../solar/parts';
import type { MountainEngine } from './engine';
import { Sign } from './sign';

/**
 * Mountain Explorer (docs/mountain-explorer.md): real mountains at one scale and close up, a climb to
 * the highest point, and how mountains are made. It stands on the same full-screen frame as Solar
 * Explorer.
 */
type Mode = 'peaks' | 'climb' | 'make';
interface Spot {
  mode: Mode;
  /** The place that is open close up, the stop of the climb or the way of making. */
  open: string | null;
}
type Words = 'open' | 'all' | 'about';
const WORDS: Record<Words, readonly [string, LucideIcon]> = {
  open: ['This one', MountainSnow],
  all: ['All stops', List],
  about: ['What is real', Info],
};
const MODES = [
  ['peaks', 'Mountains', MountainSnow],
  ['climb', 'Climb', Footprints],
  ['make', 'How they form', Layers],
] as const;
const LOOK = 'sc.learn.mountains.look';
interface Look {
  names: boolean;
  spin: boolean;
  clouds: boolean;
  rise: '1' | '2';
  quality: 'auto' | 'low' | 'high';
}
const FIRST: Look = { names: true, spin: true, clouds: true, rise: '1', quality: 'auto' };
const m = (n: number) => `${Math.round(n).toLocaleString('en')} m`;
const factOf = (f: MountainFact) => ({ text: f.text, source: MOUNTAIN_SOURCES[f.src].name });
/** `peak:k2`, `stop:goose`, `make:fold` or `climb`: what a saved or shared id opens. */
const spotOf = (id?: string): Spot => {
  const [what, x = ''] = (id ?? '').split(':');
  if (what === 'peak' && mountainPlace(x)) return { mode: 'peaks', open: x };
  if (what === 'stop' && mountainStop(x)) return { mode: 'climb', open: x };
  if (what === 'make') return { mode: 'make', open: mountainMaking(x)?.id ?? 'fold' };
  return { mode: what === 'climb' ? 'climb' : 'peaks', open: null };
};
const clock = (h: number) =>
  `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
export interface MountainPageProps {
  onBack: () => void;
  /** 3D may be used (the console's and the organisation's switch). */
  deep: boolean;
  start?: string;
}

export default function MountainPage({ onBack, deep, start }: MountainPageProps) {
  const { motion } = useKit();
  const { visit } = useMine();
  const [spot, setSpot] = React.useState<Spot>(() => spotOf(start));
  const [look, setLook] = React.useState<Look>(FIRST);
  const [hour, setHour] = React.useState(8.5);
  const [height, setHeight] = React.useState(() => (spot.mode === 'climb' && spot.open ? mountainStop(spot.open)!.height : 0)); // prettier-ignore
  const [part, setPart] = React.useState(0);
  const [plays, setPlays] = React.useState(motion !== 'off');
  const [piece, setPiece] = React.useState<{ km: number; low: number; top: number } | null>(null);
  const [works, setWorks] = React.useState<'wait' | 'yes' | 'no'>('wait');
  const [loading, setLoading] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [again, setAgain] = React.useState(0);
  const [side, setSide] = React.useState(false);
  const [words, setWords] = React.useState<Words>('all');
  const [tall, setTall] = React.useState(false);
  const [pop, setPop] = React.useState(false);
  const [clear, setClear] = React.useState(false);
  const [shut, setShut] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const free = React.useRef<HTMLDivElement>(null);
  const host = React.useRef<HTMLDivElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const engine = React.useRef<MountainEngine | null>(null);
  const inset = useInset(root, free, clear);
  const { mode, open } = spot;
  const flat = works === 'no';
  const place = mode === 'peaks' && open ? mountainPlace(open) : undefined;
  const stop = mode === 'climb' && open ? mountainStop(open) : undefined;
  const making = mode === 'make' && open ? mountainMaking(open) : undefined;

  React.useEffect(() => {
    try {
      setLook((l) => ({ ...l, ...(JSON.parse(localStorage.getItem(LOOK) ?? '{}') as Partial<Look>) }));
    } catch {
      // Private windows may refuse storage.
    }
  }, []);
  const change = (l: Partial<Look>) => {
    const next = { ...look, ...l };
    setLook(next);
    try {
      localStorage.setItem(LOOK, JSON.stringify(next));
    } catch {
      // Then it starts fresh next time.
    }
  };

  const go = (next: Spot) => {
    setSpot(next);
    setShut(false);
    setPop(false);
    setFailed(false);
    if (next.mode === 'climb') {
      const to = next.open ? mountainStop(next.open)!.height : 0;
      setHeight(to);
      engine.current?.climb(to, spot.mode === 'climb');
    }
    if (next.mode === 'make' && next.open !== open) {
      setPart(motion === 'off' ? 1 : 0);
      setPlays(motion !== 'off');
    }
    if (next.open) setWords('open');
    else if (words === 'open') setWords('all');
  };
  const stops: readonly { id: string; name: string; colour: string }[] = mode === 'climb' ? MOUNTAIN_STOPS : mode === 'make' ? MOUNTAIN_MAKINGS : MOUNTAIN_PLACES;
  const tour = useTour(stops.length, (i) => {
    setSide(false);
    setClear(false);
    go({ mode, open: stops[i]!.id });
  }, 14);
  const pick = (id: string | null, to: Mode = mode) => {
    tour.stop();
    go({ mode: to, open: to === 'make' ? (id ?? 'fold') : id });
  };
  const act = React.useRef({ pick, spot });
  act.current = { pick, spot };
  /** The nearest stop is what the card speaks about on the way. */
  const near = (h: number) =>
    h < 300 ? null : MOUNTAIN_STOPS.reduce((a, b) => (Math.abs(b.height - h) < Math.abs(a.height - h) ? b : a)).id;

  // ─── the engine ───────────────────────────────────────────────────────────
  const first = React.useRef({ height });
  first.current = { height };
  const { quality, names, spin, clouds, rise } = look;
  React.useEffect(() => {
    const el = host.current;
    if (!el || !deep || webglSupport() !== 'ok') return setWorks('no');
    let live = true;
    setWorks('wait');
    import('./engine').then(
      ({ createMountains }) => {
        if (!live) return;
        try {
          engine.current = createMountains({
            host: el, quality, still: motion === 'off',
            onPick: (id) => act.current.pick(id),
            onHeight: (h) => {
              setHeight(h);
              const n = near(h);
              setSpot((s) => (s.mode === 'climb' && s.open !== n ? { mode: 'climb', open: n } : s));
            },
            onRelief: setPiece,
            onLoading: (b) => live && setLoading(b),
            onFail: () => live && setFailed(true),
            onLost: () => live && setWorks('no'),
          }); // prettier-ignore
          setWorks('yes');
        } catch {
          setWorks('no');
        }
      },
      () => live && setWorks('no'),
    );
    return () => {
      live = false;
      engine.current?.dispose();
      engine.current = null;
    };
  }, [deep, motion, quality, again]);
  React.useEffect(() => {
    if (works === 'yes') engine.current?.inset(inset);
  }, [inset, works]);
  const shown = mode === 'peaks' ? (place?.id ?? 'line') : mode;
  React.useEffect(() => {
    const e = engine.current;
    if (!e || works !== 'yes') return;
    if (shown === 'climb') {
      e.view('climb');
      const s = act.current.spot;
      e.climb(s.open ? mountainStop(s.open)!.height : first.current.height, false);
    } else if (shown === 'line' || shown === 'make') e.view(shown);
    else {
      setPiece(null);
      e.view('peak', shown);
    }
  }, [shown, works]);
  React.useEffect(() => void engine.current?.hour(hour), [hour, works]);
  const makingId = making?.id;
  React.useEffect(() => {
    if (makingId) engine.current?.make(makingId, part);
  }, [makingId, part, works]);
  // The making plays by itself, twelve seconds from beginning to end.
  React.useEffect(() => {
    if (!makingId || !plays || works === 'wait') return;
    const t = setInterval(() => setPart((p) => Math.min(1, p + 1 / 240)), 50);
    return () => clearInterval(t);
  }, [makingId, plays, works]);
  React.useEffect(() => {
    if (part === 1) setPlays(false);
  }, [part]);
  React.useEffect(() => {
    engine.current?.look({ names, spin, clouds, rise: Number(rise) });
  }, [names, spin, clouds, rise, works]);
  React.useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [words, open]);
  const thing = place ?? stop ?? making;
  const item: LearnItem | undefined = thing && { kind: 'mountain', id: `${place ? 'peak' : stop ? 'stop' : 'make'}:${thing.id}`, name: thing.name, shelf: 'mountain' }; // prettier-ignore
  React.useEffect(() => {
    if (!item) return;
    // Walking past is not a visit.
    const t = setTimeout(() => visit(item), 1200);
    return () => clearTimeout(t);
    // Once per thing that is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  const walk = (h: number) => {
    tour.stop();
    setShut(false);
    setHeight(h);
    engine.current?.climb(h, true);
    if (flat) setSpot({ mode: 'climb', open: near(h) });
  };
  const keys = (e: React.KeyboardEvent) => {
    const x = engine.current;
    if (!x || e.target !== e.currentTarget) return;
    const by: Record<string, () => void> = {
      ArrowLeft: () => x.turn(-0.12, 0),
      ArrowRight: () => x.turn(0.12, 0),
      ArrowUp: () => x.turn(0, 0.12),
      ArrowDown: () => x.turn(0, -0.12),
      '+': () => x.zoom(1.25),
      '=': () => x.zoom(1.25),
      '-': () => x.zoom(0.8),
      '0': () => x.reset(),
      h: () => setClear((c) => !c),
    };
    const f = by[e.key];
    if (!f) return;
    e.preventDefault();
    f();
  };

  const climbing = mode === 'climb';
  const title = place?.name ?? (climbing ? 'The climb' : making ? 'How mountains form' : 'Mountain Explorer');
  const under = place
    ? piece ? (rise === '1' ? 'Real relief at its true scale' : `Real relief, heights drawn ${rise} times`) : 'Opening the relief…'
    : climbing ? 'Real heights, drawn mountain' : making ? 'A drawing, not to scale' : 'Real peaks, all at one scale'; // prettier-ignore
  const showCard = !side && !shut && !pop && !!thing;
  const chip = 'min-h-9 rounded-full border px-3 text-label';
  const at = part < 0.3 ? 0 : part < 0.75 ? 1 : 2;
  const openWords = (w: Words) => {
    setWords(w);
    setSide(true);
  };

  return (
    <Immersive ref={root} className="sol" data-testid="learn-mountains" onEscape={() => (pop ? setPop(false) : clear ? setClear(false) : setSide(false))}>
      <div className="absolute inset-0">
        {flat ? <FlatPeaks spot={spot} onPick={pick} /> : null}
        <div
          ref={host}
          hidden={flat}
          tabIndex={0}
          role="application"
          aria-label={`3D picture: ${thing?.name ?? title}. ${climbing ? 'Up and down arrows climb' : 'Arrow keys turn'}, plus and minus ${climbing ? 'climb' : 'zoom'}, 0 goes back to the start, H hides the controls.`}
          onKeyDown={keys}
          data-testid="mountain-picture"
          className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#42b9ff]"
        />
        {(works === 'wait' || loading) && !flat ? (
          <div role="progressbar" aria-label="Loading the picture" className="pointer-events-none absolute inset-x-0 top-0 h-1 overflow-hidden bg-white/10">
            <span className="block h-full w-1/2 animate-pulse bg-gradient-to-r from-[#1f8fd6] to-[#ffd166]" />
          </div>
        ) : null}
      </div>
      {clear ? <ShowTools onShow={() => setClear(false)} /> : (
        <div className="xp-hud" data-panel={side ? '' : undefined}>
          <header className="xp-top">
            <Tool label={place ? 'Back to all mountains' : 'Back to the Discovery Hub'} onClick={() => (place ? pick(null) : onBack())} data-testid="mountain-back"><ArrowLeft aria-hidden /></Tool>
            <div className="xp-glass flex h-11 min-w-0 flex-col justify-center rounded-2xl px-3.5">
              <h1 className="truncate text-label font-semibold leading-tight text-text">{title}</h1>
              <p className="truncate text-meta font-normal leading-tight text-[#ffe0a3]" data-testid="mountain-scale">{under}</p>
            </div>
            <span className="!pointer-events-none flex-1" />
            <span role="radiogroup" aria-label="What to explore" className="xp-glass flex h-11 shrink-0 items-center rounded-2xl p-1">
              {MODES.map(([id, label, Icon]) => (
                <button key={id} type="button" role="radio" aria-checked={mode === id} aria-label={label} onClick={() => mode !== id && pick(null, id)} data-testid={`mountain-${id}`} className={cn('flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-label', mode === id ? 'bg-[#8a4b12] text-white' : 'text-text-muted hover:text-text')}>
                  <Icon aria-hidden className="size-4" /> <span className="xp-large">{label}</span>
                </button>
              ))}
            </span>
            <Tool className="xp-large" label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} data-testid="mountain-info"><PanelRight aria-hidden /></Tool>
            <ViewTools onClear={() => setClear(true)} />
          </header>

          <div ref={free} className="xp-free !pointer-events-none relative">
            {failed ? (
              <div role="alert" className="xp-glass !pointer-events-auto flex w-fit max-w-xs flex-wrap items-center gap-2 rounded-2xl px-4 py-3 text-label text-white">
                This picture could not be loaded.
                <button type="button" onClick={() => { setFailed(false); setAgain((n) => n + 1); }} className="min-h-9 rounded-xl bg-white/15 px-3 hover:bg-white/25">Try again</button>
              </div>
            ) : climbing && !thing ? (
              <div className="xp-glass w-fit max-w-xs rounded-2xl px-4 py-3">
                <p className="text-h3 text-white">You are at sea level</p>
                <p className="text-label font-normal text-slate-200">{flat ? 'Move the slider' : 'Drag down, scroll or move the slider'} to climb.</p>
              </div>
            ) : null}
          </div>

          {showCard && thing ? (
            <HudCard
              id={thing.id} data-testid="mountain-card" title={thing.name} text={making ? making.steps[at] : thing.text} colour={thing.colour}
              art={stop ? <Sign id={stop.id} colour={stop.colour} size={40} /> : undefined}
              stats={place ? [['Kind', place.kind], place.figure, ['Where', place.where]] : stop ? [['Height', m(stop.height)], ['Where', stop.where]] : [['Like', making!.like]]}
              facts={thing.facts.map(factOf)}
              onMore={() => { tour.stop(); openWords('open'); }}
              onClose={() => (place ? pick(null) : setShut(true))}
              extra={making?.place ? <button type="button" onClick={() => pick(making.place!, 'peaks')} data-testid="mountain-real" className="flex h-10 items-center rounded-xl bg-white/10 px-3 text-label text-white hover:bg-white/25">See the real one</button> : undefined}
              save={item} tour={tour} length={stops.length}
            />
          ) : null}

          {flat ? null : (
            <div className="xp-tools" role="group" aria-label="View">
              <Tool label={climbing ? 'Climb up' : 'Zoom in'} onClick={() => engine.current?.zoom(1.3)}>{climbing ? <ChevronUp aria-hidden /> : <Plus aria-hidden />}</Tool>
              <Tool label={climbing ? 'Climb down' : 'Zoom out'} onClick={() => engine.current?.zoom(0.77)}>{climbing ? <ChevronDown aria-hidden /> : <Minus aria-hidden />}</Tool>
              <Tool label={climbing ? 'Back to the sea' : 'Reset the view'} onClick={() => engine.current?.reset()}><RotateCcw aria-hidden /></Tool>
              <Tool label="View options" aria-expanded={pop} onClick={() => setPop((p) => !p)} data-testid="mountain-options"><SlidersHorizontal aria-hidden /></Tool>
              <Tool className="xp-small" label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} data-testid="mountain-info"><PanelRight aria-hidden /></Tool>
              <HideTool className="xp-small" onHide={() => setClear(true)} />
              {pop ? (
                <div className="xp-pop xp-glass xp-rise space-y-3.5" role="group" aria-label="View options">
                  <div className="flex flex-wrap gap-1.5">
                    {([['names', 'Names'], ['clouds', 'Clouds'], ['spin', 'Move by itself']] as const).map(([k, label]) => (
                      <button key={k} type="button" role="checkbox" aria-checked={look[k]} onClick={() => change({ [k]: !look[k] })} className={cn(chip, look[k] ? 'border-transparent bg-[#8a4b12] text-white' : 'border-border bg-surface text-text-muted')}>{label}</button>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-label text-text-muted">Heights close up</p>
                    <Choices label="Heights close up" value={look.rise} onChange={(r) => change({ rise: r })} options={[['1', 'True'], ['2', 'Twice as high']]} />
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-label text-text-muted">Picture quality</p>
                    <Choices label="Picture quality" value={look.quality} onChange={(q) => change({ quality: q })} options={[['auto', 'Automatic'], ['low', 'Simple'], ['high', 'Best']]} />
                  </div>
                </div>
              ) : null}
            </div>
          )}

          <div className="xp-dock">
            {flat ? (
              <p role="status" className="xp-glass rounded-2xl px-3 py-2 text-center text-meta font-normal text-text-muted">
                {deep ? 'This device can’t show 3D right now, so you see a flat picture. Everything else works. ' : 'The 3D picture is switched off here, so you see a flat picture. '}
                {deep ? <button type="button" className="underline" onClick={() => setAgain((n) => n + 1)}>Try 3D again</button> : null}
              </p>
            ) : null}
            <nav key={mode} aria-label={climbing ? 'Stops of the climb' : mode === 'make' ? 'Ways mountains form' : 'Mountains'} className="xp-row xp-glass" data-testid="mountain-dock">
              <button type="button" onClick={() => (tour.on ? tour.stop() : tour.start())} aria-pressed={tour.on} data-testid="mountain-tour" className="xp-chip bg-gradient-to-br from-[#7a3b0b] to-[#b9791f]" style={{ '--xp-c': '#ffd166' } as React.CSSProperties}>
                <span className="flex h-7 items-center">{tour.on ? <X aria-hidden className="size-6" /> : <Footprints aria-hidden className="size-6" />}</span>
                <span className="text-meta">{tour.on ? 'End tour' : 'Tour'}</span>
              </button>
              {stops.map((s) => (
                <button key={s.id} type="button" aria-pressed={open === s.id} onClick={(e) => { pick(s.id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: motion === 'off' ? 'auto' : 'smooth' }); }} className="xp-chip !w-auto !min-w-20 shrink-0 !px-2.5" style={{ '--xp-c': s.colour } as React.CSSProperties}>
                  <span className="flex h-7 items-center">{climbing ? <Sign id={s.id} colour={s.colour} size={26} /> : mode === 'make' ? <Layers aria-hidden className="size-6" style={{ color: s.colour }} /> : <Peak id={s.id} />}</span>
                  <span className="max-w-36 truncate text-center text-meta">{s.name}</span>
                </button>
              ))}
            </nav>
            {climbing ? (
              <div className="xp-glass flex w-full max-w-xl items-center gap-3 rounded-2xl px-3 py-1.5" role="group" aria-label="How high you are">
                <span className="w-24 shrink-0">
                  <span className="block text-label font-semibold leading-tight tabular-nums text-white" data-testid="mountain-height">{m(height)}</span>
                  <span className="block truncate text-meta font-normal leading-tight text-[#ffe0a3]">{height < 100 ? 'Sea level' : `${Math.round(mountainColder(height))} °C colder`}</span>
                </span>
                <input type="range" aria-label="Height" aria-valuetext={m(height)} min={0} max={MOUNTAIN_TOP} step={1} value={Math.round(height)} onChange={(e) => walk(Number(e.target.value))} className="sol-range min-w-0 flex-1" data-testid="mountain-gauge" />
                <span className="w-24 shrink-0 text-right text-meta font-normal leading-tight text-slate-200" data-testid="mountain-air">{Math.round(mountainAir(height) * 100)}% of the<br />air at the sea</span>
              </div>
            ) : making ? (
              <div className="xp-glass flex w-full max-w-xl items-center gap-3 rounded-2xl px-3 py-1.5" role="group" aria-label="Time">
                <button type="button" aria-label={plays ? 'Pause' : 'Play'} title={plays ? 'Pause' : 'Play'} onClick={() => { if (!plays && part === 1) setPart(0); setPlays((p) => !p); }} data-testid="mountain-play" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/25">{plays ? <Pause aria-hidden className="size-4.5" /> : <Play aria-hidden className="size-4.5" />}</button>
                <input type="range" aria-label="From the beginning to today" aria-valuetext={making.steps[at]} min={0} max={1000} value={Math.round(part * 1000)} onChange={(e) => { setPlays(false); setPart(Number(e.target.value) / 1000); }} className="sol-range min-w-0 flex-1" data-testid="mountain-time" />
                <span className="w-28 shrink-0 text-right text-meta font-normal leading-tight text-slate-200">Millions of years<br />in twelve seconds</span>
              </div>
            ) : place && !flat ? (
              <div className="xp-glass flex w-full max-w-xl items-center gap-3 rounded-2xl px-3 py-1.5" role="group" aria-label="Sunlight">
                <Sun aria-hidden className="size-5 shrink-0 text-[#ffd166]" />
                <input type="range" aria-label="Time of day" aria-valuetext={clock(hour)} min={6} max={18} step={0.25} value={hour} onChange={(e) => setHour(Number(e.target.value))} className="sol-range min-w-0 flex-1" data-testid="mountain-sun" />
                <span className="w-12 shrink-0 text-right text-label tabular-nums text-white" data-testid="mountain-hour">{clock(hour)}</span>
              </div>
            ) : null}
          </div>

          {side ? (
            <aside aria-label="Information" className="xp-panel sol-glass" data-tall={tall || undefined}>
              <div className="flex h-13 shrink-0 items-center gap-1 border-b border-border px-2">
                <div role="tablist" aria-label="Information" className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
                  {(Object.keys(WORDS) as Words[]).filter((w) => w !== 'open' || thing).map((w) => {
                    const [label, Icon] = WORDS[w];
                    return (
                      <button key={w} type="button" role="tab" aria-selected={words === w} onClick={() => setWords(w)} className={cn('flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-label', words === w ? 'bg-[#8a4b12] text-white' : 'text-text-muted hover:text-text')}>
                        <Icon aria-hidden className="size-4" /> {label}
                      </button>
                    );
                  })}
                </div>
                <span className="xp-small"><Mini label={tall ? 'Smaller panel' : 'Larger panel'} onClick={() => setTall((t) => !t)}>{tall ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}</Mini></span>
                <Mini label="Close the panel" onClick={() => setSide(false)} data-testid="mountain-close"><X aria-hidden /></Mini>
              </div>
              <div ref={panel} className="sol-scroll min-h-0 flex-1 space-y-3 p-3 md:p-4" data-testid="mountain-panel">
                {words === 'open' && thing ? (
                  <>
                    <h2 className="text-h2 text-text">{thing.name}</h2>
                    {stop?.science ? <p className="text-label font-normal italic text-text-muted">{stop.science}</p> : null}
                    <Para>{thing.text}</Para>
                    {making ? (
                      <ol className="space-y-2">
                        {making.steps.map((s, i) => (
                          <li key={s}>
                            <button type="button" aria-pressed={at === i} onClick={() => { setPlays(false); setPart([0, 0.5, 1][i]!); }} style={{ '--sol-c': making.colour } as React.CSSProperties} className="sol-card sol-press flex w-full gap-3 p-3 text-left text-body text-text aria-pressed:border-[var(--sol-c)]"><strong>{i + 1}</strong>{s}</button>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <dl className="sol-card divide-y divide-[#2a3566]">
                        {(place
                          ? [['Where', place.where], ['Kind', place.kind], place.figure, ...(piece ? [['Side of this piece', `${Math.round(piece.km)} km`], ['Highest point in this relief', m(piece.top)], ['Lowest point in this relief', m(piece.low)]] : []), ['Satellite picture', dateText(place.day)]]
                          : [['Where', stop!.where], ['Height', m(stop!.height)], ['Air there', `${Math.round(mountainAir(stop!.height) * 100)}% of the air at the sea`], ['Colder than at the sea by', `about ${Math.round(mountainColder(stop!.height))} °C`]]
                        ).map(([k, v]) => (
                          <div key={k} className="grid grid-cols-2 items-baseline gap-3 px-3.5 py-2.5">
                            <dt className="text-label font-normal text-text-muted">{k}</dt>
                            <dd className="text-right text-label font-semibold text-text">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {place ? <p className="text-meta font-normal text-text-subtle">The relief is smoothed, so a sharp top is lower in it than it is. The figure above is the measured one.</p> : null}
                    <Head>Facts</Head>
                    {thing.facts.map((f) => <Fact key={f.text} f={f} />)}
                  </>
                ) : null}
                {words === 'all' ? (
                  <ul className="space-y-2">
                    {(climbing ? [...MOUNTAIN_STOPS].reverse().map((s) => [s.id, s.name, `${m(s.height)} · ${s.where}`, s.colour] as const) : mode === 'make' ? MOUNTAIN_MAKINGS.map((s) => [s.id, s.name, `Like ${s.like}`, s.colour] as const) : MOUNTAIN_PLACES.map((p) => [p.id, p.name, `${p.figure[1]} · ${p.where}`, p.colour] as const)).map(([id, name, text, colour]) => (
                      <li key={id}>
                        <button type="button" onClick={() => pick(id)} aria-pressed={open === id} style={{ '--sol-c': colour } as React.CSSProperties} className="sol-card sol-press flex w-full items-center gap-3 p-3 text-left aria-pressed:border-[var(--sol-c)]">
                          {climbing ? <Sign id={id} colour={colour} size={32} /> : mode === 'peaks' ? <Peak id={id} big /> : <span aria-hidden className="h-9 w-1.5 rounded-full" style={{ background: colour }} />}
                          <span className="min-w-0"><span className="block text-body font-semibold text-text">{name}</span><span className="block text-label font-normal text-text-muted">{text}</span></span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {words === 'about' ? <About /> : null}
              </div>
            </aside>
          ) : null}
        </div>
      )}
    </Immersive>
  );
} // prettier-ignore

/** A place from above, out of the sheet with all of them. */
function Peak({ id, big }: { id: string; big?: boolean }) {
  const i = MOUNTAIN_PLACES.findIndex((p) => p.id === id);
  return (
    <span aria-hidden className={cn('shrink-0 rounded-full border-2 border-white/80', big ? 'size-10' : 'size-7')} style={{ backgroundImage: `url(${learnFile('/learn/mountains/line.webp')})`, backgroundSize: '400% 300%', backgroundPosition: `${((i % 4) / 3) * 100}% ${(Math.floor(i / 4) / 2) * 100}%` }} />
  );
} // prettier-ignore

function Mini({ label, children, ...rest }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className="flex size-9 shrink-0 items-center justify-center rounded-xl text-text hover:bg-white/15 [&_svg]:size-4.5">
      {children}
    </button>
  );
} // prettier-ignore

function Ref({ id }: { id: keyof typeof MOUNTAIN_SOURCES }) {
  const s = MOUNTAIN_SOURCES[id];
  return (
    <p className="text-meta font-normal text-text-subtle">
      Source: <a href={s.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-text">{s.name}</a>
    </p>
  );
} // prettier-ignore
function Fact({ f }: { f: MountainFact }) {
  return (
    <div className="sol-card space-y-1.5 p-3.5">
      <Para>{f.text}</Para>
      <Ref id={f.src} />
    </div>
  );
}

/** The honest page: what is measured, what is worked out and what is drawn. */
function About() {
  const list = 'sol-card list-disc space-y-1.5 py-3 pl-8 pr-4 text-body text-[#dbe2fb]';
  return (
    <div className="space-y-3" data-testid="mountain-about">
      <Head>Real</Head>
      <ul className={list}>
        <li>The shape of all twelve places. Beside each other they stand at one scale, and heights are as true as widths.</li>
        <li>Their colours: satellite pictures by Landsat 8 and 9, each of one clear day. The date is with every place. A few small clouds are in them too.</li>
        <li>The heights of the climb, and every fact with its source. Checked {dateText(MOUNTAIN_CHECKED)}.</li>
      </ul>
      <Head>Worked out</Head>
      <ul className={list}>
        <li>How thin the air is and how much colder it gets, from the standard atmosphere. Real weather differs from day to day.</li>
        <li>Where shadows fall when you move the sun. Its path is a simple one, not that of a certain date.</li>
      </ul>
      <Head>Drawn</Head>
      <ul className={list}>
        <li>The mountain of the climb and all that stands on it. Only the tower has its true size; animals, tents and houses are far too large.</li>
        <li>How mountains form. What takes millions of years is shown in seconds, and not to scale.</li>
        <li>Moving clouds, the sky, and the layers on the cut sides.</li>
      </ul>
      <Para>Nothing here is live, and it is not a map for a real climb.</Para>
      <Ref id="tiles" />
      <Ref id="hls" />
      <p className="text-meta font-normal text-text-subtle">Heights: SRTM and 3DEP, courtesy of the U.S. Geological Survey. In Europe also: produced using Copernicus data and information funded by the European Union, EU-DEM layers. Pictures: NASA Global Imagery Browse Services, from Landsat data of the USGS and NASA.</p>
    </div>
  );
} // prettier-ignore

/** Without 3D: the satellite pictures, or a drawing of the stop. */
function FlatPeaks({ spot, onPick }: { spot: Spot; onPick: (id: string) => void }) {
  if (spot.mode !== 'peaks') {
    const s = spot.open ? mountainStop(spot.open) : undefined;
    return (
      <div className="flex h-full items-center justify-center bg-gradient-to-b from-[#1b3a6b] to-[#6b8fb5]" data-testid="mountain-flat">
        {s ? <Sign id={s.id} colour={s.colour} size={170} /> : <MountainSnow aria-hidden className="size-40 text-white/80" />}
      </div>
    );
  }
  if (spot.open)
    return (
      <div className="flex h-full items-center justify-center bg-[#0b1a30]" data-testid="mountain-flat">
        <img src={learnFile(`/learn/mountains/${spot.open}.webp`)} alt={`${mountainPlace(spot.open)!.name} from a satellite`} className="size-full object-cover" />
      </div>
    );
  return (
    <div className="flex h-full items-center justify-center overflow-hidden bg-[#0b1a30] p-4 pb-40 pt-20" data-testid="mountain-flat">
      <div className="grid w-full max-w-3xl grid-cols-4 gap-1">
        {MOUNTAIN_PLACES.map((p, i) => (
          <button key={p.id} type="button" aria-label={p.name} title={p.name} onClick={() => onPick(p.id)} className="aspect-square rounded-lg hover:ring-2 hover:ring-white" style={{ backgroundImage: `url(${learnFile('/learn/mountains/line.webp')})`, backgroundSize: '400% 300%', backgroundPosition: `${((i % 4) / 3) * 100}% ${(Math.floor(i / 4) / 2) * 100}%` }} />
        ))}
      </div>
    </div>
  );
} // prettier-ignore
