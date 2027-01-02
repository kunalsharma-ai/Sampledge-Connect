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
  type HomePerson,
  type HomePrefs,
  type HomeSummary,
} from '@sampledge/contracts';
import { moodTheme, type MoodTheme } from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { openInAccount } from '../../lib/accountSwitch';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useRichProfile } from '../../state/hooks';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { useInNetwork, useNet } from '../../state/useNetwork';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { Avatar, PersonAvatar } from '../Avatar';
import { Text } from '../Text';
import { CountUp } from './Dashboard';
import { HomeView } from './HomeView';

/**
 * The phone's Home dashboard blocks: the mood hero (live clock with seconds, greeting for the
 * time of day, your photo and mood), connection/follower cards that open the right lists, a
 * growth teaser and Explore Feed. Same moods, looks and numbers as the web (docs/home.md).
 */

type IconName = keyof typeof Ionicons.glyphMap;
const WHITE = '#FFFFFF';
const INK = '#06281D';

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

/** The compact hero strip: avatar (opens your profile), greeting, rotating line, small clock, mood. */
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
  const toggleClock = () => look.setPrefs({ clock: look.prefs.clock === '12h' ? '24h' : '12h' });

  return (
    <View style={styles.heroWrap} testID="home-hero">
      <HomeView now={now} mood={t.id} />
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
              <PersonAvatar userId={selfId} name={name} size={42} presence={false} />
            </View>
          </LinearGradient>
          <View style={styles.moodBadge}>
            <Text style={{ fontSize: 11 }}>{look.mood.emoji}</Text>
          </View>
        </PressableScale>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <Animated.View
            entering={reducedMotion ? undefined : ZoomIn.springify().damping(14)}
            style={styles.say}
          >
            <Text variant="heading" style={{ color: INK }} numberOfLines={2} testID="home-greeting">
              {g.title} {g.emoji}
            </Text>
          </Animated.View>
          <Animated.View
            entering={reducedMotion ? undefined : ZoomIn.springify().damping(14).delay(300)}
            style={[styles.say, styles.sayBack]}
          >
            <Animated.View key={shown} entering={reducedMotion ? undefined : FadeIn.duration(350)}>
              <Text variant="label" style={{ color: INK }} numberOfLines={2}>
                {shown}
              </Text>
            </Animated.View>
          </Animated.View>
        </View>
      </View>

      <View style={styles.heroSky}>
        <Pressable
          onPress={toggleClock}
          accessibilityRole="button"
          accessibilityLabel={`${now.toLocaleTimeString()}. Clock format ${look.prefs.clock}. Double tap to switch`}
          style={styles.clock}
          testID="home-clock"
        >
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
          <Text style={styles.clockDate} numberOfLines={1}>
            {now.toLocaleDateString(undefined, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            })}
          </Text>
        </Pressable>
      </View>
      <View style={styles.heroBottom}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          style={{ flex: 1 }}
        >
          <PressableScale
            onPress={() => setSheet(true)}
            accessibilityRole="button"
            accessibilityLabel="Change mood"
            style={[styles.glassChip, { borderColor: alpha(WHITE, 0.35) }]}
            testID="home-mood-chip"
          >
            <Text style={{ fontSize: 13 }}>{look.mood.emoji}</Text>
            <Text variant="meta" style={[styles.white, { fontWeight: '600' }]}>
              {look.mood.id === 'default' && !look.hasProfileMood
                ? 'Set your mood'
                : look.mood.mode}
            </Text>
            <Ionicons name="color-palette-outline" size={13} color={WHITE} />
          </PressableScale>
          {chips.map((ch) => (
            <PressableScale
              key={ch.label}
              onPress={() => router.push(ch.href)}
              accessibilityRole="button"
              style={styles.darkChip}
            >
              <Text variant="meta" style={[styles.white, { fontWeight: '600' }]}>
                {ch.label}
              </Text>
            </PressableScale>
          ))}
        </ScrollView>
      </View>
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
  { key: 'connections', label: 'Connections', icon: 'people', colors: ['#068456', '#FDC943'] },
  { key: 'followers', label: 'Followers', icon: 'heart', colors: ['#DB2777', '#F97316'] },
  { key: 'following', label: 'Following', icon: 'person-add', colors: ['#A74F21', '#B85E32'] },
  { key: 'pending', label: 'Pending', icon: 'hourglass', colors: ['#D97706', '#F59E0B'] },
  { key: 'newFollowers', label: 'New followers', icon: 'sparkles', colors: ['#059669', '#22C55E'] },
  { key: 'views', label: 'Profile views', icon: 'eye', colors: ['#63AB89', '#189060'] },
];

/** Six compact cards; each opens its list (or Insights for views). */
/**
 * Opens a People tab (connections, followers, requests). Those lists live in your personal
 * space, so from a work account this switches there first, then opens the tab.
 */
function useOpenPeople() {
  const network = useInNetwork();
  const { sessions } = useApp();
  return useCallback(
    async (tab: 'connections' | 'followers' | 'requests') => {
      const href: Href = { pathname: '/people', params: { tab } };
      if (network) return router.push(href);
      try {
        await openInAccount(sessions, 'network', href);
      } catch (e) {
        Alert.alert('Couldn’t open People', (e as Error).message);
      }
    },
    [network, sessions],
  );
}

export function SocialStats({ summary }: { summary: HomeSummary | undefined }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const k = summary?.counts;
  const values: Record<string, number | null> = {
    connections: k?.connections ?? null,
    followers: k?.followers ?? null,
    following: k?.following ?? null,
    pending: k ? k.pendingConnections + k.pendingFollows : null,
    newFollowers: k?.newFollowers ?? null,
    views: k?.profileViews ?? null,
  };
  const openPeople = useOpenPeople();
  const open = (key: string) => {
    if (key === 'views') return router.push('/insights');
    void openPeople(
      key === 'pending' ? 'requests' : key === 'connections' ? 'connections' : 'followers',
    );
  };
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.statRow}
      testID="home-social-stats"
    >
      {STAT.map((s) => (
        <PressableScale
          key={s.key}
          onPress={() => open(s.key)}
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
            <Ionicons name={s.icon} size={14} color={WHITE} />
          </LinearGradient>
          <View>
            {values[s.key] === null ? (
              <Text variant="label" tone="subtle">
                …
              </Text>
            ) : (
              <CountUp value={values[s.key]!} variant="heading" />
            )}
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {s.label}
            </Text>
          </View>
        </PressableScale>
      ))}
    </ScrollView>
  );
}

const firstName = (p: HomePerson) => p.displayName.split(' ')[0] || p.displayName;

/** "Aarav", "Aarav and Sara", "Aarav, Sara and 3 others". */
function names(count: number, people: HomePerson[]) {
  const shown = people.slice(0, 2).map(firstName);
  const rest = Math.max(0, count - shown.length);
  if (!shown.length) return `${count} people`;
  if (rest === 0) return shown.join(' and ');
  const others = `${rest} other${rest === 1 ? '' : 's'}`;
  return shown.length === 1
    ? `${shown[0]} and ${others}`
    : `${shown[0]}, ${shown[1]} and ${others}`;
}

function ago(iso: string | null) {
  if (!iso) return '';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86_400)}d`;
}

/**
 * What's new for you, as a little conversation: your mood as your own bubble (tap to change
 * it), then new statuses, followers, connections, requests and posts, each opening its place.
 */
export function WhatsNewCard({
  summary,
  look,
}: {
  summary: HomeSummary | undefined;
  look: HomeLook;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [sheet, setSheet] = useState(false);
  const u = summary?.updates ?? null;
  const t = look.theme;
  const openPeople = useOpenPeople();
  const people = (tab: 'connections' | 'followers' | 'requests') => () => void openPeople(tab);

  type Row = {
    key: string;
    emoji: string;
    color: string;
    people: HomePerson[];
    text: string;
    at: string | null;
    action: string;
    run: () => void;
  };
  const rows: Row[] = [];
  if (u) {
    const unseen = u.statuses.people.filter((p) => p.unseen > 0);
    const push = (count: number, r: Omit<Row, 'at'>) => {
      if (count > 0) rows.push({ ...r, at: r.people[0]?.at ?? null });
    };
    push(unseen.length, {
      key: 'statuses',
      emoji: '⭕',
      color: '#B85E32',
      people: unseen,
      text: `${names(unseen.length, unseen)} ${unseen.length === 1 ? 'shared a new status' : 'shared new statuses'}`,
      action: 'View',
      run: () =>
        router.push({
          pathname: '/network/status/[userId]',
          params: { userId: unseen[0]?.userId ?? 'me' },
        }),
    });
    push(u.newFollowers.count, {
      key: 'followers',
      emoji: '💜',
      color: '#A74F21',
      people: u.newFollowers.people,
      text: `${names(u.newFollowers.count, u.newFollowers.people)} started following you`,
      action: 'See followers',
      run: people('followers'),
    });
    push(u.newConnections.count, {
      key: 'connections',
      emoji: '🤝',
      color: '#068456',
      people: u.newConnections.people,
      text: `You're now connected with ${names(u.newConnections.count, u.newConnections.people)}`,
      action: 'Connections',
      run: people('connections'),
    });
    push(u.requests.count, {
      key: 'requests',
      emoji: '👋',
      color: '#F59E0B',
      people: u.requests.people,
      text: `${names(u.requests.count, u.requests.people)} ${u.requests.count === 1 ? 'wants' : 'want'} to connect`,
      action: 'Review',
      run: people('requests'),
    });
    push(u.posts.count, {
      key: 'posts',
      emoji: '📝',
      color: '#DB2777',
      people: u.posts.people,
      text: `${names(u.posts.people.length, u.posts.people)} ${u.posts.count === 1 ? 'posted something new' : `shared ${u.posts.count} new posts`} today`,
      action: 'Explore',
      run: () => router.push('/posts'),
    });
  }
  rows.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  const mine = u?.statuses.mine ?? 0;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.surface, borderColor: c.border, overflow: 'hidden' },
      ]}
      testID="home-whats-new"
    >
      <LinearGradient
        colors={[alpha(t.accent, 0.16), alpha(t.accent2, 0)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[StyleSheet.absoluteFill, { height: 140 }]}
      />
      <View style={styles.cardHead}>
        <LinearGradient
          colors={[t.accent, t.accent2]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.statIcon}
        >
          <Ionicons name="sparkles" size={14} color={WHITE} />
        </LinearGradient>
        <Text variant="label" style={{ fontWeight: '700', flex: 1 }}>
          What's new for you
        </Text>
        {rows.length ? (
          <View style={[styles.countPill, { backgroundColor: t.accent }]}>
            <Text variant="meta" style={{ color: WHITE, fontWeight: '700' }}>
              {rows.length} update{rows.length === 1 ? '' : 's'}
            </Text>
          </View>
        ) : null}
      </View>

      <PressableScale
        onPress={() => setSheet(true)}
        accessibilityRole="button"
        accessibilityLabel="Change mood"
        style={{ alignSelf: 'flex-end', maxWidth: '88%' }}
        testID="home-my-mood"
      >
        <LinearGradient
          colors={[t.accent, t.accent2]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.myBubble}
        >
          <Text variant="label" style={{ color: WHITE, fontWeight: '600' }}>
            {look.mood.emoji}{' '}
            {look.mood.id === 'default'
              ? 'No mood set yet, tap to pick one'
              : `Feeling ${look.mood.label.toLowerCase()}`}
            {mine ? ` · ${mine} live status${mine === 1 ? '' : 'es'}` : ''}
          </Text>
        </LinearGradient>
      </PressableScale>

      {summary === undefined ? (
        <Text variant="meta" tone="subtle">
          Loading…
        </Text>
      ) : rows.length ? (
        rows.map((r) => (
          <View key={r.key} style={styles.updateRow}>
            <View style={{ width: 58, height: 34 }}>
              {r.people.slice(0, 2).map((p, i) => (
                <View
                  key={p.userId}
                  style={[
                    styles.stackAvatar,
                    { left: i * 22, zIndex: 3 - i, borderColor: c.surface },
                  ]}
                >
                  <Avatar name={p.displayName} uri={p.avatarUrl} size={30} />
                </View>
              ))}
              <View
                style={[styles.stackEmoji, { backgroundColor: c.surface, borderColor: c.border }]}
              >
                <Text style={{ fontSize: 9 }}>{r.emoji}</Text>
              </View>
            </View>
            <PressableScale
              onPress={r.run}
              accessibilityRole="button"
              accessibilityLabel={`${r.text}. ${r.action}`}
              style={[
                styles.theirBubble,
                {
                  backgroundColor: c.surfaceRaised,
                  borderColor: c.border,
                  borderLeftColor: r.color,
                },
              ]}
              testID={`home-new-${r.key}`}
            >
              <Text variant="label" numberOfLines={2}>
                {r.text}
              </Text>
              <Text variant="meta" tone="subtle">
                {ago(r.at)} ·{' '}
                <Text variant="meta" style={{ color: r.color, fontWeight: '600' }}>
                  {r.action}
                </Text>
              </Text>
            </PressableScale>
          </View>
        ))
      ) : (
        <View
          style={[
            styles.theirBubble,
            { backgroundColor: c.surfaceRaised, borderColor: c.border, borderLeftColor: t.accent },
          ]}
        >
          <Text variant="label">
            ✨ You're all caught up. New followers, connections, statuses and posts show up here.
          </Text>
        </View>
      )}
      <MoodSheet open={sheet} onClose={() => setSheet(false)} look={look} />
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
        <LinearGradient colors={['#63AB89', '#22C55E']} style={styles.statIcon}>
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
    borderRadius: 20,
    overflow: 'hidden',
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    gap: space.sm,
  },
  /** Hello and the day's line are messages. */
  say: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderTopLeftRadius: 5,
    backgroundColor: WHITE,
  },
  sayBack: {
    alignSelf: 'flex-end',
    borderTopLeftRadius: 18,
    borderBottomRightRadius: 5,
    backgroundColor: '#FFCB45',
  },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  avatarBtn: { width: 48, height: 48 },
  ring: { width: 48, height: 48, borderRadius: 24, padding: 2 },
  ringInner: {
    flex: 1,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clock: {
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(4,36,26,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  clockBig: {
    color: WHITE,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  secBox: { width: 16, height: 14, marginLeft: 2, marginBottom: 2, overflow: 'hidden' },
  clockSec: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  meridiem: { color: WHITE, fontSize: 10, fontWeight: '700', marginLeft: 2, marginBottom: 3 },
  clockDate: { color: 'rgba(255,255,255,0.78)', fontSize: 10, lineHeight: 13 },
  chipRow: { gap: space.sm, alignItems: 'center' },
  heroSky: { height: 92, justifyContent: 'center', alignItems: 'flex-start' },
  heroBottom: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  glassChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(4,36,26,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
  },
  darkChip: {
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    backgroundColor: 'rgba(4,36,26,0.78)',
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
  statRow: { gap: space.sm, paddingRight: space.xs },
  statTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minWidth: 128,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  countPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  myBubble: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderBottomRightRadius: 5,
  },
  updateRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stackAvatar: { position: 'absolute', top: 0, borderRadius: 17, borderWidth: 2 },
  stackEmoji: {
    position: 'absolute',
    right: 2,
    bottom: -2,
    zIndex: 5,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  theirBubble: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderBottomLeftRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 3,
    gap: 2,
  },
  statIcon: {
    width: 28,
    height: 28,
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
