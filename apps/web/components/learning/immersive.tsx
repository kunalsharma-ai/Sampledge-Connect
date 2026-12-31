'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight, ChevronLeft, ChevronRight, Eye, EyeOff, Lightbulb, Maximize2, Minimize2, Pause, Play, X,
} from 'lucide-react'; // prettier-ignore
import { cn } from '@sampledge/ui';
import type { LearnItem } from '@sampledge/contracts';
import { useKit } from './kit';
import { SaveButton } from './library';
import { NO_INSET, type Inset } from './view-inset';
import './immersive.css';

/**
 * What World Explorer and Solar Explorer share (docs/learning-hub.md → Full screen): a picture from
 * edge to edge, and controls, cards and panels that float on it and can all be folded away.
 */
type Phone = { postMessage(text: string): void };

/** The browser's own full screen, where it has one (iPhones don't; there the page fills the window). */
export function useFullScreen() {
  const [can, setCan] = React.useState(false);
  const [on, setOn] = React.useState(false);
  const mine = React.useRef(false);
  React.useEffect(() => {
    setCan(document.fullscreenEnabled === true);
    const read = () => setOn(!!document.fullscreenElement);
    read();
    document.addEventListener('fullscreenchange', read);
    return () => {
      document.removeEventListener('fullscreenchange', read);
      if (mine.current && document.fullscreenElement)
        void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  // The whole page, not one part of it: calls and dialogs still come up over the picture.
  const toggle = () => {
    mine.current = !document.fullscreenElement;
    void (
      document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
    ).catch(() => undefined);
  };
  return { can, on, toggle };
}

/** Everything over the app, from edge to edge; the phone app hides its own bar meanwhile. */
export const Immersive = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { 'data-testid'?: string; onEscape?: () => void }
>(function Immersive({ className, children, onEscape, ...rest }, ref) {
  const { motion } = useKit();
  const own = React.useRef<HTMLDivElement>(null);
  React.useImperativeHandle(ref, () => own.current!);
  React.useEffect(() => {
    own.current?.focus({ preventScroll: true });
    const phone = (window as { ReactNativeWebView?: Phone }).ReactNativeWebView;
    phone?.postMessage('full');
    return () => phone?.postMessage('window');
  }, []);
  return createPortal(
    <div ref={own} tabIndex={-1} className={cn('xp lh', className)} data-lh-motion={motion} onKeyDown={(e) => { if (e.key === 'Escape' && !(e.target as Element).closest('input')) onEscape?.(); }} {...rest}>
      {children}
    </div>,
    document.body,
  );
}); // prettier-ignore

/** How much of the picture the floating parts cover, measured from the part that stays free. */
export function useInset(root: React.RefObject<HTMLElement | null>, free: React.RefObject<HTMLElement | null>, hidden: boolean): Inset {
  const [inset, set] = React.useState(NO_INSET);
  React.useEffect(() => {
    const [r, f] = [root.current, free.current];
    if (!r || !f || hidden) return set(NO_INSET);
    const read = () => {
      const [a, b] = [r.getBoundingClientRect(), f.getBoundingClientRect()];
      set((was) => {
        const next = { left: b.left - a.left, right: a.right - b.right, top: b.top - a.top, bottom: a.bottom - b.bottom };
        return (Object.keys(next) as (keyof Inset)[]).every((k) => Math.abs(next[k] - was[k]) < 1) ? was : next;
      });
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(r);
    ro.observe(f);
    return () => ro.disconnect();
  }, [root, free, hidden]);
  return inset;
} // prettier-ignore

export function Tool({ label, className, children, ...rest }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={cn('xp-tool xp-glass', className)}>
      {children}
    </button>
  );
} // prettier-ignore

/** Full screen, and a clear view without any controls. */
export function ViewTools({ onClear }: { onClear: () => void }) {
  const { can, on, toggle } = useFullScreen();
  return (
    <>
      <HideTool className="xp-large" onHide={onClear} />
      {can ? (
        <Tool
          label={on ? 'Leave full screen' : 'Full screen'}
          onClick={toggle}
          data-testid="xp-full"
        >
          {on ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
        </Tool>
      ) : null}
    </>
  );
}
/** On a phone it stands with the other buttons at the side, where there is more room. */
export const HideTool = ({ className, onHide }: { className: string; onHide: () => void }) => (
  <Tool label="Hide the controls" onClick={onHide} className={className} data-testid="xp-hide">
    <EyeOff aria-hidden />
  </Tool>
);
export function ShowTools({ onShow }: { onShow: () => void }) {
  const button = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => button.current?.focus({ preventScroll: true }), []);
  return (
    <button
      ref={button}
      type="button"
      onClick={onShow}
      data-testid="xp-show"
      className="xp-glass absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex h-11 -translate-x-1/2 items-center gap-2 rounded-full px-5 text-label text-white opacity-80 hover:opacity-100 focus-visible:opacity-100"
    >
      <Eye aria-hidden className="size-4" /> Show the controls
    </button>
  );
}

/** One stop after the other, by itself or by hand. Without movement it waits for the person. */
export interface Tour {
  on: boolean;
  at: number;
  playing: boolean;
  seconds: number;
  start(): void;
  stop(): void;
  step(by: number): void;
  play(on: boolean): void;
}
export function useTour(length: number, visit: (at: number) => void, seconds = 11): Tour {
  const { motion } = useKit();
  const [at, setAt] = React.useState<number | null>(null);
  const [playing, play] = React.useState(false);
  const go = React.useRef(visit);
  go.current = visit;
  const step = (by: number) => {
    const next = ((at ?? 0) + by + length) % length;
    setAt(next);
    go.current(next);
  };
  const latest = React.useRef(step);
  latest.current = step;
  React.useEffect(() => {
    if (at === null || !playing) return;
    const t = setTimeout(() => latest.current(1), seconds * 1000);
    return () => clearTimeout(t);
  }, [at, playing, seconds]);
  return {
    on: at !== null,
    at: at ?? 0,
    playing,
    seconds,
    start: () => {
      setAt(0);
      play(motion !== 'off');
      go.current(0);
    },
    stop: () => setAt(null),
    step,
    play,
  };
}

export interface HudFact {
  title?: string;
  text: string;
  source: string;
}
/** The small card: what is on the picture, a few numbers and one fact at a time. */
export function HudCard({
  id, title, text, art, colour, stats = [], facts, more, onMore, extra, save, onClose, tour, length, 'data-testid': testId,
}: {
  /** Changes with the thing shown. */
  id: string;
  title: string;
  text?: string;
  art?: React.ReactNode;
  colour: string;
  stats?: [label: string, value: string][];
  facts: HudFact[];
  more?: string;
  onMore?: () => void;
  extra?: React.ReactNode;
  /** Can be kept under My progress. */
  save?: LearnItem;
  onClose: () => void;
  tour?: Tour;
  length?: number;
  'data-testid'?: string;
}) {
  const [n, setN] = React.useState(0);
  React.useEffect(() => setN(0), [id]);
  const fact = facts[n % Math.max(1, facts.length)];
  const touring = !!tour?.on;
  return (
    <section key={id} aria-label={title} data-testid={testId} style={{ '--xp-c': colour } as React.CSSProperties} className="xp-card xp-glass xp-rise overflow-hidden rounded-2xl">
      <span aria-hidden className="block h-1 bg-white/10">
        <span
          key={`${id}${tour?.playing}`}
          className={cn('block h-full', touring && tour.playing && 'xp-bar')}
          style={{ background: colour, animationDuration: touring ? `${tour.seconds}s` : undefined }}
        />
      </span>
      <div className="p-3.5">
        <div className="flex items-start gap-3">
          {art ? <span className="flex size-12 shrink-0 items-center justify-center">{art}</span> : null}
          <div className="min-w-0 flex-1">
            <h2 className="text-h2 text-white">{title}</h2>
            {text ? <p className="line-clamp-2 text-label font-normal text-slate-200">{text}</p> : null}
          </div>
          <button type="button" aria-label={touring ? 'Stop the tour' : 'Close'} onClick={touring ? tour.stop : onClose} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/25">
            <X aria-hidden className="size-4" />
          </button>
        </div>
        {stats.length ? (
          <dl className="mt-3 grid grid-cols-3 gap-2">
            {stats.map(([k, v]) => (
              <div key={k} className="flex min-w-0 flex-col rounded-xl bg-white/10 px-2.5 py-1.5">
                <dt className="truncate text-meta font-normal text-slate-300">{k}</dt>
                <dd className="text-label text-white [overflow-wrap:anywhere]">{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {fact ? (
          <div key={n} className="xp-fact mt-3" data-testid="xp-fact">
            <p className="flex gap-2 text-label font-normal text-slate-100">
              <Lightbulb aria-hidden className="mt-0.5 size-4 shrink-0 text-[#ffd166]" />
              <span className="line-clamp-4">{fact.title ? <strong>{fact.title}: </strong> : null}{fact.text}</span>
            </p>
            <p className="mt-1 truncate pl-6 text-meta font-normal text-slate-300">Source: {fact.source}</p>
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {onMore ? (
            <button type="button" onClick={onMore} data-testid="xp-more" className="flex h-10 items-center gap-1.5 rounded-xl bg-white px-3.5 text-label text-[#10194a] hover:bg-sky-100">
              {more ?? 'Read more'} <ArrowRight aria-hidden className="size-4" />
            </button>
          ) : null}
          {facts.length > 1 ? (
            <button type="button" onClick={() => setN((x) => x + 1)} data-testid="xp-next-fact" className="flex h-10 items-center rounded-xl bg-white/10 px-3 text-label text-white hover:bg-white/25">
              Next fact
            </button>
          ) : null}
          {extra}
          {save ? <SaveButton item={save} onDark /> : null}
          {touring ? (
            <span className="ml-auto flex items-center gap-1">
              <span className="sr-only" role="status">Stop {tour.at + 1} of {length}</span>
              {([['Previous stop', ChevronLeft, () => tour.step(-1)], [tour.playing ? 'Pause the tour' : 'Go on by itself', tour.playing ? Pause : Play, () => tour.play(!tour.playing)], ['Next stop', ChevronRight, () => tour.step(1)]] as const).map(([label, Icon, act]) => (
                <button key={label} type="button" aria-label={label} title={label} onClick={act} className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/25">
                  <Icon aria-hidden className="size-4.5" />
                </button>
              ))}
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
} // prettier-ignore
