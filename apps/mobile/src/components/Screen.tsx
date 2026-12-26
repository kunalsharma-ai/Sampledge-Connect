import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { ZoneFill } from '../ui/zone';
import { useTopInsetHandled } from './AppTopBar';

/** Page background with a soft directional light, so layered glass surfaces have depth. */
export function Screen({
  children,
  edges = ['top'],
  style,
}: {
  children: ReactNode;
  edges?: Edge[];
  style?: ViewStyle;
}) {
  const { theme, zone } = useTheme();
  // Under the tabs' app bar, the bar already covers the status bar.
  const handled = useTopInsetHandled();
  const safeEdges = handled ? edges.filter((e) => e !== 'top') : edges;
  return (
    <View style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      {zone ? (
        <ZoneFill look={zone.look} />
      ) : (
        <LinearGradient
          pointerEvents="none"
          colors={[theme.colors.glow[0], theme.colors.glow[1], 'transparent']}
          locations={[0, 0.35, 0.75]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 0.6 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <SafeAreaView edges={safeEdges} style={[styles.fill, style]}>
        {children}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
