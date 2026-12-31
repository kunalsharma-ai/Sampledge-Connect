'use client';
import * as React from 'react';
import { Check, Eraser, Pause, Play, Volume2, X } from 'lucide-react';
import { LEARN_PLANETS, learnNumber, type LearnSubjectId } from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { Globe } from './solar/parts';
import { useKit } from './kit';

/**
 * Illustrations people can move (docs/learning-hub.md → Subjects): one for each subject, worked out
 * on this device from a formula or a figure that the subject's sources give. Nothing is scored.
 */

// ─── parts ──────────────────────────────────────────────────────────────────

/** The picture on a dark stage, its controls below, and what it shows in words. */
function Lab({
  stage,
  children,
  say,
}: {
  stage: React.ReactNode;
  children: React.ReactNode;
  say: React.ReactNode;
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr] lg:items-center">
      <div className="lh-hero flex min-h-64 items-center justify-center rounded-2xl p-4 md:min-h-80">
        <span aria-hidden className="lh-hero-light" />
        {stage}
      </div>
      <div className="min-w-0 space-y-5">
        {children}
        <p className="lh-soft rounded-2xl p-4 text-body text-text" role="status">
          {say}
        </p>
      </div>
    </div>
  );
}
function Range({
  label,
  value,
  show = String,
  ...rest
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  show?: (n: number) => string;
  onChange: (n: number) => void;
}) {
  const id = React.useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-label text-text">
          {label}
        </label>
        <output htmlFor={id} className="lh-text text-h3 tabular-nums">
          {show(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        {...rest}
        value={value}
        aria-valuetext={show(value)}
        onChange={(e) => rest.onChange(Number(e.target.value))}
        className="mt-2 h-8 w-full cursor-pointer accent-[var(--lh-accent)]"
      />
    </div>
  );
}
const Pick = <T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    {options.map(([v, name]) => (
      <button
        key={v}
        type="button"
        aria-pressed={v === value}
        onClick={() => onChange(v)}
        className={cn(
          'min-h-10 rounded-full border px-4 text-label transition-colors',
          v === value
            ? 'lh-fill border-transparent'
            : 'border-border bg-surface text-text hover:border-border-strong',
        )}
      >
        {name}
      </button>
    ))}
  </div>
);
const money = (n: number) => learnNumber(Math.round(n));
/** Something said by the device, where it has a voice for the language. */
function speak(text: string, lang: string, rate = 0.9): boolean {
  const s = typeof window === 'undefined' ? undefined : window.speechSynthesis;
  const two = lang.slice(0, 2);
  const voice = s?.getVoices().find((v) => v.lang.toLowerCase().startsWith(two));
  if (!s || !voice) return false;
  s.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = rate;
  s.speak(u);
  return true;
}

// ─── science: a wave and its colour ─────────────────────────────────────────

/** A close match on a screen; a screen can't make a single wavelength. */
function colourOf(nm: number): string {
  const [r, g, b] =
    nm < 440 ? [(440 - nm) / 60, 0, 1]
    : nm < 490 ? [0, (nm - 440) / 50, 1]
    : nm < 510 ? [0, 1, (510 - nm) / 20]
    : nm < 580 ? [(nm - 510) / 70, 1, 0]
    : nm < 645 ? [1, (645 - nm) / 65, 0]
    : [1, 0, 0]; // prettier-ignore
  const edge = nm < 420 ? 0.45 + (0.55 * (nm - 380)) / 40 : nm > 645 ? 0.45 + (0.55 * (700 - nm)) / 55 : 1; // prettier-ignore
  return `rgb(${[r, g, b].map((v) => Math.round(255 * (Math.max(0, v!) * edge) ** 0.8)).join(' ')})`;
}
const HUES: [number, string][] = [[450, 'violet'], [495, 'blue'], [570, 'green'], [590, 'yellow'], [620, 'orange'], [701, 'red']]; // prettier-ignore
function Light() {
  const [nm, set] = React.useState(530);
  const c = colourOf(nm);
  const name = HUES.find(([to]) => nm < to)![1];
  const long = nm / 5.4;
  const d = Array.from({ length: 161 }, (_, i) => `${i ? 'L' : 'M'}${i * 2.5} ${(80 - 46 * Math.sin((i * 2.5 * 2 * Math.PI) / long)).toFixed(1)}`).join(''); // prettier-ignore
  return (
    <Lab
      say={
        <>
          Light of {nm} nanometres looks <strong>{name}</strong>. In one millimetre there is room
          for about {learnNumber(Math.round(1e6 / nm))} of these waves.
        </>
      }
      stage={
        <svg viewBox="0 0 400 200" className="w-full" role="img" aria-label={`A ${name} wave`}>
          <path d={d} fill="none" stroke={c} strokeWidth="26" opacity=".18" />
          <path d={d} fill="none" stroke={c} strokeWidth="7" strokeLinecap="round" />
          {Array.from({ length: 80 }, (_, i) => (
            <rect key={i} x={i * 5} y="166" width="5.2" height="16" fill={colourOf(380 + i * 4)} />
          ))}
          <path d={`M${((nm - 380) / 320) * 400} 162l-7-11h14Z`} fill="#fff" />
        </svg>
      }
    >
      <Range
        label="Wavelength"
        min={380}
        max={700}
        value={nm}
        onChange={set}
        show={(n) => `${n} nm`}
      />{' '}
      {/* prettier-ignore */}
      <p className="text-label font-normal text-text-muted">
        Slide from the short waves on the left to the long waves on the right.
      </p>
    </Lab>
  );
}

// ─── space: your weight elsewhere ───────────────────────────────────────────

/** The Moon's comes from the same NASA fact sheet as the planets'. */
const PLACES = [...LEARN_PLANETS.map((p) => ({ id: p.id, name: p.name, g: p.gravity })), { id: 'moon', name: 'the Moon', g: 0.166 }]; // prettier-ignore
function Weigh() {
  const [kg, setKg] = React.useState(70);
  const [id, setId] = React.useState('moon');
  const p = PLACES.find((x) => x.id === id)!;
  // A half-metre jump on Earth, with the same push.
  const jump = 0.5 / p.g;
  return (
    <Lab
      say={
        <>
          A bathroom scale that shows {kg} kg on Earth would show about{' '}
          <strong>{(kg * p.g).toFixed(1)} kg</strong> on {p.name}. A jump that lifts you half a
          metre here would lift you{' '}
          {jump >= 1 ? `${jump.toFixed(1)} metres` : `${Math.round(jump * 100)} centimetres`} there.
        </>
      }
      stage={
        <div className="flex w-full flex-col items-center gap-5 sm:flex-row sm:justify-center sm:gap-10">
          <Globe id={id} size={150} turn />
          <div className="text-center text-white" aria-hidden>
            <span className="block text-display tabular-nums">{(kg * p.g).toFixed(1)}</span>
            <span className="text-label font-normal">on the scale, in kg</span>
          </div>
        </div>
      }
    >
      <Range
        label="On Earth"
        min={20}
        max={150}
        value={kg}
        onChange={setKg}
        show={(n) => `${n} kg`}
      />{' '}
      {/* prettier-ignore */}
      <Pick
        label="Where"
        value={id}
        onChange={setId}
        options={PLACES.filter((x) => x.id !== 'earth').map(
          (x) => [x.id, x.name.replace('the ', '')] as const,
        )}
      />
    </Lab>
  );
}

// ─── geography: into the Earth ──────────────────────────────────────────────

const EARTH = [
  ['Crust', 30, 'The solid rock we live on. Under the continents it is about 30 kilometres thick, thinner than an apple’s skin for its size.', '#a3e635'],
  ['Mantle', 2930, 'Hot rock, about 2,900 kilometres of it. It creeps as slowly as fingernails grow and carries the continents along.', '#f97316'],
  ['Outer core', 5130, 'Liquid iron and nickel. Its movement makes the magnetic field that turns a compass.', '#facc15'],
  ['Inner core', 6380, 'A solid ball of iron and nickel. It is hot enough to melt, but the pressure keeps it solid.', '#fef9c3'],
] as const; // prettier-ignore
function Layers() {
  const [km, set] = React.useState(1200);
  const at = EARTH.findIndex(([, to]) => km <= to);
  const [name, , text] = EARTH[at < 0 ? 3 : at]!;
  const size = [150, 146, 82, 30];
  return (
    <Lab
      say={
        <>
          At {learnNumber(km)} kilometres you are in the <strong>{name.toLowerCase()}</strong>.{' '}
          {text}
        </>
      }
      stage={
        <svg viewBox="0 0 340 170" className="w-full max-w-xl" role="img" aria-label="Half of the Earth, cut open">
          {EARTH.map(([n, , , c], i) => (
            <path
              key={n}
              d={`M${170 - size[i]!} 160a${size[i]} ${size[i]} 0 0 1 ${size[i]! * 2} 0Z`}
              fill={c}
              opacity={n === name ? 1 : 0.42}
              className="transition-opacity duration-500"
            />
          ))}
          <path d="M170 160V8" stroke="#fff" strokeDasharray="3 5" strokeWidth="1.5" />
          <g className="lh-slide" style={{ transform: `translateY(${10 + (km / 6380) * 150}px)` }}>
            <circle cx="170" r="8" fill="#0f172a" stroke="#fff" strokeWidth="3" />
          </g>
          {EARTH.slice(1).map(([n], i) => (
            <text key={n} x="162" y={[60, 116, 152][i]} textAnchor="end" fontSize="11" fontWeight="500" fill="#0f172a">
              {n}
            </text>
          ))}
        </svg>
      }
    >
      <Range label="How deep" min={0} max={6380} step={10} value={km} onChange={set} show={(n) => `${learnNumber(n)} km`} /> {/* prettier-ignore */}
      <Pick
        label="Go to"
        value={name}
        onChange={(n) => set({ Crust: 20, Mantle: 1500, 'Outer core': 4000, 'Inner core': 6000 }[n])}
        options={EARTH.map(([n]) => [n, n] as const)}
      />
    </Lab>
  ); // prettier-ignore
}

// ─── history: Roman numbers ─────────────────────────────────────────────────

const ROMAN: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; // prettier-ignore
export function romanParts(n: number): [string, number][] {
  const out: [string, number][] = [];
  for (const [v, s] of ROMAN)
    while (n >= v) {
      out.push([s, v]);
      n -= v;
    }
  return out;
}
function Roman() {
  const [n, set] = React.useState(1994);
  const parts = romanParts(n);
  return (
    <Lab
      say={
        <>
          {parts.map(([s, v]) => `${s} is ${v}`).slice(0, 5).join(', ')}
          {parts.length > 5 ? ' and so on' : ''}. A smaller sign in front of a larger one is taken
          away, so <strong>IX is 9</strong> and XI is 11.
        </>
      } // prettier-ignore
      stage={
        <div className="flex flex-wrap items-center justify-center gap-2" role="img" aria-label={parts.map(([s]) => s).join('')}>
          {parts.map(([s, v], i) => (
            <span
              key={`${i}${s}`}
              className="lh-pop flex flex-col items-center rounded-lg border border-white/30 bg-[#d6c2a1] px-3 py-2 font-display font-bold text-[#3b2a16] shadow-lg"
            >
              <span className="text-display">{s}</span>
              <span className="text-meta">{v}</span>
            </span>
          ))}
        </div>
      } // prettier-ignore
    >
      <Range label="Number" min={1} max={3999} value={n} onChange={set} show={learnNumber} />
      <Pick
        label="Try one"
        value={n}
        onChange={set}
        options={[[4, '4'], [49, '49'], [476, '476'], [1789, '1789'], [new Date().getFullYear(), 'This year']]} // prettier-ignore
      />
    </Lab>
  );
}

// ─── AI: a neuron that learns ───────────────────────────────────────────────

type Dot = [x: number, y: number, warm: 1 | -1];
/** A cloud on each side of a line, a little mixed up in the middle; the same for everybody. */
const DOTS: Dot[] = Array.from({ length: 34 }, (_, i) => {
  const x = ((i * 137) % 100) / 100;
  const y = ((i * 61 + 13) % 100) / 100;
  return [x, y, x * 0.9 + y * 0.8 > 0.86 ? 1 : -1] as Dot;
}).filter(([x, y]) => Math.abs(x * 0.9 + y * 0.8 - 0.86) > 0.07);
const START = { w: [-0.7, 0.4, 0.1] as [number, number, number], seen: 0 };
const sum = (w: readonly number[], [x, y]: Dot) => w[0]! * x + w[1]! * y + w[2]!;
/** One look at every dot: whenever it is wrong, the line moves a little (the perceptron rule). */
export function perceptron(w: readonly [number, number, number], dots: Dot[] = DOTS) {
  let [a, b, c] = w;
  for (const d of dots)
    if (Math.sign(sum([a, b, c], d)) !== d[2]) {
      a += 0.12 * d[2] * d[0];
      b += 0.12 * d[2] * d[1];
      c += 0.12 * d[2];
    }
  return [a, b, c] as [number, number, number];
}
function Neuron() {
  const [s, set] = React.useState(START);
  const wrong = DOTS.filter((d) => Math.sign(sum(s.w, d)) !== d[2]).length;
  // Where the line crosses the picture, far outside on both ends.
  const [a, b, c] = s.w;
  const y = (x: number) => (Math.abs(b) < 1e-6 ? 0 : -(a * x + c) / b);
  return (
    <Lab
      say={
        wrong ? (
          <>
            {s.seen ? `After ${s.seen} ${s.seen === 1 ? 'look' : 'looks'} at the examples it` : 'It'}{' '}
            still gets <strong>{wrong} of {DOTS.length}</strong> wrong. Nobody tells it the rule: every
            mistake just moves the line a little.
          </>
        ) : (
          <>
            <strong>Learned.</strong> After {s.seen} looks it sorts all {DOTS.length} examples. Today’s
            networks do this with billions of numbers instead of three.
          </>
        )
      } // prettier-ignore
      stage={
        <svg viewBox="0 0 300 220" className="w-full max-w-lg" role="img" aria-label={`Dots in two colours and a line between them. ${wrong} are on the wrong side.`}>
          <clipPath id="lh-neuron"><rect width="300" height="220" rx="12" /></clipPath>
          <rect width="300" height="220" rx="12" fill="#fff" opacity=".08" />
          <g clipPath="url(#lh-neuron)">
            <path d={`M${-300} ${y(-1) * 220}L600 ${y(2) * 220}`} stroke="var(--lh-bright)" strokeWidth="5" strokeLinecap="round" />
            {DOTS.map((d, i) => {
              const ok = Math.sign(sum(s.w, d)) === d[2];
              return (
                <g key={i}>
                  <circle cx={d[0] * 280 + 10} cy={d[1] * 200 + 10} r="8" fill={d[2] > 0 ? '#fbbf24' : '#67e8f9'} />
                  {ok ? null : <circle cx={d[0] * 280 + 10} cy={d[1] * 200 + 10} r="12" fill="none" stroke="#fff" strokeWidth="2.5" />}
                </g>
              );
            })}
          </g>
        </svg>
      } // prettier-ignore
    >
      <p className="text-body text-text">
        This machine should draw a line between yellow and blue dots. Rings mark its mistakes.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          className="lh-fill hover:opacity-90"
          disabled={!wrong}
          onClick={() => set({ w: perceptron(s.w), seen: s.seen + 1 })}
        >
          <Play aria-hidden /> Look at the examples
        </Button>
        <Button variant="secondary" onClick={() => set(START)}>
          Forget everything
        </Button>
      </div>
    </Lab>
  );
}

// ─── body: the heart ────────────────────────────────────────────────────────

function Heart() {
  const [bpm, set] = React.useState(70);
  const day = bpm * 1440;
  return (
    <Lab
      say={
        <>
          At {bpm} beats a minute a heart beats <strong>{learnNumber(day)}</strong> times a day and
          about {learnNumber(Math.round((day * 365.25) / 1e6))} million times a year.
        </>
      }
      stage={
        <svg viewBox="0 0 220 200" className="h-64" role="img" aria-label="A beating heart" style={{ '--beat': `${60 / bpm}s` } as React.CSSProperties}>
          <g className="lh-lab-beat">
            <path d="M110 178C28 128 30 52 74 48c18-2 30 10 36 24 6-14 18-26 36-24 44 4 46 80-36 130Z" fill="#fb7185" stroke="#fff" strokeWidth="4" />
            <path d="M96 60C92 30 112 16 134 22M120 62c0-18 14-26 30-22" fill="none" stroke="#fecdd3" strokeWidth="12" strokeLinecap="round" />
            <path d="M80 82c-10 22 4 48 28 66M132 84c10 18 4 38-10 54" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="5" strokeLinecap="round" />
          </g>
        </svg>
      } // prettier-ignore
    >
      <Range label="Beats a minute" min={40} max={180} value={bpm} onChange={set} />
      <Tap onRate={set} />
      <p className="text-meta font-normal text-text-subtle">
        For curiosity only. This is not a medical measurement.
      </p>
    </Lab>
  );
}
/** Press along with your pulse; the last few presses make the rate. */
function Tap({ onRate }: { onRate: (n: number) => void }) {
  const times = React.useRef<number[]>([]);
  const [n, setN] = React.useState(0);
  return (
    <Button
      variant="secondary"
      onClick={(e) => {
        const last = times.current.at(-1);
        times.current = last && e.timeStamp - last < 2500 ? [...times.current.slice(-7), e.timeStamp] : [e.timeStamp]; // prettier-ignore
        const t = times.current;
        setN(t.length);
        if (t.length > 3)
          onRate(Math.min(180, Math.max(40, Math.round((60_000 * (t.length - 1)) / (t.at(-1)! - t[0]!))))); // prettier-ignore
      }}
    >
      {n > 3 ? 'Keep pressing with your pulse' : 'Feel your pulse and press along'}
    </Button>
  );
}

// ─── nature: a hummingbird ──────────────────────────────────────────────────

function Wings() {
  const [slow, set] = React.useState(40);
  const rate = 70 / slow;
  const wing = (side: 1 | -1) => (
    <path
      className="lh-lab-flap"
      style={{ '--side': side, transformOrigin: side > 0 ? '0% 100%' : '100% 100%' } as React.CSSProperties} // prettier-ignore
      d={side > 0 ? 'M150 104c22-54 70-66 104-62-8 34-46 66-100 70Z' : 'M134 102C112 48 70 36 38 44c10 32 44 60 92 68Z'}
      fill="#bef264"
      fillOpacity=".88"
      stroke="#fff"
      strokeWidth="2"
    />
  ); // prettier-ignore
  return (
    <Lab
      say={
        <>
          In real life the wings beat about 70 times a second. Shown {slow} times slower, you see{' '}
          <strong>{rate >= 10 ? Math.round(rate) : rate.toFixed(1)} beats a second</strong>. While
          you read this sentence, about five seconds, the bird makes some 350.
        </>
      }
      stage={
        <svg viewBox="0 0 300 200" className="w-full max-w-md" role="img" aria-label="A hummingbird in the air" style={{ '--beat': `${1 / rate / 2}s` } as React.CSSProperties}>
          {wing(-1)}
          <path d="M142 70c-14 6-20 24-16 44 4 22 12 34 22 62 8-26 18-42 20-62 2-18-6-38-16-44Z" fill="#16a34a" stroke="#fff" strokeWidth="2" />
          <path d="M134 96c6 12 22 12 30 0-2-14-10-22-16-24-6 2-12 10-14 24Z" fill="#e11d48" />
          <circle cx="148" cy="62" r="17" fill="#15803d" stroke="#fff" strokeWidth="2" />
          <path d="M162 56 216 38 164 64Z" fill="#111827" />
          <circle cx="154" cy="58" r="3.4" fill="#fff" />
          {wing(1)}
        </svg>
      } // prettier-ignore
    >
      <Range
        label="Slow motion"
        min={10}
        max={200}
        step={5}
        value={slow}
        onChange={set}
        show={(n) => `${n} times slower`}
      />{' '}
      {/* prettier-ignore */}
    </Lab>
  );
}

// ─── ocean: a dive ──────────────────────────────────────────────────────────

const SEA: [number, string, string][] = [
  [200, 'the sunlight zone', 'There is enough light for plants here, and most of the sea life we know.'],
  [1000, 'the twilight zone', 'Only a faint blue glow is left. Many animals make their own light.'],
  [4000, 'the midnight zone', 'No sunlight ever reaches this far. It is just above freezing.'],
  [6000, 'the abyss', 'The wide floor of much of the ocean: pitch dark, cold and very quiet.'],
  [11000, 'the trenches', 'The deepest cuts in the sea floor. Only a few people have ever been here.'],
]; // prettier-ignore
const MARKS: [number, string][] = [[828, 'Burj Khalifa, upside down'], [3682, 'Average depth of the ocean'], [8849, 'Everest, upside down'], [10935, 'Challenger Deep, the deepest point']]; // prettier-ignore
function Dive() {
  const [m, set] = React.useState(150);
  const [, name, text] = SEA.find(([to]) => m <= to)!;
  const light = Math.max(0, 1 - m / 1000);
  // Every ten metres of water press about as hard as the whole air above us.
  const bar = Math.round(m / 10) + 1;
  return (
    <Lab
      say={
        <>
          At {learnNumber(m)} metres you are in <strong>{name}</strong>. {text} The water presses on
          you about {learnNumber(bar)} times as hard as the air at the beach.
        </>
      }
      stage={
        <svg viewBox="0 0 320 240" className="w-full max-w-lg overflow-hidden rounded-xl" role="img" aria-label={`A submarine ${m} metres down`}>
          <rect width="320" height="240" fill="#020617" />
          <rect width="320" height="240" fill="#0ea5e9" opacity={light} />
          <g className="lh-slide" style={{ transform: `translateY(${-(m / 11000) * 760}px)` }}>
            {MARKS.map(([d, t]) => (
              <g key={d} transform={`translate(0 ${120 + (d / 11000) * 760})`}>
                <path d="M0 0h320" stroke="#fff" strokeOpacity=".5" strokeDasharray="4 6" />
                <text x="312" y="-6" textAnchor="end" fontSize="11" fill="#fff">{t}</text>
              </g>
            ))}
            <path d="M0 120q20-10 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0" fill="none" stroke="#fff" strokeWidth="3" />
            <path d="M0 885l40-14 50 10 60-16 70 14 60-10 40 12v60H0Z" fill="#78716c" />
          </g>
          <g transform="translate(74 128)">
            <path d="M30 6 190 -34V46Z" fill="#fde68a" opacity={0.08 + (1 - light) * 0.24} />
            <rect x="-30" y="-14" width="62" height="32" rx="16" fill="#ff9a76" stroke="#fff" strokeWidth="2.5" />
            <path d="M-14-14v-10h20v10M-30 2h-10M-40-8v20" stroke="#fff" strokeWidth="4" fill="none" />
            <circle cx="14" cy="2" r="7" fill="#e0f2fe" stroke="#fff" strokeWidth="2" />
          </g>
        </svg>
      } // prettier-ignore
    >
      <Range
        label="Depth"
        min={0}
        max={10935}
        step={5}
        value={m}
        onChange={set}
        show={(n) => `${learnNumber(n)} m`}
      />{' '}
      {/* prettier-ignore */}
      <Pick
        label="Go to"
        value={m}
        onChange={set}
        options={[[100, '100 m'], [800, '800 m'], [3680, 'Average'], [10935, 'The deepest point']]}
      />
    </Lab>
  );
}

// ─── mind: the Stroop test ──────────────────────────────────────────────────

const INKS = [['red', '#f87171'], ['blue', '#60a5fa'], ['green', '#4ade80'], ['yellow', '#fde047']] as const; // prettier-ignore
const STROOP = 8;
/** Eight words that match their ink, then eight that don't. */
const words = () => {
  let was = -1;
  const pick = (not: number[]) => {
    const l = [0, 1, 2, 3].filter((i) => !not.includes(i));
    return l[Math.floor(Math.random() * l.length)]!;
  };
  return Array.from({ length: STROOP * 2 }, (_, i) => {
    const ink = pick([was]);
    was = ink;
    return { ink, word: i < STROOP ? ink : pick([ink]) };
  });
};
function Stroop() {
  const [run, setRun] = React.useState<{ list: ReturnType<typeof words>; at: number; ms: number[]; miss: number } | null>(null); // prettier-ignore
  const from = React.useRef(0);
  const done = run && run.at === STROOP * 2;
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length / 1000;
  const [easy, hard] = done ? [mean(run.ms.slice(0, STROOP)), mean(run.ms.slice(STROOP))] : [0, 0];
  const now = run && !done ? run.list[run.at]! : null;
  const start = (e: React.SyntheticEvent) => {
    from.current = e.timeStamp;
    setRun({ list: words(), at: 0, ms: [], miss: 0 });
  };
  return (
    <Lab
      say={
        done ? (
          <>
            Matching words took you {easy.toFixed(2)} seconds each, the others{' '}
            <strong>{hard.toFixed(2)}</strong>.{' '}
            {hard > easy
              ? 'Reading the word got in the way, as it does for nearly everybody.'
              : 'You were not slowed down this time. Try again: most people are.'}
            {run.miss ? ` Wrong presses: ${run.miss}.` : ''}
          </>
        ) : now ? (
          <>Name the colour of the ink. Do not read the word.</>
        ) : (
          <>You will see {STROOP * 2} words. Press the colour they are printed in, as fast as you can.</>
        )
      } // prettier-ignore
      stage={
        now ? (
          <p key={run!.at} className="lh-pop rounded-3xl bg-black/45 px-10 py-8 text-display-lg uppercase" style={{ color: INKS[now.ink]![1] }}>
            <span aria-hidden>{INKS[now.word]![0]}</span>
            <span className="sr-only">
              The word {INKS[now.word]![0]}, printed in {INKS[now.ink]![0]}
            </span>
          </p>
        ) : done ? (
          <div className="flex h-52 items-end gap-8 text-center text-white" aria-hidden>
            {([['Same', easy], ['Different', hard]] as const).map(([t, v]) => (
              <div key={t} className="flex h-full w-24 flex-col justify-end">
                <span className="text-h3 tabular-nums">{v.toFixed(2)} s</span>
                <span className="rounded-t-xl bg-[var(--lh-bright)]" style={{ height: `${(v / Math.max(easy, hard)) * 64}%` }} />
                <span className="mt-1 text-label">{t}</span>
              </div>
            ))}
          </div>
        ) : (
          <p aria-hidden className="space-x-3 text-h1">
            {[[0, 1], [2, 3], [1, 0]].map(([w, i]) => <span key={w} style={{ color: INKS[i!]![1] }}>{INKS[w!]![0]}</span>)}
          </p>
        )
      } // prettier-ignore
    >
      {now ? (
        <div className="grid grid-cols-2 gap-2">
          {INKS.map(([name], i) => (
            <Button
              key={name}
              variant="secondary"
              size="lg"
              className="capitalize"
              onClick={(e) => {
                if (i !== now.ink) return setRun({ ...run!, miss: run!.miss + 1 });
                const ms = e.timeStamp - from.current;
                from.current = e.timeStamp;
                setRun({ ...run!, at: run!.at + 1, ms: [...run!.ms, ms] });
              }}
            >
              {name}
            </Button>
          ))}
        </div>
      ) : (
        <Button size="lg" className="lh-fill hover:opacity-90" onClick={start}>
          <Play aria-hidden /> {done ? 'Try again' : 'Start'}
        </Button>
      )}
    </Lab>
  );
}

// ─── business: break-even ───────────────────────────────────────────────────

function Even() {
  const [fixed, setFixed] = React.useState(2000);
  const [price, setPrice] = React.useState(25);
  const [cost, setCost] = React.useState(10);
  const each = price - cost;
  const need = each > 0 ? Math.ceil(fixed / each) : 0;
  const top = need ? need * 2 : 100;
  const most = Math.max(price * top, fixed + cost * top);
  const y = (v: number) => 170 - (v / most) * 150;
  return (
    <Lab
      say={
        need ? (
          <>
            Each sale leaves {each}. {money(fixed)} divided by {each} makes{' '}
            <strong>{money(need)} sales</strong> to break even. Every one after that is profit.
          </>
        ) : (
          <>Each sale costs as much as it brings in, or more. Selling more will never help.</>
        )
      }
      stage={
        <svg viewBox="0 0 320 196" className="w-full max-w-lg" role="img" aria-label="Income and costs, by number of sales">
          {need ? <path d={`M160 ${y(price * need)}L310 ${y(price * top)}V${y(fixed + cost * top)}Z`} fill="#4ade80" opacity=".35" /> : null}
          <path d="M10 10V170H312" stroke="#fff" strokeWidth="2" fill="none" />
          <path d={`M10 ${y(fixed)}L310 ${y(fixed + cost * top)}`} stroke="#fff" strokeWidth="5" strokeLinecap="round" />
          <path d={`M10 170L310 ${y(price * top)}`} stroke="var(--lh-bright)" strokeWidth="5" strokeLinecap="round" />
          {need ? (
            <>
              <path d={`M160 ${y(price * need)}V170`} stroke="#fff" strokeDasharray="4 4" />
              <circle cx="160" cy={y(price * need)} r="8" fill="#0f172a" stroke="#fff" strokeWidth="3" />
              <text x="160" y="188" textAnchor="middle" fontSize="13" fontWeight="500" fill="#fff">{money(need)} sales</text>
            </>
          ) : null}
        </svg>
      } // prettier-ignore
    >
      <Range
        label="Fixed costs, such as rent"
        min={200}
        max={10000}
        step={100}
        value={fixed}
        onChange={setFixed}
        show={money}
      />{' '}
      {/* prettier-ignore */}
      <Range label="Price of one" min={2} max={100} value={price} onChange={setPrice} />
      <Range label="What one costs you" min={1} max={99} value={cost} onChange={setCost} />
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-label font-normal text-text-muted">
        <span>Rising from zero: income.</span>
        <span>White line: all costs.</span>
        <span>Green: profit.</span>
      </p>
    </Lab>
  );
}

// ─── finance: money that grows ──────────────────────────────────────────────

function Grow() {
  const [rate, setRate] = React.useState(6);
  const [years, setYears] = React.useState(30);
  const at = (n: number) => 1000 * (1 + rate / 100) ** n;
  const end = at(years);
  const plain = 1000 + 10 * rate * years;
  const bars = Math.min(years, 30);
  return (
    <Lab
      say={
        <>
          1,000 at {rate}% becomes <strong>{money(end)}</strong> after {years}{' '}
          {years === 1 ? 'year' : 'years'}. Without interest on the interest it would be{' '}
          {money(plain)}. By the rule of 72 it doubles about every {Math.round(72 / rate)} years.
        </>
      }
      stage={
        <svg viewBox="0 0 320 190" className="w-full max-w-lg" role="img" aria-label={`Growing from 1,000 to ${money(end)}`}>
          {Array.from({ length: bars + 1 }, (_, i) => {
            const n = (i / bars) * years;
            const w = 300 / (bars + 1);
            const h = (at(n) / end) * 165;
            const p = ((1000 + 10 * rate * n) / end) * 165;
            return (
              <g key={i}>
                <rect x={10 + i * w} y={180 - h} width={w * 0.78} height={h} rx="2" fill="var(--lh-bright)" />
                <rect x={10 + i * w} y={180 - p} width={w * 0.78} height={p} rx="2" fill="#fff" opacity=".75" />
              </g>
            );
          })}
        </svg>
      } // prettier-ignore
    >
      <Range
        label="Interest a year"
        min={1}
        max={15}
        value={rate}
        onChange={setRate}
        show={(n) => `${n}%`}
      />{' '}
      {/* prettier-ignore */}
      <Range label="Years" min={1} max={50} value={years} onChange={setYears} />
      <p className="text-label font-normal text-text-muted">
        White is your money with plain interest. The gold on top is interest earning interest. Real
        rates change from year to year; this is a sum, not advice.
      </p>
    </Lab>
  );
}

// ─── maths: the sunflower ───────────────────────────────────────────────────

const GOLDEN = 137.508;
function Spiral() {
  const [deg, set] = React.useState(120);
  const near = Math.abs(deg - GOLDEN) < 0.35;
  return (
    <Lab
      say={
        near ? (
          <>
            <strong>That is it.</strong> At about 137.5 degrees, the golden angle, no seed stands in
            another’s way. Sunflowers grow this pattern.
          </>
        ) : (
          <>
            Each seed is turned {deg.toFixed(1)} degrees from the one before.{' '}
            {Number.isInteger(360 / deg) || deg === 144 || deg === 135
              ? 'That is a neat part of a circle, so the seeds line up in spokes and waste the space between.'
              : 'Look for gaps, and find the angle that leaves none.'}
          </>
        )
      }
      stage={
        <svg viewBox="-110 -110 220 220" className="h-72 max-w-full md:h-80" role="img" aria-label="Seeds around a middle point">
          {Array.from({ length: 320 }, (_, i) => {
            const r = 5.6 * Math.sqrt(i + 0.5);
            const a = (i * deg * Math.PI) / 180;
            return <circle key={i} cx={r * Math.cos(a)} cy={r * Math.sin(a)} r={1.7 + i / 210} fill={near ? '#fbbf24' : i % 2 ? '#7dd3fc' : '#fff'} />;
          })}
        </svg>
      } // prettier-ignore
    >
      <Range
        label="Turn between two seeds"
        min={80}
        max={180}
        step={0.1}
        value={deg}
        onChange={(n) => set(Math.round(n * 10) / 10)}
        show={(n) => `${n.toFixed(1)}°`}
      />{' '}
      {/* prettier-ignore */}
      <Pick
        label="Try one"
        value={deg}
        onChange={set}
        options={[[90, '90°'], [120, '120°'], [137.5, '137.5°'], [144, '144°']]}
      />
    </Lab>
  );
}

// ─── cultures: hello ────────────────────────────────────────────────────────

const HELLO = [
  ['hi', 'नमस्ते', 'namaste', 'Hindi'], ['ar', 'مرحبا', 'marhaban', 'Arabic'], ['sw', 'Hujambo', 'hoo-jam-bo', 'Swahili'],
  ['ja', 'こんにちは', 'konnichiwa', 'Japanese'], ['es', 'Hola', 'oh-la', 'Spanish'], ['zh', '你好', 'nǐ hǎo', 'Mandarin Chinese'],
  ['el', 'Γεια σας', 'ya sas', 'Greek'], ['ko', '안녕하세요', 'annyeonghaseyo', 'Korean'], ['pt', 'Olá', 'oh-la', 'Portuguese'],
  ['ta', 'வணக்கம்', 'vanakkam', 'Tamil'], ['fr', 'Bonjour', 'bon-zhoor', 'French'], ['tr', 'Merhaba', 'mer-ha-ba', 'Turkish'],
] as const; // prettier-ignore
function Hello() {
  const [i, set] = React.useState(0);
  const [mute, setMute] = React.useState(false);
  const [lang, text, said, name] = HELLO[i]!;
  // Some browsers only have their voices after the first question.
  React.useEffect(() => void window.speechSynthesis?.getVoices(), []);
  return (
    <Lab
      say={
        <>
          In {name} you can greet somebody with <strong lang={lang}>{text}</strong>, said roughly
          like “{said}”.{mute ? ` This device has no ${name} voice, so it can’t say it aloud.` : ''}
        </>
      }
      stage={
        <div key={lang} className="lh-pop text-center text-white">
          <p lang={lang} dir="auto" className="text-display-lg">
            {text}
          </p>
          <p className="mt-2 text-h3 text-white/90">{said}</p>
        </div>
      }
    >
      <Pick
        label="Language"
        value={lang}
        onChange={(l) => {
          set(HELLO.findIndex((h) => h[0] === l));
          setMute(false);
        }}
        options={HELLO.map((h) => [h[0], h[3]] as const)}
      />
      <Button className="lh-fill hover:opacity-90" onClick={() => setMute(!speak(text, lang))}>
        <Volume2 aria-hidden /> Hear it
      </Button>
    </Lab>
  );
}

// ─── inventions: Morse code ─────────────────────────────────────────────────

const MORSE: Record<string, string> = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.' }; // prettier-ignore
/** In units of one dot: how long the lamp is on, and then off. */
export function morseBeats(text: string): [on: number, off: number, letter: number][] {
  const out: [number, number, number][] = [];
  [...text.toUpperCase()].forEach((ch, i) => {
    const code = MORSE[ch];
    if (!code) {
      if (out.length) out.at(-1)![1] = 7;
      return;
    }
    for (const s of code) out.push([s === '-' ? 3 : 1, 1, i]);
    out.at(-1)![1] = 3;
  });
  return out;
}
const UNIT = 110;
function Morse() {
  const [text, set] = React.useState('Hello');
  const [at, setAt] = React.useState(-1);
  const [on, setOn] = React.useState(false);
  const [sound, setSound] = React.useState(true);
  const stop = React.useRef(() => {});
  React.useEffect(() => () => stop.current(), []);
  const send = () => {
    stop.current();
    const beats = morseBeats(text);
    let audio: AudioContext | null = null;
    const timers: number[] = [];
    if (sound && typeof AudioContext !== 'undefined') audio = new AudioContext();
    let t = 0;
    for (const [long, off, letter] of beats) {
      timers.push(
        window.setTimeout(() => {
          setAt(letter);
          setOn(true);
        }, t),
        window.setTimeout(() => setOn(false), t + long * UNIT),
      );
      if (audio) {
        const o = audio.createOscillator();
        const g = audio.createGain();
        const s = audio.currentTime + 0.05 + t / 1000;
        const e = s + (long * UNIT) / 1000;
        o.frequency.value = 600;
        // Soft edges, or every dot would click.
        g.gain.setValueAtTime(0, s);
        g.gain.linearRampToValueAtTime(0.12, s + 0.01);
        g.gain.setValueAtTime(0.12, e - 0.01);
        g.gain.linearRampToValueAtTime(0, e);
        o.connect(g).connect(audio.destination);
        o.start(s);
        o.stop(e);
      }
      t += (long + off) * UNIT;
    }
    const end = () => {
      timers.forEach((x) => window.clearTimeout(x));
      void audio?.close();
      audio = null;
      setAt(-1);
      setOn(false);
    };
    timers.push(window.setTimeout(end, t));
    stop.current = end;
  };
  const letters = [...text.toUpperCase()].filter((c) => MORSE[c] || c === ' ');
  return (
    <Lab
      say={
        <>
          A line is three times as long as a dot. The commonest letters have the shortest signs:{' '}
          <strong>E is one dot</strong> and T is one line.
        </>
      }
      stage={
        <div className="flex w-full flex-col items-center gap-5">
          <span
            aria-hidden
            className={cn(
              'block size-20 rounded-full border-4 border-white/60 transition-colors duration-75',
              on ? 'bg-[var(--lh-bright)] shadow-[0_0_60px_18px_var(--lh-bright)]' : 'bg-black/30',
            )}
          />
          <ul
            className="flex flex-wrap justify-center gap-2"
            aria-label="The message in Morse code"
          >
            {letters.map((c, i) => (
              <li
                key={i}
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-center text-white transition-colors',
                  c === ' ' ? 'w-3' : at === i ? 'bg-white/35' : 'bg-white/12',
                )}
              >
                <span className="block text-label">{c}</span>
                <span className="block text-h3 leading-none tracking-widest">
                  {MORSE[c]?.replaceAll('.', '·').replaceAll('-', '–')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      }
    >
      <label className="block text-label text-text">
        Your message
        <input
          value={text}
          maxLength={18}
          onChange={(e) => {
            stop.current();
            set(e.target.value.replace(/[^a-z0-9 ]/gi, ''));
          }}
          className="mt-1.5 h-11 w-full rounded-xl border border-input-border bg-input px-3 text-body text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <Button className="lh-fill hover:opacity-90" onClick={send} disabled={!text.trim()}>
          <Play aria-hidden /> Send it
        </Button>
        <label className="flex items-center gap-2 text-label text-text">
          <input
            type="checkbox"
            checked={sound}
            onChange={(e) => setSound(e.target.checked)}
            className="size-4 accent-[var(--lh-accent)]"
          />
          With sound
        </label>
      </div>
    </Lab>
  );
}

// ─── general knowledge: leap years ──────────────────────────────────────────

export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
function Leap() {
  const [y, set] = React.useState(1900);
  const rules: [string, boolean, string][] = [
    ['Can it be divided by 4?', y % 4 === 0, 'If not, it is an ordinary year.'],
    ['Can it be divided by 100?', y % 100 === 0, 'If so, it is ordinary after all, unless…'],
    ['Can it be divided by 400?', y % 400 === 0, '…it also passes this one.'],
  ];
  const last = y % 4 ? 0 : y % 100 ? 1 : 2;
  const leap = isLeap(y);
  return (
    <Lab
      say={
        <>
          {y} {leap ? 'has' : 'has only'} <strong>{leap ? 366 : 365} days</strong>.{' '}
          {leap ? `29 February ${y} is a ${new Date(Date.UTC(y, 1, 29)).toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' })}.` : 'February ends on the 28th.'}{' '}
          The rules keep the calendar in step with the Sun.
        </>
      } // prettier-ignore
      stage={
        <ol className="w-full max-w-md space-y-3">
          {rules.map(([ask, yes, note], i) => (
            <li
              key={ask}
              className={cn(
                'flex items-center gap-4 rounded-2xl bg-white/12 p-4 text-white transition-opacity duration-500',
                i > last && 'opacity-35',
              )}
            >
              <span
                className={cn(
                  'flex size-10 shrink-0 items-center justify-center rounded-full',
                  i > last ? 'bg-white/15' : yes ? 'bg-[#15803d]' : 'bg-[#be123c]',
                )}
              >
                {i > last ? null : yes ? <Check aria-label="Yes" /> : <X aria-label="No" />}
              </span>
              <span>
                <span className="block text-body font-semibold">{ask}</span>
                <span className="block text-label font-normal text-white/90">{note}</span>
              </span>
            </li>
          ))}
        </ol>
      }
    >
      <Range label="Year" min={1600} max={2400} value={y} onChange={set} />
      <Pick
        label="Try one"
        value={y}
        onChange={set}
        options={[[1900, '1900'], [2000, '2000'], [2024, '2024'], [2100, '2100'], [new Date().getFullYear() + 1, 'Next year']]} // prettier-ignore
      />
    </Lab>
  );
}

// ─── future: a qubit ────────────────────────────────────────────────────────

function Qubit() {
  const [part, set] = React.useState(50);
  const [seen, setSeen] = React.useState<[zero: number, one: number]>([0, 0]);
  const [last, setLast] = React.useState<0 | 1 | null>(null);
  const n = seen[0] + seen[1];
  const measure = (times: number) => {
    let one = 0;
    for (let i = 0; i < times; i++) one += +(Math.random() * 100 < part);
    setSeen(([a, b]) => [a + times - one, b + one]);
    setLast(times > 1 ? null : (one as 0 | 1));
  };
  // The arrow's height shows the mix: up is 0, down is 1.
  const tip = Math.acos(1 - part / 50);
  return (
    <Lab
      say={
        n ? (
          <>
            {last === null ? '' : <>This time it was <strong>{last}</strong>. </>}
            In {learnNumber(n)} {n === 1 ? 'measurement' : 'measurements'} you got 1 in{' '}
            {Math.round((seen[1] / n) * 100)}% of them. Nobody can foretell a single one, only the share
            of many.
          </>
        ) : (
          <>Before you look, the qubit is a mix of 0 and 1. Measure it and it has to choose.</>
        )
      } // prettier-ignore
      stage={
        <div className="flex w-full flex-wrap items-center justify-center gap-8">
          <svg viewBox="-80 -92 160 184" className="h-56" role="img" aria-label={`A mix with ${part}% of 1`}>
            <circle r="64" fill="#fff" fillOpacity=".08" stroke="#fff" strokeWidth="2.5" />
            <ellipse rx="64" ry="18" fill="none" stroke="#fff" strokeOpacity=".45" strokeDasharray="4 5" />
            <text y="-72" textAnchor="middle" fontSize="16" fontWeight="500" fill="#fff">0</text>
            <text y="86" textAnchor="middle" fontSize="16" fontWeight="500" fill="#fff">1</text>
            <path d={`M0 0L${Math.sin(tip) * 62} ${-Math.cos(tip) * 62}`} stroke="var(--lh-bright)" strokeWidth="6" strokeLinecap="round" />
            <circle cx={Math.sin(tip) * 62} cy={-Math.cos(tip) * 62} r="8" fill="var(--lh-bright)" />
          </svg>
          <div className="flex h-52 items-end gap-4 text-center text-white" aria-hidden>
            {seen.map((v, i) => (
              <div key={i} className="flex h-full w-16 flex-col justify-end">
                <span className="text-label tabular-nums">{learnNumber(v)}</span>
                <span className="rounded-t-lg bg-white/80" style={{ height: `${n ? (v / n) * 74 : 0}%` }} />
                <span className="mt-1 border-t border-white/60 pt-1 text-h3">{i}</span>
              </div>
            ))}
          </div>
        </div>
      } // prettier-ignore
    >
      <Range
        label="How much of 1 is in the mix"
        min={0}
        max={100}
        value={part}
        onChange={(p) => {
          set(p);
          setSeen([0, 0]);
          setLast(null);
        }}
        show={(p) => `${p}%`}
      />
      <div className="flex flex-wrap gap-2">
        <Button className="lh-fill hover:opacity-90" onClick={() => measure(1)}>
          Measure once
        </Button>
        <Button variant="secondary" onClick={() => measure(1000)}>
          Measure 1,000 times
        </Button>
      </div>
    </Lab>
  );
}

// ─── environment: change the bulb ───────────────────────────────────────────

function Led() {
  const [bulbs, setBulbs] = React.useState(10);
  const [hours, setHours] = React.useState(3);
  const [lit, setLit] = React.useState(true);
  const old = (bulbs * 60 * hours * 365) / 1000;
  const now = old * 0.25;
  return (
    <Lab
      say={
        <>
          {bulbs} old 60-watt {bulbs === 1 ? 'bulb' : 'bulbs'} for {hours}{' '}
          {hours === 1 ? 'hour' : 'hours'} a day use {learnNumber(Math.round(old))} kilowatt-hours a
          year. LED lamps need at least 75% less, so <strong>{learnNumber(Math.round(now))} or less</strong>. That
          saves {learnNumber(Math.round(old - now))} a year.
        </>
      } // prettier-ignore
      stage={
        <div className="w-full max-w-md space-y-5 text-white">
          <div className="flex justify-center gap-10">
            {(['Old bulb', 'LED'] as const).map((t, i) => (
              <button key={t} type="button" onClick={() => setLit(!lit)} aria-label={`${t}: switch the light ${lit ? 'off' : 'on'}`} className="rounded-2xl p-2 text-center focus-visible:outline-2 focus-visible:outline-white">
                <svg viewBox="0 0 80 110" className="h-28" aria-hidden>
                  <circle cx="40" cy="42" r="38" fill="#fde68a" opacity={lit ? 0.35 : 0} />
                  <path d="M40 12c-18 0-28 13-28 28 0 14 9 19 12 32h32c3-13 12-18 12-32 0-15-10-28-28-28Z" fill={lit ? (i ? '#fff' : '#fcd34d') : '#94a3b8'} />
                  <path d="M26 78h28v8H26ZM28 88h24v8H28Z" fill="#cbd5e1" />
                </svg>
                <span className="block text-label">{t}</span>
              </button>
            ))}
          </div>
          {([['Old bulbs', 1, '#fcd34d'], ['LED', 0.25, '#5eead4']] as const).map(([t, p, c]) => (
            <div key={t}>
              <p className="flex justify-between text-label"><span>{t}</span><span className="tabular-nums">{learnNumber(Math.round(old * p))} kWh</span></p>
              <span className="mt-1 block h-4 rounded-full bg-white/15">
                <span className="lh-slide block h-full origin-left rounded-full" style={{ width: '100%', background: c, transform: `scaleX(${p})` }} />
              </span>
            </div>
          ))}
        </div>
      } // prettier-ignore
    >
      <Range label="Bulbs at home" min={1} max={40} value={bulbs} onChange={setBulbs} />
      <Range label="Hours a day" min={1} max={12} value={hours} onChange={setHours} />
    </Lab>
  );
}

// ─── growth: a pace to speak at ─────────────────────────────────────────────

const SPEECH = 'Good evening. I would like to tell you one thing today, and I hope you will remember it tomorrow. People do not listen with their ears alone. They listen with their patience. When we rush, we ask them to run after us. When we pause, we give them time to think. So breathe, look at one friendly face, and say the next sentence as if you had all the time in the world.'.split(' '); // prettier-ignore
function Pace() {
  const [wpm, set] = React.useState(140);
  const [at, setAt] = React.useState(0);
  const [going, setGoing] = React.useState(false);
  const row = React.useRef<HTMLParagraphElement>(null);
  React.useEffect(() => {
    if (!going) return;
    const t = setInterval(
      () =>
        setAt((n) => {
          if (n + 1 < SPEECH.length) return n + 1;
          setGoing(false);
          return n;
        }),
      60_000 / wpm,
    );
    return () => clearInterval(t);
  }, [going, wpm]);
  const end = at === SPEECH.length - 1;
  return (
    <Lab
      say={
        <>
          At {wpm} words a minute this speech of {SPEECH.length} words takes{' '}
          <strong>{Math.round((SPEECH.length / wpm) * 60)} seconds</strong>.{' '}
          {wpm < 120
            ? 'That is slow and solemn.'
            : wpm <= 160
              ? 'That is a good pace for a talk.'
              : 'That is fast: listeners may start to lose you.'}
        </>
      }
      stage={
        <p ref={row} className="max-w-xl text-h3 font-normal leading-relaxed text-white">
          {SPEECH.map((w, i) => (
            <span
              key={i}
              className={cn(
                'rounded px-0.5 transition-colors',
                i === at && (going || at) ? 'bg-[var(--lh-bright)] text-black' : i < at ? 'text-white' : 'text-white/70', // prettier-ignore
              )}
            >
              {w}{' '}
            </span>
          ))}
        </p>
      }
    >
      <Range
        label="Pace"
        min={80}
        max={240}
        step={5}
        value={wpm}
        onChange={set}
        show={(n) => `${n} words a minute`}
      />{' '}
      {/* prettier-ignore */}
      <div className="flex flex-wrap gap-2">
        <Button
          className="lh-fill hover:opacity-90"
          onClick={() => {
            if (end) setAt(0);
            setGoing(!going);
          }}
        >
          {going ? <Pause aria-hidden /> : <Play aria-hidden />}
          {going ? 'Pause' : 'Read aloud with it'}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setGoing(false);
            setAt(0);
          }}
        >
          <Eraser aria-hidden /> From the start
        </Button>
      </div>
    </Lab>
  );
}

const LABS: Record<LearnSubjectId, () => React.ReactNode> = {
  'sub-science': Light, 'sub-space': Weigh, 'sub-geography': Layers, 'sub-history': Roman,
  'sub-ai': Neuron, 'sub-body': Heart, 'sub-nature': Wings, 'sub-ocean': Dive, 'sub-mind': Stroop,
  'sub-business': Even, 'sub-finance': Grow, 'sub-maths': Spiral, 'sub-cultures': Hello,
  'sub-inventions': Morse, 'sub-general': Leap, 'sub-future': Qubit, 'sub-environment': Led,
  'sub-growth': Pace,
}; // prettier-ignore

/** Its own download: the drawings and sums are only needed by people who open one. */
export default function SubjectLab({ id }: { id: LearnSubjectId }) {
  // The globe of `weigh` turns by itself; the kit's rule reaches it through `useKit`.
  useKit();
  const Shown = LABS[id];
  return <Shown key={id} />;
}
