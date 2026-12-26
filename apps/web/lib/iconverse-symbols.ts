import {
  iconEntry,
  isMenuIcon,
  resolveIcon,
  type IconAnimationId,
  type IconEntry,
  type IconLook,
  type IconSources,
} from '@sampledge/contracts';
import {
  drawIcon,
  iconPalette,
  iconSvg,
  type DrawPart,
  type IconBase,
} from '@sampledge/design-tokens';

/**
 * Small symbols (Send, Delete, Lock, a tick…) are used in hundreds of places, so a customized one
 * is not drawn by a component: a style sheet repaints every copy of it at once. The sheet only
 * has the symbols somebody changed, so it is empty for most people. Everything in it comes from
 * checked colours, numbers and shapes, and the pictures are encoded, so nothing can leave a rule.
 */
const HOST = `:is(button,a,summary,[role='tab'],[role='menuitem'],[role='option'],.group)`;
const ON = `:is([data-active],[aria-current='page'],[aria-selected='true'],[aria-checked='true'],[aria-pressed='true'])`;

/** Motions that work on a small symbol as a whole. */
export const SYMBOL_ANIMATIONS: Partial<Record<IconAnimationId, string>> = {
  float: 'iv-float calc(2.4s / var(--iv-speed)) ease-in-out infinite',
  pulse: 'iv-pulse calc(1.4s / var(--iv-speed)) ease-in-out infinite',
  rotate: 'iv-turn calc(1.6s / var(--iv-speed)) linear infinite',
  bounce: 'iv-bounce calc(1.3s / var(--iv-speed)) ease infinite',
  ring: 'iv-ring calc(1.8s / var(--iv-speed)) ease-in-out infinite',
  liquid: 'iv-wobble calc(2.4s / var(--iv-speed)) ease-in-out infinite',
  hover: 'iv-pulse calc(0.7s / var(--iv-speed)) ease-in-out 1',
};

const picture = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

function paint(look: IconLook, parts: readonly DrawPart[], base: IconBase): string {
  const colored = Object.values(look.colors ?? {}).some(Boolean);
  const side = 24 / Math.min(Math.max(look.size ?? 1, 0.6), 1.3);
  const at = 12 - side / 2;
  const svg = iconSvg(
    drawIcon(parts, look.style ?? 'outline', look.stroke ?? 2),
    iconPalette('none', look.colors, base),
    { angle: look.angle ?? 0, viewBox: `${at} ${at} ${side} ${side}` },
  );
  // Without colours of its own a symbol keeps the colour of the text or button it is in.
  return colored
    ? `background:${picture(svg)} center/100% 100% no-repeat;`
    : `background:currentColor;-webkit-mask:${picture(svg)} center/100% 100% no-repeat;mask:${picture(svg)} center/100% 100% no-repeat;`;
}

export function symbolRules(
  entry: IconEntry,
  look: IconLook,
  parts: readonly DrawPart[] | undefined,
  base: IconBase,
): string {
  // Section tiles that happen to use the same drawing are icons of their own.
  const me = `svg.lucide-${entry.glyph}:not(.sc-icon3d-glyph,.iv-keep)`;
  const out: string[] = [];
  const drawn = look.icon || look.style || look.stroke || look.size || look.angle || look.colors;
  if (parts && drawn) {
    out.push(`${me}>*{display:none}`, `${me}{${paint(look, parts, base)}}`);
    for (const [state, at] of [
      ['selected', `${HOST}${ON} ${me}`],
      ['hover', `${HOST}:hover ${me}`],
      ['active', `${HOST}:active ${me}`],
      ['disabled', `${HOST}:is(:disabled,[aria-disabled='true']) ${me}`],
    ] as const) {
      const own = Object.fromEntries(
        Object.entries(look.states?.[state] ?? {}).filter(([, v]) => v),
      );
      if (Object.keys(own).length)
        out.push(`${at}{${paint({ ...look, colors: { ...look.colors, ...own } }, parts, base)}}`);
    }
  }
  if (look.opacity) out.push(`${me}{opacity:${look.opacity}}`);
  const motion = SYMBOL_ANIMATIONS[look.animation ?? 'none'];
  if (motion)
    // Only while pointed at (or selected): there can be hundreds of one symbol on a page.
    out.push(
      `@media (prefers-reduced-motion:no-preference){html:not([data-motion='reduced']) ${
        look.trigger === 'selected' ? `${HOST}${ON}` : `${HOST}:hover`
      } ${me}{--iv-speed:${look.speed ?? 1};--iv-force:${look.intensity ?? 1};animation:${motion}}}`,
    );
  return out.join('\n');
}

/** Ids of the small symbols somebody changed. */
export const changedSymbols = (src: IconSources) =>
  [...new Set([...Object.keys(src.mine?.items ?? {}), ...Object.keys(src.defaults?.items ?? {})])]
    .map((id) => iconEntry(id))
    .filter((e): e is IconEntry => !!e && !isMenuIcon(e));

export function symbolSheet(
  src: IconSources,
  glyphs: ReadonlyMap<string, DrawPart[]>,
  base: IconBase,
): string {
  return changedSymbols(src)
    .map((e) => {
      const look = resolveIcon(e.id, src);
      const parts =
        look && (glyphs.get(look.icon ?? `lib:${e.glyph}`) ?? glyphs.get(`lib:${e.glyph}`));
      return look ? symbolRules(e, look, parts ?? undefined, base) : '';
    })
    .join('\n');
}
