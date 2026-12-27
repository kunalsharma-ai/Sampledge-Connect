import { Ionicons } from '@expo/vector-icons';
import {
  JOURNEY_SECTIONS,
  featureShown,
  type JourneyPrefs,
  type JourneySection,
} from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Confetti } from '../../components/Confetti';
import { AnalyticsPage, ReportsPage } from '../../components/journey/analytics';
import { FocusPage } from '../../components/journey/focus';
import { GoalsPage } from '../../components/journey/goals';
import {
  AchievementsPage,
  BalancePage,
  FuturePage,
  GardenPage,
  WrappedPage,
} from '../../components/journey/growth';
import { HabitsPage, StreaksPage, type Start } from '../../components/journey/habits';
import { JournalPage } from '../../components/journey/journal';
import {
  Empty,
  LookProvider,
  SayProvider,
  Sheet,
  Sky,
  Small,
  Tile,
  Waiting,
  useCardStyle,
  useLook,
  useSay,
  type IconName,
} from '../../components/journey/kit';
import { Overview } from '../../components/journey/overview';
import { CalendarPage, PlannerPage } from '../../components/journey/planner';
import { SettingsPage } from '../../components/journey/settings';
import {
  ChallengesPage,
  CirclePage,
  ShareSheet,
  type ToShare,
} from '../../components/journey/social';
import { VisionPage } from '../../components/journey/vision';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useFeatures } from '../../lib/features';
import { useJourney, type Journey } from '../../state/useJourney';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const ICONS: Record<JourneySection, IconName> = {
  overview: 'grid-outline',
  habits: 'repeat-outline',
  goals: 'flag-outline',
  planner: 'checkbox-outline',
  calendar: 'calendar-outline',
  streaks: 'flame-outline',
  focus: 'timer-outline',
  garden: 'leaf-outline',
  analytics: 'bar-chart-outline',
  balance: 'pie-chart-outline',
  future: 'rocket-outline',
  vision: 'images-outline',
  journal: 'book-outline',
  challenges: 'trophy-outline',
  achievements: 'ribbon-outline',
  circle: 'people-outline',
  wrapped: 'gift-outline',
  reports: 'document-text-outline',
  settings: 'settings-outline',
};

/** My Journey on the phone (docs/my-journey.md): habits, goals and growth, private to you. */
function JourneyHome() {
  const api = useJourney();
  const [preview, setPreview] = useState<JourneyPrefs['look'] | null>(null);
  return (
    <LookProvider look={preview ?? api.s?.prefs.look ?? null}>
      <SayProvider>
        <Body api={api} preview={preview} setPreview={setPreview} />
      </SayProvider>
    </LookProvider>
  );
}
function Body({
  api,
  preview,
  setPreview,
}: {
  api: ReturnType<typeof useJourney>;
  preview: JourneyPrefs['look'] | null;
  setPreview: (l: JourneyPrefs['look'] | null) => void;
}) {
  const c = useTheme().theme.colors;
  const insets = useSafeAreaInsets();
  const features = useFeatures();
  const params = useLocalSearchParams<{ section?: string; id?: string; make?: string }>();
  const [section, setSection] = useState<JourneySection>('overview');
  const [start, setStart] = useState<Start | null>(null);
  const [menu, setMenu] = useState(false);
  const [share, setShare] = useState<ToShare | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const body = useRef<ScrollViewInstance>(null);
  const nav = useRef<ScrollViewInstance>(null);
  const places = useRef(new Map<string, number>());

  const allowed = useCallback(
    (id: JourneySection) =>
      featureShown(features, JOURNEY_SECTIONS.find((x) => x.id === id)!.feature),
    [features],
  );
  const go = useCallback(
    (to: JourneySection, what?: Start) => {
      setSection(to);
      setStart(what ?? null);
      setPreview(null);
      setMenu(false);
      body.current?.scrollTo({ y: 0, animated: false });
      nav.current?.scrollTo({ x: Math.max(0, (places.current.get(to) ?? 0) - 60) });
    },
    [setPreview],
  );
  const started = useCallback(() => setStart(null), []);
  // Opened from a notification, a MySpace card or My Calendar.
  useEffect(() => {
    const to = JOURNEY_SECTIONS.find((x) => x.id === params.section);
    if (to)
      go(to.id, params.id || params.make ? { id: params.id, make: !!params.make } : undefined);
  }, [params.section, params.id, params.make, go]);

  const j = api.s && api.view ? (api as Journey) : null;
  const now: JourneySection = allowed(section) ? section : 'overview';
  const shown = JOURNEY_SECTIONS.filter(
    (x) => allowed(x.id) && !api.s?.prefs.hiddenSections.includes(x.id),
  );
  const canShare = allowed('circle');
  const doShare = useMemo(
    () =>
      canShare
        ? (kind: ToShare['kind'], ref: string, title: string) => setShare({ kind, ref, title })
        : undefined,
    [canShare],
  );
  const page = (j: Journey) => {
    switch (now) {
      case 'overview':
        return <Overview j={j} go={go} allowed={allowed} />;
      case 'habits':
        return (
          <HabitsPage
            j={j}
            start={start}
            onStarted={started}
            onShare={doShare && ((h) => doShare('habit', h.habitId, h.name))}
          />
        );
      case 'goals':
        return (
          <GoalsPage
            j={j}
            start={start}
            onStarted={started}
            onShare={doShare && ((g) => doShare('goal', g.goalId, g.title))}
          />
        );
      case 'planner':
        return <PlannerPage j={j} go={go} />;
      case 'calendar':
        return <CalendarPage j={j} go={go} />;
      case 'streaks':
        return <StreaksPage j={j} onOpenHabit={(id) => go('habits', { id })} />;
      case 'focus':
        return <FocusPage j={j} />;
      case 'garden':
        return <GardenPage j={j} go={go} />;
      case 'analytics':
        return <AnalyticsPage j={j} />;
      case 'balance':
        return <BalancePage j={j} go={go} />;
      case 'future':
        return <FuturePage j={j} go={go} />;
      case 'vision':
        return (
          <VisionPage j={j} onShare={doShare && ((b) => doShare('board', b.boardId, b.title))} />
        );
      case 'journal':
        return <JournalPage j={j} />;
      case 'challenges':
        return <ChallengesPage j={j} canInvite={canShare} />;
      case 'achievements':
        return <AchievementsPage j={j} share={doShare} />;
      case 'circle':
        return <CirclePage j={j} focus={start?.id ?? null} onFocused={started} />;
      case 'wrapped':
        return <WrappedPage j={j} share={doShare} />;
      case 'reports':
        return <ReportsPage j={j} />;
      case 'settings':
        return <SettingsPage j={j} preview={preview} setPreview={setPreview} allowed={allowed} />;
    }
  };
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'My Journey' }} />
      <View style={{ flex: 1, backgroundColor: c.background }} testID="journey-screen">
        <Sky />
        <View style={styles.nav}>
          <ScrollView
            ref={nav}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6, paddingHorizontal: space.md }}
          >
            {shown.map((x) => {
              const on = now === x.id;
              return (
                <Pressable
                  key={x.id}
                  onLayout={(e) => places.current.set(x.id, e.nativeEvent.layout.x)}
                  onPress={() => go(x.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  testID={`journey-nav-${x.id}`}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: on ? c.accent : alpha(c.surface, 0.8),
                      borderColor: c.border,
                    },
                  ]}
                >
                  <Ionicons name={ICONS[x.id]} size={16} color={on ? c.onAccent : c.textMuted} />
                  <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
                    {x.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={{ paddingHorizontal: space.sm }}>
            <Small
              icon="apps-outline"
              label="All sections of My Journey"
              onPress={() => setMenu(true)}
            />
          </View>
        </View>
        <ScrollView
          ref={body}
          keyboardShouldPersistTaps="handled"
          testID={`journey-${now}`}
          contentContainerStyle={{
            padding: space.md,
            paddingBottom: insets.bottom + 48,
            gap: space.md,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={c.accent}
              onRefresh={() => {
                setRefreshing(true);
                void api.reload().finally(() => setRefreshing(false));
              }}
            />
          }
        >
          {j && !j.online ? (
            <Text variant="meta" tone="muted">
              You are offline. What you record is kept and sent when you are back.
            </Text>
          ) : null}
          {!allowed('overview') ? (
            <Empty
              icon="🔒"
              title="My Journey is switched off"
              text="It isn’t part of your plan right now. Everything you wrote is kept."
            />
          ) : j ? (
            <Animated.View key={now} entering={FadeIn.duration(220)} style={{ gap: space.md }}>
              {page(j)}
            </Animated.View>
          ) : (
            <Waiting
              error={api.missing ? 'Check your connection and try again.' : null}
              retry={() => void api.reload()}
            />
          )}
        </ScrollView>
        {j ? <Moments j={j} /> : null}
        {menu ? (
          <Sheet title="My Journey" onClose={() => setMenu(false)}>
            <View style={styles.all}>
              {shown.map((x) => (
                <AllItem
                  key={x.id}
                  icon={ICONS[x.id]}
                  name={x.name}
                  on={now === x.id}
                  onPress={() => go(x.id)}
                />
              ))}
            </View>
          </Sheet>
        ) : null}
        {share && j ? <ShareSheet j={j} what={share} onClose={() => setShare(null)} /> : null}
      </View>
    </Screen>
  );
}
function AllItem({
  icon,
  name,
  on,
  onPress,
}: {
  icon: IconName;
  name: string;
  on: boolean;
  onPress: () => void;
}) {
  const c = useTheme().theme.colors;
  const l = useLook();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[
        styles.allItem,
        { borderColor: on ? c.accent : c.border, backgroundColor: alpha(l.p, on ? 0.16 : 0.05) },
      ]}
    >
      <Ionicons name={icon} size={20} color={c.accent} />
      <Text variant="label" style={{ flex: 1 }} numberOfLines={2}>
        {name}
      </Text>
    </Pressable>
  );
}
/** A new badge, level or finished goal: said once, on whichever device is open first. */
function Moments({ j }: { j: Journey }) {
  const box = useCardStyle('#d4a017');
  const c = useTheme().theme.colors;
  const insets = useSafeAreaInsets();
  const say = useSay();
  const list = j.s.moments;
  const ids = list.map((m) => m.id).join(' ');
  const close = useRef(() => {});
  close.current = () => {
    void j.actions.seen(ids.split(' '));
    if (list.length > 3) say(`${list.length - 3} more in Achievements`);
  };
  useEffect(() => {
    if (!ids) return;
    const t = setTimeout(() => close.current(), 9000);
    return () => clearTimeout(t);
  }, [ids]);
  if (!ids) return null;
  return (
    <>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Confetti key={ids} />
      </View>
      <Animated.View
        entering={FadeInDown}
        testID="moments"
        accessibilityLiveRegion="polite"
        style={[box, styles.moments, { bottom: insets.bottom + 16, backgroundColor: c.surface }]}
      >
        {list.slice(0, 3).map((m) => (
          <View key={m.id} style={styles.moment}>
            <Tile icon={m.icon} color="#d4a017" size={46} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{m.title}</Text>
              <Text variant="meta" tone="muted">
                {m.text}
              </Text>
            </View>
          </View>
        ))}
        <View style={{ position: 'absolute', top: 8, right: 8 }}>
          <Small icon="close" label="Close" onPress={() => close.current()} />
        </View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 13,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  all: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  allItem: {
    flexBasis: '46%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 52,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  moments: { position: 'absolute', left: 12, right: 12, padding: space.lg, gap: space.md },
  moment: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingRight: 34 },
});

export default withSection('journey', JourneyHome);
