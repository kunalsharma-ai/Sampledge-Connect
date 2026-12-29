'use client';
import * as React from 'react';
import { Check, Sparkles } from 'lucide-react';
import {
  ICON_ANIMATIONS,
  ICON_CONTAINERS,
  ICON_PACKS,
  ICON_REGISTRY,
  ICON_STYLES,
  ICON_STYLE_GROUPS,
  ORIGINAL_PACK,
  applyIconPack,
  changeIconLook,
  isMenuIcon,
  type IconColors,
  type IconContainerId,
  type IconEntry,
  type IconLook,
  type IconPrefs,
} from '@sampledge/contracts';
import { contrastRatio, mix } from '@sampledge/design-tokens';
import { Switch, cn } from '@sampledge/ui';
import { ensureGlyphs } from '@/lib/iconverse';
import { IconSample } from './collections';
import { IconColorField } from './color-field';
import { EntryIcon } from './entry-icon';

const box = 'rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5';
const card = (on: boolean) =>
  cn(
    'min-w-0 rounded-xl border-2 p-2.5 text-start transition-colors',
    on ? 'border-accent bg-accent-soft' : 'border-border hover:border-border-strong',
  );
const Name = ({ on, children }: { on: boolean; children: React.ReactNode }) => (
  <span className="flex items-center gap-1 text-meta text-text">
    <span className="truncate">{children}</span>
    {on ? <Check className="size-3.5 shrink-0 text-accent" aria-hidden /> : null}
  </span>
);

const SHAPES: IconContainerId[] = [
  'rounded',
  'circle',
  'square',
  'none',
  'soft',
  'glass',
  'raised',
  'gradient-circle',
  'neon',
  'metallic',
  'animated-gradient',
  'transparent',
];
const CORNERS: Partial<Record<IconContainerId, number>> = { rounded: 30, square: 8 };
const MOVES = ['none', 'signature', 'hover', 'float', 'pulse', 'bounce', 'tilt3d', 'glow'] as const;
const PAIRS: [string, string, string][] = [
  ['Blue', '#FFFFFF', '#2563EB'],
  ['Green', '#FFFFFF', '#0F6B4F'],
  ['Purple', '#FFFFFF', '#6D28D9'],
  ['Pink', '#FFFFFF', '#BE185D'],
  ['Red', '#FFFFFF', '#B91C1C'],
  ['Gold on black', '#F5B83D', '#141414'],
  ['Black', '#FFFFFF', '#18181B'],
  ['Mint', '#0A5A42', '#CFF3E0'],
  ['Peach', '#9A3412', '#FFEDD5'],
  ['Sky', '#0C4A6E', '#BAE6FD'],
];
/** Icons are pictures, so 3 : 1 (WCAG 1.4.11) keeps them readable. */
const READABLE = 3;
/** An icon colour and its background that can be told apart; the one not chosen last gives way. */
export function readable(icon: string, back: string, keep: 'icon' | 'back') {
  if (contrastRatio(icon, back) >= READABLE) return { icon, back, helped: false };
  const base = keep === 'icon' ? icon : back;
  const [w, k] = [contrastRatio('#FFFFFF', base), contrastRatio('#111827', base)];
  const other = w >= k ? mix('#FFFFFF', base, 0.06) : mix('#111827', base, 0.06);
  return keep === 'icon'
    ? { icon, back: other, helped: true }
    : { icon: other, back, helped: true };
}

const MENU = ICON_REGISTRY.filter(isMenuIcon);
const IDS = MENU.map((e) => e.id);

/** Icon themes, and the style, shape, colours and movement of every icon of the menu. Used by the studio on what is being designed. */
export function IconLooks({
  sections,
  prefs,
  onChange,
  onEdit,
}: {
  /** The sections of the menu, in its order. */
  sections: string[];
  prefs: IconPrefs;
  onChange: (p: IconPrefs) => void;
  /** One icon on its own. */
  onEdit: (e: IconEntry) => void;
}) {
  const [helped, setHelped] = React.useState(false);
  const mine = MENU.filter((e) => e.id.startsWith('nav.') && sections.includes(e.id.slice(4)));
  const lead = mine[0] ?? MENU[0]!;
  // What all icons share is read from the first one.
  const own: IconLook = prefs.items?.[lead.id] ?? {};
  React.useEffect(() => {
    void ensureGlyphs(MENU.flatMap((e) => [`lib:${e.glyph}`, ...(e.art ? [`art:${e.art}`] : [])]));
  }, []);
  const save = onChange;
  const all = (look: IconLook) => save(changeIconLook(prefs, IDS, look));
  const pack = prefs.pack ?? ORIGINAL_PACK;
  const theme = ICON_PACKS.find((p) => p.id === pack);
  const shape = own.container ?? theme?.look.container ?? null;
  const colours = own.colors ?? {};
  const paint = (icon: string, back: string, keep: 'icon' | 'back') => {
    const r = readable(icon, back, keep);
    setHelped(r.helped);
    const colors: IconColors = {
      primary: r.icon,
      secondary: mix(r.icon, r.back, 0.25),
      accent: r.icon,
      container: r.back,
      background: mix(r.back, '#000000', 0.16),
      border: null,
      glow: null,
    };
    // A colour needs something to stand on: icons as they come get a tile of their own.
    all({
      colors,
      ...(shape ? {} : { container: 'rounded', radius: 30, style: own.style ?? 'solid' }),
    });
  };
  const plain = () => {
    setHelped(false);
    all({ colors: null });
  };
  return (
    <div className="@container flex flex-col gap-4">
      <section className={box} aria-label="Icon theme" data-testid="icon-themes">
        <h3 className="text-label font-semibold text-text">Icon theme</h3>
        <p className="mb-3 text-meta text-text-muted">
          A complete set for the menu. Style, shape and colours below can still be changed.
        </p>
        <div
          role="radiogroup"
          aria-label="Icon theme"
          className="grid grid-cols-2 gap-2 @2xl:grid-cols-3 @4xl:grid-cols-4"
        >
          {[{ id: ORIGINAL_PACK, name: 'SampConnect' }, ...ICON_PACKS].map((p) => {
            const on = pack === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                data-testid={`icon-theme-${p.id}`}
                onClick={() => {
                  setHelped(false);
                  save(applyIconPack(prefs, p.id, 'app', ICON_REGISTRY, 'replace'));
                }}
                className={cn(card(on), 'flex flex-col gap-2 overflow-hidden')}
              >
                <Sample id={p.id} />
                <Name on={on}>{p.name}</Name>
              </button>
            );
          })}
        </div>
      </section>

      <section className={box} aria-label="Icon shape and style" data-testid="icon-shape">
        <h3 className="mb-3 text-label font-semibold text-text">Icon shape</h3>
        <div
          role="radiogroup"
          aria-label="Icon shape"
          className="grid grid-cols-3 gap-2 @md:grid-cols-4 @xl:grid-cols-6 @5xl:grid-cols-12"
        >
          {SHAPES.map((id) => {
            const on = shape === id;
            const look: IconLook = { container: id, radius: CORNERS[id] ?? null };
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                data-testid={`icon-shape-${id}`}
                onClick={() => all(look)}
                className={cn(card(on), 'flex flex-col items-center gap-1.5')}
              >
                <EntryIcon entry={lead} size={36} look={{ ...theme?.look, ...own, ...look }} />
                <Name on={on}>{ICON_CONTAINERS.find((c) => c.id === id)!.label}</Name>
              </button>
            );
          })}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block text-label text-text">
            Drawing style
            <select
              value={own.style ?? theme?.look.style ?? ''}
              onChange={(e) => all({ style: (e.target.value || null) as IconLook['style'] })}
              data-testid="icon-style"
              className="mt-1.5 h-11 w-full rounded-md border border-border bg-surface px-2.5 text-label font-normal text-text"
            >
              <option value="">As the theme draws it</option>
              {ICON_STYLE_GROUPS.map((g) => (
                <optgroup key={g.id} label={g.label}>
                  {ICON_STYLES.filter((s) => s.group === g.id).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="block text-label text-text">
            Movement
            <select
              value={own.animation ?? theme?.look.animation ?? ''}
              onChange={(e) =>
                all({ animation: (e.target.value || null) as IconLook['animation'] })
              }
              data-testid="icon-move"
              className="mt-1.5 h-11 w-full rounded-md border border-border bg-surface px-2.5 text-label font-normal text-text"
            >
              <option value="">As the theme moves it</option>
              {ICON_ANIMATIONS.filter(
                (m) => (MOVES as readonly string[]).includes(m.id) || m.id === own.animation,
              ).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className={box} aria-label="Icon colours" data-testid="icon-colours">
        <h3 className="mb-3 text-label font-semibold text-text">Icon colours</h3>
        <label className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
          <span className="min-w-0">
            <span className="block text-label text-text">Follow the app’s colours</span>
            <span className="block text-meta text-text-muted">
              Icons change with the colours of the app.
            </span>
          </span>
          <Switch
            checked={prefs.match === 'all'}
            onChange={(on: boolean) => save({ ...prefs, match: on ? 'all' : 'off' })}
            label="Follow the app’s colours"
          />
        </label>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Icon colours">
          <button
            type="button"
            role="radio"
            aria-checked={!colours.primary}
            onClick={plain}
            className={cn(card(!colours.primary), 'flex min-h-11 items-center gap-2 px-3 py-1.5')}
          >
            <Sparkles className="size-4 text-accent" aria-hidden />
            <Name on={!colours.primary}>As the theme</Name>
          </button>
          {PAIRS.map(([name, icon, back]) => {
            const on = colours.primary === icon && colours.container === back;
            return (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={on}
                data-testid={`icon-colour-${back.slice(1)}`}
                onClick={() => paint(icon, back, 'back')}
                className={cn(card(on), 'flex min-h-11 items-center gap-2 px-3 py-1.5')}
              >
                <span
                  aria-hidden
                  className="grid size-6 place-items-center rounded-full"
                  style={{ background: back }}
                >
                  <span className="size-2.5 rounded-full" style={{ background: icon }} />
                </span>
                <Name on={on}>{name}</Name>
              </button>
            );
          })}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <IconColorField
            label="Your own icon colour"
            value={colours.primary}
            format="hex"
            testId="icon-own-colour"
            onChange={(c) => (c ? paint(c, colours.container ?? '#FFFFFF', 'icon') : plain())}
          />
          <IconColorField
            label="Your own background colour"
            value={colours.container}
            format="hex"
            testId="icon-own-back"
            onChange={(c) => (c ? paint(colours.primary ?? '#FFFFFF', c, 'back') : plain())}
          />
        </div>
        <p role="status" className="mt-3 text-meta text-text-muted">
          {helped
            ? 'These two colours were too close to tell apart, so the other one was changed.'
            : ''}
        </p>
      </section>

      <section className={box} aria-label="One icon at a time" data-testid="icon-single">
        <h3 className="text-label font-semibold text-text">One icon at a time</h3>
        <p className="mb-3 text-meta text-text-muted">
          Choose an icon to give it its own picture, style, colours and movement.
        </p>
        <div className="flex flex-wrap gap-2">
          {mine.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => onEdit(e)}
              className={cn(card(false), 'flex items-center gap-2 py-1.5')}
            >
              <EntryIcon entry={e} size={28} />
              <span className="text-meta text-text">{e.label}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

const Sample = React.memo(function Sample({ id }: { id: string }) {
  const prefs = React.useMemo(() => ({ pack: id }), [id]);
  return <IconSample prefs={prefs} size={28} />;
});
