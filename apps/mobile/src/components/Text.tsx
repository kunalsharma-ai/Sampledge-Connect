import { Text as RNText, type TextProps } from 'react-native';
import { type as typeScale } from '../theme/themes';
import { useCopyOpen } from '../lib/systemNotices';
import { useTheme } from '../theme/ThemeProvider';

type Variant = keyof typeof typeScale;
type Tone = 'default' | 'muted' | 'subtle' | 'accent' | 'danger' | 'onAccent';

export function Text({
  variant = 'body',
  tone = 'default',
  style,
  ...rest
}: TextProps & { variant?: Variant; tone?: Tone }) {
  const { theme, textScale } = useTheme();
  const c = theme.colors;
  const t = typeScale[variant] as { fontSize?: number; lineHeight?: number };
  const scaled =
    textScale !== 1
      ? {
          fontSize: t.fontSize ? Math.round(t.fontSize * textScale * 10) / 10 : undefined,
          lineHeight: t.lineHeight ? Math.round(t.lineHeight * textScale) : undefined,
        }
      : null;
  const color = {
    default: c.text,
    muted: c.textMuted,
    subtle: c.textSubtle,
    accent: c.accent,
    danger: c.danger,
    onAccent: c.onAccent,
  }[tone];
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[typeScale[variant], scaled, { color }, style]}
    />
  );
}

/**
 * Text of a page (a note, a transcript, a comment): selectable only while copy protection is off
 * (docs/copy-protection.md). Values shown to be copied, such as links and keys, use Text selectable.
 */
export function PageText(props: Omit<Parameters<typeof Text>[0], 'selectable'>) {
  return <Text {...props} selectable={useCopyOpen()} />;
}
