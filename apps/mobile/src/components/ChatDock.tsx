import { Ionicons } from '@expo/vector-icons';
import { chatSideSound, switchSound, type ChatSide } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { LinearGradient } from 'expo-linear-gradient';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { sideColors, sideName, type SideTab } from '../lib/appChats';
import { playOnce } from '../lib/ringtone';
import { useCalls } from '../state/hooks';
import { useNotificationPrefs } from '../state/useNotificationPrefs';
import { usePartnerApps } from '../state/usePartnerApps';
import { alpha, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { LogoMark } from './AnimatedLogo';
import { playSideBurst } from './SideBurst';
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
  return [...name].reduce(
    (n, ch) =>
      n + (/[mwMW@]/.test(ch) ? 13.5 : /[A-Z]/.test(ch) ? 10.5 : /[ijlt1 .]/.test(ch) ? 5.5 : 7.8),
    12,
  );
};
const SPRING = { stiffness: 320, damping: 24 };
/** The last switch: the chat it opened starts its animation from the tab you left. */
let moved: { from: ChatSide; to: ChatSide; at: number } | null = null;

/** Quick switching: the next sound replaces the one still playing. */
let stopSound: (() => void) | null = null;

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
      { translateY: -7 * jump.value },
      { rotate: `${-14 * jump.value}deg` },
      { scale: 1 + 0.28 * jump.value },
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
 * The app switch of a direct chat (docs/app-chats.md), as on the web: SampConnect, the Samp apps you both use, then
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
    const sound = calls.current ? null : switchSound(chatSideSound(to), prefs);
    stopSound?.();
    stopSound = sound ? playOnce(sound.id, sound.volume) : null;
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
      <View
        testID="chat-dock"
        accessibilityRole="radiogroup"
        accessibilityLabel={t('Which app this chat is in')}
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

/** Behind the messages: the side's glow and its faint logo. */
export function SideBackdrop({ side }: { side: ChatSide }) {
  const { reducedMotion } = useTheme();
  const [color] = sideColors(side);
  return (
    <Animated.View
      pointerEvents="none"
      entering={reducedMotion ? undefined : FadeIn.duration(450)}
      style={StyleSheet.absoluteFill}
    >
      <LinearGradient
        colors={[alpha(color, 0.2), alpha(color, 0)]}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '55%' }}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          { alignItems: 'center', justifyContent: 'center', opacity: 0.06 },
        ]}
      >
        {side === 'social' ? (
          <Ionicons name="sparkles" size={170} color={color} />
        ) : side === 'sc' ? (
          <LogoMark size={200} tile={false} />
        ) : (
          <SampAppLogo app={side} size={180} entrance={false} float={false} decorative initial />
        )}
      </View>
    </Animated.View>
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
  tab: { height: 38, paddingHorizontal: 5, justifyContent: 'center' },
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
