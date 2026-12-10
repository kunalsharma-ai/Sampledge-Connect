import { Ionicons } from '@expo/vector-icons';
import {
  DASHBOARD_MOODS,
  DEFAULT_HOME_PREFS,
  changePct,
  clockParts,
  dashboardLook,
  dashboardMoodFor,
  homeGreeting,
  profileMoodFor,
  timeZoneLabel,
  type HomePrefs,
  type HomeSummary,
} from '@sampledge/contracts';
import { moodTheme, type MoodTheme } from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutUp,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useWorkspace } from '../../state/AppProvider';
import { useRichProfile } from '../../state/hooks';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { useInNetwork, useNet } from '../../state/useNetwork';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { PersonAvatar } from '../Avatar';
import { Text } from '../Text';
import { CountUp } from './Dashboard';

/**
 * The phone's Home dashboard blocks: the mood hero (live clock with seconds, greeting for the
 * time of day, your photo and mood), connection/follower cards that open the right lists, a
 * growth teaser and Explore Feed. Same moods, looks and numbers as the web (docs/home.md).
 */

type IconName = keyof typeof Ionicons.glyphMap;
const WHITE = '#FFFFFF';

function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      const d = new Date();
      setNow(d);
      t = setTimeout(tick, ms - (d.getTime() % ms) + 5);
    };
    t = setTimeout(tick, ms - (Date.now() % ms) + 5);
    return () => clearTimeout(t);
  }, [ms]);
  return now;
}

export function useHomeSummary(enabled = true) {
  return useNet<HomeSummary>(enabled ? '/v1/network/home' : null);
}

/** Your dashboard look: synced prefs (Appearance `home`) + the mood on your profile. */
export function useHomeLook() {
  const { appearance, choose } = useAppearanceChoice();
  const { selfId, engine } = useWorkspace();
  const profile = useRichProfile(selfId);
  const now = useNow(60_000);
  const prefs: HomePrefs = { ...DEFAULT_HOME_PREFS, ...(appearance.home ?? {}) };
  const mood = dashboardLook(prefs, profile?.mood ?? null, now);
  const setPrefs = useCallback(
    (patch: Partial<HomePrefs> | null) => choose({ home: patch ? { ...prefs, ...patch } : null }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [choose, JSON.stringify(prefs)],
  );
  return {
    prefs,
    setPrefs,
    mood,
    profileMood: dashboardMoodFor(profile?.mood ?? null),
    hasProfileMood: !!profile?.mood,
    theme: moodTheme(mood.id),
    profile,
    /** Saved to your profile (works offline, synced to every device and to everyone). */
    setMood: (id: (typeof DASHBOARD_MOODS)[number]['id']) =>
      engine.updateRichProfile({ mood: profileMoodFor(id) }),
  };
}
export type HomeLook = ReturnType<typeof useHomeLook>;

/** One floating decoration of the scene. */
function Particle({
  glyph,
  x,
  y,
  size,
  delay,
  theme,
}: {
  glyph: string;
  x: `${number}%`;
  y: `${number}%`;
  size: number;
  delay: number;
  theme: MoodTheme;
}) {
  const { reducedMotion } = useTheme();
  const v = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    const dur = (theme.minimal ? 9000 : 6000) + delay * 300;
    v.value = withDelay(
      delay * 400,
      withRepeat(
        withSequence(
          withTiming(1, { duration: dur, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: dur, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
      ),
    );
  }, [reducedMotion, theme.id]);
  const style = useAnimatedStyle(() => {
    const k = v.value;
    if (theme.motion === 'twinkle' || theme.motion === 'pulse')
      return { opacity: 0.25 + k * 0.55, transform: [{ scale: 0.85 + k * 0.3 }] };
    if (theme.motion === 'drift')
      return {
        opacity: 0.65,
        transform: [{ translateX: -12 + k * 24 }, { rotate: `${-6 + k * 12}deg` }],
      };
    return {
      opacity: 0.35 + k * 0.45,
      transform: [{ translateY: 10 - k * 28 }, { rotate: `${k * 10}deg` }],
    };
  });
  return (
    <Animated.Text
      style={[{ position: 'absolute', left: x, top: y, fontSize: size }, style]}
      importantForAccessibility="no"
      accessibilityElementsHidden
    >
      {glyph}
    </Animated.Text>
  );
}

// Kept clear of the greeting and clock text: top-right corner and beside the chips.
const SLOTS = [
  { x: '86%', y: '2%', size: 20, delay: 0 },
  { x: '93%', y: '11%', size: 14, delay: 3 },
  { x: '76%', y: '3%', size: 12, delay: 5 },
  { x: '92%', y: '90%', size: 18, delay: 2 },
  { x: '82%', y: '92%', size: 12, delay: 6 },
  { x: '68%', y: '2%', size: 11, delay: 4 },
] as const;

/** The hero card: scene, avatar (opens your profile), greeting, rotating line, clock, mood. */
export function MoodHero({
  look,
  name,
  context,
  chips,
}: {
  look: HomeLook;
  name: string;
  context: string;
  chips: { label: string; href: Href }[];
}) {
  const { reducedMotion } = useTheme();
  const { selfId } = useWorkspace();
  const now = useNow(1000);
  const g = homeGreeting(name, look.mood, now);
  const t = look.theme;
  const c = clockParts(now, look.prefs.clock);
  const [sheet, setSheet] = useState(false);
  const [line, setLine] = useState(0);
  useEffect(() => {
    setLine(0);
    if (reducedMotion) return;
    const id = setInterval(() => setLine((n) => n + 1), 7000);
    return () => clearInterval(id);
  }, [reducedMotion, g.lines.join('|')]);
  const shown = g.lines[line % Math.max(1, g.lines.length)] ?? '';
  const slots = t.minimal ? SLOTS.slice(0, 3) : SLOTS;

  return (
    <View style={styles.heroWrap} testID="home-hero">
      <LinearGradient
        colors={t.scene}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.glow, { backgroundColor: t.glows[0], top: -70, right: -60 }]} />
      <View
        style={[
          styles.glow,
          { backgroundColor: t.glows[1], bottom: -110, left: -60, opacity: 0.12 },
        ]}
      />
      {slots.map((s, i) => (
        <Particle
          key={`${t.id}${i}`}
          glyph={t.particles[i % t.particles.length]!}
          {...s}
          theme={t}
        />
      ))}

      <View style={styles.heroTop}>
        <PressableScale
          onPress={() => router.push('/profile')}
          accessibilityRole="button"
          accessibilityLabel="Open my profile"
          style={styles.avatarBtn}
        >
          <LinearGradient
            colors={[t.accent, t.accent2, WHITE]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.ring}
          >
            <View style={styles.ringInner}>
              <PersonAvatar userId={selfId} name={name} size={64} presence={false} />
            </View>
          </LinearGradient>
          <View style={styles.moodBadge}>
            <Text style={{ fontSize: 16 }}>{look.mood.emoji}</Text>
          </View>
        </PressableScale>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="overline" style={{ color: alpha(WHITE, 0.75) }} numberOfLines={1}>
            {context}
          </Text>
          <Text variant="title" style={styles.white} numberOfLines={2} testID="home-greeting">
            {g.title} {g.emoji}
          </Text>
          <View style={{ height: 20, overflow: 'hidden' }}>
            <Animated.View
              key={shown}
              entering={reducedMotion ? undefined : SlideInDown.duration(380)}
              exiting={reducedMotion ? undefined : SlideOutUp.duration(300)}
            >
              <Text variant="label" style={{ color: alpha(WHITE, 0.9) }} numberOfLines={1}>
                {shown}
              </Text>
            </Animated.View>
          </View>
        </View>
      </View>

      <View style={styles.clock} testID="home-clock">
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <Text style={styles.clockBig}>
              {c.hours}:{c.minutes}
            </Text>
            <View style={styles.secBox}>
              <Animated.View
                key={c.seconds}
                entering={reducedMotion ? undefined : FadeIn.duration(250)}
                exiting={reducedMotion ? undefined : FadeOut.duration(200)}
              >
                <Text style={styles.clockSec}>{c.seconds}</Text>
              </Animated.View>
            </View>
            {c.meridiem ? <Text style={styles.meridiem}>{c.meridiem}</Text> : null}
          </View>
          <Text variant="label" style={{ color: alpha(WHITE, 0.92) }} numberOfLines={1}>
            {now.toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </Text>
          <Text variant="meta" style={{ color: alpha(WHITE, 0.7) }} numberOfLines={1}>
            {timeZoneLabel(now)}
          </Text>
        </View>
        <View
          style={styles.toggle}
          accessibilityRole="radiogroup"
          accessibilityLabel="Clock format"
        >
          {(['12h', '24h'] as const).map((f) => {
            const on = look.prefs.clock === f;
            return (
              <Pressable
                key={f}
                onPress={() => look.setPrefs({ clock: f })}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                style={[styles.toggleItem, on && { backgroundColor: WHITE }]}
              >
                <Text variant="meta" style={{ color: on ? '#000' : WHITE, fontWeight: '600' }}>
                  {f}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        <PressableScale
          onPress={() => setSheet(true)}
          accessibilityRole="button"
          accessibilityLabel="Change mood"
          style={[styles.glassChip, { borderColor: alpha(WHITE, 0.35) }]}
          testID="home-mood-chip"
        >
          <Text style={{ fontSize: 15 }}>{look.mood.emoji}</Text>
          <Text variant="label" style={styles.white}>
            {look.mood.id === 'default' && !look.hasProfileMood ? 'Set your mood' : look.mood.mode}
          </Text>
          <Ionicons name="color-palette-outline" size={14} color={WHITE} />
        </PressableScale>
        {chips.map((ch) => (
          <PressableScale
            key={ch.label}
            onPress={() => router.push(ch.href)}
            accessibilityRole="button"
            style={styles.darkChip}
          >
            <Text variant="label" style={styles.white}>
              {ch.label}
            </Text>
          </PressableScale>
        ))}
      </ScrollView>
      <MoodSheet open={sheet} onClose={() => setSheet(false)} look={look} />
    </View>
  );
}

/** Pick your mood (saved to your profile) and how Home follows it. */
export function MoodSheet({
  open,
  onClose,
  look,
}: {
  open: boolean;
  onClose: () => void;
  look: HomeLook;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: c.surface }]}>
        <View style={[styles.grabber, { backgroundColor: c.border }]} />
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 40 }}>
          <Text variant="title">Your mood</Text>
          <Text tone="muted">
            Shown on your profile. Home changes colours, greeting and icons to match.
          </Text>
          <View style={styles.moodGrid}>
            {DASHBOARD_MOODS.map((m) => {
              const t = moodTheme(m.id);
              const on = look.profileMood.id === m.id;
              return (
                <PressableScale
                  key={m.id}
                  onPress={() => void look.setMood(m.id)}
                  haptic
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${m.label}: ${m.look}`}
                  style={[styles.moodTile, on && { borderColor: t.accent, borderWidth: 2 }]}
                >
                  <LinearGradient
                    colors={t.scene}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Text style={{ fontSize: 24 }}>{m.emoji}</Text>
                  <Text variant="label" style={styles.white} numberOfLines={1}>
                    {m.label}
                  </Text>
                  <Text variant="meta" style={{ color: alpha(WHITE, 0.8) }} numberOfLines={1}>
                    {m.look}
                  </Text>
                  {on ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color={WHITE}
                      style={{ position: 'absolute', top: 6, right: 6 }}
                    />
                  ) : null}
                </PressableScale>
              );
            })}
          </View>
          <Text variant="heading" style={{ marginTop: space.sm }}>
            Dashboard look
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.sm }}
          >
            {[
              { id: 'mood' as const, label: 'Follow my mood', emoji: '✨' },
              ...DASHBOARD_MOODS.map((m) => ({ id: m.id, label: m.label, emoji: m.emoji })),
            ].map((o) => {
              const on = look.prefs.theme === o.id;
              return (
                <Pressable
                  key={o.id}
                  onPress={() => look.setPrefs({ theme: o.id })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={[
                    styles.lookChip,
                    {
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.12) : c.surface,
                    },
                  ]}
                >
                  <Text variant="label">
                    {o.emoji} {o.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.switchRow}>
            <Ionicons name="moon-outline" size={18} color={c.textMuted} />
            <Text style={{ flex: 1 }}>Night scene from 9 PM to 5 AM</Text>
            <Switch
              value={look.prefs.autoNight}
              onValueChange={(v) => look.setPrefs({ autoNight: v })}
            />
          </View>
          <PressableScale
            onPress={() => look.setPrefs(null)}
            accessibilityRole="button"
            style={[styles.reset, { borderColor: c.border }]}
          >
            <Ionicons name="refresh" size={16} color={c.textMuted} />
            <Text variant="label" tone="muted">
              Reset to default
            </Text>
          </PressableScale>
          <Text variant="meta" tone="subtle">
            Your look and clock format sync to all your devices. Your mood never changes unless you
            change it.
          </Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

const STAT: { key: string; label: string; icon: IconName; colors: [string, string] }[] = [
  { key: 'connections', label: 'Connections', icon: 'people', colors: ['#2563EB', '#06B6D4'] },
  { key: 'followers', label: 'Followers', icon: 'heart', colors: ['#DB2777', '#F97316'] },
  { key: 'following', label: 'Following', icon: 'person-add', colors: ['#7C3AED', '#C026D3'] },
  { key: 'pending', label: 'Pending', icon: 'hourglass', colors: ['#D97706', '#F59E0B'] },
  { key: 'newFollowers', label: 'New followers', icon: 'sparkles', colors: ['#059669', '#22C55E'] },
  { key: 'views', label: 'Profile views', icon: 'eye', colors: ['#0EA5E9', '#6366F1'] },
];

/** Six compact cards; each opens its list (or Insights for views). */
export function SocialStats({ summary }: { summary: HomeSummary | undefined }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const network = useInNetwork();
  const k = summary?.counts;
  const values: Record<string, number | null> = {
    connections: k?.connections ?? null,
    followers: k?.followers ?? null,
    following: k?.following ?? null,
    pending: k ? k.pendingConnections + k.pendingFollows : null,
    newFollowers: k?.newFollowers ?? null,
    views: k?.profileViews ?? null,
  };
  const open = (key: string): Href => {
    if (key === 'views') return '/insights';
    if (!network) return '/profile';
    const tab =
      key === 'pending' ? 'requests' : key === 'connections' ? 'connections' : 'followers';
    return { pathname: '/people', params: { tab } };
  };
  return (
    <View style={styles.statGrid} testID="home-social-stats">
      {STAT.map((s) => (
        <PressableScale
          key={s.key}
          onPress={() => router.push(open(s.key))}
          accessibilityRole="button"
          accessibilityLabel={`${s.label}: ${values[s.key] ?? 'loading'}`}
          style={[styles.statTile, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <LinearGradient
            colors={s.colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.statIcon}
          >
            <Ionicons name={s.icon} size={15} color={WHITE} />
          </LinearGradient>
          {values[s.key] === null ? (
            <Text variant="heading" tone="subtle">
              …
            </Text>
          ) : (
            <CountUp value={values[s.key]!} variant="heading" />
          )}
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {s.label}
          </Text>
        </PressableScale>
      ))}
    </View>
  );
}

/** Seven days at a glance; the full report is Analytics & Insights. */
export function GrowthCard({
  summary,
  accent,
}: {
  summary: HomeSummary | undefined;
  accent: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const g = summary?.growth;
  const rows = g
    ? [
        { label: 'New followers', now: g.followersGained, before: g.followersGainedBefore },
        { label: 'Profile views', now: g.profileViews, before: g.profileViewsBefore },
        { label: 'Engagements', now: g.engagements, before: g.engagementsBefore },
      ]
    : [];
  const max = Math.max(1, ...(g?.daily ?? [0]));
  return (
    <View
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      testID="home-growth"
    >
      <View style={styles.cardHead}>
        <LinearGradient colors={['#0EA5E9', '#22C55E']} style={styles.statIcon}>
          <Ionicons name="trending-up" size={15} color={WHITE} />
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <Text variant="label">Your growth this week</Text>
          <Text variant="meta" tone="subtle">
            Last 7 days against the 7 before
          </Text>
        </View>
        {g ? (
          <View style={styles.bars}>
            {g.daily.map((v, i) => (
              <View
                key={i}
                style={{
                  width: 5,
                  borderRadius: 3,
                  height: 4 + (v / max) * 22,
                  backgroundColor: alpha(accent, 0.4 + (i / 7) * 0.6),
                }}
              />
            ))}
          </View>
        ) : null}
      </View>
      {g ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {rows.map((r) => {
            const pct = changePct(r.now, r.before);
            return (
              <View key={r.label} style={[styles.growthCell, { backgroundColor: c.surfaceSunken }]}>
                <CountUp value={r.now} variant="heading" />
                <Text variant="meta" tone="subtle" numberOfLines={1}>
                  {r.label}
                </Text>
                {pct !== null ? (
                  <Text
                    variant="meta"
                    style={{ color: pct >= 0 ? c.success : c.danger, fontWeight: '600' }}
                  >
                    {pct >= 0 ? '▲' : '▼'} {Math.abs(pct)}%
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        <Text variant="label" tone="subtle">
          {summary
            ? 'Your numbers show here as people visit your profile, follow you and react to what you share.'
            : 'Loading…'}
        </Text>
      )}
      <PressableScale
        onPress={() => router.push('/insights')}
        accessibilityRole="button"
        style={[styles.insightsBtn, { backgroundColor: alpha(accent, 0.14) }]}
      >
        <Ionicons name="analytics" size={16} color={accent} />
        <Text variant="label" style={{ color: accent, flex: 1 }}>
          View My Growth & Insights
        </Text>
        <Ionicons name="arrow-forward" size={16} color={accent} />
      </PressableScale>
    </View>
  );
}

/** Big Explore Feed card in the mood's colours, with how many posts are new. */
export function ExploreFeedCard({ theme, fresh }: { theme: MoodTheme; fresh: number }) {
  return (
    <PressableScale
      onPress={() => router.push('/posts')}
      accessibilityRole="button"
      accessibilityLabel={`Explore Feed${fresh ? `, ${fresh} new posts` : ''}`}
      style={styles.explore}
      testID="home-explore-feed"
    >
      <LinearGradient
        colors={theme.scene}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.exploreIcon]}>
        <Ionicons name="newspaper" size={22} color={WHITE} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="heading" style={styles.white}>
          Explore Feed
        </Text>
        <Text variant="meta" style={{ color: alpha(WHITE, 0.85) }} numberOfLines={1}>
          {fresh
            ? `${fresh} new post${fresh === 1 ? '' : 's'} from your people`
            : 'Posts, reels and updates from your people'}
        </Text>
      </View>
      {fresh ? (
        <View style={styles.newPill}>
          <Text variant="meta" style={{ color: '#000', fontWeight: '700' }}>
            {fresh} new
          </Text>
        </View>
      ) : null}
      <Ionicons name="arrow-forward" size={18} color={WHITE} />
    </PressableScale>
  );
}

/** Work account not in SampConnect Network yet. */
export function JoinNetworkCard({ theme }: { theme: MoodTheme }) {
  return (
    <PressableScale
      onPress={() => router.push('/insights')}
      accessibilityRole="button"
      style={styles.explore}
      testID="home-join-network"
    >
      <LinearGradient
        colors={theme.scene}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.exploreIcon}>
        <Ionicons name="globe-outline" size={22} color={WHITE} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="heading" style={styles.white}>
          Connections, followers and feed
        </Text>
        <Text variant="meta" style={{ color: alpha(WHITE, 0.85) }}>
          Join SampConnect Network to see them here
        </Text>
      </View>
      <Ionicons name="arrow-forward" size={18} color={WHITE} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  white: { color: WHITE },
  heroWrap: {
    borderRadius: 26,
    overflow: 'hidden',
    padding: space.lg,
    gap: space.md,
  },
  glow: { position: 'absolute', width: 240, height: 240, borderRadius: 120, opacity: 0.18 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatarBtn: { width: 76, height: 76 },
  ring: { width: 76, height: 76, borderRadius: 38, padding: 3 },
  ringInner: {
    flex: 1,
    borderRadius: 35,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clock: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    padding: space.md,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.13)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  clockBig: {
    color: WHITE,
    fontSize: 40,
    lineHeight: 44,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  secBox: { width: 30, height: 26, marginLeft: 6, marginBottom: 5, overflow: 'hidden' },
  clockSec: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  meridiem: { color: WHITE, fontSize: 12, fontWeight: '700', marginLeft: 4, marginBottom: 8 },
  toggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderRadius: 14,
    padding: 2,
  },
  toggleItem: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 },
  chipRow: { gap: space.sm },
  glassChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: StyleSheet.hairlineWidth,
  },
  darkChip: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { maxHeight: '86%', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginTop: 8 },
  moodGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  moodTile: {
    width: '31.5%',
    minHeight: 92,
    borderRadius: 16,
    overflow: 'hidden',
    padding: 10,
    gap: 2,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  lookChip: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    justifyContent: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
  },
  reset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
  },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  statTile: {
    width: '31.8%',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: 4,
  },
  statIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.md,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 26 },
  growthCell: { flex: 1, borderRadius: 12, padding: space.sm },
  insightsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    height: 42,
    borderRadius: 14,
  },
  explore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  exploreIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  newPill: { backgroundColor: WHITE, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
});
