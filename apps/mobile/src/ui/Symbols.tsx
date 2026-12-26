import RawIonicons from '@expo/vector-icons/Ionicons';
import { symbolForIonicon, type IconEntry } from '@sampledge/contracts';
import { createElement, useMemo, type ComponentProps, type ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { useDrawnIcon } from '../state/icons';
import { useTheme } from '../theme/ThemeProvider';
import { IconView, themeIconBase } from './IconView';

/**
 * The app's small symbols (docs/iconverse.md → On the phone). Metro gives every file that imports
 * `Ionicons` from '@expo/vector-icons' this one instead (metro.config.js), so a symbol somebody
 * customized changes everywhere at once and hundreds of screens stay as they are. Until then it
 * is the plain Ionicons symbol. Tiles and tabs import '@expo/vector-icons/Ionicons' and are not
 * affected: those are menu icons.
 */
type Props = ComponentProps<typeof RawIonicons>;

function Symbol(props: Props) {
  const drawn = useDrawnIcon(symbolForIonicon(String(props.name)));
  if (!drawn) return createElement(RawIonicons, props);
  return <Drawn {...props} drawn={drawn} />;
}

function Drawn({
  drawn,
  size = 12,
  color,
  style,
}: Props & { drawn: NonNullable<ReturnType<typeof useDrawnIcon>> & { entry: IconEntry } }) {
  const { theme } = useTheme();
  const base = useMemo(() => themeIconBase(theme), [theme]);
  const colored = Object.values(drawn.look.colors ?? {}).some(Boolean);
  const view = (
    <IconView
      look={drawn.look}
      glyph={drawn}
      base={base}
      size={size}
      inline
      color={colored ? undefined : typeof color === 'string' ? color : theme.colors.text}
    />
  );
  return style ? <Placed style={style}>{view}</Placed> : view;
}

/** Keeps the margins and position a screen gave its symbol. */
function Placed({ style, children }: { style: Props['style']; children: ReactNode }) {
  return <View style={style as ViewStyle}>{children}</View>;
}

/** The same static fields as the original (glyphMap, font, loadFont…). */
export const Ionicons = Object.assign(Symbol, {
  glyphMap: RawIonicons.glyphMap,
  font: RawIonicons.font,
  loadFont: RawIonicons.loadFont,
}) as unknown as typeof RawIonicons;
