'use client';
import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  STUDIO_ANIM_GROUP_LABELS,
  STUDIO_ANIM_GROUPS,
  STUDIO_ANIMATIONS,
  STUDIO_BOX_LABELS,
  STUDIO_BOXES,
  STUDIO_EFFECTS,
  STUDIO_FONT_CATEGORIES,
  STUDIO_FONT_CATEGORY_LABELS,
  STUDIO_FONTS,
  STUDIO_PARTICLE_LABELS,
  STUDIO_PARTICLES,
  STUDIO_PATTERNS,
  STUDIO_SHAPES,
  STUDIO_TEMPLATE_CATEGORIES,
  STUDIO_TEMPLATE_CATEGORY_LABELS,
  STUDIO_TEMPLATES,
  StudioDesignSchema,
  StudioLayerSchema,
  studioEffect,
  studioLayerId,
  type SavedStudioDesign,
  type StudioAnim,
  type StudioAnimGroup,
  type StudioDesign,
  type StudioLayer,
  type StudioPrefs,
  type StudioTemplateCategory,
  type StudioTextStyle,
} from '@sampledge/contracts';
import { fontFamilyCss, loadFontFile } from '@sampledge/text-studio';
import { Button, Textarea, cn } from '@sampledge/ui';
import type { StudioRights } from '@/lib/studio';
import { Chip, FillPicker, Section, Slider, Toggle, ColorField } from './studio-controls';
import { StudioPlayer } from './studio-player';

export type Patch = (fn: (l: StudioLayer) => StudioLayer, key?: string) => void;

// ─── templates ────────────────────────────────────────────────────────────────

const TEMPLATE_DESIGNS = STUDIO_TEMPLATES.map((t) => ({
  ...t,
  parsed: StudioDesignSchema.parse(t.design),
}));

export function TemplatesPanel({
  onPick,
  mine,
  onOpenMine,
  onDeleteMine,
  onDuplicateMine,
  rights,
}: {
  onPick: (d: StudioDesign) => void;
  mine: SavedStudioDesign[];
  onOpenMine: (d: SavedStudioDesign) => void;
  onDeleteMine: (d: SavedStudioDesign) => void;
  onDuplicateMine: (d: SavedStudioDesign) => void;
  rights: StudioRights;
}) {
  const [cat, setCat] = React.useState<StudioTemplateCategory | 'all' | 'mine'>('all');
  const [hover, setHover] = React.useState<string | null>(null);
  const list =
    cat === 'all' ? TEMPLATE_DESIGNS : TEMPLATE_DESIGNS.filter((t) => t.category === cat);
  const usable = (d: StudioDesign) =>
    d.layers.every(
      (l) =>
        (l.kind !== 'text' || rights.font(l.style.font)) &&
        [l.anim.in, l.anim.loop, l.anim.out, l.anim.effect].every((id) => !id || rights.anim(id)),
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        <Chip active={cat === 'all'} onClick={() => setCat('all')}>
          All {STUDIO_TEMPLATES.length}
        </Chip>
        <Chip active={cat === 'mine'} onClick={() => setCat('mine')}>
          My drafts & templates {mine.length ? mine.length : ''}
        </Chip>
        {STUDIO_TEMPLATE_CATEGORIES.map((c) => (
          <Chip key={c} active={cat === c} onClick={() => setCat(c)}>
            {STUDIO_TEMPLATE_CATEGORY_LABELS[c]}
          </Chip>
        ))}
      </div>
      {cat === 'mine' ? (
        mine.length === 0 ? (
          <p className="text-meta text-text-muted">
            Nothing saved yet. Use <b>Save draft</b> or <b>Save as template</b> at the top.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {mine.map((m) => (
              <div
                key={m.designId}
                className="overflow-hidden rounded-xl border border-border bg-surface"
              >
                <button
                  type="button"
                  className="block w-full"
                  onClick={() => onOpenMine(m)}
                  aria-label={`Open ${m.name}`}
                >
                  <StudioPlayer design={m.design} still playing={false} />
                </button>
                <div className="flex items-center gap-1 p-1.5">
                  <span className="min-w-0 flex-1 truncate text-meta text-text" title={m.name}>
                    {m.kind === 'template' ? '★ ' : ''}
                    {m.name}
                  </span>
                  <button
                    type="button"
                    aria-label="Duplicate"
                    className="rounded p-1 hover:bg-surface-raised"
                    onClick={() => onDuplicateMine(m)}
                  >
                    <Copy className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete"
                    className="rounded p-1 text-danger hover:bg-surface-raised"
                    onClick={() => onDeleteMine(m)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {list.map((t) => {
            const ok = usable(t.parsed);
            return (
              <button
                key={t.id}
                type="button"
                disabled={!ok}
                onClick={() => onPick(t.parsed)}
                onMouseEnter={() => setHover(t.id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(t.id)}
                onBlur={() => setHover(null)}
                className={cn(
                  'group overflow-hidden rounded-xl border border-border text-left transition hover:border-accent focus-visible:border-accent',
                  !ok && 'opacity-50',
                )}
                title={ok ? t.label : `${t.label}: uses fonts or effects your plan doesn’t include`}
              >
                <StudioPlayer design={t.parsed} still={hover !== t.id} playing={hover === t.id} />
                <span className="flex items-center gap-1 px-2 py-1.5 text-meta text-text">
                  {!ok ? <Lock className="size-3" /> : null}
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── text ─────────────────────────────────────────────────────────────────────

const WEIGHTS: [number, string][] = [
  [300, 'Thin'],
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'Semibold'],
  [800, 'Extra-bold'],
];

function FontPicker({
  value,
  onPick,
  rights,
  prefs,
  onPrefs,
}: {
  value: string;
  onPick: (id: string) => void;
  rights: StudioRights;
  prefs: StudioPrefs;
  onPrefs: (p: StudioPrefs) => void;
}) {
  const [q, setQ] = React.useState('');
  const [cat, setCat] = React.useState<string>('all');
  React.useEffect(() => {
    // Preview faces load lazily, one regular weight per font, only while the picker is open.
    for (const f of STUDIO_FONTS) void loadFontFile(f.id, 400, false);
  }, []);
  const favs = prefs.favouriteFonts;
  const list = STUDIO_FONTS.filter(
    (f) =>
      (cat === 'all' || (cat === 'fav' ? favs.includes(f.id) : f.category === cat)) &&
      (!q || f.label.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 rounded-lg border border-border px-2">
        <Search className="size-4 text-text-subtle" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Search ${STUDIO_FONTS.length} fonts`}
          aria-label="Search fonts"
          className="h-9 flex-1 bg-transparent text-label text-text outline-none"
        />
      </label>
      <div className="flex flex-wrap gap-1.5">
        <Chip active={cat === 'all'} onClick={() => setCat('all')}>
          All
        </Chip>
        <Chip active={cat === 'fav'} onClick={() => setCat('fav')}>
          <Star className="size-3" /> Favourites
        </Chip>
        {STUDIO_FONT_CATEGORIES.map((c) => (
          <Chip key={c} active={cat === c} onClick={() => setCat(c)}>
            {STUDIO_FONT_CATEGORY_LABELS[c]}
          </Chip>
        ))}
      </div>
      <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
        {list.map((f) => {
          const ok = rights.font(f.id);
          const fav = favs.includes(f.id);
          return (
            <div
              key={f.id}
              className={cn(
                'flex items-center rounded-lg border',
                value === f.id ? 'border-accent bg-accent/10' : 'border-border',
                !ok && 'opacity-50',
              )}
            >
              <button
                type="button"
                disabled={!ok}
                onClick={() => onPick(f.id)}
                title={ok ? f.label : `${f.label} isn’t included in your plan`}
                className="min-w-0 flex-1 truncate px-2 py-2 text-left text-[17px] text-text"
                style={{ fontFamily: fontFamilyCss(f.id) }}
              >
                {!ok ? <Lock className="mr-1 inline size-3" /> : null}
                {f.label}
              </button>
              <button
                type="button"
                aria-label={
                  fav ? `Remove ${f.label} from favourites` : `Add ${f.label} to favourites`
                }
                aria-pressed={fav}
                onClick={() =>
                  onPrefs({
                    ...prefs,
                    favouriteFonts: fav
                      ? favs.filter((x) => x !== f.id)
                      : [...favs, f.id].slice(-40),
                  })
                }
                className="p-1.5 text-text-subtle hover:text-warning"
              >
                <Star className={cn('size-3.5', fav && 'fill-warning text-warning')} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TextPanel({
  layer,
  patch,
  rights,
  prefs,
  onPrefs,
  onAdd,
  textRef,
  contrastWarning,
}: {
  layer: StudioLayer | null;
  patch: Patch;
  rights: StudioRights;
  prefs: StudioPrefs;
  onPrefs: (p: StudioPrefs) => void;
  onAdd: () => void;
  textRef: React.RefObject<HTMLTextAreaElement | null>;
  contrastWarning: boolean;
}) {
  const [sel, setSel] = React.useState<[number, number]>([0, 0]);
  if (!layer || layer.kind !== 'text')
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-label text-text-muted">
          Pick a text box on the canvas, or add a new one.
        </p>
        <Button onClick={onAdd}>
          <Plus /> Add text
        </Button>
      </div>
    );
  const st = layer.style;
  const set = (s: Partial<StudioTextStyle>, key?: string) =>
    patch((l) => ({ ...l, style: { ...l.style, ...s } }), key);
  const hasSel = sel[1] > sel[0];
  return (
    <div className="flex flex-col gap-4">
      <Section
        title="Words"
        right={
          <Chip onClick={onAdd}>
            <Plus className="size-3" /> New text box
          </Chip>
        }
      >
        <Textarea
          ref={textRef}
          aria-label="Text"
          value={layer.text}
          maxLength={700}
          rows={3}
          onChange={(e) => patch((l) => ({ ...l, text: e.target.value }), `text:${layer.id}`)}
          onSelect={(e) => setSel([e.currentTarget.selectionStart, e.currentTarget.selectionEnd])}
          className="resize-y"
          style={{ fontFamily: fontFamilyCss(st.font) }}
        />
        {contrastWarning ? (
          <p className="text-meta text-warning" role="status">
            This colour is hard to read on the background. Try a box, outline or shadow.
          </p>
        ) : null}
        <p className="text-meta text-text-subtle">
          {hasSel
            ? 'Style the selected letters or words:'
            : 'Tip: select some letters or words to give them their own colour or weight.'}
        </p>
        {hasSel ? (
          <div className="flex flex-col gap-2 rounded-lg border border-border p-2">
            <FillPicker
              value={st.fill}
              prefs={prefs}
              onPrefs={onPrefs}
              onChange={(fill) =>
                patch((l) => ({
                  ...l,
                  runs: [
                    ...l.runs.filter((r) => r.to <= sel[0] || r.from >= sel[1] || !r.fill),
                    { from: sel[0], to: sel[1], fill },
                  ].slice(-60),
                }))
              }
            />
            <div className="flex flex-wrap gap-1.5">
              <Chip
                onClick={() =>
                  patch((l) => ({
                    ...l,
                    runs: [...l.runs, { from: sel[0], to: sel[1], weight: 800 }].slice(-60),
                  }))
                }
              >
                Bold
              </Chip>
              <Chip
                onClick={() =>
                  patch((l) => ({
                    ...l,
                    runs: [...l.runs, { from: sel[0], to: sel[1], italic: true }].slice(-60),
                  }))
                }
              >
                Italic
              </Chip>
              <Chip
                onClick={() =>
                  patch((l) => ({
                    ...l,
                    runs: [...l.runs, { from: sel[0], to: sel[1], underline: true }].slice(-60),
                  }))
                }
              >
                Underline
              </Chip>
              <Chip
                onClick={() =>
                  patch((l) => ({
                    ...l,
                    runs: l.runs.filter((r) => r.to <= sel[0] || r.from >= sel[1]),
                  }))
                }
              >
                Clear part styles
              </Chip>
            </div>
          </div>
        ) : null}
      </Section>
      <Section title="Font">
        <FontPicker
          value={st.font}
          onPick={(font) => set({ font })}
          rights={rights}
          prefs={prefs}
          onPrefs={onPrefs}
        />
        <div className="flex flex-wrap gap-1.5">
          {WEIGHTS.map(([w, l]) => (
            <Chip
              key={w}
              active={st.weight === w || (w === 800 && st.weight >= 700)}
              onClick={() => set({ weight: w })}
            >
              {l}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip active={st.italic} onClick={() => set({ italic: !st.italic })}>
            <i>Italic</i>
          </Chip>
          <Chip active={st.underline} onClick={() => set({ underline: !st.underline })}>
            <u>Underline</u>
          </Chip>
          <Chip active={st.strike} onClick={() => set({ strike: !st.strike })}>
            <s>Strike</s>
          </Chip>
          <Chip
            active={!!st.outline && st.fill.k === 'none'}
            onClick={() =>
              set({
                fill: st.fill.k === 'none' ? { k: 'solid', c: '#FFFFFF' } : { k: 'none' },
                outline: st.outline ?? { c: '#FFFFFF', w: 3 },
              })
            }
          >
            Outline text
          </Chip>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['none', 'As typed'],
              ['upper', 'UPPERCASE'],
              ['lower', 'lowercase'],
              ['title', 'Title Case'],
            ] as const
          ).map(([c, l]) => (
            <Chip key={c} active={st.case === c} onClick={() => set({ case: c })}>
              {l}
            </Chip>
          ))}
        </div>
      </Section>
      <Section title="Size and spacing">
        <Slider
          label="Size"
          value={st.size}
          min={16}
          max={360}
          onChange={(size) => set({ size }, `size:${layer.id}`)}
        />
        <Slider
          label="Letter spacing"
          value={st.letterSpacing}
          min={-0.1}
          max={1}
          step={0.01}
          onChange={(letterSpacing) => set({ letterSpacing }, `ls:${layer.id}`)}
          format={(v) => `${v.toFixed(2)}em`}
        />
        <Slider
          label="Line spacing"
          value={st.lineHeight}
          min={0.8}
          max={2.5}
          step={0.05}
          onChange={(lineHeight) => set({ lineHeight }, `lh:${layer.id}`)}
        />
        <Slider
          label="Box width"
          value={layer.w}
          min={120}
          max={2000}
          step={10}
          onChange={(w) => patch((l) => ({ ...l, w }), `w:${layer.id}`)}
        />
        <div className="flex flex-wrap gap-1.5">
          {(['left', 'center', 'right'] as const).map((a) => (
            <Chip key={a} active={st.align === a} onClick={() => set({ align: a })}>
              {a === 'left' ? 'Left' : a === 'center' ? 'Centre' : 'Right'}
            </Chip>
          ))}
          <Chip active={st.vertical} onClick={() => set({ vertical: !st.vertical, curve: 0 })}>
            Vertical
          </Chip>
        </div>
      </Section>
      <Section title="Shape and position">
        <Slider
          label="Curve (100 = full circle)"
          value={st.curve}
          min={-100}
          max={100}
          onChange={(curve) => set({ curve, vertical: false }, `curve:${layer.id}`)}
        />
        <Slider
          label="Rotation"
          value={layer.rotation}
          min={-180}
          max={180}
          onChange={(rotation) => patch((l) => ({ ...l, rotation }), `rot:${layer.id}`)}
          format={(v) => `${v}°`}
        />
        <Slider
          label="Scale"
          value={layer.scale}
          min={0.2}
          max={4}
          step={0.05}
          onChange={(scale) => patch((l) => ({ ...l, scale }), `scale:${layer.id}`)}
          format={(v) => `${v.toFixed(2)}×`}
        />
        <Slider
          label="Transparency"
          value={Math.round((1 - st.opacity) * 100)}
          min={0}
          max={90}
          onChange={(v) => set({ opacity: 1 - v / 100 }, `op:${layer.id}`)}
          format={(v) => `${v}%`}
        />
      </Section>
    </div>
  );
}

// ─── colour & effects ─────────────────────────────────────────────────────────

export function StylePanel({
  layer,
  patch,
  prefs,
  onPrefs,
}: {
  layer: StudioLayer | null;
  patch: Patch;
  prefs: StudioPrefs;
  onPrefs: (p: StudioPrefs) => void;
}) {
  if (!layer)
    return <p className="text-label text-text-muted">Pick something on the canvas to colour it.</p>;
  const st = layer.style;
  const set = (s: Partial<StudioTextStyle>, key?: string) =>
    patch((l) => ({ ...l, style: { ...l.style, ...s } }), key);
  const isText = layer.kind === 'text';
  return (
    <div className="flex flex-col gap-4">
      <Section title={isText ? 'Text colour' : 'Colour'}>
        <FillPicker
          value={st.fill}
          onChange={(fill) => set({ fill })}
          allowNone={isText}
          prefs={prefs}
          onPrefs={onPrefs}
        />
      </Section>
      {isText ? (
        <Section title="Text box">
          <div className="flex flex-wrap gap-1.5">
            {STUDIO_BOXES.map((b) => (
              <Chip key={b} active={st.box === b} onClick={() => set({ box: b })}>
                {STUDIO_BOX_LABELS[b]}
              </Chip>
            ))}
          </div>
          {st.box !== 'none' ? (
            <>
              <FillPicker
                value={st.boxFill}
                onChange={(boxFill) => set({ boxFill })}
                prefs={prefs}
                onPrefs={onPrefs}
              />
              <Slider
                label="Box transparency"
                value={Math.round((1 - st.boxOpacity) * 100)}
                min={0}
                max={100}
                onChange={(v) => set({ boxOpacity: 1 - v / 100 }, `bo:${layer.id}`)}
                format={(v) => `${v}%`}
              />
            </>
          ) : null}
        </Section>
      ) : null}
      <Section
        title="Outline"
        right={
          <Toggle
            label=""
            checked={!!st.outline}
            onChange={(v) => set({ outline: v ? { c: '#000000', w: 3 } : null })}
          />
        }
      >
        {st.outline ? (
          <>
            <ColorField
              label="Outline colour"
              value={st.outline.c.slice(0, 7)}
              onChange={(c) => set({ outline: { ...st.outline!, c } })}
            />
            <Slider
              label="Thickness"
              value={st.outline.w}
              min={0.5}
              max={20}
              step={0.5}
              onChange={(w) => set({ outline: { ...st.outline!, w } }, `ow:${layer.id}`)}
            />
          </>
        ) : null}
      </Section>
      <Section
        title="Shadow"
        right={
          <Toggle
            label=""
            checked={!!st.shadow}
            onChange={(v) => set({ shadow: v ? { c: '#000000AA', blur: 18, x: 0, y: 8 } : null })}
          />
        }
      >
        {st.shadow ? (
          <>
            <ColorField
              label="Shadow colour"
              value={st.shadow.c.slice(0, 7)}
              onChange={(c) => set({ shadow: { ...st.shadow!, c: c + 'AA' } })}
            />
            <Slider
              label="Blur"
              value={st.shadow.blur}
              min={0}
              max={80}
              onChange={(blur) => set({ shadow: { ...st.shadow!, blur } }, `sb:${layer.id}`)}
            />
            <Slider
              label="Across"
              value={st.shadow.x}
              min={-60}
              max={60}
              onChange={(x) => set({ shadow: { ...st.shadow!, x } }, `sx:${layer.id}`)}
            />
            <Slider
              label="Down"
              value={st.shadow.y}
              min={-60}
              max={60}
              onChange={(y) => set({ shadow: { ...st.shadow!, y } }, `sy:${layer.id}`)}
            />
          </>
        ) : null}
      </Section>
      <Section
        title="Glow"
        right={
          <Toggle
            label=""
            checked={!!st.glow}
            onChange={(v) => set({ glow: v ? { c: '#FF00E6', size: 26 } : null })}
          />
        }
      >
        {st.glow ? (
          <>
            <ColorField
              label="Glow colour"
              value={st.glow.c.slice(0, 7)}
              onChange={(c) => set({ glow: { ...st.glow!, c } })}
            />
            <Slider
              label="Glow size"
              value={st.glow.size}
              min={1}
              max={80}
              onChange={(size) => set({ glow: { ...st.glow!, size } }, `gs:${layer.id}`)}
            />
          </>
        ) : null}
      </Section>
      {isText ? (
        <Section
          title="3D depth"
          right={
            <Toggle
              label=""
              checked={!!st.depth}
              onChange={(v) => set({ depth: v ? { c: '#7C3AED', d: 12 } : null })}
            />
          }
        >
          {st.depth ? (
            <>
              <ColorField
                label="Depth colour"
                value={st.depth.c.slice(0, 7)}
                onChange={(c) => set({ depth: { ...st.depth!, c } })}
              />
              <Slider
                label="Depth"
                value={st.depth.d}
                min={1}
                max={40}
                onChange={(d) => set({ depth: { ...st.depth!, d } }, `dd:${layer.id}`)}
              />
            </>
          ) : null}
        </Section>
      ) : null}
    </div>
  );
}

// ─── animation ────────────────────────────────────────────────────────────────

/** A sample word for the gallery card, animating only while hovered or focused. */
function previewDesign(
  anim: Partial<StudioAnim>,
  look: Partial<StudioTextStyle> = {},
  bg = '#1F1147',
): StudioDesign {
  return StudioDesignSchema.parse({
    aspect: '16:9',
    duration: 3200,
    background: { fill: { k: 'solid', c: bg } },
    layers: [
      StudioLayerSchema.parse({
        id: 'p',
        kind: 'text',
        x: 960,
        y: 540,
        w: 1600,
        text: 'Hello',
        style: { font: 'poppins', weight: 800, size: 360, ...look },
        anim: { ...anim },
      }),
    ],
  });
}

const GROUP_PHASE: Record<Exclude<StudioAnimGroup, 'premium'>, 'in' | 'loop' | 'out'> = {
  entrance: 'in',
  continuous: 'loop',
  exit: 'out',
};

export function AnimatePanel({
  layer,
  patch,
  rights,
  design,
  setDuration,
  onReplay,
}: {
  layer: StudioLayer | null;
  patch: Patch;
  rights: StudioRights;
  design: StudioDesign;
  setDuration: (ms: number) => void;
  onReplay: () => void;
}) {
  const [group, setGroup] = React.useState<StudioAnimGroup>('entrance');
  const [hover, setHover] = React.useState<string | null>(null);
  const cards = React.useMemo(
    () => ({
      in: STUDIO_ANIMATIONS.filter((a) => a.phase === 'in').map((a) => ({
        id: a.id,
        label: a.label,
        d: previewDesign({ in: a.id }),
      })),
      loop: STUDIO_ANIMATIONS.filter((a) => a.phase === 'loop').map((a) => ({
        id: a.id,
        label: a.label,
        d: previewDesign(
          { loop: a.id, particles: a.id === 'particles' ? 'sparkle' : 'none' },
          a.id.includes('glow') ? { glow: { c: '#FF00E6', size: 30 } } : {},
        ),
      })),
      out: STUDIO_ANIMATIONS.filter((a) => a.phase === 'out').map((a) => ({
        id: a.id,
        label: a.label,
        d: previewDesign({ out: a.id, outMs: 1200 }),
      })),
      fx: STUDIO_EFFECTS.map((e) => ({
        id: e.id,
        label: e.label,
        d: previewDesign(
          { in: e.in ?? null, loop: e.loop ?? null, particles: e.particles ?? 'none' },
          e.look,
          e.bg,
        ),
      })),
    }),
    [],
  );
  if (!layer)
    return (
      <p className="text-label text-text-muted">Pick something on the canvas to animate it.</p>
    );
  const a = layer.anim;
  const setAnim = (p: Partial<StudioAnim>, key?: string) =>
    patch((l) => ({ ...l, anim: { ...l.anim, ...p } }), key);
  const list = group === 'premium' ? cards.fx : cards[GROUP_PHASE[group]];
  const phase = group === 'premium' ? null : GROUP_PHASE[group];
  const current = phase ? a[phase] : a.effect;
  const apply = (id: string | null) => {
    if (group === 'premium') {
      const e = studioEffect(id);
      patch((l) => ({
        ...l,
        style:
          e && l.kind === 'text'
            ? { ...l.style, outline: null, glow: null, shadow: null, depth: null, ...e.look }
            : l.style,
        anim: {
          ...l.anim,
          effect: e?.id ?? null,
          in: e ? (e.in ?? null) : l.anim.in,
          loop: e ? (e.loop ?? null) : l.anim.loop,
          particles: e ? (e.particles ?? 'none') : 'none',
        },
      }));
    } else setAnim({ [phase!]: id, effect: null } as Partial<StudioAnim>);
    setTimeout(onReplay, 30);
  };
  return (
    <div className="flex flex-col gap-4">
      <Section title="Animation gallery">
        <div className="flex flex-wrap gap-1.5">
          {STUDIO_ANIM_GROUPS.map((g) => (
            <Chip key={g} active={group === g} onClick={() => setGroup(g)}>
              {STUDIO_ANIM_GROUP_LABELS[g]}
            </Chip>
          ))}
        </div>
        <p className="text-meta text-text-subtle">
          Hover or focus a card to preview it. Click to use it.
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => apply(null)}
            className={cn(
              'grid min-h-16 place-items-center rounded-lg border text-meta',
              !current ? 'border-accent bg-accent/10 text-text' : 'border-border text-text-muted',
            )}
          >
            None
          </button>
          {list.map((c) => {
            const ok = rights.anim(c.id);
            return (
              <button
                key={c.id}
                type="button"
                disabled={!ok}
                aria-pressed={current === c.id}
                onClick={() => apply(c.id)}
                onMouseEnter={() => setHover(c.id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(c.id)}
                onBlur={() => setHover(null)}
                className={cn(
                  'overflow-hidden rounded-lg border text-left',
                  current === c.id
                    ? 'border-accent ring-2 ring-accent/30'
                    : 'border-border hover:border-accent',
                  !ok && 'opacity-50',
                )}
                title={ok ? c.label : `${c.label} isn’t included in your plan`}
              >
                <StudioPlayer
                  design={c.d}
                  still={hover !== c.id}
                  playing={hover === c.id}
                  label={`${c.label} preview`}
                />
                <span className="flex items-center gap-1 px-2 py-1 text-meta text-text">
                  {!ok ? (
                    <Lock className="size-3" />
                  ) : hover === c.id ? (
                    <Play className="size-3" />
                  ) : null}
                  {c.label}
                </span>
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Timing">
        <Slider
          label="Delay"
          value={a.delay}
          min={0}
          max={Math.max(1000, design.duration - 500)}
          step={50}
          onChange={(delay) => setAnim({ delay }, `delay:${layer.id}`)}
          onCommit={onReplay}
          format={(v) => `${(v / 1000).toFixed(2)}s`}
        />
        <Slider
          label="Speed"
          value={Number((1 / a.speed).toFixed(2))}
          min={0.25}
          max={4}
          step={0.05}
          onChange={(v) => setAnim({ speed: Number((1 / v).toFixed(3)) }, `speed:${layer.id}`)}
          onCommit={onReplay}
          format={(v) => `${v.toFixed(2)}×`}
        />
        <Slider
          label="Entrance length"
          value={a.inMs ?? 700}
          min={100}
          max={4000}
          step={50}
          onChange={(inMs) => setAnim({ inMs }, `inMs:${layer.id}`)}
          onCommit={onReplay}
          format={(v) => `${(v / 1000).toFixed(2)}s`}
        />
        <Slider
          label="Exit length"
          value={a.outMs ?? 600}
          min={100}
          max={4000}
          step={50}
          onChange={(outMs) => setAnim({ outMs }, `outMs:${layer.id}`)}
          onCommit={onReplay}
          format={(v) => `${(v / 1000).toFixed(2)}s`}
        />
        <Slider
          label="Letter / word gap"
          value={a.stagger ?? 50}
          min={0}
          max={400}
          step={5}
          onChange={(stagger) => setAnim({ stagger }, `stagger:${layer.id}`)}
          onCommit={onReplay}
          format={(v) => `${v}ms`}
        />
        <Slider
          label="Intensity"
          value={a.intensity}
          min={0}
          max={2}
          step={0.05}
          onChange={(intensity) => setAnim({ intensity }, `int:${layer.id}`)}
          onCommit={onReplay}
          format={(v) => `${Math.round(v * 100)}%`}
        />
        <Slider
          label="Design length"
          value={design.duration}
          min={2000}
          max={30000}
          step={500}
          onChange={setDuration}
          onCommit={onReplay}
          format={(v) => `${(v / 1000).toFixed(1)}s`}
        />
      </Section>
      <Section title="Behaviour">
        <div className="flex flex-wrap gap-1.5">
          <span className="w-full text-meta text-text-muted">Animate by</span>
          {(['auto', 'block', 'word', 'letter'] as const).map((u) => (
            <Chip key={u} active={a.unit === u} onClick={() => setAnim({ unit: u })}>
              {u === 'auto'
                ? 'Automatic'
                : u === 'block'
                  ? 'Whole text'
                  : u === 'word'
                    ? 'Word by word'
                    : 'Letter by letter'}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="w-full text-meta text-text-muted">Direction</span>
          {(['forward', 'reverse', 'center', 'random'] as const).map((d) => (
            <Chip key={d} active={a.direction === d} onClick={() => setAnim({ direction: d })}>
              {d === 'forward'
                ? 'Start to end'
                : d === 'reverse'
                  ? 'End to start'
                  : d === 'center'
                    ? 'From the middle'
                    : 'Random'}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="w-full text-meta text-text-muted">Smoothness</span>
          {(
            [
              [null, 'Preset'],
              ['linear', 'Even'],
              ['out', 'Smooth'],
              ['inOut', 'Gentle'],
              ['back', 'Overshoot'],
              ['elastic', 'Elastic'],
              ['bounce', 'Bounce'],
            ] as const
          ).map(([e, l]) => (
            <Chip key={l} active={a.ease === e} onClick={() => setAnim({ ease: e })}>
              {l}
            </Chip>
          ))}
        </div>
        <Toggle
          label="Loop the continuous animation forever"
          checked={a.loopForever}
          onChange={(loopForever) => setAnim({ loopForever })}
        />
        {!a.loopForever ? (
          <Slider
            label="Repeat"
            value={a.repeat}
            min={1}
            max={20}
            onChange={(repeat) => setAnim({ repeat }, `rep:${layer.id}`)}
            format={(v) => `${v}×`}
          />
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          <span className="w-full text-meta text-text-muted">Particles around it</span>
          {STUDIO_PARTICLES.map((p) => (
            <Chip key={p} active={a.particles === p} onClick={() => setAnim({ particles: p })}>
              {STUDIO_PARTICLE_LABELS[p]}
            </Chip>
          ))}
        </div>
      </Section>
    </div>
  );
}

// ─── background ───────────────────────────────────────────────────────────────

export function BackgroundPanel({
  design,
  setDesign,
  prefs,
  onPrefs,
  onPicture,
}: {
  design: StudioDesign;
  setDesign: (fn: (d: StudioDesign) => StudioDesign, key?: string) => void;
  prefs: StudioPrefs;
  onPrefs: (p: StudioPrefs) => void;
  onPicture: (f: File | null) => void;
}) {
  const b = design.background;
  const set = (p: Partial<StudioDesign['background']>, key?: string) =>
    setDesign((d) => ({ ...d, background: { ...d.background, ...p } }), key);
  return (
    <div className="flex flex-col gap-4">
      <Section title="Colour">
        <FillPicker
          value={b.fill}
          onChange={(fill) => set({ fill })}
          prefs={prefs}
          onPrefs={onPrefs}
        />
      </Section>
      <Section title="Picture">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center rounded-lg border border-border px-3 py-2 text-label text-text hover:bg-surface-raised">
            Choose a picture
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => onPicture(e.target.files?.[0] ?? null)}
            />
          </label>
          {b.imageUrl || b.imageId ? (
            <Chip onClick={() => onPicture(null)}>Remove picture</Chip>
          ) : null}
        </div>
        {b.imageUrl || b.imageId ? (
          <Slider
            label="Darken for readability"
            value={Math.round(b.dim * 100)}
            min={0}
            max={90}
            onChange={(v) => set({ dim: v / 100 }, 'dim')}
            format={(v) => `${v}%`}
          />
        ) : null}
      </Section>
      <Section title="Pattern">
        <div className="flex flex-wrap gap-1.5">
          {STUDIO_PATTERNS.map((p) => (
            <Chip key={p} active={b.pattern === p} onClick={() => set({ pattern: p })}>
              {p === 'none' ? 'None' : p.charAt(0).toUpperCase() + p.slice(1)}
            </Chip>
          ))}
        </div>
        {b.pattern !== 'none' ? (
          <ColorField
            label="Pattern colour"
            value={b.patternColor.slice(0, 7)}
            onChange={(patternColor) => set({ patternColor })}
          />
        ) : null}
        <Toggle
          label="Move the background slowly"
          checked={b.animated}
          onChange={(animated) => set({ animated })}
        />
      </Section>
      <Section title="Background effects">
        <div className="flex flex-wrap gap-1.5">
          {STUDIO_PARTICLES.map((p) => (
            <Chip key={p} active={b.particles === p} onClick={() => set({ particles: p })}>
              {STUDIO_PARTICLE_LABELS[p]}
            </Chip>
          ))}
        </div>
      </Section>
    </div>
  );
}

// ─── stickers ─────────────────────────────────────────────────────────────────

const STICKERS =
  '✨ 🔥 💖 🎉 🎊 🎈 🎁 🎂 🥳 😍 😎 🤩 😂 🥰 👏 🙌 👋 💯 ⭐ 🌟 💫 ⚡ 🌈 ☀️ 🌙 🌸 🌺 🌴 🍀 🍕 ☕ 🍰 🎵 🎧 📣 📢 💼 📈 🚀 💡 🏆 🎯 ✅ ❤️ 💜 💙 💚 🧡 🪔 🎄 🎃 🕌 🛕 🪅 🇮🇳 📍 ⏰ 📅 💬'.split(
    ' ',
  );

export function StickersPanel({ onAdd }: { onAdd: (l: StudioLayer) => void }) {
  const base = (over: Partial<StudioLayer>) =>
    StudioLayerSchema.parse({
      id: studioLayerId(),
      kind: 'sticker',
      x: 540,
      y: 700,
      w: 220,
      h: 220,
      anim: { in: 'pop-in', loop: 'float' },
      ...over,
    });
  return (
    <div className="flex flex-col gap-4">
      <Section title="Emoji stickers">
        <div className="grid grid-cols-8 gap-1">
          {STICKERS.map((e) => (
            <button
              key={e}
              type="button"
              aria-label={`Add ${e}`}
              onClick={() => onAdd(base({ text: e }))}
              className="grid aspect-square place-items-center rounded-lg text-2xl hover:bg-surface-raised"
            >
              {e}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Shapes and decorations">
        <div className="grid grid-cols-4 gap-1.5">
          {STUDIO_SHAPES.map((s) => (
            <Chip
              key={s}
              onClick={() =>
                onAdd(
                  base({
                    kind: 'shape',
                    shape: s,
                    w: s === 'line' ? 420 : 260,
                    h: s === 'line' ? 16 : 260,
                    style: {
                      ...StudioLayerSchema.parse({ id: 'x', kind: 'shape', x: 0, y: 0, w: 10 })
                        .style,
                      fill: { k: 'grad', stops: ['#FF5F6D', '#FFC371'], angle: 90, radial: false },
                    },
                    anim: {
                      ...StudioLayerSchema.parse({ id: 'x', kind: 'shape', x: 0, y: 0, w: 10 })
                        .anim,
                      in: 'zoom-in',
                      loop: s === 'star' || s === 'burst' ? 'pulse' : null,
                    },
                  }),
                )
              }
              className="justify-center capitalize"
            >
              {s}
            </Chip>
          ))}
        </div>
        <p className="text-meta text-text-subtle">
          Underlines, highlight markers, speech bubbles, callouts, badges and frames are text boxes:
          pick them under Colour → Text box.
        </p>
      </Section>
    </div>
  );
}

// ─── layers ───────────────────────────────────────────────────────────────────

export function LayersPanel({
  design,
  selectedId,
  onSelect,
  setDesign,
  onDuplicate,
  onDelete,
}: {
  design: StudioDesign;
  selectedId: string | null;
  onSelect: (id: string) => void;
  setDesign: (fn: (d: StudioDesign) => StudioDesign) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const move = (id: string, dir: 1 | -1) =>
    setDesign((d) => {
      const i = d.layers.findIndex((l) => l.id === id);
      const j = i + dir;
      if (j < 0 || j >= d.layers.length) return d;
      const layers = [...d.layers];
      [layers[i], layers[j]] = [layers[j]!, layers[i]!];
      return { ...d, layers };
    });
  const toggle = (id: string, k: 'hidden' | 'locked') =>
    setDesign((d) => ({
      ...d,
      layers: d.layers.map((l) => (l.id === id ? { ...l, [k]: !l[k] } : l)),
    }));
  return (
    <ol className="flex flex-col gap-1.5" aria-label="Layers, top first">
      {[...design.layers].reverse().map((l) => (
        <li
          key={l.id}
          className={cn(
            'flex items-center gap-1 rounded-lg border px-2 py-1.5',
            selectedId === l.id ? 'border-accent bg-accent/10' : 'border-border',
          )}
        >
          <button
            type="button"
            className="min-w-0 flex-1 truncate text-left text-label text-text"
            onClick={() => onSelect(l.id)}
          >
            {l.kind === 'text'
              ? `Aa  ${l.text || 'Text'}`
              : l.kind === 'sticker'
                ? `${l.text}  Sticker`
                : `◆  ${l.shape}`}
          </button>
          <IconBtn label="Bring forward" onClick={() => move(l.id, 1)}>
            <ArrowUp className="size-3.5" />
          </IconBtn>
          <IconBtn label="Send backward" onClick={() => move(l.id, -1)}>
            <ArrowDown className="size-3.5" />
          </IconBtn>
          <IconBtn label={l.hidden ? 'Show' : 'Hide'} onClick={() => toggle(l.id, 'hidden')}>
            {l.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </IconBtn>
          <IconBtn label={l.locked ? 'Unlock' : 'Lock'} onClick={() => toggle(l.id, 'locked')}>
            {l.locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
          </IconBtn>
          <IconBtn label="Duplicate" onClick={() => onDuplicate(l.id)}>
            <Copy className="size-3.5" />
          </IconBtn>
          <IconBtn label="Delete" onClick={() => onDelete(l.id)} danger>
            <Trash2 className="size-3.5" />
          </IconBtn>
        </li>
      ))}
    </ol>
  );
}

function IconBtn({
  label,
  onClick,
  children,
  danger,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        'grid size-7 place-items-center rounded hover:bg-surface-raised',
        danger ? 'text-danger' : 'text-text-muted',
      )}
    >
      {children}
    </button>
  );
}
