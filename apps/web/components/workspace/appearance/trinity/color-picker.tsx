'use client';
import * as React from 'react';
import { Bookmark, X } from 'lucide-react';
import { hexToHsl, hslToHex as fromHsl, parseHex, toHex } from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';
import { SWATCHES } from '../controls';

const hslToHex = (c: { h: number; s: number; l: number }) => fromHsl(c.h, c.s, c.l);
type Format = 'hex' | 'rgb' | 'hsl';
const PALETTES: { name: string; colors: string[] }[] = [
  { name: 'Basics', colors: SWATCHES },
  {
    name: 'Jewels',
    colors: [
      '#1E3A9E',
      '#0F3FA6',
      '#065F46',
      '#0B5757',
      '#5B2BB5',
      '#7038A8',
      '#9D1072',
      '#7F1734',
    ],
  },
  {
    name: 'Pastels',
    colors: [
      '#D3ECFD',
      '#CFF3E1',
      '#D3DFCD',
      '#EFEBFE',
      '#FFD0E8',
      '#FFE1C7',
      '#FFF4DC',
      '#F7E7CE',
    ],
  },
  {
    name: 'Neon',
    colors: [
      '#22D3EE',
      '#38BDF8',
      '#39F58A',
      '#A3E635',
      '#F472D0',
      '#C084FC',
      '#FB7185',
      '#FACC15',
    ],
  },
];

const input =
  'h-9 w-full rounded-md border border-input-border bg-input px-2 text-meta text-text outline-none focus:border-accent';
const num = (v: string, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));

/** HEX, RGB and HSL, sliders, transparency, ready palettes and the colours you kept. */
export function ColorPicker({
  label,
  value,
  onChange,
  alpha = false,
  saved,
  onSaved,
}: {
  label: string;
  /** #RRGGBB, or #RRGGBBAA when see-through. */
  value: string;
  onChange: (hex: string) => void;
  /** Lets the colour be see-through. */
  alpha?: boolean;
  saved: string[];
  onSaved: (colors: string[]) => void;
}) {
  const [format, setFormat] = React.useState<Format>('hex');
  const solid = value.slice(0, 7).toUpperCase();
  const a = value.length === 9 ? Math.round((parseInt(value.slice(7), 16) / 255) * 100) : 100;
  const [hex, setHex] = React.useState(solid);
  React.useEffect(() => setHex(solid), [solid]);
  // Grey has no hue and black no saturation: keep the sliders where the person left them.
  const [hsl, setHsl] = React.useState(() => hexToHsl(solid));
  React.useEffect(() => {
    setHsl((h) => (hslToHex(h).toUpperCase() === solid ? h : hexToHsl(solid)));
  }, [solid]);
  const rgb = parseHex(solid);
  const emit = (c: string, opacity = a) =>
    onChange(
      opacity >= 100
        ? c.toUpperCase()
        : `${c}${Math.round(opacity * 2.55)
            .toString(16)
            .padStart(2, '0')}`.toUpperCase(),
    );
  const move = (patch: Partial<typeof hsl>) => {
    const next = { ...hsl, ...patch };
    setHsl(next);
    emit(hslToHex(next));
  };
  const at = (p: Partial<typeof hsl>) => hslToHex({ ...hsl, ...p });
  const sliders = [
    {
      key: 'h' as const,
      name: 'Hue',
      max: 360,
      track: [0, 60, 120, 180, 240, 300, 360].map((h) => hslToHex({ h, s: 90, l: 55 })).join(','),
    },
    {
      key: 's' as const,
      name: 'Saturation',
      max: 100,
      track: `${at({ s: 0 })},${at({ s: 100 })}`,
    },
    {
      key: 'l' as const,
      name: 'Lightness',
      max: 100,
      track: `#000,${at({ l: 50 })},#fff`,
    },
  ];
  const dots = (colors: string[], removable = false) => (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((c) => (
        <span key={c} className="group relative">
          <button
            type="button"
            aria-label={`Use ${c}`}
            title={c}
            onClick={() => emit(c.slice(0, 7), c.length === 9 ? undefined : 100)}
            className={cn(
              'block size-6 rounded-full border border-border-strong transition-transform hover:scale-110',
              c.slice(0, 7).toUpperCase() === solid &&
                'ring-2 ring-accent ring-offset-2 ring-offset-surface',
            )}
            style={{ background: c }}
          />
          {removable ? (
            <button
              type="button"
              aria-label={`Remove ${c} from saved colours`}
              onClick={() => onSaved(saved.filter((x) => x !== c))}
              className="absolute -right-1.5 -top-1.5 hidden size-4 items-center justify-center rounded-full border border-border bg-surface text-text-muted focus-visible:flex group-hover:flex"
            >
              <X className="size-2.5" />
            </button>
          ) : null}
        </span>
      ))}
    </div>
  );
  return (
    <div className="flex flex-col gap-3" data-testid="zone-color-picker">
      <div className="flex items-center gap-3">
        <input
          type="color"
          aria-label={`${label}: pick on a colour chart`}
          title="Pick on a colour chart"
          value={solid.toLowerCase()}
          onChange={(e) => emit(e.target.value)}
          className="h-12 w-14 shrink-0 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div role="radiogroup" aria-label="Colour format" className="flex gap-1">
            {(['hex', 'rgb', 'hsl'] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={format === f}
                onClick={() => setFormat(f)}
                className={cn(
                  'rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase',
                  format === f ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
                )}
              >
                {f}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onSaved([value.toUpperCase(), ...saved.filter((c) => c !== value)])}
              disabled={saved.includes(value.toUpperCase())}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-text-muted hover:text-text disabled:opacity-50"
              data-testid="zone-save-color"
            >
              <Bookmark className="size-3" aria-hidden /> Save colour
            </button>
          </div>
          {format === 'hex' ? (
            <input
              value={hex}
              aria-label={`${label} HEX`}
              onChange={(e) => {
                setHex(e.target.value);
                const v = e.target.value.trim().replace('#', '');
                if (/^[0-9a-f]{6}$/i.test(v)) emit(`#${v}`);
              }}
              className={cn(input, 'font-mono uppercase')}
            />
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {format === 'rgb'
                ? (['r', 'g', 'b'] as const).map((k) => (
                    <input
                      key={k}
                      type="number"
                      min={0}
                      max={255}
                      aria-label={`${label} ${k.toUpperCase()}`}
                      value={rgb[k]}
                      onChange={(e) => emit(toHex({ ...rgb, [k]: num(e.target.value, 255) }))}
                      className={input}
                    />
                  ))
                : sliders.map((s) => (
                    <input
                      key={s.key}
                      type="number"
                      min={0}
                      max={s.max}
                      aria-label={`${label} ${s.name}`}
                      value={hsl[s.key]}
                      onChange={(e) => move({ [s.key]: num(e.target.value, s.max) })}
                      className={input}
                    />
                  ))}
            </div>
          )}
        </div>
      </div>
      {sliders.map((s) => (
        <label
          key={s.key}
          className="grid grid-cols-[76px_1fr] items-center gap-2 text-meta text-text-muted"
        >
          {s.name}
          <input
            type="range"
            min={0}
            max={s.max}
            value={hsl[s.key]}
            onChange={(e) => move({ [s.key]: Number(e.target.value) })}
            className="sc-zone-range"
            style={{ backgroundImage: `linear-gradient(90deg, ${s.track})` }}
          />
        </label>
      ))}
      {alpha ? (
        <label className="grid grid-cols-[76px_1fr_36px] items-center gap-2 text-meta text-text-muted">
          Opacity
          <input
            type="range"
            min={0}
            max={100}
            value={a}
            onChange={(e) => emit(solid, Number(e.target.value))}
            className="sc-zone-range"
            style={{ backgroundImage: `linear-gradient(90deg, transparent, ${solid})` }}
          />
          <span className="text-right tabular-nums">{a}%</span>
        </label>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {saved.length ? (
          <div className="sm:col-span-2">
            <p className="mb-1 text-[11px] font-medium text-text-subtle">Your saved colours</p>
            {dots(saved, true)}
          </div>
        ) : null}
        {PALETTES.map((p) => (
          <div key={p.name}>
            <p className="mb-1 text-[11px] font-medium text-text-subtle">{p.name}</p>
            {dots(p.colors)}
          </div>
        ))}
      </div>
    </div>
  );
}
