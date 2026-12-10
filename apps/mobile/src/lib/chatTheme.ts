import {
  CHAT_THEMES,
  CHAT_THEME_CATEGORY_LABELS,
  chatThemeAllowed,
  effectiveChatTheme,
  isMyChatTheme,
  myChatTheme,
  type ChatBackgroundAdjust,
  type ChatThemeCategory,
  type ChatThemeChoice,
  type ChatThemeId,
  type ChatThemePolicy,
  type CustomChatTheme,
} from '@sampledge/contracts';
import {
  chatLayersToSvg,
  chatThemeStyle,
  customChatThemeStyle,
  parseHex,
  type ThemeColors,
} from '@sampledge/design-tokens';
import type { Palette } from '../theme/themes';

/**
 * Chat themes on the phone. Colours and art come from the same design tokens as the web
 * (`chatThemeStyle` / `customChatThemeStyle`), so contrast rules hold; backgrounds are drawn
 * with react-native-svg from the same layers the web paints with CSS.
 */
export interface ChatLook {
  id: ChatThemeChoice;
  base: string;
  bubbleOwn: string;
  bubbleOwnFg: string;
  bubbleOther: string;
  bubbleOtherFg: string;
  accent: string;
  /** The background has its own art: text outside bubbles gets a halo in `halo`. */
  rich: boolean;
  halo: string;
  /** The whole-area SVG (gradients, glows, patterns, emoji, art), or null. */
  fillXml: string | null;
  /** A scene along the bottom, with its aspect ratio, or null. */
  scene: { xml: string; aspect: number } | null;
  /** A picture from one of your own themes, with its edits. */
  picture: { url: string; adjust: ChatBackgroundAdjust } | null;
}

/** The design-token color names chatThemeStyle reads, from the phone's palette. */
export function tokenColors(p: Palette): ThemeColors {
  return {
    bg: p.background,
    bgGradientFrom: p.glow[0],
    bgGradientTo: p.glow[1],
    surface: p.surface,
    surfaceRaised: p.surfaceRaised,
    surfaceSunken: p.surfaceSunken,
    surfaceGlass: p.surface,
    border: p.border,
    borderStrong: p.border,
    text: p.text,
    textMuted: p.textMuted,
    textSubtle: p.textSubtle,
    accent: p.accent,
    accentHover: p.accent,
    accentFg: p.onAccent,
    accentSoft: p.accent,
    accent2: p.accentSecondary,
    accent2Soft: p.accentSecondary,
    ring: p.accent,
    success: p.success,
    warning: p.warning,
    danger: p.danger,
    info: p.accent,
    bubbleOwn: p.bubbleOwn,
    bubbleOwnFg: p.bubbleOwnText,
    bubbleOther: p.bubbleOther,
    shadowColor: '#000000',
  };
}

/** rgba() that react-native-svg reads (the web's CSS `rgb(r g b / a%)` form is not supported). */
export function rgba(hex: string, alpha: number): string {
  const { r, g, b } = parseHex(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** CSS4 `rgb(r g b / a%)` (web art) as `rgba(r,g,b,a)`, which react-native-svg reads. */
export function svgColors(xml: string): string {
  return xml.replace(
    /rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)(%?)\)/g,
    (_, r: string, g: string, b: string, a: string, pct: string) =>
      `rgba(${r},${g},${b},${pct ? Number(a) / 100 : Number(a)})`,
  );
}

/** Your themes and how to reach their pictures (for `my:` choices). */
export interface LookContext {
  mine?: readonly CustomChatTheme[];
  imageUrl?: (imageId: string) => string | null;
}

/** How a conversation looks with this theme choice over the given app theme. */
export function chatLook(
  id: ChatThemeChoice,
  p: Palette,
  dark: boolean,
  ctx: LookContext = {},
): ChatLook {
  const mode = dark ? 'dark' : 'light';
  const custom = isMyChatTheme(id) ? myChatTheme(ctx.mine ?? [], id) : null;
  const s = custom
    ? customChatThemeStyle(custom, tokenColors(p), mode)
    : chatThemeStyle(isMyChatTheme(id) ? 'default' : id, tokenColors(p), mode);
  // Ids are per theme: on the web build every SVG shares one document, so equal ids collide.
  const svg = chatLayersToSvg(s.layers, `c-${id.replace(':', '-')}`);
  const fill = svg.fill ? svgColors(svg.fill) : null;
  const scene = svg.scene ? { ...svg.scene, xml: svgColors(svg.scene.xml) } : null;
  const picture =
    custom?.background.kind === 'image'
      ? (() => {
          const url = ctx.imageUrl?.((custom.background as { imageId: string }).imageId);
          return url
            ? { url, adjust: (custom.background as { adjust: ChatBackgroundAdjust }).adjust }
            : null;
        })()
      : null;
  return {
    id,
    base: s.base,
    bubbleOwn: s.bubbleOwn,
    bubbleOwnFg: s.bubbleOwnFg,
    bubbleOther: s.bubbleOther,
    bubbleOtherFg: s.bubbleOtherFg,
    accent: s.accent,
    rich: s.rich || !!picture,
    halo: s.halo,
    fillXml: picture ? null : fill,
    scene: picture ? null : scene,
    picture,
  };
}

export type ChatThemeEntry = (typeof CHAT_THEMES)[number];

export const CATEGORY_LABEL = CHAT_THEME_CATEGORY_LABELS;

/** Picker order: the new artwork first, then the original office, pattern and colour themes. */
const ORDER: ChatThemeCategory[] = [
  'classic',
  'gradient',
  'nature',
  'premium',
  'abstract',
  'emoji',
  'minimal',
  'solid',
  'office',
  'pattern',
  'color',
];

/** Themes grouped for the picker, with whether the organization lets you choose each. */
export function themeGroups(policy: ChatThemePolicy) {
  return ORDER.map((cat) => ({
    category: cat,
    label: CATEGORY_LABEL[cat],
    themes: CHAT_THEMES.filter((t) => t.category === cat).map((t) => ({
      ...t,
      allowed: chatThemeAllowed(t.id, policy),
    })),
  })).filter((g) => g.themes.length);
}

/** What a tile saves (as on the web): tapping the default while following it keeps following. */
export function choiceFor(
  id: ChatThemeChoice,
  policy: ChatThemePolicy,
  current: ChatThemeChoice | null,
): ChatThemeChoice | null {
  return id === policy.defaultThemeId && current === null ? null : id;
}

export { effectiveChatTheme };
