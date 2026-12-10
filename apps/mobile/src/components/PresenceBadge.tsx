import { PRESENCE_COLOR, PRESENCE_LABEL, type PresenceStatus } from '@sampledge/contracts';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { View, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

/**
 * The Teams-style presence badge (same colours and icons as web): check, solid, bar, clock,
 * arrow, hollow ring. Colour plus shape plus a spoken label, never colour alone.
 */
export function PresenceBadge({
  status,
  size = 14,
  label,
  ring = true,
  style,
}: {
  status: PresenceStatus;
  size?: number;
  label?: string | null;
  /** A ring in the screen colour, so it stands off the photo. */
  ring?: boolean;
  style?: ViewStyle;
}) {
  const { theme } = useTheme();
  const c = PRESENCE_COLOR[status];
  const stroke = {
    stroke: '#fff',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    fill: 'none',
  } as const;
  const border = ring ? Math.max(2, Math.round(size / 7)) : 0;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label ?? PRESENCE_LABEL[status]}
      testID={`presence-${status}`}
      style={[
        {
          width: size + border * 2,
          height: size + border * 2,
          borderRadius: (size + border * 2) / 2,
          padding: border,
          backgroundColor: theme.colors.surface,
        },
        style,
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 16 16">
        {status === 'offline' ? (
          <Circle cx={8} cy={8} r={6.6} fill={theme.colors.surface} stroke={c} strokeWidth={1.8} />
        ) : (
          <Circle cx={8} cy={8} r={8} fill={c} />
        )}
        {status === 'available' ? <Path d="M4.6 8.3l2.2 2.2 4.6-4.8" {...stroke} /> : null}
        {status === 'dnd' ? <Rect x={4} y={7} width={8} height={2} rx={1} fill="#fff" /> : null}
        {status === 'away' ? <Path d="M8 4.6V8l2.4 1.5" {...stroke} /> : null}
        {status === 'brb' ? (
          <Path
            d="M7 4.6L4.8 6.8 7 9 M5 6.8h4.2a2.3 2.3 0 010 4.6H8"
            {...stroke}
            strokeWidth={1.7}
          />
        ) : null}
        {status === 'offline' ? (
          <Path d="M5.9 5.9l4.2 4.2 M10.1 5.9l-4.2 4.2" {...stroke} stroke={c} strokeWidth={1.6} />
        ) : null}
      </Svg>
    </View>
  );
}
