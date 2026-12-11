import {
  BIRTHDAY_THEMES,
  type AchievementList,
  type CelebrationActivity,
  type UpcomingBirthdays,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Button } from '../../components/Button';
import { AchievementItem, BirthdayRow, BirthdayTakeover } from '../../components/Celebrations';
import { Chips } from '../../components/Chips';
import { HeaderTitleWithHelp } from '../../components/FeatureHelp';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import {
  useCelebrationActions,
  useCelebrationState,
  useCelebrations,
} from '../../state/useCelebrations';
import { radius, space } from '../../theme/themes';
import { withSection } from '../../ui/section';

type Tab = 'overview' | 'birthdays' | 'achievements' | 'settings';

function Stat({
  value,
  label,
  emoji,
  colors,
}: {
  value: string | number;
  label: string;
  emoji: string;
  colors: [string, string];
}) {
  return (
    <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.stat}>
      <Text style={styles.statEmoji}>{emoji}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </LinearGradient>
  );
}

/** Celebrations: your birthday and wishes, everyone's upcoming birthdays, achievements, settings. */
function Celebrations() {
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'overview');
  const { policy, prefs } = useCelebrationState();
  const actions = useCelebrationActions();
  const { data: activity } = useCelebrations<CelebrationActivity>('/v1/celebrations/me/activity', [
    'wishes',
    'achievements',
    'birthdays',
  ]);
  const { data: up } = useCelebrations<UpcomingBirthdays>('/v1/celebrations/birthdays', [
    'birthdays',
    'wishes',
    'prefs',
  ]);
  const { data: mine } = useCelebrations<AchievementList>('/v1/celebrations/achievements', [
    'achievements',
  ]);
  const group = (title: string, list: UpcomingBirthdays['today']) =>
    list.length ? (
      <Glass style={{ padding: space.md }}>
        <Text variant="overline" tone="subtle">
          {title}
        </Text>
        {list.map((p) => (
          <BirthdayRow key={p.userId} p={p} />
        ))}
      </Glass>
    ) : null;
  const toggle = (label: string, value: boolean, on: (v: boolean) => void, hint?: string) => (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{label}</Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onValueChange={on} accessibilityLabel={label} />
    </View>
  );
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Celebrations',
          headerTitle: () => <HeaderTitleWithHelp title="Celebrations" id="celebrations" />,
        }}
      />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}>
        <Chips
          label="Section"
          options={[
            { key: 'overview', label: 'Overview' },
            { key: 'birthdays', label: 'Birthdays' },
            { key: 'achievements', label: 'Achievements' },
            { key: 'settings', label: 'Settings' },
          ]}
          selected={[tab]}
          onToggle={setTab}
        />
        {tab === 'overview' ? (
          <>
            <BirthdayTakeover />
            <View style={styles.stats}>
              <Stat
                emoji="🎂"
                value={
                  activity?.daysUntilBirthday == null
                    ? '–'
                    : activity.daysUntilBirthday === 0
                      ? 'Today!'
                      : activity.daysUntilBirthday
                }
                label={activity?.birthday ? 'days to your birthday' : 'Add your birthday'}
                colors={['#ff4d8d', '#7c3aed']}
              />
              <Stat
                emoji="💌"
                value={activity?.wishesReceivedThisYear ?? 0}
                label="wishes this year"
                colors={['#7c3aed', '#2563eb']}
              />
              <Stat
                emoji="🎁"
                value={activity?.wishesSent ?? 0}
                label="wishes you sent"
                colors={['#f97316', '#ffb020']}
              />
              <Stat
                emoji="🏆"
                value={activity?.achievementCount ?? 0}
                label="achievements"
                colors={['#0d9488', '#22c55e']}
              />
            </View>
            {!activity?.birthday ? (
              <Button
                title="Add your birthday to your profile"
                kind="quiet"
                icon="calendar-outline"
                onPress={() => router.push('/profile/edit')}
              />
            ) : null}
            {group('Today', up?.today ?? [])}
            {group('Tomorrow', up?.tomorrow ?? [])}
            {group('Coming up', (up?.soon ?? []).slice(0, 6))}
            {activity?.recentWishes.length ? (
              <Glass style={{ padding: space.md, gap: space.sm }}>
                <Text variant="overline" tone="subtle">
                  Recent wishes to you
                </Text>
                {activity.recentWishes.slice(0, 5).map((w) => (
                  <Text key={w.wishId} variant="body" numberOfLines={2}>
                    <Text variant="bodyStrong">{w.authorName}: </Text>
                    {w.text || (w.card ? '🎴 a card' : '🎥 a video message')}
                  </Text>
                ))}
              </Glass>
            ) : null}
            {activity?.recentAchievements.length ? (
              <View style={{ gap: space.sm }}>
                <Text variant="heading">🏅 Latest achievements</Text>
                {activity.recentAchievements.slice(0, 3).map((a) => (
                  <AchievementItem key={a.id} a={a} policy={policy} />
                ))}
              </View>
            ) : null}
          </>
        ) : tab === 'birthdays' ? (
          <>
            {group('Today', up?.today ?? [])}
            {group('Tomorrow', up?.tomorrow ?? [])}
            {group('Next 30 days', up?.soon ?? [])}
            {group('Later this year', up?.later ?? [])}
            {up && ![...up.today, ...up.tomorrow, ...up.soon, ...up.later].length ? (
              <Text variant="body" tone="muted">
                No birthdays to show yet. People appear here when they add a birthday and share it
                with you.
              </Text>
            ) : null}
          </>
        ) : tab === 'achievements' ? (
          <>
            {mine?.profileCompletion != null && mine.profileCompletion < 100 ? (
              <Glass style={{ padding: space.md, gap: 6 }}>
                <Text variant="label">Profile completion · {mine.profileCompletion}%</Text>
                <View style={styles.bar}>
                  <LinearGradient
                    colors={['#ec4899', '#d946ef', '#f59e0b']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{ width: `${mine.profileCompletion}%`, height: '100%' }}
                  />
                </View>
              </Glass>
            ) : null}
            {policy.achievementsEnabled ? (
              <Button
                title="Add an achievement"
                icon="add"
                onPress={() => router.push('/celebrations/achievement')}
              />
            ) : (
              <Text variant="body" tone="muted">
                Achievements are turned off in this organization.
              </Text>
            )}
            {(mine?.items ?? []).map((a) => (
              <AchievementItem
                key={a.id}
                a={a}
                policy={policy}
                onPress={() =>
                  router.push({ pathname: '/celebrations/achievement', params: { id: a.id } })
                }
              />
            ))}
          </>
        ) : (
          <>
            <Glass style={{ padding: space.md, gap: space.md }}>
              {toggle(
                'Celebrate my birthday',
                prefs.celebrateMine,
                (v) => void actions.prefs({ celebrateMine: v }),
                'Tell my connections, show the badge and my wishes wall.',
              )}
              {toggle(
                'Birthday reminders',
                prefs.reminders,
                (v) => void actions.prefs({ reminders: v }),
                'On the day, in your time zone.',
              )}
              {toggle(
                'Also the day before',
                prefs.dayBefore,
                (v) => void actions.prefs({ dayBefore: v }),
              )}
              {toggle('Push notifications', prefs.push, (v) => void actions.prefs({ push: v }))}
            </Glass>
            <Text variant="label">Who can see the wishes on my wall</Text>
            <Chips
              label="Who can see my wall"
              options={[
                { key: 'everyone', label: 'Everyone' },
                { key: 'connections', label: 'Connections' },
                { key: 'only_me', label: 'Only me' },
              ]}
              selected={[prefs.wallVisibility]}
              onToggle={(v) => void actions.prefs({ wallVisibility: v })}
            />
            <Text variant="label">Who can post on my wall</Text>
            <Chips
              label="Who can post"
              options={[
                { key: 'everyone', label: 'Everyone' },
                { key: 'connections', label: 'Connections' },
                { key: 'nobody', label: 'Nobody' },
              ]}
              selected={[prefs.wallPosting]}
              onToggle={(v) => void actions.prefs({ wallPosting: v })}
            />
            <Text variant="label">My birthday theme</Text>
            <Chips
              label="Birthday theme"
              options={[
                { key: 'auto', label: 'Surprise me' },
                ...BIRTHDAY_THEMES.filter(
                  (t) => !policy.themes.length || policy.themes.includes(t.id),
                ).map((t) => ({ key: t.id as string, label: t.name })),
              ]}
              selected={[prefs.theme ?? 'auto']}
              onToggle={(v) => void actions.prefs({ theme: v === 'auto' ? null : (v as never) })}
            />
            <Text variant="meta" tone="muted">
              Who can see your birthday at all is set in Edit profile → privacy. Only the day and
              month are ever shown.
            </Text>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: {
    width: '48%',
    flexGrow: 1,
    borderRadius: radius.lg,
    padding: space.md,
    overflow: 'hidden',
  },
  statEmoji: { position: 'absolute', right: 6, top: 2, fontSize: 40, opacity: 0.3 },
  statValue: { color: '#fff', fontSize: 28, fontWeight: '800' },
  statLabel: { color: '#fff', fontSize: 12, fontWeight: '600', opacity: 0.92 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  bar: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: 'rgba(127,127,127,0.25)',
  },
});

export default withSection('celebrations', Celebrations);
