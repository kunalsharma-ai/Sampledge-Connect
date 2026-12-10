'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import {
  CAPTION_SUGGESTIONS,
  QR_CENTERS,
  QR_EYE_BALLS,
  QR_EYE_FRAMES,
  QR_FONTS,
  QR_FRAMES,
  QR_MODULE_STYLES,
  QR_PATTERNS,
  QR_TEMPLATES,
  QR_TEMPLATE_CATEGORIES,
  initialsOf,
  renderQrCard,
  type MyCard,
  type QrDesign,
  type QrFill,
  type QrTemplateCategory,
} from '@sampledge/contracts';
import { Button, Input, cn, useToast } from '@sampledge/ui';
import { cardSvg, useDebounced, useScanCheck, type FullCheck } from '@/lib/scan-profile';
import { QrCardView } from './card-profile';

const SWATCHES = [
  '#000000',
  '#0B1B3F',
  '#1E3A8A',
  '#1D4ED8',
  '#0E7490',
  '#047857',
  '#14532D',
  '#3F2A06',
  '#7C2D12',
  '#9F1239',
  '#831843',
  '#6B21A8',
  '#4338CA',
  '#334155',
  '#FFFFFF',
  '#F5F1E8',
  '#FDE047',
  '#FACC15',
  '#F97316',
  '#DB2777',
  '#A855F7',
  '#22D3EE',
  '#34D399',
  '#A3E635',
];

const LABEL: Record<string, string> = {
  square: 'Square',
  rounded: 'Rounded',
  dots: 'Dots',
  classy: 'Classy',
  diamond: 'Diamond',
  bars: 'Bars',
  circle: 'Circle',
  leaf: 'Leaf',
  none: 'None',
  card: 'Card',
  badge: 'Badge',
  bubble: 'Bubble',
  ticket: 'Ticket',
  polaroid: 'Polaroid',
  grid: 'Grid',
  diagonal: 'Stripes',
  waves: 'Waves',
  confetti: 'Confetti',
  photo: 'My photo',
  logo: 'SampConnect logo',
  initials: 'Initials',
  sans: 'Modern',
  serif: 'Elegant',
  mono: 'Tech',
  rounded_font: 'Friendly',
  professional: 'Professional',
  minimal: 'Minimal',
  creative: 'Creative',
  modern: 'Modern',
  premium: 'Premium',
};
const fontLabel = (f: string): string => (f === 'rounded' ? 'Friendly' : (LABEL[f] ?? f));

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <h3 className="mb-3 text-label font-semibold text-text">{title}</h3>
      {children}
    </section>
  );
}

function ColorPick({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = React.useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-meta text-text-muted">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <span
          className="relative size-9 overflow-hidden rounded-lg border border-border shadow-inner"
          style={{ background: value }}
        >
          <input
            id={id}
            type="color"
            value={value.toLowerCase()}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </span>
        <Input
          value={value}
          onChange={(e) =>
            /^#[0-9a-fA-F]{6}$/.test(e.target.value) && onChange(e.target.value.toUpperCase())
          }
          className="h-9 w-[104px] font-mono text-meta uppercase"
          aria-label={`${label} hex`}
          maxLength={7}
        />
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label={`${label} swatches`}>
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            aria-label={c}
            className={cn(
              'size-5 rounded-md border border-black/10 transition hover:scale-110',
              value === c && 'ring-2 ring-accent ring-offset-1 ring-offset-surface',
            )}
            style={{ background: c }}
          />
        ))}
      </div>
    </div>
  );
}

function FillPick({
  label,
  fill,
  onChange,
}: {
  label: string;
  fill: QrFill;
  onChange: (f: QrFill) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-label text-text">{label}</span>
        <Choice
          label={`${label} type`}
          value={fill.type}
          options={['solid', 'linear', 'radial'] as const}
          text={(v) => (v === 'solid' ? 'Solid' : v === 'linear' ? 'Gradient' : 'Radial')}
          onChange={(type) => onChange({ ...fill, type })}
          small
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <ColorPick
          label={fill.type === 'solid' ? 'Colour' : 'From'}
          value={fill.colors[0]}
          onChange={(c) =>
            onChange({ ...fill, colors: [c, fill.type === 'solid' ? c : fill.colors[1]] })
          }
        />
        {fill.type !== 'solid' ? (
          <ColorPick
            label="To"
            value={fill.colors[1]}
            onChange={(c) => onChange({ ...fill, colors: [fill.colors[0], c] })}
          />
        ) : null}
      </div>
      {fill.type === 'linear' ? (
        <label className="flex items-center gap-3 text-meta text-text-muted">
          Angle
          <input
            type="range"
            min={0}
            max={359}
            value={fill.angle}
            onChange={(e) => onChange({ ...fill, angle: Number(e.target.value) })}
            className="flex-1 accent-[var(--sc-color-accent)]"
            aria-valuetext={`${fill.angle} degrees`}
          />
          <span className="w-10 text-right tabular-nums">{fill.angle}°</span>
        </label>
      ) : null}
    </div>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  text = (v) => LABEL[v] ?? v,
  small,
  preview,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  text?: (v: T) => string;
  small?: boolean;
  preview?: (v: T) => React.ReactNode;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          className={cn(
            'flex items-center gap-2 rounded-xl border text-label transition',
            small ? 'px-2.5 py-1 text-meta' : 'px-3 py-2',
            value === o
              ? 'border-accent bg-accent/10 text-text shadow-sm'
              : 'border-border text-text-muted hover:border-border-strong hover:text-text',
          )}
        >
          {preview ? preview(o) : null}
          {text(o)}
        </button>
      ))}
    </div>
  );
}

/** Tiny drawings of module and eye shapes for the pickers. */
function ShapeIcon({ kind, value }: { kind: 'module' | 'frame' | 'ball'; value: string }) {
  const c = 'currentColor';
  if (kind === 'module') {
    const cells = [
      [0, 0],
      [1, 0],
      [0, 1],
      [2, 2],
      [1, 2],
      [2, 1],
    ];
    return (
      <svg viewBox="0 0 30 30" className="size-6" aria-hidden>
        {cells.map(([x, y], i) => {
          const px = x! * 10;
          const py = y! * 10;
          if (value === 'dots') return <circle key={i} cx={px + 5} cy={py + 5} r={4.4} fill={c} />;
          if (value === 'diamond')
            return (
              <path
                key={i}
                d={`M${px + 5} ${py - 1}L${px + 11} ${py + 5}L${px + 5} ${py + 11}L${px - 1} ${py + 5}Z`}
                fill={c}
              />
            );
          if (value === 'bars')
            return <rect key={i} x={px + 1} y={py} width={8} height={10} rx={4} fill={c} />;
          if (value === 'rounded')
            return <rect key={i} x={px} y={py} width={10} height={10} rx={4} fill={c} />;
          if (value === 'classy')
            return (
              <path
                key={i}
                d={`M${px + 5} ${py}H${px + 10}V${py + 5}A5 5 0 0 1 ${px + 5} ${py + 10}H${px}V${py + 5}A5 5 0 0 1 ${px + 5} ${py}Z`}
                fill={c}
              />
            );
          return <rect key={i} x={px} y={py} width={10} height={10} fill={c} />;
        })}
      </svg>
    );
  }
  const r = value === 'square' ? 0 : value === 'rounded' ? 6 : value === 'circle' ? 15 : 12;
  if (kind === 'frame')
    return (
      <svg viewBox="0 0 30 30" className="size-6" aria-hidden>
        <path
          fillRule="evenodd"
          fill={c}
          d={
            value === 'leaf'
              ? 'M12 0H30V18A12 12 0 0 1 18 30H0V12A12 12 0 0 1 12 0ZM10 4H26V18A8 8 0 0 1 18 26H4V10A6 6 0 0 1 10 4Z'
              : `M${r} 0H${30 - r}A${r} ${r} 0 0 1 30 ${r}V${30 - r}A${r} ${r} 0 0 1 ${30 - r} 30H${r}A${r} ${r} 0 0 1 0 ${30 - r}V${r}A${r} ${r} 0 0 1 ${r} 0ZM${4 + r * 0.6} 4H${26 - r * 0.6}A${r * 0.6} ${r * 0.6} 0 0 1 26 ${4 + r * 0.6}V${26 - r * 0.6}A${r * 0.6} ${r * 0.6} 0 0 1 ${26 - r * 0.6} 26H${4 + r * 0.6}A${r * 0.6} ${r * 0.6} 0 0 1 4 ${26 - r * 0.6}V${4 + r * 0.6}A${r * 0.6} ${r * 0.6} 0 0 1 ${4 + r * 0.6} 4Z`
          }
        />
      </svg>
    );
  return (
    <svg viewBox="0 0 30 30" className="size-6" aria-hidden>
      {value === 'leaf' ? (
        <path d="M15 4H26V15A11 11 0 0 1 15 26H4V15A11 11 0 0 1 15 4Z" fill={c} />
      ) : (
        <rect x={4} y={4} width={22} height={22} rx={r * 0.73} fill={c} />
      )}
    </svg>
  );
}

export function ScanMeter({ check }: { check: FullCheck | null }) {
  if (!check) return null;
  const pending = check.decoded === null && check.issues.every((i) => i.level !== 'error');
  const tone = pending ? 'text-text-muted' : check.ok ? 'text-success' : 'text-danger';
  return (
    <div className="rounded-2xl border border-border bg-surface p-3" aria-live="polite">
      <div className="flex items-center gap-2">
        {pending ? (
          <Loader2 className="size-4 animate-spin text-text-muted" aria-hidden />
        ) : check.ok ? (
          <ShieldCheck className={cn('size-4', tone)} aria-hidden />
        ) : (
          <AlertTriangle className={cn('size-4', tone)} aria-hidden />
        )}
        <span className={cn('text-label font-semibold', tone)}>
          {pending
            ? 'Checking it scans…'
            : check.ok
              ? 'Scannable: checked by reading it back'
              : 'Not scannable yet'}
        </span>
        <span className="ml-auto text-meta tabular-nums text-text-subtle">{check.score}/100</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
        <motion.div
          className={cn(
            'h-full rounded-full',
            check.ok ? 'bg-success' : check.score > 35 ? 'bg-warning' : 'bg-danger',
          )}
          initial={false}
          animate={{ width: `${check.score}%` }}
          transition={{ type: 'spring', stiffness: 120, damping: 20 }}
        />
      </div>
      {check.issues.length ? (
        <ul className="mt-2 flex flex-col gap-1">
          {check.issues.map((i, n) => (
            <li
              key={n}
              className={cn('text-meta', i.level === 'error' ? 'text-danger' : 'text-warning')}
            >
              {i.message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * QR Code Studio: templates, colours and gradients, background patterns, module and eye
 * shapes, frames, centre picture, caption and font, with a live preview that is read back to
 * prove it scans before it can be saved.
 */
export function QrStudio({
  card,
  onSave,
}: {
  card: MyCard;
  onSave: (d: QrDesign) => Promise<unknown>;
}) {
  const { toast } = useToast();
  const [design, setDesign] = React.useState<QrDesign>(card.settings.design);
  const [category, setCategory] = React.useState<QrTemplateCategory | 'all'>('all');
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => setDesign(card.settings.design), [card.settings.design]);
  const set = <K extends keyof QrDesign>(k: K, v: QrDesign[K]) =>
    setDesign((d) => ({ ...d, [k]: v }));
  const live = useDebounced(design, 120);
  const svg = React.useMemo(() => cardSvg(card, live), [card, live]);
  const check = useScanCheck(svg, live, card.qrUrl);
  const dirty = JSON.stringify(design) !== JSON.stringify(card.settings.design);
  const name = card.preview.displayName;
  const thumbs = React.useMemo(
    () =>
      QR_TEMPLATES.map((t) => ({
        t,
        svg: renderQrCard({
          url: card.qrUrl,
          design: t.design,
          name,
          photo: card.photoDataUrl,
          initials: initialsOf(name),
        }),
      })),
    [card.qrUrl, card.photoDataUrl, name],
  );

  const save = async () => {
    setSaving(true);
    try {
      await onSave(design);
      toast({
        title: 'QR design saved',
        description: 'Your link stays the same.',
        tone: 'success',
      });
    } catch (e) {
      toast({ title: 'Could not save', description: (e as Error).message, tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Section title="Templates">
          <Choice
            label="Template style"
            value={category}
            options={['all', ...QR_TEMPLATE_CATEGORIES] as const}
            text={(v) => (v === 'all' ? 'All' : LABEL[v]!)}
            onChange={setCategory}
            small
          />
          <div
            className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5"
            role="radiogroup"
            aria-label="Templates"
          >
            {thumbs
              .filter(({ t }) => category === 'all' || t.category === category)
              .map(({ t, svg: s }) => (
                <motion.button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={design.templateId === t.id}
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() =>
                    // A caption you wrote yourself stays when you switch templates.
                    setDesign({
                      ...t.design,
                      caption: QR_TEMPLATES.some((x) => x.design.caption === design.caption)
                        ? t.design.caption
                        : design.caption,
                    })
                  }
                  className={cn(
                    'flex flex-col gap-1.5 rounded-2xl border p-2 text-left transition',
                    design.templateId === t.id
                      ? 'border-accent bg-accent/10 shadow-md'
                      : 'border-border hover:border-border-strong',
                  )}
                >
                  <QrCardView
                    svg={s}
                    label=""
                    className="pointer-events-none overflow-hidden rounded-xl"
                  />
                  <span className="truncate text-meta font-semibold text-text">{t.name}</span>
                  <span className="-mt-1 text-[11px] text-text-subtle">{LABEL[t.category]}</span>
                </motion.button>
              ))}
          </div>
        </Section>

        <Section title="Colours">
          <div className="grid gap-5 lg:grid-cols-2">
            <FillPick label="QR code" fill={design.code} onChange={(f) => set('code', f)} />
            <FillPick
              label="Card background"
              fill={design.canvas}
              onChange={(f) => set('canvas', f)}
            />
            <ColorPick
              label="Code background (keep it light)"
              value={design.tile}
              onChange={(c) => set('tile', c)}
            />
            <div className="flex flex-col gap-2">
              <span className="text-meta text-text-muted">Corner eyes</span>
              <Choice
                label="Eye colour"
                value={design.eyeColor ? 'custom' : 'same'}
                options={['same', 'custom'] as const}
                text={(v) => (v === 'same' ? 'Same as code' : 'Own colour')}
                onChange={(v) => set('eyeColor', v === 'same' ? null : design.code.colors[0])}
                small
              />
              {design.eyeColor ? (
                <ColorPick
                  label="Eye colour"
                  value={design.eyeColor}
                  onChange={(c) => set('eyeColor', c)}
                />
              ) : null}
            </div>
            <ColorPick
              label="Caption pill and badge"
              value={design.accent}
              onChange={(c) => set('accent', c)}
            />
            <ColorPick
              label="Text"
              value={design.textColor}
              onChange={(c) => set('textColor', c)}
            />
          </div>
        </Section>

        <Section title="Pattern">
          <div className="flex flex-col gap-3">
            <Choice
              label="Background pattern"
              value={design.pattern}
              options={QR_PATTERNS}
              onChange={(v) => set('pattern', v)}
            />
            {design.pattern !== 'none' ? (
              <ColorPick
                label="Pattern colour"
                value={design.patternColor}
                onChange={(c) => set('patternColor', c)}
              />
            ) : null}
          </div>
        </Section>

        <Section title="Shapes">
          <div className="flex flex-col gap-4">
            <div>
              <p className="mb-1.5 text-meta text-text-muted">Code pattern</p>
              <Choice
                label="Module shape"
                value={design.moduleStyle}
                options={QR_MODULE_STYLES}
                onChange={(v) => set('moduleStyle', v)}
                preview={(v) => <ShapeIcon kind="module" value={v} />}
              />
            </div>
            <div>
              <p className="mb-1.5 text-meta text-text-muted">Corner frames</p>
              <Choice
                label="Eye frame shape"
                value={design.eyeFrame}
                options={QR_EYE_FRAMES}
                onChange={(v) => set('eyeFrame', v)}
                preview={(v) => <ShapeIcon kind="frame" value={v} />}
              />
            </div>
            <div>
              <p className="mb-1.5 text-meta text-text-muted">Corner centres</p>
              <Choice
                label="Eye ball shape"
                value={design.eyeBall}
                options={QR_EYE_BALLS}
                onChange={(v) => set('eyeBall', v)}
                preview={(v) => <ShapeIcon kind="ball" value={v} />}
              />
            </div>
          </div>
        </Section>

        <Section title="Frame, centre and text">
          <div className="flex flex-col gap-4">
            <div>
              <p className="mb-1.5 text-meta text-text-muted">Frame</p>
              <Choice
                label="Frame"
                value={design.frame}
                options={QR_FRAMES}
                onChange={(v) => set('frame', v)}
              />
            </div>
            <div>
              <p className="mb-1.5 text-meta text-text-muted">Centre</p>
              <Choice
                label="Centre"
                value={design.center}
                options={QR_CENTERS}
                onChange={(v) => set('center', v)}
              />
              {design.center === 'photo' && !card.photoDataUrl ? (
                <p className="mt-1.5 text-meta text-text-subtle">
                  Add a profile photo to see it here. Until then your initials show.
                </p>
              ) : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <label className="flex flex-col gap-1.5 text-meta text-text-muted">
                Caption
                <Input
                  value={design.caption}
                  maxLength={28}
                  onChange={(e) => set('caption', e.target.value)}
                  placeholder="Scan to connect"
                />
              </label>
              <label className="flex items-center gap-2 self-end pb-2 text-label text-text">
                <input
                  type="checkbox"
                  checked={design.showName}
                  onChange={(e) => set('showName', e.target.checked)}
                  className="size-4 accent-[var(--sc-color-accent)]"
                />
                Show my name
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5" aria-label="Caption ideas">
              {CAPTION_SUGGESTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => set('caption', c)}
                  className="rounded-full border border-border px-3 py-1 text-meta text-text-muted transition hover:border-accent hover:text-text"
                >
                  {c}
                </button>
              ))}
            </div>
            <div>
              <p className="mb-1.5 text-meta text-text-muted">Font</p>
              <Choice
                label="Font"
                value={design.font}
                options={QR_FONTS}
                onChange={(v) => set('font', v)}
                text={fontLabel}
              />
            </div>
          </div>
        </Section>
      </div>

      <div className="xl:sticky xl:top-4 xl:self-start">
        <div className="flex flex-col gap-3">
          <div className="relative">
            <div
              className="absolute -inset-6 -z-10 animate-[qrglow_6s_ease-in-out_infinite] rounded-[40px] blur-3xl"
              style={{
                background: `linear-gradient(135deg, ${design.canvas.colors[0]}, ${design.canvas.colors[1]})`,
              }}
            />
            <motion.div
              key={design.templateId}
              initial={{ scale: 0.96, opacity: 0.6 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 200, damping: 20 }}
            >
              <QrCardView
                svg={svg}
                label={`Preview of your QR code: ${design.caption || 'no caption'}`}
                className="mx-auto max-w-[360px] drop-shadow-2xl"
              />
            </motion.div>
          </div>
          <ScanMeter check={check} />
          <div className="flex gap-2">
            <Button
              className="flex-1"
              onClick={() => void save()}
              loading={saving}
              disabled={!dirty || !check?.ok}
            >
              <Save /> {dirty ? 'Save design' : 'Saved'}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setDesign(card.settings.design)}
              disabled={!dirty}
              aria-label="Undo changes"
            >
              <RotateCcw />
            </Button>
          </div>
          {!dirty ? (
            <p className="flex items-center gap-1.5 text-meta text-text-subtle">
              <CheckCircle2 className="size-3.5 text-success" aria-hidden /> Same link and QR
              address as always: only the look changes.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
