'use client';
import * as React from 'react';
import {
  Anchor, ArrowLeft, ChevronDown, ChevronUp, Fish, Info, Layers, List, Minus, PanelRight, Plus, RotateCcw,
  SlidersHorizontal, Waves, X, type LucideIcon,
} from 'lucide-react'; // prettier-ignore
import {
  OCEAN_CHECKED, OCEAN_DEEPEST, OCEAN_LIFE, OCEAN_PLACES, OCEAN_SOURCES, OCEAN_ZONES, learnFile, oceanLife,
  oceanPlace, oceanPressure, oceanZone, type LearnItem, type OceanFact,
} from '@sampledge/contracts'; // prettier-ignore
import { webglSupport } from '@sampledge/game-boards/three';
import { cn } from '@sampledge/ui';
import {
  HideTool,
  HudCard,
  Immersive,
  ShowTools,
  Tool,
  ViewTools,
  useInset,
  useTour,
} from '../immersive';
import { useKit } from '../kit';
import { useMine } from '../me';
import { Choices, Head, Para, dateText } from '../solar/parts';
import { Portrait } from './portrait';
import type { OceanEngine, OceanPoint } from './engine';

/**
 * Ocean Explorer (docs/ocean-explorer.md): the sea floor on a turning Earth, twelve places close up
 * and a dive to the deepest point. It stands on the same full-screen frame as Solar Explorer.
 */
type Mode = 'floor' | 'dive';
interface Spot {
  mode: Mode;
  /** The place that is open close up, or the stop of the dive. */
  open: string | null;
}
type Words = 'open' | 'places' | 'zones' | 'about';
const WORDS: Record<Words, readonly [string, LucideIcon]> = {
  open: ['This one', Fish],
  places: ['All stops', List],
  zones: ['Zones', Layers],
  about: ['What is real', Info],
};
const LOOK = 'sc.learn.ocean.look';
interface Look {
  names: boolean;
  spin: boolean;
  quality: 'auto' | 'low' | 'high';
}
const FIRST: Look = { names: true, spin: true, quality: 'auto' };
const m = (n: number) => `${Math.round(n).toLocaleString('en')} m`;
const factOf = (f: OceanFact) => ({ text: f.text, source: OCEAN_SOURCES[f.src].name });
/** `place:hawaii`, `life:dumbo` or `dive`: what a saved or shared id opens. */
const spotOf = (id?: string): Spot => {
  const [what, x = ''] = (id ?? '').split(':');
  if (what === 'place' && oceanPlace(x)) return { mode: 'floor', open: x };
  if (what === 'life' && oceanLife(x)) return { mode: 'dive', open: x };
  return { mode: what === 'dive' ? 'dive' : 'floor', open: null };
};
export interface OceanPageProps {
  onBack: () => void;
  /** 3D may be used (the console's and the organisation's switch). */
  deep: boolean;
  start?: string;
}

export default function OceanPage({ onBack, deep, start }: OceanPageProps) {
  const { motion } = useKit();
  const { visit } = useMine();
  const [spot, setSpot] = React.useState<Spot>(() => spotOf(start));
  const [look, setLook] = React.useState<Look>(FIRST);
  const [level, setLevel] = React.useState(0);
  const [depth, setDepth] = React.useState(0);
  const [point, setPoint] = React.useState<OceanPoint | null>(null);
  const [block, setBlock] = React.useState<{ times: number; km: number; low: number } | null>(null);
  const [works, setWorks] = React.useState<'wait' | 'yes' | 'no'>('wait');
  const [loading, setLoading] = React.useState<[number, number]>([0, 1]);
  const [again, setAgain] = React.useState(0);
  const [side, setSide] = React.useState(false);
  const [words, setWords] = React.useState<Words>('places');
  const [tall, setTall] = React.useState(false);
  const [pop, setPop] = React.useState(false);
  const [clear, setClear] = React.useState(false);
  const [shut, setShut] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const free = React.useRef<HTMLDivElement>(null);
  const host = React.useRef<HTMLDivElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const engine = React.useRef<OceanEngine | null>(null);
  const inset = useInset(root, free, clear);
  const { mode, open } = spot;
  const diving = mode === 'dive';
  const flat = works === 'no';
  const place = !diving && open ? oceanPlace(open) : undefined;
  const life = diving && open ? oceanLife(open) : undefined;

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
    setPoint(null);
    setPop(false);
    if (next.mode === 'dive') {
      const to = next.open ? oceanLife(next.open)!.depth : 0;
      setDepth(to);
      engine.current?.dive(to, spot.mode === 'dive');
    }
    if (next.open) setWords('open');
    else if (words === 'open') setWords('places');
    if (next.mode !== mode) setLevel(0);
  };
  const stops: readonly { id: string; name: string; colour: string }[] = diving ? OCEAN_LIFE : OCEAN_PLACES;
  const tour = useTour(stops.length, (i) => {
    setSide(false);
    setClear(false);
    go({ mode, open: stops[i]!.id });
  }, 13);
  const pick = (id: string | null, to: Mode = mode) => {
    tour.stop();
    go({ mode: to, open: id });
  };
  const act = React.useRef({ pick, spot });
  act.current = { pick, spot };
  /** The nearest stop is what the card speaks about while somebody swims. */
  const near = (d: number) =>
    d < 5 ? null : OCEAN_LIFE.reduce((a, b) => (Math.abs(b.depth - d) < Math.abs(a.depth - d) ? b : a)).id;

  // ─── the engine ───────────────────────────────────────────────────────────
  const first = React.useRef({ look, depth, level });
  first.current = { look, depth, level };
  const { quality, names, spin } = look;
  React.useEffect(() => {
    const el = host.current;
    if (!el || !deep || webglSupport() !== 'ok') return setWorks('no');
    let live = true;
    setWorks('wait');
    import('./engine').then(
      ({ createOcean }) => {
        if (!live) return;
        try {
          engine.current = createOcean({
            host: el, quality, still: motion === 'off',
            onPick: (id) => act.current.pick(id),
            onPoint: setPoint,
            onDepth: (d) => {
              setDepth(d);
              const n = near(d);
              setSpot((s) => (s.mode === 'dive' && s.open !== n ? { mode: 'dive', open: n } : s));
            },
            onBlock: setBlock,
            onLoading: (d, a) => live && setLoading([d, a]),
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
  const shown = diving ? 'dive' : place ? place.id : 'globe';
  React.useEffect(() => {
    const e = engine.current;
    if (!e || works !== 'yes') return;
    if (shown === 'dive') {
      e.view('dive');
      const s = act.current.spot;
      e.dive(s.open ? oceanLife(s.open)!.depth : first.current.depth, false);
    } else if (shown === 'globe') e.view('globe');
    else e.view('place', shown);
  }, [shown, works]);
  React.useEffect(() => void engine.current?.level(level), [level, works]);
  React.useEffect(() => {
    engine.current?.names(names);
    engine.current?.spin(spin);
  }, [names, spin, works]);
  React.useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [words, open]);
  const thing = place ?? life;
  const item: LearnItem | undefined = thing && { kind: 'ocean', id: `${place ? 'place' : 'life'}:${thing.id}`, name: thing.name, shelf: 'ocean' }; // prettier-ignore
  React.useEffect(() => {
    if (!item) return;
    // Swimming past is not a visit.
    const t = setTimeout(() => visit(item), 1200);
    return () => clearTimeout(t);
    // Once per thing that is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  const swim = (d: number) => {
    tour.stop();
    setShut(false);
    setDepth(d);
    engine.current?.dive(d, true);
    if (flat) setSpot({ mode: 'dive', open: near(d) });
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

  const zone = oceanZone(depth);
  const title = place?.name ?? (diving ? 'The dive' : 'Ocean Explorer');
  const under = place
    ? block ? `Real relief, heights drawn ${Math.round(block.times)} times` : 'Opening the relief…'
    : diving ? 'Real depths, animals drawn by hand' : 'Real sea floor, drawn deeper than it is'; // prettier-ignore
  const deepest = place && block ? Math.min(OCEAN_DEEPEST, Math.ceil(-block.low / 100) * 100) : 11_000;
  const showCard = !side && !shut && !pop && !!thing;
  const busy = works === 'wait' || loading[0] < loading[1];
  const chip = 'min-h-9 rounded-full border px-3 text-label';
  const openWords = (w: Words) => {
    setWords(w);
    setSide(true);
  };

  return (
    <Immersive ref={root} className="sol" data-testid="learn-ocean" onEscape={() => (pop ? setPop(false) : clear ? setClear(false) : setSide(false))}>
      <div className="absolute inset-0">
        {flat ? <FlatSea diving={diving} depth={depth} open={open} onPick={pick} /> : null}
        <div
          ref={host}
          hidden={flat}
          tabIndex={0}
          role="application"
          aria-label={`3D picture: ${thing?.name ?? title}. ${diving ? 'Up and down arrows swim' : 'Arrow keys turn'}, plus and minus ${diving ? 'swim' : 'zoom'}, 0 goes back to the start, H hides the controls.`}
          onKeyDown={keys}
          data-testid="ocean-picture"
          className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#42b9ff]"
        />
        {busy && !flat ? (
          <div role="progressbar" aria-label="Loading the picture" aria-valuenow={loading[0]} aria-valuemax={loading[1]} className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-white/10">
            <span className="block h-full bg-gradient-to-r from-[#1f8fd6] to-[#48e0d0] transition-[width]" style={{ width: `${works === 'wait' ? 6 : (loading[0] / loading[1]) * 100}%` }} />
          </div>
        ) : null}
      </div>
      {clear ? <ShowTools onShow={() => setClear(false)} /> : (
        <div className="xp-hud" data-panel={side ? '' : undefined}>
          <header className="xp-top">
            <Tool label={place ? 'Back to the globe' : 'Back to the Discovery Hub'} onClick={() => (place ? pick(null) : onBack())} data-testid="ocean-back"><ArrowLeft aria-hidden /></Tool>
            <div className="xp-glass flex h-11 min-w-0 flex-col justify-center rounded-2xl px-3.5">
              <h1 className="truncate text-label font-semibold leading-tight text-text">{title}</h1>
              <p className="truncate text-meta font-normal leading-tight text-[#7fe3ff]" data-testid="ocean-scale">{under}</p>
            </div>
            <span className="!pointer-events-none flex-1" />
            <span role="radiogroup" aria-label="What to explore" className="xp-glass flex h-11 shrink-0 items-center rounded-2xl p-1">
              {([['floor', 'Sea floor', Waves], ['dive', 'Dive', Anchor]] as const).map(([id, label, Icon]) => (
                <button key={id} type="button" role="radio" aria-checked={mode === id} aria-label={label} onClick={() => mode !== id && pick(null, id)} data-testid={`ocean-${id}`} className={cn('flex h-9 items-center gap-1.5 rounded-xl px-3 text-label', mode === id ? 'bg-[#0f6f96] text-white' : 'text-text-muted hover:text-text')}>
                  <Icon aria-hidden className="size-4" /> <span className="xp-large">{label}</span>
                </button>
              ))}
            </span>
            <Tool className="xp-large" label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} data-testid="ocean-info"><PanelRight aria-hidden /></Tool>
            <ViewTools onClear={() => setClear(true)} />
          </header>

          <div ref={free} className="xp-free !pointer-events-none relative">
            {diving && !thing ? (
              <div className="xp-glass w-fit max-w-xs rounded-2xl px-4 py-3">
                <p className="text-h3 text-white">You are at the surface</p>
                <p className="text-label font-normal text-slate-200">{flat ? 'Move the gauge' : 'Drag up, scroll or move the gauge'} to go down.</p>
              </div>
            ) : null}
            {point && !diving && !place ? (
              <p className="xp-glass w-fit rounded-2xl px-3.5 py-2 text-label text-white" role="status" data-testid="ocean-point">
                {point.depth ? `The sea is about ${m(Math.round(point.depth / 100) * 100 || 50)} deep here` : 'This is land'}
              </p>
            ) : null}
          </div>

          {showCard && thing ? (
            <HudCard
              id={thing.id} data-testid="ocean-card" title={thing.name} text={thing.text} colour={thing.colour}
              art={life ? <Portrait id={life.id} colour={life.colour} size={44} /> : undefined}
              stats={place ? [['Kind', place.kind], [place.figure[0], place.figure[1]], ['Where', place.ocean]] : [['Lives', life!.range], ...(life!.size ? [['Size', life!.size] as [string, string]] : [])]}
              facts={thing.facts.map(factOf)}
              onMore={() => { tour.stop(); openWords('open'); }}
              onClose={() => (place ? pick(null) : setShut(true))}
              save={item} tour={tour} length={stops.length}
            />
          ) : null}

          {flat ? null : (
            <div className="xp-tools" role="group" aria-label="View">
              <Tool label={diving ? 'Swim up' : 'Zoom in'} onClick={() => engine.current?.zoom(1.3)}>{diving ? <ChevronUp aria-hidden /> : <Plus aria-hidden />}</Tool>
              <Tool label={diving ? 'Swim down' : 'Zoom out'} onClick={() => engine.current?.zoom(0.77)}>{diving ? <ChevronDown aria-hidden /> : <Minus aria-hidden />}</Tool>
              <Tool label={diving ? 'Back to the surface' : 'Reset the view'} onClick={() => engine.current?.reset()}><RotateCcw aria-hidden /></Tool>
              <Tool label="View options" aria-expanded={pop} onClick={() => setPop((p) => !p)} data-testid="ocean-options"><SlidersHorizontal aria-hidden /></Tool>
              <Tool className="xp-small" label={side ? 'Hide the information' : 'Show the information'} aria-expanded={side} onClick={() => setSide((n) => !n)} data-testid="ocean-info"><PanelRight aria-hidden /></Tool>
              <HideTool className="xp-small" onHide={() => setClear(true)} />
              {pop ? (
                <div className="xp-pop xp-glass xp-rise space-y-3.5" role="group" aria-label="View options">
                  <div className="flex flex-wrap gap-1.5">
                    {([['names', 'Names'], ['spin', 'Turn by itself']] as const).map(([k, label]) => (
                      <button key={k} type="button" role="checkbox" aria-checked={look[k]} onClick={() => change({ [k]: !look[k] })} className={cn(chip, look[k] ? 'border-transparent bg-[#17708a] text-white' : 'border-border bg-surface text-text-muted')}>{label}</button>
                    ))}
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
            <nav key={mode} aria-label={diving ? 'Stops of the dive' : 'Places on the sea floor'} className="xp-row xp-glass" data-testid="ocean-dock">
              <button type="button" onClick={() => (tour.on ? tour.stop() : tour.start())} aria-pressed={tour.on} data-testid="ocean-tour" className="xp-chip bg-gradient-to-br from-[#0b4f7a] to-[#0f8f98]" style={{ '--xp-c': '#7bcfff' } as React.CSSProperties}>
                <span className="flex h-7 items-center">{tour.on ? <X aria-hidden className="size-6" /> : <Anchor aria-hidden className="size-6" />}</span>
                <span className="text-meta">{tour.on ? 'End tour' : 'Tour'}</span>
              </button>
              {stops.map((s) => (
                <button key={s.id} type="button" aria-pressed={open === s.id} onClick={(e) => { pick(s.id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: motion === 'off' ? 'auto' : 'smooth' }); }} className="xp-chip !w-auto !min-w-20 shrink-0 !px-2.5" style={{ '--xp-c': s.colour } as React.CSSProperties}>
                  <span className="flex h-7 items-center">{diving ? <Portrait id={s.id} colour={s.colour} size={30} /> : <span aria-hidden className="size-5 rounded-full border-2 border-white/80" style={{ background: s.colour }} />}</span>
                  <span className="max-w-36 truncate text-center text-meta">{s.name}</span>
                </button>
              ))}
            </nav>
            {diving ? (
              <div className="xp-glass flex w-full max-w-xl items-center gap-3 rounded-2xl px-3 py-1.5" role="group" aria-label="Depth gauge">
                <span className="w-32 shrink-0">
                  <span className="block text-label font-semibold leading-tight tabular-nums text-white" data-testid="ocean-depth">{m(depth)}</span>
                  <span className="block truncate text-meta font-normal leading-tight" style={{ color: zone.colour }}>{zone.name}</span>
                </span>
                {/* The way down gets as much room near the surface as in the deep. */}
                <input type="range" aria-label="Depth" aria-valuetext={`${m(depth)}, ${zone.name}`} min={0} max={1000} step={1} value={Math.round(Math.sqrt(depth / OCEAN_DEEPEST) * 1000)} onChange={(e) => swim((Number(e.target.value) / 1000) ** 2 * OCEAN_DEEPEST)} className="sol-range min-w-0 flex-1" data-testid="ocean-gauge" />
                <span className="w-24 shrink-0 text-right text-meta font-normal leading-tight text-slate-200" data-testid="ocean-pressure">{depth < 5 ? <>Normal<br />air pressure</> : <>{Math.round(oceanPressure(depth)).toLocaleString('en')} times<br />air pressure</>}</span>
              </div>
            ) : flat ? null : (
              <div className="xp-glass flex w-full max-w-xl items-center gap-3 rounded-2xl px-3 py-1.5" role="group" aria-label="Water level">
                <span className="w-28 shrink-0">
                  <span className="block text-label leading-tight text-white">Let out the sea</span>
                  <span className="block text-meta font-normal leading-tight tabular-nums text-[#7fe3ff]" data-testid="ocean-level">{level ? `${m(level)} lower` : 'Full'}</span>
                </span>
                <input type="range" aria-label="How much lower the water stands" aria-valuetext={level ? `${m(level)} lower` : 'Full'} min={0} max={deepest} step={50} value={Math.min(level, deepest)} onChange={(e) => setLevel(Number(e.target.value))} className="sol-range min-w-0 flex-1" data-testid="ocean-drain" />
                <button type="button" onClick={() => setLevel(level ? 0 : deepest)} className="min-h-9 shrink-0 rounded-xl bg-white/10 px-3 text-label text-white hover:bg-white/25">{level ? 'Fill' : 'Empty'}</button>
              </div>
            )}
          </div>

          {side ? (
            <aside aria-label="Information" className="xp-panel sol-glass" data-tall={tall || undefined}>
              <div className="flex h-13 shrink-0 items-center gap-1 border-b border-border px-2">
                <div role="tablist" aria-label="Information" className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
                  {(Object.keys(WORDS) as Words[]).filter((w) => w !== 'open' || thing).map((w) => {
                    const [label, Icon] = WORDS[w];
                    return (
                      <button key={w} type="button" role="tab" aria-selected={words === w} onClick={() => setWords(w)} className={cn('flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-label', words === w ? 'bg-[#0f6f96] text-white' : 'text-text-muted hover:text-text')}>
                        <Icon aria-hidden className="size-4" /> {label}
                      </button>
                    );
                  })}
                </div>
                <span className="xp-small"><Mini label={tall ? 'Smaller panel' : 'Larger panel'} onClick={() => setTall((t) => !t)}>{tall ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}</Mini></span>
                <Mini label="Close the panel" onClick={() => setSide(false)} data-testid="ocean-close"><X aria-hidden /></Mini>
              </div>
              <div ref={panel} className="sol-scroll min-h-0 flex-1 space-y-3 p-3 md:p-4" data-testid="ocean-panel">
                {words === 'open' && thing ? (
                  <>
                    <h2 className="text-h2 text-text">{thing.name}</h2>
                    {life?.science ? <p className="text-label font-normal italic text-text-muted">{life.science}</p> : null}
                    <Para>{thing.text}</Para>
                    <dl className="sol-card divide-y divide-[#2a3566]">
                      {(place
                        ? [['Ocean', place.ocean], ['Kind', place.kind], place.figure, ...(block ? [['Side of this piece', `${Math.round(block.km).toLocaleString('en')} km`], ['Lowest point in this relief', m(-block.low)]] : [])]
                        : [['Where', life!.range], ['Met here at', m(life!.depth)], ['Zone', oceanZone(life!.depth).name], ['Pressure there', `${Math.round(oceanPressure(life!.depth)).toLocaleString('en')} times the air at the surface`], ...(life!.size ? [['Size', life!.size]] : [])]
                      ).map(([k, v]) => (
                        <div key={k} className="grid grid-cols-2 items-baseline gap-3 px-3.5 py-2.5">
                          <dt className="text-label font-normal text-text-muted">{k}</dt>
                          <dd className="text-right text-label font-semibold text-text">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {place ? <p className="text-meta font-normal text-text-subtle">The relief is smoothed: a narrow cut can be deeper than it shows. The figure above is the measured one.</p> : null}
                    <Head>Facts</Head>
                    {thing.facts.map((f) => <Fact key={f.text} f={f} />)}
                  </>
                ) : null}
                {words === 'places' ? (
                  <ul className="space-y-2">
                    {(diving ? OCEAN_LIFE.map((l) => [l.id, l.name, `${m(l.depth)} · ${oceanZone(l.depth).name}`, l.colour] as const) : OCEAN_PLACES.map((p) => [p.id, p.name, `${p.kind} · ${p.ocean}`, p.colour] as const)).map(([id, name, text, colour]) => (
                      <li key={id}>
                        <button type="button" onClick={() => pick(id)} aria-pressed={open === id} style={{ '--sol-c': colour } as React.CSSProperties} className="sol-card sol-press flex w-full items-center gap-3 p-3 text-left aria-pressed:border-[var(--sol-c)]">
                          {diving ? <Portrait id={id} colour={colour} size={40} /> : <span aria-hidden className="h-9 w-1.5 rounded-full" style={{ background: colour }} />}
                          <span className="min-w-0"><span className="block text-body font-semibold text-text">{name}</span><span className="block text-label font-normal text-text-muted">{text}</span></span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {words === 'zones' ? (
                  <>
                    <Para>Scientists divide the open sea by depth. Every zone is darker, colder and heavier than the one above.</Para>
                    <ul className="space-y-2">
                      {OCEAN_ZONES.map((z) => (
                        <li key={z.id}>
                          <button type="button" onClick={() => { if (!diving) pick(null, 'dive'); swim(Math.min(OCEAN_DEEPEST, (z.from + z.to) / 2)); }} style={{ '--sol-c': z.colour } as React.CSSProperties} className="sol-card sol-press flex w-full items-stretch gap-3 p-3 text-left">
                            <span aria-hidden className="w-1.5 shrink-0 rounded-full" style={{ background: z.colour }} />
                            <span className="min-w-0">
                              <span className="block text-body font-semibold text-text">{z.name}</span>
                              <span className="block text-label font-normal text-text-muted">{z.science} · {z.from.toLocaleString('en')} to {m(z.to)}</span>
                              <span className="mt-1 block text-label font-normal text-[#dbe2fb]">{z.text}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <Ref id="layers" />
                  </>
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

function Mini({ label, children, ...rest }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className="flex size-9 shrink-0 items-center justify-center rounded-xl text-text hover:bg-white/15 [&_svg]:size-4.5">
      {children}
    </button>
  );
} // prettier-ignore

function Ref({ id }: { id: keyof typeof OCEAN_SOURCES }) {
  const s = OCEAN_SOURCES[id];
  return (
    <p className="text-meta font-normal text-text-subtle">
      Source: <a href={s.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-text">{s.name}</a>
    </p>
  );
} // prettier-ignore
function Fact({ f }: { f: OceanFact }) {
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
    <div className="space-y-3" data-testid="ocean-about">
      <Head>Real</Head>
      <ul className={list}>
        <li>The sea floor, on the globe and close up. Its heights come from NOAA’s ETOPO1, a map made of ship soundings and satellite measurements.</li>
        <li>How deep the sea is where you tap. It is rounded, because the map is.</li>
        <li>The depths of the stops, and every fact with its source. Checked {dateText(OCEAN_CHECKED)}.</li>
      </ul>
      <Head>Worked out</Head>
      <ul className={list}>
        <li>The pressure, from the weight of the water above you.</li>
        <li>The empty ocean. Nobody could let the water out; the slider only shows what lies under it.</li>
      </ul>
      <Head>Drawn</Head>
      <ul className={list}>
        <li>The animals. They are shaped by hand for this app, not scanned, and not shown to one scale.</li>
        <li>Colours of the sea floor, the flakes, the glow and the sunbeams. In the dark there is only the light of the lamp.</li>
        <li>Heights are drawn higher than they are, or the sea floor would look flat. Close up, the line under the name says how much.</li>
        <li>North of 85° the map has no numbers, so one even depth is drawn there. Under the ice of Antarctica nothing is shown.</li>
      </ul>
      <Para>Nothing here is live. It is a map for learning, not for ships.</Para>
      <Ref id="etopo" />
      <Ref id="tiles" />
      <p className="text-meta font-normal text-text-subtle">Land in the close-ups: heights from the USGS and other open sources in Terrain Tiles. Satellite picture of the land: NASA Blue Marble.</p>
    </div>
  );
} // prettier-ignore

/** Without 3D: the same map lying flat, or the way down as a column of water. */
function FlatSea({ diving, depth, open, onPick }: { diving: boolean; depth: number; open: string | null; onPick: (id: string) => void }) {
  if (diving) {
    const l = open ? oceanLife(open) : undefined;
    return (
      <div className="flex h-full items-center justify-center" style={{ background: `linear-gradient(#0b62a4, #020816 ${100 - Math.sqrt(depth / OCEAN_DEEPEST) * 85}%)` }} data-testid="ocean-flat">
        {l ? <Portrait id={l.id} colour={l.colour} size={170} /> : null}
      </div>
    );
  }
  return (
    <div className="flex h-full items-center justify-center bg-[#030a1c]" data-testid="ocean-flat">
      <div className="relative aspect-[2/1] w-full max-w-6xl bg-cover" style={{ backgroundImage: `url(${learnFile('/learn/ocean/floor-2048.webp')})` }}>
        {OCEAN_PLACES.map((p) => (
          <button key={p.id} type="button" aria-label={p.name} title={p.name} aria-pressed={open === p.id} onClick={() => onPick(p.id)} className="absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white aria-pressed:ring-4 aria-pressed:ring-white/60" style={{ background: p.colour, left: `${((p.at[1] + 180) / 360) * 100}%`, top: `${((90 - p.at[0]) / 180) * 100}%` }} />
        ))}
      </div>
    </div>
  );
} // prettier-ignore
