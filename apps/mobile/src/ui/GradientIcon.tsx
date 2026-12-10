import { Ionicons } from '@expo/vector-icons';
import { SECTION_COLORS, type SectionId } from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * A glossy, slightly 3D icon tile in a section's colours: gradient body, a soft top highlight
 * and a coloured drop shadow. Light enough to use in long lists (no blur, no images).
 */
export function GradientIcon({
  section,
  icon,
  size = 44,
  colors,
}: {
  section?: SectionId;
  icon: IconName;
  size?: number;
  /** Explicit stops instead of a section's pair. */
  colors?: readonly string[];
}) {
  const col = section ? SECTION_COLORS[section] : null;
  const stops = (colors ?? (col ? [col.from, col.to] : ['#2952E3', '#7C5CFF'])) as [
    string,
    string,
    ...string[],
  ];
  const r = size * 0.32;
  return (
    <View
      style={[styles.shadow, { width: size, height: size, borderRadius: r, shadowColor: stops[0] }]}
    >
      <LinearGradient
        colors={stops}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.tile, { borderRadius: r }]}
      >
        <LinearGradient
          colors={['rgba(255,255,255,0.45)', 'rgba(255,255,255,0)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 0.6 }}
          style={[StyleSheet.absoluteFill, { borderRadius: r }]}
          pointerEvents="none"
        />
        <Ionicons name={icon} size={size * 0.5} color="#fff" />
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  tile: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
