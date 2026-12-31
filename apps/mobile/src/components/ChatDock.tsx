import { Ionicons } from '@expo/vector-icons';
import { chatSideSound, switchSound, type ChatSide } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { LinearGradient } from 'expo-linear-gradient';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { sideColors, sideName, type SideTab } from '../lib/appChats';
import { playSwitch } from '../lib/ringtone';
import { useCalls } from '../state/hooks';
import { useNotificationPrefs } from '../state/useNotificationPrefs';
import { usePartnerApps } from '../state/usePartnerApps';
import { alpha, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { LogoMark } from './AnimatedLogo';
import { HiddenInBurst, playSideBurst } from './SideBurst';
import { SampAppLogo } from './SampAppLogo';
import { Text } from './Text';

/** The official mark of a side on its white tile: SampConnect, a Samp app, or Social. */
export function SideTile({ side, size = 28 }: { side: ChatSide; size?: number }) {
  const inner = Math.round(size * 0.86);
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: '#fff',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {side === 'social' ? (
        <Ionicons name="sparkles" size={Math.round(size * 0.62)} color={sideColors(side)[0]} />
      ) : side === 'sc' ? (
        <LogoMark size={inner} />
      ) : (
        <SampAppLogo app={side} size={inner} entrance={false} float={false} decorative initial />
      )}
    </View>
  );
}

const TAB = 38;
/** Room for the name beside the logo of the chosen tab. */
const LABEL: Record<ChatSide, number> = {
  sc: 98,
  sampforce: 82,
  sampcrew: 78,
  sampbidx: 72,
  samptrek: 76,
  social: 52,
};
/** An app added or renamed in the Console: measured by its letters, wide ones counted wider. */
const roomFor = (side: ChatSide): number => {
  const name = sideName(side);
  const usual = LABEL[side];
  if (usual && (side === 'sc' || side === 'social' || name.toLowerCase() === side)) return usual;
  const room = [...name].reduce(
    (n, ch) =>
      n + (/[mwMW@]/.test(ch) ? 13.5 : /[A-Z]/.test(ch) ? 10.5 : /[ijlt1 .]/.test(ch) ? 5.5 : 7.8),
    12,
  );
  // A long name ends in … and leaves room for the logos beside it.
  return Math.min(150, room);
};
const SPRING = { stiffness: 320, damping: 24 };
/** The last switch: the chat it opened starts its animation from the tab you left. */
let moved: { from: ChatSide; to: ChatSide; at: number } | null = null;

function Tab({
  tab,
  on,
  hop,
  current,
  busy,
  onPress,
}: {
  tab: SideTab;
  on: boolean;
  /** Plays the logo's little jump when the tab becomes the chosen one. */
  hop: boolean;
  current: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const { theme, reducedMotion } = useTheme();
  const t = useT();
  const open = useSharedValue(on && !hop ? 1 : 0);
  const jump = useSharedValue(0);
  useEffect(() => {
    open.value = reducedMotion ? (on ? 1 : 0) : withSpring(on ? 1 : 0, SPRING);
    if (on && !reducedMotion && (hop || open.value < 0.5))
      jump.value = withSequence(
        withTiming(1, { duration: 200 }),
        withTiming(-0.25, { duration: 200 }),
        withTiming(0, { duration: 160 }),
      );
  }, [on, hop, reducedMotion, open, jump]);
  const width = roomFor(tab.id);
  const box = useAnimatedStyle(() => ({ width: TAB + width * Math.max(0, open.value) }));
  const fill = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, open.value * 1.4)) }));
  const logo = useAnimatedStyle(() => ({
    transform: [
      { translateY: -2 * jump.value },
      { rotate: `${-10 * jump.value}deg` },
      { scale: 1 + 0.12 * jump.value },
    ],
  }));
  const name = sideName(tab.id);
  const label =
    tab.id === 'sc'
      ? t('Only in SampConnect')
      : tab.id === 'social'
        ? t('Social, private from your organization')
        : name;
  return (
    <Pressable
      testID={`chat-dock-${tab.id}`}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="radio"
      accessibilityState={{ checked: current, busy }}
      aria-checked={current}
      accessibilityLabel={
        tab.unread && !on ? t('{mode}, {n} unread', { mode: label, n: tab.unread }) : label
      }
    >
      <Animated.View style={[styles.tab, box]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.fill, fill]}>
          <LinearGradient
            colors={[...sideColors(tab.id)]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ flex: 1 }}
          />
        </Animated.View>
        <Animated.View style={logo}>
          <SideTile side={tab.id} />
        </Animated.View>
        <Animated.View style={[{ position: 'absolute', left: TAB + 1, width: width - 4 }, fill]}>
          <Text variant="label" numberOfLines={1} style={{ color: '#fff', fontWeight: '700' }}>
            {name}
          </Text>
        </Animated.View>
      </Animated.View>
      {tab.unread && !on ? (
        <View style={[styles.unread, { borderColor: theme.colors.surface }]}>
          <Text style={{ color: '#fff', fontSize: 10, lineHeight: 14, fontWeight: '800' }}>
            {tab.unread > 99 ? '99+' : tab.unread}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * The app switch of a direct chat (docs/app-chats.md), as on the web: SampConnect, the Samp apps you both have an account in, then
 * the Social side. The chosen tab opens to its logo and name on the app's colour.
 */
export function ChatDock({
  tabs,
  current,
  busy,
  onGo,
}: {
  tabs: SideTab[];
  current: ChatSide;
  busy: boolean;
  /** Resolves false when the other side couldn't open. */
  onGo: (to: ChatSide) => Promise<boolean>;
}) {
  const { theme, reducedMotion } = useTheme();
  const t = useT();
  usePartnerApps();
  const [prefs] = useNotificationPrefs();
  const calls = useCalls();
  // Arriving from another side: start on the tab you left, then spring to this one.
  const [from] = useState(() =>
    moved && moved.to === current && Date.now() - moved.at < 2_500 ? moved.from : null,
  );
  const [shown, setShown] = useState<ChatSide>(from ?? current);
  useEffect(() => {
    moved = null;
    setShown(current);
  }, [current]);
  // With many apps the row scrolls: the chosen one stays in sight.
  const scroller = useRef<ScrollViewInstance>(null);
  const [row, setRow] = useState(0);
  const index = tabs.findIndex((x) => x.id === shown);
  useEffect(() => {
    if (!row || index < 0) return;
    const x = index * TAB - (row - TAB - roomFor(shown)) / 2;
    scroller.current?.scrollTo({ x: Math.max(0, x), animated: !reducedMotion });
  }, [row, index, shown, reducedMotion]);
  const go = async (to: ChatSide) => {
    if (busy || to === current) return;
    moved = { from: current, to, at: Date.now() };
    setShown(to);
    playSideBurst(to);
    // Only this tap sounds, and never into a call, where the microphone would pick it up.
    playSwitch(calls.current ? null : switchSound(chatSideSound(to), prefs));
    if (!(await onGo(to))) {
      moved = null;
      setShown(current);
    }
  };
  return (
    <ScrollView
      ref={scroller}
      onLayout={(e) => setRow(e.nativeEvent.layout.width)}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={styles.row}
    >
      <Text
        variant="meta"
        tone="muted"
        accessible={false}
        importantForAccessibility="no"
        style={{ alignSelf: 'center', marginRight: space.sm }}
      >
        {t('Send to')}
      </Text>
      <View
        testID="chat-dock"
        accessibilityRole="radiogroup"
        accessibilityLabel={t('Send to')}
        style={[
          styles.dock,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        ]}
      >
        {tabs.map((tab) => (
          <Fragment key={tab.id}>
            {tab.id === 'social' ? (
              <View style={[styles.separator, { backgroundColor: theme.colors.border }]} />
            ) : null}
            <Tab
              tab={tab}
              on={shown === tab.id}
              hop={!!from && tab.id === current}
              current={current === tab.id}
              busy={busy}
              onPress={() => void go(tab.id)}
            />
          </Fragment>
        ))}
      </View>
    </ScrollView>
  );
}

/**
 * Behind the messages: the whole chat in the side's colours and its faint logo. `soft` = you picked a theme for this one
 * chat, which stays, with a glow at the top. The faint logo waits while the big one plays.
 */
export function SideBackdrop({ side, soft }: { side: ChatSide; soft: boolean }) {
  const { reducedMotion } = useTheme();
  const [color] = sideColors(side);
  // Another side of the chat opens as a new screen: its colours come in over those you just left.
  const [from] = useState(() =>
    lastBackdrop &&
    lastBackdrop.side !== side &&
    Date.now() - (lastBackdrop.left ?? Date.now()) < 1500
      ? lastBackdrop.side
      : null,
  );
  useEffect(() => {
    const mine = { side, left: null as number | null };
    lastBackdrop = mine;
    return () => {
      mine.left = Date.now();
    };
  }, [side]);
  const p = useSharedValue(reducedMotion ? 1 : 0);
  useEffect(() => {
    p.value = withTiming(1, { duration: reducedMotion ? 0 : 450 });
  }, [p, reducedMotion]);
  const coming = useAnimatedStyle(() => ({ opacity: p.value }));
  const going = useAnimatedStyle(() => ({ opacity: 1 - p.value }));
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {from ? (
        <Animated.View style={[StyleSheet.absoluteFill, going]}>
          <SideWash side={from} soft={soft} />
        </Animated.View>
      ) : null}
      <Animated.View style={[StyleSheet.absoluteFill, coming]}>
        <SideWash side={side} soft={soft} />
      </Animated.View>
      <HiddenInBurst
        style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
      >
        <View style={{ opacity: 0.06 }}>
          {side === 'social' ? (
            <Ionicons name="sparkles" size={170} color={color} />
          ) : side === 'sc' ? (
            <LogoMark size={200} tile={false} />
          ) : (
            <SampAppLogo app={side} size={180} entrance={false} float={false} decorative initial />
          )}
        </View>
      </HiddenInBurst>
    </View>
  );
}

/** The side on screen, or the one just left (`left` = when). */
let lastBackdrop: { side: ChatSide; left: number | null } | null = null;

function SideWash({ side, soft }: { side: ChatSide; soft: boolean }) {
  const [color, second] = sideColors(side);
  return (
    <LinearGradient
      colors={
        soft
          ? [alpha(color, 0.18), alpha(color, 0), alpha(color, 0)]
          : [alpha(color, 0.24), alpha(color, 0.07), alpha(second, 0.2)]
      }
      locations={[0, 0.5, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 0.35, y: 1 }}
      style={StyleSheet.absoluteFill}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: space.sm, paddingVertical: 6 },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    borderRadius: 18,
    borderWidth: 1,
  },
  // Clipped: while two tabs open and close, no name runs over the next logo.
  tab: {
    height: 38,
    paddingHorizontal: 5,
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 14,
  },
  fill: { borderRadius: 14, overflow: 'hidden' },
  separator: { width: 1, height: 22, marginHorizontal: 4 },
  unread: {
    position: 'absolute',
    top: -4,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 3,
    borderRadius: 9,
    borderWidth: 2,
    backgroundColor: '#dc2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
