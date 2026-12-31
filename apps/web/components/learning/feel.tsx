'use client';
import * as React from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { cn } from '@sampledge/ui';
import { useKit } from './kit';

/**
 * How a book feels in the hand (docs/learning-hub.md → The book in the hand): paper sounds and the
 * turning of its pages. Kept on the device; on until somebody switches it off.
 */
export interface Feel {
  sound: boolean;
  /** 0 to 1. */
  volume: number;
  /** False: pages change at once. */
  turn: boolean;
}
const KEY = 'sc.learn.book-feel';
const START: Feel = { sound: true, volume: 0.6, turn: true };
const kept = (): Feel => {
  try {
    const f = { ...START, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Feel>) };
    return {
      sound: f.sound !== false,
      volume: typeof f.volume === 'number' ? Math.min(1, Math.max(0, f.volume)) : START.volume,
      turn: f.turn !== false,
    };
  } catch {
    return START;
  }
};

type Sound = 'open' | 'close' | 'page';
const FILES = { open: ['open'], close: ['close'], page: ['page-1', 'page-2', 'page-3', 'page-4'] };
let audio: AudioContext | null = null;
const sounds = new Map<string, Promise<AudioBuffer>>();
const fetched = (c: AudioContext, name: string) => {
  const have = sounds.get(name);
  if (have) return have;
  const p = fetch(`/sounds/book/${name}.mp3`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((b) => c.decodeAudioData(b));
  sounds.set(name, p);
  p.catch(() => sounds.delete(name));
  return p;
};
let turnNo = 0;
/** Never louder than asked, never late: a sound that comes after its movement is left out. */
function play(what: Sound, volume: number) {
  try {
    audio ??= new AudioContext();
    const c = audio;
    const list = FILES[what];
    const began = performance.now();
    void Promise.all([fetched(c, list[turnNo++ % list.length]!), c.resume()])
      .then(([buffer]) => {
        if (performance.now() - began > 700 || c.state !== 'running') return;
        const [from, gain] = [c.createBufferSource(), c.createGain()];
        // How loud something seems does not grow evenly.
        gain.gain.value = volume ** 1.7;
        from.buffer = buffer;
        from.connect(gain).connect(c.destination);
        from.start();
      })
      .catch(() => undefined);
  } catch {
    // A device without sound: the book opens all the same.
  }
}
const warm = () => {
  try {
    audio ??= new AudioContext();
    for (const n of Object.values(FILES).flat()) void fetched(audio, n).catch(() => undefined);
  } catch {
    // As above.
  }
};

export function useFeel() {
  const { motion } = useKit();
  const [feel, setFeel] = React.useState(kept);
  const now = React.useRef(feel);
  now.current = feel;
  React.useEffect(() => {
    if (feel.sound) warm();
  }, [feel.sound]);
  const change = React.useCallback((p: Partial<Feel>) => {
    const next = { ...now.current, ...p };
    now.current = next;
    setFeel(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Until the page is closed.
    }
  }, []);
  /** Somebody hears at once what they chose. */
  const sound = React.useCallback((s: Sound) => {
    if (now.current.sound && now.current.volume > 0) play(s, now.current.volume);
  }, []);
  return { feel, change, sound, moves: motion === 'full' && feel.turn, still: motion !== 'full' };
}
export type BookFeel = ReturnType<typeof useFeel>;

const OnOff = ({ on, label, hint, disabled, onChange, testId }: { on: boolean; label: string; hint?: string; disabled?: boolean; onChange: (on: boolean) => void; testId: string }) => (
  <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} data-testid={testId} className="flex min-h-12 w-full items-center gap-3 rounded-xl border-2 border-[var(--rd-edge)] px-3 py-2 text-left disabled:opacity-60">
    <span className="min-w-0 flex-1">{label}{hint ? <span className="block text-meta font-normal text-[var(--rd-soft)]">{hint}</span> : null}</span>
    <span aria-hidden className={cn('flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-current p-0.5', on && 'justify-end bg-[var(--rd-ink)]')}><span className={cn('size-5 rounded-full', on ? 'bg-[var(--rd-paper)]' : 'bg-current')} /></span>
  </button>
); // prettier-ignore
/** The switches of it, in the reader's own colours. */
export function FeelChoices({ book: { feel, change, sound, still } }: { book: BookFeel }) {
  return (
    <div role="group" aria-label="Sound and movement" className="space-y-2">
      <p>Sound and movement</p>
      <OnOff on={feel.sound} label="Paper sounds" hint="Turning a page, opening and closing the book" testId="feel-sound" onChange={(on) => { change({ sound: on }); if (on) sound('page'); }} />
      <label className={cn('flex min-h-12 items-center gap-3 rounded-xl border-2 border-[var(--rd-edge)] px-3', !feel.sound && 'opacity-60')}>
        Volume
        <input type="range" min={0} max={100} step={5} disabled={!feel.sound} value={Math.round(feel.volume * 100)} aria-valuetext={`${Math.round(feel.volume * 100)} percent`} onChange={(e) => change({ volume: Number(e.target.value) / 100 })} onPointerUp={() => sound('page')} onKeyUp={() => sound('page')} data-testid="feel-volume" className="h-11 min-w-0 flex-1 accent-[var(--rd-strong)]" />
        <span className="w-10 text-right tabular-nums">{Math.round(feel.volume * 100)}</span>
      </label>
      <OnOff on={feel.turn && !still} disabled={still} label="Pages turn like paper" hint={still ? 'Off, because less movement is set on this device or by your organisation' : 'Off: the next page comes at once'} testId="feel-turn" onChange={(on) => change({ turn: on })} />
    </div>
  ); // prettier-ignore
}
/** One press at the top of the reader. */
export const SoundButton = ({ book: { feel, change, sound }, className, testId = 'reader-sound' }: { book: BookFeel; className: string; testId?: string }) => (
  <button type="button" className={className} aria-pressed={feel.sound} aria-label="Paper sounds" title={feel.sound ? 'Paper sounds are on' : 'Paper sounds are off'} data-testid={testId} onClick={() => { change({ sound: !feel.sound }); if (!feel.sound) sound('page'); }}>
    {feel.sound ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
  </button>
); // prettier-ignore
