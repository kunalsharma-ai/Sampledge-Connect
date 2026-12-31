import { Ionicons } from '@expo/vector-icons';
import {
  CENTER_TABS,
  DIVISIONS,
  GAMING_CENTER,
  type CenterTab,
  type Division,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { alpha, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { Text } from '../../Text';
import { WalletButton } from '../../coin/Wallet';
import { GamingHeader } from '../match/GamingHeader';

type Icon = keyof typeof Ionicons.glyphMap;
const TAB_ICON: Record<CenterTab, Icon> = {
  play: 'play',
  multiplayer: 'people',
  tournaments: 'trophy',
  achievements: 'ribbon',
  leaderboard: 'podium',
};
const LOOK: Record<Division, { icon: Icon; colors: [string, string] }> = {
  games: { icon: 'game-controller', colors: ['#4338CA', '#9333EA'] },
  brain: { icon: 'bulb', colors: ['#9D174D', '#C2410C'] },
};

/** Which page is open: kept while going from one division to the other. */
let openTab: CenterTab = 'play';
const listeners = new Set<() => void>();
export function setCenterTab(t: CenterTab) {
  openTab = t;
  listeners.forEach((l) => l());
}
export function useCenterTab(): CenterTab {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => openTab,
    () => 'play',
  );
}

/** The top of the Gaming Center, the same as on the web (docs/gaming-center.md). */
export function CenterHead({ division }: { division: Division }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const tab = useCenterTab();
  return (
    <View style={{ gap: space.md }} testID="gaming-center">
      <View style={styles.top}>
        <Text variant="title" style={styles.name} accessibilityRole="header">
          {GAMING_CENTER}
        </Text>
        <WalletButton />
      </View>
      <GamingHeader section={division} onOpen={() => router.push('/games/profile')} />
      <View style={styles.divisions}>
        {DIVISIONS.map((d) => {
          const on = d.id === division;
          const look = LOOK[d.id];
          return (
            <Pressable
              key={d.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={
                on ? undefined : () => router.replace(d.id === 'games' ? '/games' : '/brain')
              }
              style={{ flex: 1 }}
              testID={`division-${d.id}`}
            >
              <LinearGradient
                colors={on ? look.colors : [c.surfaceRaised, c.surfaceRaised]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.division, { borderColor: on ? 'transparent' : c.border }]}
              >
                <Ionicons name={look.icon} size={20} color={on ? '#fff' : c.accent} />
                <Text
                  variant="bodyStrong"
                  numberOfLines={1}
                  style={{ color: on ? '#fff' : c.text, flexShrink: 1 }}
                >
                  {d.title}
                </Text>
              </LinearGradient>
            </Pressable>
          );
        })}
      </View>
      <View
        style={[styles.tabs, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
        accessibilityRole="tablist"
      >
        {CENTER_TABS.map((t) => {
          const on = tab === t.id;
          return (
            <Pressable
              key={t.id}
              accessibilityRole="tab"
              accessibilityLabel={t.title}
              accessibilityState={{ selected: on }}
              onPress={() => setCenterTab(t.id)}
              style={[styles.tab, on ? { backgroundColor: c.accent } : null]}
              testID={`center-${t.id}`}
            >
              <Ionicons name={TAB_ICON[t.id]} size={18} color={on ? c.onAccent : c.textMuted} />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.tabText, { color: on ? c.onAccent : c.textMuted }]}
              >
                {t.title}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export interface CenterLink {
  id: string;
  icon: Icon;
  title: string;
  sub: string;
  onPress: () => void;
}
/** Pages that open from one of the five. */
export function CenterLinks({ links }: { links: CenterLink[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ gap: space.sm }}>
      {links.map((l) => (
        <Pressable
          key={l.id}
          onPress={l.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${l.title}. ${l.sub}`}
          style={[styles.link, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          testID={`center-link-${l.id}`}
        >
          <View style={[styles.linkIcon, { backgroundColor: alpha(c.accent, 0.14) }]}>
            <Ionicons name={l.icon} size={20} color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{l.title}</Text>
            <Text variant="meta" tone="muted">
              {l.sub}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.textSubtle} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  name: { fontSize: 20, lineHeight: 28 },
  divisions: { flexDirection: 'row', gap: space.sm },
  division: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 56,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  tabs: { flexDirection: 'row', borderRadius: 18, borderWidth: 1, padding: 4, gap: 2 },
  // As wide as its word needs: the five words fit a 360-point phone.
  tab: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 50,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 14,
  },
  tabText: { fontSize: 10, lineHeight: 14, letterSpacing: -0.2 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
  },
  linkIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
