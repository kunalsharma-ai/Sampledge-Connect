import {
  DUEL_DAYS,
  type AchievementCompare,
  type AchievementProfile,
  type AchievementStats,
  type StreakId,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Flame } from '../../components/streaks/Flame';
import { Panel, PillRow, RingPhoto, ago } from '../../components/streaks/SphereBits';
import { Text } from '../../components/Text';
import { openInAccount } from '../../lib/accountSwitch';
import { useStreaks, useStreaksApi } from '../../lib/streaks';
import { useApp } from '../../state/AppProvider';
import { mix, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const PERIOD = { day: 'Today', week: 'This week', month: 'This month', year: '12 months' } as const;

/** Someone's achievement profile: verified numbers, as far as they let you see them. */
function Achiever() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { sessions, space: side } = useApp();
  const api = useStreaksApi();
  const [d, setD] = useState<AchievementProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'profile' | 'compare' | 'duel'>('profile');
  const load = useCallback(() => {
    api.achiever(id).then(setD, (e: Error) => setError(e.message));
  }, [api, id]);
  useEffect(load, [load]);
  const s = d?.stats;
  const profile = () => {
    if (!d) return;
    const network = d.person.outside ? side !== 'network' : side === 'network';
    void openInAccount(
      sessions,
      network ? 'network' : 'work',
      (network ? `/network/person/${d.person.userId}` : `/person/${d.person.userId}`) as Href,
    ).catch((e: Error) => Alert.alert(e.message));
  };
  const track = async () => {
    if (!d) return;
    try {
      const { tracking } = await api.track(id, !d.tracking);
      setD({ ...d, tracking, trackers: d.trackers + (tracking ? 1 : -1) });
    } catch (e) {
      Alert.alert((e as Error).message);
    }
  };
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Achievements' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        testID="achiever"
      >
        {error ? <Text tone="danger">{error}</Text> : null}
        {!d && !error ? <Text tone="muted">Loading…</Text> : null}
        {d ? (
          <LinearGradient
            colors={[mix('#002d1e', d.tier?.color ?? '#a74f21', 0.55), '#002d1e', '#831843']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.head}
          >
            <View style={styles.row}>
              <RingPhoto
                person={d.person}
                days={s?.current ?? 0}
                status={s?.status}
                size={64}
                press={false}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="title" style={styles.white} numberOfLines={2}>
                  {d.person.name}
                </Text>
                {d.person.handle ? (
                  <Text variant="meta" style={styles.white}>
                    @{d.person.handle}
                  </Text>
                ) : null}
                {d.tier && s ? (
                  <Text variant="label" style={styles.white}>
                    {d.tier.emoji} {d.tier.title} · Level {s.level}
                  </Text>
                ) : null}
                {d.rank ? (
                  <Text variant="meta" style={styles.white}>
                    {d.rank.emoji} {d.rank.title}
                  </Text>
                ) : null}
              </View>
              {s ? <Flame days={s.current} size={64} /> : null}
            </View>
            {d.levelProgress?.to && s ? (
              <View style={{ gap: 3 }}>
                <View style={styles.bar}>
                  <View
                    style={{
                      height: '100%',
                      borderRadius: 4,
                      backgroundColor: '#fbbf24',
                      width: `${Math.min(100, ((s.points - d.levelProgress.from) / (d.levelProgress.to - d.levelProgress.from)) * 100)}%`,
                    }}
                  />
                </View>
                <Text variant="meta" style={styles.white}>
                  {(d.levelProgress.to - s.points).toLocaleString()} SC to level {s.level + 1}
                </Text>
              </View>
            ) : null}
            <Pressable accessibilityRole="button" onPress={profile} hitSlop={6}>
              <Text variant="label" style={[styles.white, { textDecorationLine: 'underline' }]}>
                View full profile
              </Text>
            </Pressable>
          </LinearGradient>
        ) : null}
        {d && !d.visible ? (
          <Panel>
            <Text variant="heading">🔒 These achievements are private</Text>
            <Text tone="muted">
              {d.person.name} chose who can see them. Connecting may change that.
            </Text>
          </Panel>
        ) : null}
        {d?.visible && d.person.me ? (
          <Text tone="muted">
            This is what people you allow can see. {d.trackers ? `${d.trackers} track you.` : ''}
          </Text>
        ) : null}
        {d?.visible && !d.person.me ? (
          <View style={styles.wrap}>
            {d.can.duel ? (
              <Button
                title={mode === 'duel' ? 'Back' : 'Challenge'}
                icon="flash"
                onPress={() => setMode(mode === 'duel' ? 'profile' : 'duel')}
              />
            ) : null}
            {d.can.compare ? (
              <Button
                title={mode === 'compare' ? 'Back' : 'Compare'}
                kind="quiet"
                onPress={() => setMode(mode === 'compare' ? 'profile' : 'compare')}
              />
            ) : null}
            {d.can.track ? (
              <Button
                title={d.tracking ? 'Tracking ✓' : 'Track'}
                kind="quiet"
                onPress={() => void track()}
              />
            ) : null}
          </View>
        ) : null}
        {d?.visible && mode === 'profile' ? <Body d={d} /> : null}
        {d?.visible && mode === 'compare' ? <Compare id={id} /> : null}
        {d?.visible && mode === 'duel' ? (
          <DuelForm id={id} name={d.person.name} onSent={() => setMode('profile')} />
        ) : null}
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', Achiever);

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="heading">{title}</Text>
      {children}
    </View>
  );
}

function Body({ d }: { d: AchievementProfile }) {
  const c = useTheme().theme.colors;
  const s = d.stats!;
  const nums: [string, number][] = [
    ['Longest streak', s.longest],
    ['Active streaks', s.activeStreaks],
    ['Streaks built', s.streaksBuilt],
    ['SampCoins', s.points],
    ['Rewards earned', s.badges],
    ['Milestones', s.milestones],
  ];
  const weeks = Array.from({ length: Math.ceil(d.heat.length / 7) }, (_, i) =>
    d.heat.slice(i * 7, i * 7 + 7),
  );
  return (
    <>
      <Panel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
          {nums.map(([label, n]) => (
            <View key={label} style={{ width: '33.3%', alignItems: 'center' }}>
              <Text variant="title">{n.toLocaleString()}</Text>
              <Text variant="meta" tone="muted">
                {label}
              </Text>
            </View>
          ))}
        </View>
        <Text variant="label">Consistency {s.consistency} of 100</Text>
        <Track pct={s.consistency} color="#10b981" />
      </Panel>
      <Part title="Performance">
        <Panel>
          <View style={{ flexDirection: 'row' }}>
            {d.periods.map((p) => (
              <View key={p.period} style={{ flex: 1, alignItems: 'center' }}>
                <Text variant="bodyStrong">{p.points.toLocaleString()}</Text>
                <Text variant="meta" tone="muted">
                  {PERIOD[p.period]}
                </Text>
                <Text variant="meta" tone="muted">
                  {p.activeDays} day{p.activeDays === 1 ? '' : 's'}
                </Text>
              </View>
            ))}
          </View>
        </Panel>
      </Part>
      {d.categories.length ? (
        <Part title="Categories">
          <Panel>
            {d.categories.map((x) => (
              <View key={x.id} style={styles.row}>
                <Text style={{ fontSize: 24, lineHeight: 30 }}>{x.emoji}</Text>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text variant="label">
                      {x.label} {x.earnedAt ? '🏅' : ''}
                    </Text>
                    <Text variant="meta" tone="muted">
                      {x.current ? `🔥 ${x.current} · ` : ''}best {x.longest}
                    </Text>
                  </View>
                  <Track pct={(x.longest / x.badgeDays) * 100} color={x.color} />
                </View>
              </View>
            ))}
          </Panel>
        </Part>
      ) : null}
      <Part title="Last 26 weeks">
        <View
          style={{ flexDirection: 'row', gap: 2 }}
          accessible
          accessibilityLabel={`Active on ${d.heat.filter((h) => h.level).length} of the last ${d.heat.length} days`}
        >
          {weeks.map((w) => (
            <View key={w[0]!.day} style={{ flex: 1, gap: 2 }}>
              {w.map((h) => (
                <View
                  key={h.day}
                  style={{
                    aspectRatio: 1,
                    borderRadius: 2,
                    backgroundColor: h.level
                      ? mix(c.surfaceRaised, '#f97316', 0.25 * h.level)
                      : c.surfaceSunken,
                  }}
                />
              ))}
            </View>
          ))}
        </View>
      </Part>
      {d.showcase.length ? (
        <Part title="Showcase">
          <View style={[styles.wrap, { rowGap: 12 }]}>
            {d.showcase.map((b) => (
              <View key={b.id} style={{ width: 96, alignItems: 'center', gap: 4 }}>
                <View style={[styles.medal, { borderColor: b.color }]}>
                  <Text style={{ fontSize: 26, lineHeight: 34 }}>{b.emoji}</Text>
                </View>
                <Text variant="meta" style={{ textAlign: 'center' }} numberOfLines={2}>
                  {b.title}
                </Text>
              </View>
            ))}
          </View>
        </Part>
      ) : null}
      {d.challenges.length ? (
        <Part title="On these challenges now">
          <Panel>
            {d.challenges.map((x) => (
              <View key={x.id} style={{ gap: 4 }}>
                <Text variant="label">
                  {x.emoji} {x.title} · {x.pct}%
                </Text>
                <Track pct={x.pct} color={x.color} />
              </View>
            ))}
          </Panel>
        </Part>
      ) : null}
      {d.history.length ? (
        <Part title="Streak history">
          {d.history.slice(0, 8).map((h) => (
            <View key={h.id} style={styles.row}>
              <Text style={{ flex: 1 }}>
                {h.emoji} {h.title}
              </Text>
              <Text variant="meta" tone="muted">
                {ago(h.at)}
              </Text>
            </View>
          ))}
        </Part>
      ) : null}
    </>
  );
}

function Track({ pct, color }: { pct: number; color: string }) {
  const c = useTheme().theme.colors;
  return (
    <View style={[styles.bar, { backgroundColor: c.surfaceSunken }]}>
      <View
        style={{
          height: '100%',
          width: `${Math.min(100, pct)}%`,
          borderRadius: 4,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

/** You and them, counted by the same rules. */
function Compare({ id }: { id: string }) {
  const c = useTheme().theme.colors;
  const api = useStreaksApi();
  const [d, setD] = useState<AchievementCompare | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.compare(id).then(setD, (e: Error) => setError(e.message));
  }, [api, id]);
  if (!d) return <Text tone={error ? 'danger' : 'muted'}>{error ?? 'Loading…'}</Text>;
  const row = (label: string, k: keyof AchievementStats) => ({
    label,
    me: Number(d.me.stats[k]),
    them: Number(d.them.stats[k]),
  });
  const rows = [
    row('🔥 Current streak', 'current'),
    row('🏔️ Longest streak', 'longest'),
    row('🎯 Consistency', 'consistency'),
    row('💰 SampCoins', 'points'),
    row('🏅 Rewards', 'badges'),
    ...d.periods
      .filter((p) => p.period === 'week' || p.period === 'month')
      .map((p) => ({
        label: `⚡ SampCoins ${PERIOD[p.period].toLowerCase()}`,
        me: p.me.points,
        them: p.them.points,
      })),
    ...d.categories
      .filter((x) => x.me || x.them)
      .map((x) => ({ label: `${x.emoji} ${x.label}`, me: x.me, them: x.them })),
  ];
  return (
    <Panel testID="compare">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="bodyStrong">You</Text>
        <Text variant="bodyStrong" numberOfLines={1}>
          {d.them.person.name}
        </Text>
      </View>
      {rows.map((r) => {
        const top = Math.max(r.me, r.them, 1);
        return (
          <View key={r.label} style={{ gap: 3 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="label">{r.me.toLocaleString()}</Text>
              <Text variant="meta" tone="muted">
                {r.label}
              </Text>
              <Text variant="label">{r.them.toLocaleString()}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {[
                [r.me, '#f97316', 'flex-end'] as const,
                [r.them, '#bd6236', 'flex-start'] as const,
              ].map(([n, color, side]) => (
                <View
                  key={side}
                  style={[
                    styles.bar,
                    { flex: 1, backgroundColor: c.surfaceSunken, alignItems: side },
                  ]}
                >
                  <View
                    style={{
                      height: '100%',
                      borderRadius: 4,
                      width: `${(n / top) * 100}%`,
                      backgroundColor: color,
                    }}
                  />
                </View>
              ))}
            </View>
          </View>
        );
      })}
      <Text variant="meta" tone="subtle">
        Both sides come from verified activity and the same scoring rules.
      </Text>
    </Panel>
  );
}

function DuelForm({ id, name, onSent }: { id: string; name: string; onSent: () => void }) {
  const api = useStreaksApi();
  const { data } = useStreaks();
  const [streak, setStreak] = useState<StreakId>('overall');
  const [days, setDays] = useState<(typeof DUEL_DAYS)[number]>(7);
  const [busy, setBusy] = useState(false);
  const kinds = data ? [data.overall, ...data.streaks.filter((s) => !s.off)] : [];
  const send = async () => {
    setBusy(true);
    try {
      await api.createDuel({ userId: id, streak, days });
      Alert.alert(`Challenge sent to ${name}`, 'It starts the day after they accept.');
      onSent();
    } catch (e) {
      Alert.alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel testID="duel-form">
      <Text variant="heading">Pick a streak you both keep every day</Text>
      <PillRow<StreakId>
        label="Streak"
        value={streak}
        onChange={setStreak}
        options={kinds.map((s) => [s.kind, `${s.emoji} ${s.title}`])}
      />
      <PillRow
        label="Days"
        value={String(days)}
        onChange={(v) => setDays(Number(v) as typeof days)}
        options={DUEL_DAYS.map((n) => [String(n), `${n} days`])}
      />
      <Button title="Send challenge" icon="flash" busy={busy} onPress={() => void send()} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  head: { borderRadius: 24, padding: space.lg, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  white: { color: '#fff' },
  bar: { height: 7, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,.2)' },
  medal: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
