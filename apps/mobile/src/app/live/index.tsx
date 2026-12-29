import { Ionicons } from '@expo/vector-icons';
import {
  LIVE_FILTERS,
  liveCategoryLabel,
  type LiveCategory,
  type LiveEventPage,
  type LiveFilter,
  type LivePage,
  type LiveSetup,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import {
  EventCard,
  ListState,
  LiveCard,
  LiveSection,
  liveTo,
} from '../../components/live/LiveCards';
import { Explore } from '../../components/live/LiveExplore';
import { CategoryFilter, ChipRow, SearchField } from '../../components/live/LiveFields';
import { MyNumbers, MySessions, Watched } from '../../components/live/LiveMine';
import { MyReplays } from '../../components/live/LiveReplays';
import { RoomsList } from '../../components/live/LiveRooms';
import { AlertsSheet, DoorCard } from '../../components/live/LiveSocial';
import { Avatar } from '../../components/Avatar';
import { Empty } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { openInAccount } from '../../lib/accountSwitch';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useLiveData } from '../../state/useLive';
import { LiveOffline } from '../../components/live/LiveBits';
import { useOnline } from '../../state/useWorld';
import { useInNetwork } from '../../state/useNetwork';
import { radius, space } from '../../theme/themes';
import { withSection } from '../../ui/section';

const TABS = [
  { key: 'live', label: 'Live' },
  { key: 'explore', label: 'Explore' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'rooms', label: 'Rooms' },
  { key: 'mine', label: 'My Live' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/** VibeLive on the phone (docs/vibelive.md). Going live is the large button on every tab. */
function VibeLive() {
  const network = useInNetwork();
  const { sessions } = useApp();
  // Opened from a work screen or link: it belongs to the Connect side.
  if (network) return <Tabs />;
  return (
    <Screen edges={['bottom']}>
      <Empty
        icon="radio-outline"
        title="Vibe Live is on the Connect side"
        body="Open it with your Connect account."
      />
      <View style={{ padding: space.lg }}>
        <Button
          title="Open Vibe Live"
          onPress={() => void openInAccount(sessions, 'network', '/live' as Href)}
        />
      </View>
    </Screen>
  );
}

function Tabs() {
  const from = useLocalSearchParams<{ tab?: Tab; mine?: MinePart }>();
  const [tab, setTab] = useState<Tab>(from.tab ?? 'live');
  const [alerts, setAlerts] = useState(false);
  const setup = useLiveData<LiveSetup>('/setup').data;
  return (
    <Screen edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
        keyboardShouldPersistTaps="handled"
      >
        <LinearGradient
          colors={['#4A148C', '#C2185B', '#C8472B']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={{ flex: 1 }}>
            <Text variant="heading" style={{ color: '#fff' }}>
              Go Live. Connect Live.
            </Text>
            <Text variant="label" style={{ color: '#fff' }}>
              Experience Together.
            </Text>
          </View>
          <Pressable
            onPress={() => setAlerts(true)}
            accessibilityRole="button"
            accessibilityLabel="Tell me when somebody goes live"
            style={styles.bell}
            testID="live-alerts"
          >
            <Ionicons name="notifications-outline" size={20} color="#fff" />
          </Pressable>
          <Pressable onPress={() => liveTo.go()} accessibilityRole="button" style={styles.go}>
            <Ionicons name="radio" size={18} color="#7A1FA2" />
            <Text variant="bodyStrong" style={{ color: '#7A1FA2' }}>
              Go live
            </Text>
          </Pressable>
        </LinearGradient>
        {alerts ? <AlertsSheet onClose={() => setAlerts(false)} /> : null}
        <LiveOffline />
        <ChipRow label="Vibe Live" options={[...TABS]} selected={[tab]} onToggle={setTab} />
        {tab === 'live' ? (
          <LiveNow />
        ) : tab === 'explore' ? (
          <Explore />
        ) : tab === 'upcoming' ? (
          <Upcoming mayPlan={!!setup?.scheduling} />
        ) : tab === 'rooms' ? (
          <RoomsList setup={setup} />
        ) : (
          <Mine start={from.mine} recording={!!setup?.recording} />
        )}
      </ScrollView>
    </Screen>
  );
}

function LiveNow() {
  const [filter, setFilter] = useState<LiveFilter>('all');
  const [category, setCategory] = useState<LiveCategory | null>(null);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const query = [`filter=${filter}`, `q=${encodeURIComponent(q)}`]
    .concat(category ? `category=${category}` : [])
    .join('&');
  const got = useLiveData<LivePage>(`?${query}`, 20_000);
  const online = useOnline();
  // Who was on air before the connection went is not who is on air.
  const data = online ? got.data : null;
  const filtered = (filter !== 'all' || !!category || !!q) && !!data?.total;
  const doors = data?.doors ?? [];
  return (
    <View style={{ gap: space.md }}>
      {(data?.items.length ?? 0) > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.md }}
        >
          {data!.items.map((l) => (
            <Pressable
              key={l.liveId}
              onPress={() => liveTo.watch(l.liveId)}
              accessibilityRole="button"
              accessibilityLabel={`${l.host.displayName} is live: ${l.title}`}
              style={styles.face}
            >
              <View style={styles.ring}>
                <Avatar name={l.host.displayName} uri={l.host.avatarUrl} size={56} />
              </View>
              <Text variant="meta" numberOfLines={1}>
                {l.isHost ? 'You' : l.host.displayName.split(' ')[0]}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <SearchField value={text} onChange={setText} label="Search by title or person" />
      <ChipRow
        label="Show"
        options={LIVE_FILTERS.map((f) => ({ key: f.id, label: f.label }))}
        selected={[filter]}
        onToggle={setFilter}
      />
      <CategoryFilter value={category} onChange={setCategory} />
      {data?.items.map((l) => (
        <LiveCard key={l.liveId} live={l} />
      ))}
      {online ? null : (
        <Empty
          icon="cloud-offline-outline"
          title="You’re offline"
          body="Live video needs a connection. Broadcasts appear here by themselves when you are back."
        />
      )}
      <ListState
        of={online ? got : { ...got, data: true }}
        what="broadcasts"
        empty={
          online &&
          !data?.items.length &&
          !doors.length && {
            title: filtered ? 'Nothing matches' : 'Nobody is live right now',
            body: filtered
              ? 'Try another filter or search.'
              : 'You get a notification when someone you know goes live.',
          }
        }
      />
      {doors.length ? (
        <LiveSection
          title="Ask to watch"
          hint="These are for other people, but the host lets you ask"
        >
          {doors.map((d) => (
            <DoorCard key={d.liveId} door={d} />
          ))}
        </LiveSection>
      ) : null}
    </View>
  );
}

function Upcoming({ mayPlan }: { mayPlan: boolean }) {
  const [tab, setTab] = useState<'all' | 'going' | 'mine'>('all');
  const [q, setQ] = useState('');
  const got = useLiveData<LiveEventPage>(`/events${tab === 'all' ? '' : `?tab=${tab}`}`, 60_000);
  const items = (got.data?.items ?? []).filter((e) =>
    `${e.title} ${e.host.displayName} ${e.room?.name ?? ''} ${liveCategoryLabel(e.category)}`
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  return (
    <View style={{ gap: space.md }}>
      {mayPlan ? (
        <Button
          icon="calendar-outline"
          title="Plan a broadcast"
          kind="quiet"
          onPress={() => liveTo.plan()}
        />
      ) : null}
      <Chips
        label="Show"
        options={[
          { key: 'all', label: 'Everything' },
          { key: 'going', label: 'Registered' },
          { key: 'mine', label: 'Planned by me' },
        ]}
        selected={[tab]}
        onToggle={setTab}
      />
      <SearchField value={q} onChange={setQ} label="Search planned broadcasts" />
      {items.map((e) => (
        <EventCard key={e.eventId} event={e} />
      ))}
      <ListState
        of={got}
        what="planned broadcasts"
        icon="calendar-outline"
        empty={
          !items.length && {
            title: q
              ? 'Nothing matches'
              : tab === 'mine'
                ? 'You haven’t planned a broadcast'
                : tab === 'going'
                  ? 'You haven’t registered for one'
                  : 'Nothing is planned yet',
            body: 'People see the date in their own time zone and can ask for a reminder.',
          }
        }
      />
    </View>
  );
}

type MinePart = 'sessions' | 'numbers' | 'recordings' | 'watched';
function Mine({ start, recording }: { start?: MinePart; recording: boolean }) {
  const { selfId } = useWorkspace();
  const [part, setPart] = useState<MinePart>(start ?? 'sessions');
  return (
    <View style={{ gap: space.md }}>
      <Chips
        label="My Live"
        options={[
          { key: 'sessions', label: 'Broadcasts' },
          { key: 'numbers', label: 'Numbers' },
          { key: 'recordings', label: 'Recordings' },
          { key: 'watched', label: 'Watched' },
        ]}
        selected={[part]}
        onToggle={setPart}
      />
      {part === 'sessions' ? (
        <MySessions />
      ) : part === 'numbers' ? (
        <MyNumbers />
      ) : part === 'watched' ? (
        <Watched />
      ) : (
        <MyReplays on={recording} />
      )}
      <Button kind="quiet" title="My creator page" onPress={() => liveTo.creator(selfId)} />
    </View>
  );
}

export default withSection('live', VibeLive);

const styles = StyleSheet.create({
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  bell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  face: { width: 68, alignItems: 'center', gap: 4 },
  ring: { borderWidth: 3, borderColor: '#E0245E', borderRadius: 34, padding: 3 },
  go: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: '#fff',
  },
});
