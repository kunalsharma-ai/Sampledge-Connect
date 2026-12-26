// The original symbols: a tab or tile is an icon of its own (docs/iconverse.md).
import Ionicons from '@expo/vector-icons/Ionicons';
import type { SectionId } from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import type { IconEntry } from '@sampledge/contracts';
import { entryForTile, useDrawnIcon } from '../state/icons';
import { IconView } from './IconView';
import { useSectionIconBase, useSectionLook } from './section';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * A glossy, slightly 3D icon tile in a section's colours: gradient body, a soft top highlight
 * and a coloured drop shadow. Light enough to use in long lists (no blur, no images).
 */
export function GradientIcon({
  section,
  sectionKey,
  icon,
  size = 44,
  colors,
  entry,
  selected = false,
  notify = false,
}: {
  section?: SectionId;
  /**
   * A section identity (tab, route or module id, see design-tokens section-identity.ts): its
   * three-stop palette for the current space, or your accent when section colours are off.
   */
  sectionKey?: string;
  icon: IconName;
  size?: number;
  /** Explicit stops instead of a section's pair. */
  colors?: readonly string[];
  /** The icon this tile stands for, when its section and symbol don't say (docs/iconverse.md). */
  entry?: IconEntry | null;
  selected?: boolean;
  /** Something new is waiting. */
  notify?: boolean;
}) {
  // Every tile draws its section identity (legacy `section` ids map onto it too).
  const key = sectionKey ?? section;
  const look = useSectionLook(key ?? 'settings');
  const base = useSectionIconBase(key ?? 'settings');
  const drawn = useDrawnIcon(colors ? null : (entry ?? entryForTile(key, icon)));
  const stops = (colors ?? (key ? look.stops : ['#2952E3', '#7C5CFF'])) as [
    string,
    string,
    ...string[],
  ];
  const r = size * 0.32;
  if (drawn)
    return (
      <IconView
        look={drawn.look}
        glyph={drawn}
        base={base}
        size={size}
        state={selected ? 'selected' : notify ? 'notification' : null}
      />
    );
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
        {/* Inner shade at the bottom: gives the tile its depth. */}
        <LinearGradient
          colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.22)']}
          start={{ x: 0.5, y: 0.55 }}
          end={{ x: 0.5, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: r }]}
          pointerEvents="none"
        />
        <Ionicons name={icon} size={size * 0.5} color="#fff" style={styles.glyph} />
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
  glyph: {
    textShadowColor: 'rgba(0,0,0,0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1,
  },
  tile: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.5)',
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
