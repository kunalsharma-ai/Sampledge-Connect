'use client';
import * as React from 'react';
import { Lock } from 'lucide-react';
import {
  STUDIO_COLOR_GROUPS,
  STUDIO_COLORS,
  STUDIO_FILL_GROUP_LABELS,
  STUDIO_FILL_GROUPS,
  STUDIO_FILL_PRESETS,
  type StudioFill,
  type StudioPrefs,
} from '@sampledge/contracts';
import { fillCss } from '@sampledge/text-studio';
import { cn } from '@sampledge/ui';

/** Small labelled slider with its value. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  onCommit,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  /** When the drag ends (for one undo step per drag). */
  onCommit?: () => void;
  format?: (v: number) => string;
}) {
  const id = React.useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-meta">
        <label htmlFor={id} className="text-text-muted">
          {label}
        </label>
        <span className="tabular-nums text-text">{format ? format(value) : value}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
        className="h-2 w-full cursor-pointer accent-[var(--sc-color-accent)]"
      />
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
  locked,
  title,
  className,
  style,
}: {
  active?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  locked?: boolean;
  title?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={locked}
      aria-pressed={active}
      title={locked ? `${title ?? ''} isn’t included in your plan`.trim() : title}
      style={style}
      className={cn(
        'inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-meta transition-colors',
        active
          ? 'border-accent bg-accent/15 text-text'
          : 'border-border text-text-muted hover:bg-surface-raised hover:text-text',
        locked && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      {locked ? <Lock className="size-3" /> : null}
      {children}
    </button>
  );
}

export function Section({
  title,
  children,
  right,
}: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 border-b border-border/60 pb-4 last:border-none">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-label font-semibold text-text">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-label text-text">
      {label}
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-[var(--sc-color-accent)]"
      />
    </label>
  );
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** HEX + RGB + native picker for one colour. */
export function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const [text, setText] = React.useState(value);
  React.useEffect(() => setText(value), [value]);
  const rgb = [1, 3, 5].map((i) => Number.parseInt(value.slice(i, i + 2), 16) || 0);
  const setRgb = (k: number, v: number) => {
    const next = [...rgb];
    next[k] = Math.max(0, Math.min(255, v || 0));
    onChange(`#${next.map((n) => n.toString(16).padStart(2, '0')).join('')}`.toUpperCase());
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-full text-meta text-text-muted">{label}</span>
      <input
        type="color"
        aria-label={`${label} picker`}
        value={value.slice(0, 7)}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="h-9 w-11 cursor-pointer rounded-md border border-border bg-transparent"
      />
      <input
        aria-label={`${label} HEX`}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const v = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`;
          if (HEX_RE.test(v)) onChange(v.toUpperCase());
        }}
        className="h-9 w-24 rounded-md border border-border bg-surface px-2 font-mono text-meta uppercase text-text"
      />
      {(['R', 'G', 'B'] as const).map((c, k) => (
        <input
          key={c}
          aria-label={`${label} ${c}`}
          type="number"
          min={0}
          max={255}
          value={rgb[k]}
          onChange={(e) => setRgb(k, Number(e.target.value))}
          className="h-9 w-16 rounded-md border border-border bg-surface px-2 text-meta tabular-nums text-text"
        />
      ))}
    </div>
  );
}

function Swatch({
  fill,
  active,
  onClick,
  label,
}: {
  fill: StudioFill;
  active?: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'size-8 shrink-0 rounded-full border-2 shadow-sm transition-transform hover:scale-110',
        active ? 'border-accent ring-2 ring-accent/40' : 'border-white/40',
      )}
      style={{
        background:
          fill.k === 'none'
            ? 'repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 50% / 10px 10px'
            : fillCss(fill),
      }}
    />
  );
}

const same = (a: StudioFill, b: StudioFill) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Full fill picker: solid swatches (basic, pastel, neon, dark), gradient presets (two/three/
 * multi-colour, rainbow, neon, metallic, pastel, holographic), a custom gradient builder,
 * recent and saved colours, and HEX/RGB input.
 */
export function FillPicker({
  value,
  onChange,
  allowNone,
  prefs,
  onPrefs,
}: {
  value: StudioFill;
  onChange: (f: StudioFill) => void;
  allowNone?: boolean;
  prefs?: StudioPrefs;
  onPrefs?: (p: StudioPrefs) => void;
}) {
  const [tab, setTab] = React.useState<'solid' | 'gradient' | 'custom'>(
    value.k === 'grad' ? 'gradient' : 'solid',
  );
  const pickSolid = (c: string) => {
    onChange({ k: 'solid', c });
    if (prefs && onPrefs)
      onPrefs({
        ...prefs,
        recentColors: [c, ...prefs.recentColors.filter((x) => x !== c)].slice(0, 24),
      });
  };
  const grad =
    value.k === 'grad'
      ? value
      : { k: 'grad' as const, stops: ['#FF5F6D', '#FFC371'], angle: 90, radial: false };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1" role="tablist">
        {(
          [
            ['solid', 'Solid'],
            ['gradient', 'Gradients'],
            ['custom', 'Custom'],
          ] as const
        ).map(([k, l]) => (
          <Chip key={k} active={tab === k} onClick={() => setTab(k)}>
            {l}
          </Chip>
        ))}
        {allowNone ? (
          <Chip
            active={value.k === 'none'}
            onClick={() => onChange({ k: 'none' })}
            title="Outline only"
          >
            None
          </Chip>
        ) : null}
      </div>
      {tab === 'solid' ? (
        <div className="flex flex-col gap-2">
          {prefs?.recentColors.length ? (
            <div className="flex flex-wrap gap-1.5">
              <span className="w-full text-meta text-text-subtle">Recent</span>
              {prefs.recentColors.map((c) => (
                <Swatch
                  key={c}
                  label={c}
                  fill={{ k: 'solid', c }}
                  active={same(value, { k: 'solid', c })}
                  onClick={() => pickSolid(c)}
                />
              ))}
            </div>
          ) : null}
          {STUDIO_COLOR_GROUPS.map((g) => (
            <div key={g} className="flex flex-wrap gap-1.5">
              <span className="w-full text-meta capitalize text-text-subtle">{g}</span>
              {STUDIO_COLORS[g].map((c) => (
                <Swatch
                  key={c}
                  label={c}
                  fill={{ k: 'solid', c }}
                  active={same(value, { k: 'solid', c })}
                  onClick={() => pickSolid(c)}
                />
              ))}
            </div>
          ))}
          <ColorField
            label="Any colour"
            value={value.k === 'solid' ? value.c.slice(0, 7) : '#FFFFFF'}
            onChange={pickSolid}
          />
        </div>
      ) : tab === 'gradient' ? (
        <div className="flex flex-col gap-2">
          {prefs?.savedFills.length ? (
            <div className="flex flex-wrap gap-1.5">
              <span className="w-full text-meta text-text-subtle">Saved</span>
              {prefs.savedFills.map((s) => (
                <Swatch
                  key={s.name}
                  label={s.name}
                  fill={s.fill}
                  active={same(value, s.fill)}
                  onClick={() => onChange(s.fill)}
                />
              ))}
            </div>
          ) : null}
          {STUDIO_FILL_GROUPS.map((g) => (
            <div key={g} className="flex flex-wrap gap-1.5">
              <span className="w-full text-meta text-text-subtle">
                {STUDIO_FILL_GROUP_LABELS[g]}
              </span>
              {STUDIO_FILL_PRESETS.filter((p) => p.group === g).map((p) => (
                <Swatch
                  key={p.id}
                  label={p.label}
                  fill={p.fill}
                  active={same(value, p.fill)}
                  onClick={() => onChange(p.fill)}
                />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div
            className="h-8 rounded-lg border border-border"
            style={{ background: fillCss(grad) }}
          />
          {grad.stops.map((c, i) => (
            <div key={i} className="flex items-end gap-2">
              <div className="flex-1">
                <ColorField
                  label={`Colour ${i + 1}`}
                  value={c.slice(0, 7)}
                  onChange={(hex) =>
                    onChange({ ...grad, stops: grad.stops.map((x, k) => (k === i ? hex : x)) })
                  }
                />
              </div>
              {grad.stops.length > 2 ? (
                <button
                  type="button"
                  className="mb-2 text-meta text-danger hover:underline"
                  onClick={() => onChange({ ...grad, stops: grad.stops.filter((_, k) => k !== i) })}
                >
                  Remove
                </button>
              ) : null}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {grad.stops.length < 6 ? (
              <Chip onClick={() => onChange({ ...grad, stops: [...grad.stops, '#FFFFFF'] })}>
                + Add colour
              </Chip>
            ) : null}
            <Chip active={grad.radial} onClick={() => onChange({ ...grad, radial: !grad.radial })}>
              Radial
            </Chip>
          </div>
          <Slider
            label="Angle"
            value={grad.angle}
            min={0}
            max={360}
            onChange={(angle) => onChange({ ...grad, angle })}
            format={(v) => `${v}°`}
          />
          {prefs && onPrefs ? (
            <button
              type="button"
              className="self-start text-meta text-accent hover:underline"
              onClick={() => {
                const name = `My gradient ${prefs.savedFills.length + 1}`;
                onPrefs({
                  ...prefs,
                  savedFills: [...prefs.savedFills, { name, fill: grad }].slice(-40),
                });
              }}
            >
              Save this colour combination
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
