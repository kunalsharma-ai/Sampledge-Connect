// The original symbols: a tab or tile is an icon of its own (docs/iconverse.md).
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_GRADIENTS } from '@sampledge/design-tokens';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/Text';
import { openCreateSheet } from '../lib/createActions';
import { alpha, fonts } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { PressableScale } from './PressableScale';
import { iconEntry, type IconEntry } from '@sampledge/contracts';
import { IconsLiveContext, useDrawnIcon } from '../state/icons';
import { GradientIcon } from './GradientIcon';
import { useSectionLook } from './section';
import { placeOfRoute } from '../lib/zones';
import { ZoneFill, ZoneScope } from './zone';
import { PersonAvatar } from '../components/Avatar';
import { useApp, useWorkspace } from '../state/AppProvider';
import { useProfile } from '../state/hooks';
import { useMenuSide } from '../state/menuSide';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * The five destinations of each side (docs/navigation.md → "Work and Social"). Work is about
 * talking and getting work done (Messages first, Calls next to it); Social opens on Home with
 * People next to it. Create, Notifications (one list for everything) and Me are on both. Other
 * tab routes exist for links but are not shown.
 */
export const WORK_TABS = ['messages', 'calls', 'create', 'activity', 'profile'] as const;
export const SOCIAL_TABS = ['index', 'people', 'create', 'activity', 'profile'] as const;
/** Business (docs/business.md): only for people the owner gave it to. */
export const BUSINESS_TABS = ['inbox', 'business', 'activity', 'profile'] as const;
/** Every tab that can be on the bar. */
export const TAB_ORDER = [
  'index',
  'messages',
  'calls',
  'people',
  'create',
  'activity',
  'profile',
  'inbox',
  'business',
] as const;
export type TabName = (typeof TAB_ORDER)[number];

/** The icon each tab stands for in Iconverse Studio (docs/iconverse.md). */
const TAB_ICON: Partial<Record<TabName, string>> = {
  index: 'nav.home',
  messages: 'nav.messages',
  calls: 'nav.calls',
  people: 'nav.people',
  activity: 'nav.notifications',
  inbox: 'nav.business-inbox',
  business: 'nav.crm',
};

const ICONS: Record<Exclude<TabName, 'create'>, [IconName, IconName]> = {
  index: ['home', 'home-outline'],
  messages: ['chatbubbles', 'chatbubbles-outline'],
  calls: ['call', 'call-outline'],
  people: ['people', 'people-outline'],
  activity: ['notifications', 'notifications-outline'],
  profile: ['person-circle', 'person-circle-outline'],
  inbox: ['file-tray-full', 'file-tray-full-outline'],
  business: ['briefcase', 'briefcase-outline'],
};

export const TAB_BAR_HEIGHT = 58;

/** Each tab's section identity (design-tokens section-identity.ts). */
const TAB_SECTION: Record<TabName, string> = {
  index: 'home',
  messages: 'messages',
  calls: 'calls',
  people: 'people',
  create: 'feed',
  activity: 'notifications',
  profile: 'profile',
  inbox: 'client-inbox',
  business: 'projects',
};

/**
 * A tab's icon and label in its section's colours: the chosen tab becomes a glossy 3D tile
 * that bounces in; the others are outline icons in the section's colour, calmer.
 */
function TabGlyph({
  tab,
  label,
  focused,
  icon,
  notify,
}: {
  tab: string;
  label: string;
  focused: boolean;
  icon: IconName;
  notify: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const look = useSectionLook(TAB_SECTION[tab as TabName] ?? tab);
  return (
    <>
      {tab === 'profile' ? (
        <MeIcon focused={focused} color={focused ? look.ink : c.textSubtle} />
      ) : (
        <TabIcon
          name={icon}
          focused={focused}
          color={c.textSubtle}
          tile={focused}
          section={look.key}
          entry={iconEntry(TAB_ICON[tab as TabName] ?? '') ?? null}
          notify={notify}
        />
      )}
      <Text
        style={[
          styles.label,
          {
            color: focused ? look.ink : c.textSubtle,
            fontFamily: focused ? fonts.semibold : fonts.medium,
          },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </>
  );
}

/**
 * Bottom navigation built for thumbs: a sliding pill marks where you are, icons bounce when
 * chosen, badges pop when they change, and the raised royal-blue Create button opens the
 * Create sheet instead of a page. Frosted on iOS, solid elsewhere.
 */
export function TabBar(props: BottomTabBarProps) {
  // The bar is the left panel of the open section (docs/trinity-themes.md).
  const name = props.state.routes[props.state.index]?.name ?? 'index';
  return (
    <ZoneScope zone="nav" module={placeOfRoute(name, true)?.module ?? 'home'}>
      <TabBarBody {...props} />
    </ZoneScope>
  );
}

function TabBarBody({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const { theme, reducedMotion, zone } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const side = useMenuSide();
  const routes = (side === 'work' ? WORK_TABS : side === 'business' ? BUSINESS_TABS : SOCIAL_TABS)
    .map((n) => state.routes.find((r) => r.name === n))
    .filter((r): r is (typeof state.routes)[number] => !!r);
  const focusedName = state.routes[state.index]?.name;
  const activeSlot = Math.max(
    0,
    routes.findIndex((r) => r.name === focusedName),
  );
  const slot = routes.length ? width / routes.length : 0;
  const x = useSharedValue(0);
  useEffect(() => {
    const to = activeSlot * slot;
    x.value = reducedMotion || !slot ? to : withSpring(to, { damping: 20, stiffness: 260 });
  }, [activeSlot, slot, reducedMotion, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const onCreate = focusedName === 'create';
  const activeLook = useSectionLook(TAB_SECTION[focusedName as TabName] ?? 'home');

  return (
    <IconsLiveContext value={true}>
      <View
        style={[
          styles.bar,
          {
            paddingBottom: Math.max(insets.bottom, Platform.OS === 'web' ? 8 : 6),
            borderTopColor: c.border,
            backgroundColor: zone
              ? c.background
              : Platform.OS === 'ios'
                ? 'transparent'
                : c.surface,
          },
        ]}
      >
        {zone ? (
          <ZoneFill look={zone.look} />
        ) : Platform.OS === 'ios' ? (
          <BlurView
            intensity={70}
            tint={theme.dark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          >
            <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(c.surface, 0.72) }]} />
          </BlurView>
        ) : null}
        <View
          style={styles.row}
          onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        >
          {slot && !onCreate ? (
            <Animated.View pointerEvents="none" style={[styles.pillTrack, { width: slot }, pill]}>
              <View style={[styles.pill, { backgroundColor: activeLook.soft }]} />
            </Animated.View>
          ) : null}
          {routes.map((route) => {
            const { options } = descriptors[route.key]!;
            const focused = route.name === focusedName;
            const label = typeof options.title === 'string' ? options.title : route.name;
            const badge = options.tabBarBadge;
            if (route.name === 'create')
              return (
                <View key={route.key} style={styles.item}>
                  <CreateButton
                    onPress={() => openCreateSheet()}
                    onLongPress={() => navigateToTab(route.key)}
                  />
                </View>
              );
            const onPress = () => {
              const e = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !e.defaultPrevented) navigateToTab(route.key);
            };
            const [on, off] = ICONS[route.name as keyof typeof ICONS] ?? [
              'ellipse',
              'ellipse-outline',
            ];
            return (
              <PressableScale
                key={route.key}
                onPress={onPress}
                onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
                haptic
                scaleTo={0.9}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                aria-selected={focused}
                accessibilityLabel={`${label}${badge ? `, ${badge} new` : ''}`}
                style={styles.item}
              >
                <TabGlyph
                  tab={route.name}
                  label={label}
                  focused={focused}
                  icon={focused ? on : off}
                  notify={badge !== undefined && badge !== null && badge !== ''}
                />
                {badge !== undefined && badge !== null && badge !== '' ? (
                  <Badge value={badge} />
                ) : null}
              </PressableScale>
            );
          })}
        </View>
      </View>
    </IconsLiveContext>
  );
}

function TabIcon({
  name,
  focused,
  color,
  tile,
  section,
  entry,
  notify,
}: {
  name: IconName;
  focused: boolean;
  color: string;
  /** Draw as the section's 3D tile (the chosen tab). */
  tile?: boolean;
  section?: string;
  entry: IconEntry | null;
  notify: boolean;
}) {
  const { reducedMotion } = useTheme();
  const drawn = useDrawnIcon(entry);
  const s = useSharedValue(1);
  useEffect(() => {
    if (focused && !reducedMotion)
      s.value = withSequence(
        withTiming(0.82, { duration: 90 }),
        withSpring(1, { damping: 7, stiffness: 300 }),
      );
  }, [focused, reducedMotion, s]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Animated.View style={st}>
      {drawn || (tile && section) ? (
        <GradientIcon
          sectionKey={section}
          icon={name}
          size={focused ? 30 : 26}
          entry={entry}
          selected={focused}
          notify={notify}
        />
      ) : (
        <Ionicons name={name} size={24} color={color} />
      )}
    </Animated.View>
  );
}

/**
 * The Me tab shows your own photo with your availability dot (like LinkedIn's "Me" and
 * Instagram's profile tab): it opens your account hub (profile, Scan Profile, availability,
 * settings). There is no separate Profile or Scan Profile entry anywhere else.
 */
function MeIcon({ focused, color }: { focused: boolean; color: string }) {
  const { selfId } = useWorkspace();
  const { session } = useApp();
  const me = useProfile(selfId);
  const name = me?.displayName ?? session?.user.displayName ?? 'You';
  return (
    <View
      testID="tab-me-avatar"
      style={{
        borderRadius: 16,
        borderWidth: 2,
        borderColor: focused ? color : 'transparent',
        padding: 1,
      }}
    >
      <PersonAvatar userId={selfId} name={name} size={24} />
    </View>
  );
}

/** Unread count that pops whenever it changes. */
function Badge({ value }: { value: string | number }) {
  const { theme, reducedMotion } = useTheme();
  const s = useSharedValue(1);
  useEffect(() => {
    if (!reducedMotion)
      s.value = withSequence(withTiming(1.35, { duration: 120 }), withSpring(1, { damping: 6 }));
  }, [value, reducedMotion, s]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Animated.View
      style={[styles.badge, { backgroundColor: '#F43F5E', borderColor: theme.colors.surface }, st]}
    >
      <Text style={styles.badgeText}>{value}</Text>
    </Animated.View>
  );
}

/** Raised gradient Create button with a slow breathing glow. */
function CreateButton({ onPress, onLongPress }: { onPress: () => void; onLongPress: () => void }) {
  const { reducedMotion } = useTheme();
  const glow = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    glow.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [reducedMotion, glow]);
  const halo = useAnimatedStyle(() => ({
    opacity: 0.25 + glow.value * 0.25,
    transform: [{ scale: 1 + glow.value * 0.12 }],
  }));
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      haptic="medium"
      scaleTo={0.88}
      accessibilityRole="button"
      accessibilityLabel="Create"
      accessibilityHint="Opens the list of things you can post or start"
      style={styles.createWrap}
    >
      <Animated.View style={[styles.createHalo, halo]} />
      <LinearGradient
        colors={BRAND_GRADIENTS.create as unknown as [string, string, string]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.create}
      >
        <LinearGradient
          colors={['rgba(255,255,255,0.5)', 'rgba(255,255,255,0)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 0.55 }}
          style={[StyleSheet.absoluteFill, { borderRadius: 18 }]}
          pointerEvents="none"
        />
        <Ionicons name="add" size={30} color="#fff" />
      </LinearGradient>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'visible',
  },
  row: { flexDirection: 'row', height: TAB_BAR_HEIGHT, alignItems: 'center' },
  item: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 1 },
  label: { fontSize: 10.5, lineHeight: 13 },
  pillTrack: {
    position: 'absolute',
    top: 5,
    left: 0,
    height: 30,
    alignItems: 'center',
  },
  pill: { width: 54, height: 30, borderRadius: 15 },
  badge: {
    position: 'absolute',
    top: 4,
    left: '52%',
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 10, lineHeight: 12, fontFamily: fonts.bold },
  createWrap: {
    width: 56,
    height: 56,
    marginTop: -18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createHalo: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 20,
    backgroundColor: '#2952E3',
  },
  create: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#2952E3',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
});
