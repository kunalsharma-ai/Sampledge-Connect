import type { TextStyle } from 'react-native';
import type { Letters } from './appFont';

const heavy = (w: TextStyle['fontWeight']) =>
  w === 'bold' || w === 'semibold' || w === 'medium' || w === 'black' || w === 'heavy' || Number(w) >= 500; // prettier-ignore

/**
 * What a text adds to its own style to be in the app's font. A font on a phone is one family per
 * weight, so the weight becomes the family. Text with a family of its own (code, icons, cards) and
 * what stands inside such a text keep theirs. A text inside another one only says what it changes.
 */
export function lettersFor(
  style: TextStyle | undefined,
  l: Letters,
  inside: 'none' | 'app' | 'own',
): TextStyle | null {
  const { fontFamily, fontWeight, fontSize, fontStyle } = style ?? {};
  if (fontFamily || inside === 'own') return null;
  if (inside === 'app' && fontWeight === undefined && fontSize === undefined) return null;
  const big = heavy(fontWeight);
  const out: { -readonly [K in keyof TextStyle]: TextStyle[K] } = {};
  if (inside === 'none' || fontWeight !== undefined) {
    if (l.regular && l.medium) {
      out.fontFamily = big ? l.medium : l.regular;
      out.fontWeight = 'normal';
    } else out.fontWeight = big ? '500' : '400';
  }
  if (l.scale !== 1 && (inside === 'none' || fontSize !== undefined))
    out.fontSize = Math.round((fontSize ?? 14) * l.scale * 10) / 10;
  if (fontStyle) out.fontStyle = fontStyle;
  return out;
}
