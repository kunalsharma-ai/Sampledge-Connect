import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { ReturnToCall } from '../calls/ReturnToCall';
import { alpha } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { ZoneFill } from '../ui/zone';
import { useTopInsetHandled } from './AppTopBar';
import { HubUrgentBar } from './community/HubUrgent';

const InScreen = createContext(false);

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
  // A screen inside a screen: the outer one already shows the "return to call" line.
  const nested = useContext(InScreen);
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
          // Fades to the page's own colour: plain `transparent` is black and turns the middle grey.
          colors={[theme.colors.glow[0], theme.colors.glow[1], alpha(theme.colors.background, 0)]}
          locations={[0, 0.35, 0.75]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 0.6 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <SafeAreaView edges={safeEdges} style={[styles.fill, style]}>
        {nested ? null : <ReturnToCall />}
        {nested ? null : <HubUrgentBar />}
        <InScreen.Provider value={true}>{children}</InScreen.Provider>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
