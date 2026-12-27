import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import type { ZoneId } from '@sampledge/contracts';
import type { ResolvedZone } from '@sampledge/design-tokens';
import { gradientPoints, placeOfRoute, zonePlace } from '../lib/zones';
import { useMenuSide } from '../state/menuSide';
import { useZoneLookAt } from '../state/useZoneThemes';
import { useTheme, ZoneOverride } from '../theme/ThemeProvider';

/** Everything inside takes the look of one panel in one section (docs/trinity-themes.md). */
export function ZoneScope({
  zone,
  module,
  children,
}: {
  zone: ZoneId;
  /** Null: the app's own look. */
  module: string | null;
  children: ReactNode;
}) {
  const at = useZoneLookAt();
  const side = useMenuSide();
  const found = module ? at(zone, zonePlace(module, side)) : null;
  const look = found?.look ?? null;
  const value = useMemo(() => (look ? { id: zone, look } : null), [zone, look]);
  return (
    <ZoneOverride zone={value} theme={found?.theme ?? null}>
      {children}
    </ZoneOverride>
  );
}

/** The panel's background: drawn once, still (moving colours stand still on the phone). */
export function ZoneFill({ look }: { look: ResolvedZone }) {
  const { stops, angle } = look.background;
  const points = useMemo(() => gradientPoints(angle), [angle]);
  if (stops.length < 2) return null;
  return (
    <LinearGradient
      pointerEvents="none"
      colors={stops as [string, string, ...string[]]}
      start={points.start}
      end={points.end}
      style={StyleSheet.absoluteFill}
    />
  );
}

/** Light or dark clock and battery, matching the open screen. */
function ZoneStatusBar() {
  const { theme, zone } = useTheme();
  return useIsFocused() && zone ? <StatusBar style={theme.dark ? 'light' : 'dark'} /> : null;
}

/** `screenLayout` for the navigators: each screen gets its panel's look. */
function layoutFor(tabs: boolean) {
  return function ZoneLayout({
    route,
    children,
  }: {
    route: { name: string };
    children: ReactElement;
  }) {
    const place = placeOfRoute(route.name, tabs);
    if (!place)
      return (
        <ZoneOverride zone={null} theme={null}>
          {children}
        </ZoneOverride>
      );
    return (
      <ZoneScope zone={place.zone} module={place.module}>
        <ZoneStatusBar />
        {children}
      </ZoneScope>
    );
  };
}
export const zoneTabLayout = layoutFor(true);
export const zoneStackLayout = layoutFor(false);

/**
 * `layout` for the stack: titles and buttons in its headers are drawn outside the screens, so
 * they take the look of the open screen's panel here.
 */
export function zoneNavigatorLayout({ children }: { children: ReactNode }) {
  return <HeaderZone>{children}</HeaderZone>;
}
function HeaderZone({ children }: { children: ReactNode }) {
  const place = placeOfRoute(useSegments().join('/'));
  return (
    <ZoneScope zone={place?.zone ?? 'main'} module={place?.module ?? null}>
      {children}
    </ZoneScope>
  );
}
