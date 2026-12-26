'use client';
import * as React from 'react';
import { ChevronDown, Info, RotateCcw } from 'lucide-react';
import {
  PLAIN_ZONE_TONE,
  ZONE_BACKGROUND_INFO,
  ZONE_COLOR_GROUPS,
  ZONE_DIRECTIONS,
  ZONE_IDS,
  ZONE_LABELS,
  plainZoneStyle,
  type ZoneBackgroundStyle,
  type ZoneColorKey,
  type ZoneId,
  type ZoneMode,
  type ZoneStyle,
} from '@sampledge/contracts';
import { ZONE_TONES, ZONE_TONE_GROUPS, type ResolvedZone } from '@sampledge/design-tokens';
import { cn, zoneProps } from '@sampledge/ui';
import { useZoneResolver } from '@/lib/zone-themes';
import { Block, Segmented } from '../controls';
import { ColorPicker } from './color-picker';

const NAME = Object.fromEntries(
  ZONE_COLOR_GROUPS.flatMap((g) => g.keys.map(([k, n]) => [k, n])),
) as Record<ZoneColorKey, string>;

/** Styles one panel: starting colour, light or dark, background and every single colour. */
export function ZoneDesigner({
  zone,
  onZone,
  style,
  onChange,
  onReset,
  saved,
  onSaved,
}: {
  zone: ZoneId;
  onZone: (z: ZoneId) => void;
  style: ZoneStyle | null;
  onChange: (s: ZoneStyle | null) => void;
  onReset: () => void;
  saved: string[];
  onSaved: (c: string[]) => void;
}) {
  const resolve = useZoneResolver();
  const look = style ? resolve(style) : null;
  return (
    <div data-testid="zone-designer">
      <Segmented
        label="Panel to design"
        value={zone}
        onChange={onZone}
        options={ZONE_IDS.map((z) => ({
          id: z,
          label: ZONE_LABELS[z].name,
          hint: ZONE_LABELS[z].identity,
        }))}
        testId="zone-pick"
      />
      <div className="mb-5 mt-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-h4 text-text">{ZONE_LABELS[zone].identity}</h3>
          <p className="text-meta text-text-subtle">
            {ZONE_LABELS[zone].hint}. The other two panels stay as they are.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-meta text-text-muted hover:bg-surface-raised hover:text-text"
          data-testid="zone-reset"
        >
          <RotateCcw className="size-3.5" aria-hidden /> Reset this panel
        </button>
      </div>
      <TonePicker
        value={style?.tone ?? null}
        onPick={(tone) =>
          onChange(
            tone
              ? { ...(style ?? plainZoneStyle(tone)), tone, source: null, colors: undefined }
              : null,
          )
        }
      />
      {style && look ? (
        <Editor
          key={zone}
          style={style}
          look={look}
          onChange={(patch) => onChange({ ...style, ...patch })}
          saved={saved}
          onSaved={onSaved}
        />
      ) : (
        <div className="rounded-xl border border-dashed border-border p-5 text-center">
          <p className="text-label text-text">This panel follows your app theme</p>
          <p className="mb-3 mt-1 text-meta text-text-subtle">
            Pick a colour above, or start with one to change its background and details.
          </p>
          <button
            type="button"
            onClick={() => onChange(plainZoneStyle(PLAIN_ZONE_TONE[zone]))}
            className="rounded-md bg-button px-3 py-1.5 text-label text-button-fg hover:bg-button-hover"
            data-testid="zone-start"
          >
            Give it its own look
          </button>
        </div>
      )}
    </div>
  );
}

function TonePicker({
  value,
  onPick,
}: {
  value: string | null;
  onPick: (tone: string | null) => void;
}) {
  return (
    <Block title="Colour" hint="The panel’s main colour. Everything else is matched to it.">
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => onPick(null)}
          aria-pressed={value === null}
          className={cn(
            'self-start rounded-full border px-3 py-1 text-meta',
            value === null
              ? 'border-accent bg-accent-soft text-text'
              : 'border-border text-text-muted hover:text-text',
          )}
        >
          Same as my app theme
        </button>
        {ZONE_TONE_GROUPS.map((g) => (
          <div key={g.name} className="grid grid-cols-[92px_1fr] items-start gap-2">
            <span className="pt-1 text-[11px] text-text-subtle">{g.name}</span>
            <span className="flex flex-wrap gap-1.5">
              {g.tones.map((id) => {
                const t = ZONE_TONES[id];
                return (
                  <button
                    key={id}
                    type="button"
                    title={t.name}
                    aria-label={t.name}
                    aria-pressed={value === id}
                    onClick={() => onPick(id)}
                    data-testid={`tone-${id}`}
                    className={cn(
                      'size-7 rounded-full border border-border-strong transition-transform hover:scale-110',
                      value === id && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
                    )}
                    style={{
                      background: `linear-gradient(135deg, ${t.bg} 0 62%, ${t.accent} 62%)`,
                    }}
                  />
                );
              })}
            </span>
          </div>
        ))}
      </div>
    </Block>
  );
}

function Editor({
  style,
  look,
  onChange,
  saved,
  onSaved,
}: {
  style: ZoneStyle;
  look: ResolvedZone;
  onChange: (patch: Partial<ZoneStyle>) => void;
  saved: string[];
  onSaved: (c: string[]) => void;
}) {
  const resolve = useZoneResolver();
  const [open, setOpen] = React.useState<ZoneColorKey | null>(null);
  const [stop, setStop] = React.useState<number | null>(null);
  const bg = { style: 'solid' as const, angle: 160, opacity: 1, ...style.background };
  const setBg = (patch: Partial<NonNullable<ZoneStyle['background']>>) =>
    onChange({ background: { ...bg, ...patch } });
  const stops = ZONE_BACKGROUND_INFO.find((b) => b.id === bg.style)!.colors;
  const setColor = (key: ZoneColorKey, c: string | null) => {
    const colors = { ...style.colors };
    if (c) colors[key] = c;
    else delete colors[key];
    onChange({ colors: Object.keys(colors).length ? colors : undefined });
  };
  const setStopColor = (i: number, c: string) => {
    const colors = Array.from({ length: stops }, (_, n) =>
      n === i ? c : (bg.colors?.[n] ?? look.background.stops[n] ?? look.background.stops[0]!),
    );
    setBg({ colors });
  };
  return (
    <>
      <Block
        title="Light or dark"
        hint="The same colours, made for light or dark. Each panel can differ."
      >
        <Segmented
          label="Light or dark"
          value={style.mode}
          onChange={(mode: ZoneMode) => onChange({ mode })}
          options={[
            { id: 'theme', label: 'As designed' },
            { id: 'light', label: 'Light' },
            { id: 'dark', label: 'Dark' },
            { id: 'system', label: 'Device' },
          ]}
          testId="zone-mode"
        />
      </Block>
      <Block title="Background">
        <div
          className="grid grid-cols-3 gap-2 sm:grid-cols-5"
          role="radiogroup"
          aria-label="Background"
        >
          {ZONE_BACKGROUND_INFO.map((b) => {
            const z = resolve({ ...style, background: { ...bg, style: b.id } });
            const on = bg.style === b.id;
            return (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setStop(null);
                  setBg({ style: b.id });
                }}
                data-testid={`zone-bg-${b.id}`}
                className="text-left"
              >
                <span
                  aria-hidden
                  {...zoneProps('main', z)}
                  data-zone-style="solid"
                  className={cn(
                    'block h-12 rounded-lg border border-border',
                    on && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
                  )}
                />
                <span className="mt-1.5 block truncate text-[11px] text-text-muted">{b.name}</span>
              </button>
            );
          })}
        </div>
        {bg.style === 'animated' ? (
          <p className="mt-2 text-meta text-text-subtle">
            Moves very slowly, and stands still when animations or effects are off.
          </p>
        ) : null}
        {stops ? (
          <div className="mt-4 rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-label text-text">Gradient colours</span>
              {Array.from({ length: stops }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Gradient colour ${i + 1}`}
                  aria-expanded={stop === i}
                  onClick={() => setStop(stop === i ? null : i)}
                  data-testid={`zone-stop-${i}`}
                  className={cn(
                    'size-8 rounded-lg border border-border-strong',
                    stop === i && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
                  )}
                  style={{ background: bg.colors?.[i] ?? look.background.stops[i] }}
                />
              ))}
              {bg.colors?.length ? (
                <button
                  type="button"
                  onClick={() => {
                    setStop(null);
                    setBg({ colors: undefined });
                  }}
                  className="text-meta text-text-muted hover:text-text"
                >
                  Automatic
                </button>
              ) : null}
            </div>
            {stop !== null && stop < stops ? (
              <div className="mt-3 border-t border-border pt-3">
                <ColorPicker
                  label={`Gradient colour ${stop + 1}`}
                  value={(bg.colors?.[stop] ?? look.background.stops[stop]!).slice(0, 7)}
                  onChange={(c) => setStopColor(stop, c)}
                  saved={saved}
                  onSaved={onSaved}
                />
              </div>
            ) : null}
            {bg.style !== 'mesh' ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-meta text-text-muted">
                Direction
                {ZONE_DIRECTIONS.map(([deg, arrow, name]) => (
                  <button
                    key={deg}
                    type="button"
                    aria-label={name}
                    title={name}
                    aria-pressed={bg.angle === deg}
                    onClick={() => setBg({ angle: deg })}
                    className={cn(
                      'size-7 rounded-md border',
                      bg.angle === deg
                        ? 'border-accent bg-accent-soft text-text'
                        : 'border-border hover:text-text',
                    )}
                  >
                    {arrow}
                  </button>
                ))}
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={bg.angle}
                  aria-label="Gradient angle"
                  onChange={(e) => setBg({ angle: Number(e.target.value) })}
                  className="min-w-24 flex-1 accent-[var(--sc-color-accent)]"
                />
                <span className="w-9 text-right tabular-nums">{bg.angle}°</span>
              </div>
            ) : null}
          </div>
        ) : null}
        <label className="mt-3 flex items-center gap-3 text-meta text-text-muted">
          Opacity
          <input
            type="range"
            min={30}
            max={100}
            value={Math.round(bg.opacity * 100)}
            onChange={(e) => setBg({ opacity: Number(e.target.value) / 100 })}
            className="flex-1 accent-[var(--sc-color-accent)]"
            data-testid="zone-opacity"
          />
          <span className="w-9 text-right tabular-nums">{Math.round(bg.opacity * 100)}%</span>
        </label>
      </Block>
      <Block title="Every colour" hint="Change only what you want. The rest follows automatically.">
        {look.adjusted.length ? (
          <div
            role="status"
            data-testid="zone-adjusted"
            className="mb-3 flex gap-2 rounded-lg border border-border bg-surface-raised p-3 text-meta text-text-muted"
          >
            <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <span>
              Moved a little so everything stays easy to read:{' '}
              {[...new Map(look.adjusted.map((a) => [a.key, a])).values()].map((a, i) => (
                <span key={a.key} className="whitespace-nowrap">
                  {i ? ', ' : ''}
                  {NAME[a.key]}{' '}
                  <span
                    className="inline-block size-3 rounded-full border border-border-strong align-[-1px]"
                    style={{ background: a.from }}
                  />{' '}
                  to{' '}
                  <span
                    className="inline-block size-3 rounded-full border border-border-strong align-[-1px]"
                    style={{ background: a.to }}
                  />
                </span>
              ))}
              .
            </span>
          </div>
        ) : null}
        <div className="flex flex-col gap-4">
          {ZONE_COLOR_GROUPS.map((g) => (
            <div key={g.name}>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                {g.name}
              </p>
              <ul className="overflow-hidden rounded-xl border border-border">
                {g.keys.map(([key, name, see]) => {
                  const own = style.colors?.[key];
                  const shown = own ?? look.colors[key];
                  return (
                    <li key={key} className="border-b border-border last:border-b-0">
                      <div className="flex items-center gap-2 px-3 py-2">
                        <button
                          type="button"
                          onClick={() => setOpen(open === key ? null : key)}
                          aria-expanded={open === key}
                          data-testid={`zone-color-${key}`}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <span
                            aria-hidden
                            className="size-6 shrink-0 rounded-md border border-border-strong"
                            style={{ background: shown }}
                          />
                          <span className="min-w-0 flex-1 truncate text-label text-text">
                            {name}
                          </span>
                          <span className="font-mono text-[11px] text-text-subtle">
                            {own ? own : 'Auto'}
                          </span>
                          <ChevronDown
                            className={cn(
                              'size-4 text-text-subtle transition-transform',
                              open === key && 'rotate-180',
                            )}
                            aria-hidden
                          />
                        </button>
                        {own ? (
                          <button
                            type="button"
                            onClick={() => setColor(key, null)}
                            aria-label={`${name}: back to automatic`}
                            title="Back to automatic"
                            className="rounded-md p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
                          >
                            <RotateCcw className="size-3.5" />
                          </button>
                        ) : null}
                      </div>
                      {open === key ? (
                        <div className="border-t border-border bg-surface-sunken p-3">
                          <ColorPicker
                            label={name}
                            value={see ? shown : shown.slice(0, 7)}
                            onChange={(c) => setColor(key, c)}
                            alpha={!!see}
                            saved={saved}
                            onSaved={onSaved}
                          />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </Block>
    </>
  );
}
