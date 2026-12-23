import { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import {
  calendyDate,
  greetingFor,
  occasionGreeting,
  returningLine,
  welcomeLine,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { usePathname } from 'expo-router';
import { appOpened, clearWelcome, daysAway, REOPEN_AFTER_MS, useWelcome } from '../lib/welcome';
import { useApp } from '../state/AppProvider';
import { useActiveSeason, useSeasonPrefs, useSeasonStore } from '../state/seasons';
import { DEVICE_ZONE } from '../state/useCalendy';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { AnimatedLogo } from './AnimatedLogo';
import { Confetti } from './Confetti';
import { Avatar } from './Avatar';
import { SeasonScene } from './SeasonLayer';
import { Text } from './Text';

const SKY = {
  morning: ['#F59E0B', '#F97316', '#EC4899'],
  afternoon: ['#3B82F6', '#06B6D4', '#14B8A6'],
  evening: ['#7C3AED', '#EC4899', '#F97316'],
  night: ['#1E3A8A', '#4C1D95', '#7C3AED'],
} as const;
const ICON = {
  morning: 'sunny-outline',
  afternoon: 'sunny',
  evening: 'partly-sunny-outline',
  night: 'moon',
} as const;

/**
 * "Good morning, Kunal!" when SampConnect opens (docs/occasion-themes.md → Greeting): after
 * signing in or up, when the app is started, and when it comes back after a while, never when
 * moving around in it. The app is already there underneath; this fades by itself after a
 * moment, or on a tap.
 */
export function WelcomeGreeting() {
  const t = useT();
  const kind = useWelcome();
  const { session } = useApp();
  const { theme, reducedMotion: systemReduced } = useTheme();
  const { greeting: prefs, season } = useSeasonPrefs();
  const rules = useSeasonStore();
  const active = useActiveSeason();
  const path = usePathname();
  const reducedMotion = systemReduced || prefs.motion === 'calm';
  const occasion = useMemo(
    () =>
      occasionGreeting(
        active,
        calendyDate(new Date(), DEVICE_ZONE),
        rules.rules.countries,
        DEVICE_ZONE,
      ),
    [active, rules],
  );
  const live = useRef({ show: prefs.show, path });
  live.current = { show: rules.greeting ? prefs.show : 'off', path };
  useEffect(() => {
    appOpened(live.current.show);
    let left: number | null = null;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') left = Date.now();
      else if (s === 'active' && left) {
        const gone = Date.now() - left;
        left = null;
        // Never over a call.
        if (gone >= REOPEN_AFTER_MS && !live.current.path.startsWith('/call/'))
          appOpened(live.current.show, { resumed: true });
      }
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!kind) return;
    const timer = setTimeout(clearWelcome, 2600);
    return () => clearTimeout(timer);
  }, [kind]);
  const user = session?.user;
  if (!kind || !user) return null;
  const g = greetingFor(user.displayName, user.timeZone);
  const festive = active && !active.manual && occasion ? active.season : null;
  const back = kind === 'signup' ? null : returningLine(daysAway());
  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeIn}
      exiting={reducedMotion ? undefined : FadeOut.duration(300)}
      style={[
        StyleSheet.absoluteFill,
        styles.scrim,
        { backgroundColor: alpha(theme.colors.background, 0.55) },
      ]}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={clearWelcome}
        accessibilityLabel={t('Close greeting')}
      />
      <Animated.View
        entering={reducedMotion ? undefined : ZoomIn.springify().damping(15)}
        testID="welcome-greeting"
        style={[
          styles.card,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        ]}
        accessibilityLiveRegion="polite"
      >
        <LinearGradient
          colors={festive ? festive.colors : SKY[g.part]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.sky}
        />
        {festive ? (
          <SeasonScene
            season={festive}
            motion={reducedMotion ? 'off' : season.motion}
            width={340}
            height={260}
            small
          />
        ) : null}
        <View style={styles.skyRow}>
          <AnimatedLogo size={40} mode="celebrate" />
          <Ionicons name={ICON[g.part]} size={28} color="#fff" />
        </View>
        <View style={[styles.avatarRing, { borderColor: theme.colors.surface }]}>
          <Avatar name={user.displayName} size={72} uri={user.avatarUrl ?? null} />
        </View>
        <Text variant="title" style={{ textAlign: 'center', marginTop: space.md }}>
          {kind === 'signup'
            ? t('Welcome to {product}, {name}!', { product: 'SampConnect', name: g.first })
            : occasion?.hello
              ? `${t(occasion.hello)}, ${g.first}!`
              : t(g.template, { name: g.first })}
        </Text>
        <Text tone="muted" style={{ textAlign: 'center', marginTop: space.xs }}>
          {kind === 'signup'
            ? t('Your account is ready. Let’s get you connected.')
            : (back ?? t(occasion?.hello ? occasion.note : welcomeLine(g.part)))}
        </Text>
        {kind !== 'signup' && occasion && !occasion.hello ? (
          <View
            style={[
              styles.note,
              { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceRaised },
            ]}
          >
            <Text variant="label">
              {occasion.emoji} {occasion.note}
            </Text>
          </View>
        ) : null}
        {reducedMotion ? null : <Confetti />}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: { alignItems: 'center', justifyContent: 'center', padding: space.xl, zIndex: 100 },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingBottom: space.xl,
    paddingHorizontal: space.lg,
  },
  sky: { position: 'absolute', left: 0, right: 0, top: 0, height: 96 },
  skyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: space.lg,
  },
  note: {
    alignSelf: 'center',
    marginTop: space.md,
    paddingHorizontal: space.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatarRing: { alignSelf: 'center', marginTop: space.sm, borderWidth: 4, borderRadius: 999 },
});
