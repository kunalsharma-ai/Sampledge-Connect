import { Ionicons } from '@expo/vector-icons';
import {
  LIVE_CATEGORIES,
  LIVE_FILTERS,
  liveAudienceLabel,
  liveCategoryLabel,
  liveCount,
  liveDuration,
  type LiveCategory,
  type LiveFilter,
  type LiveMinePage,
  type LivePage,
  type LiveSummary,
  type LiveView,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import {
  AUDIENCE_ICON,
  LiveBadge,
  LiveCover,
  Since,
  SummaryCard,
  Viewers,
} from '../../components/live/LiveBits';
import { Empty, SmallButton, netErrorText } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { confirmThen } from '../../lib/confirm';
import { openInAccount } from '../../lib/accountSwitch';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useLiveData } from '../../state/useLive';
import { useInNetwork } from '../../state/useNetwork';
import { fonts, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** VibeLive on the phone (docs/vibelive.md): who is live, going live, and your broadcasts. */
function VibeLive() {
  const network = useInNetwork();
  const { sessions } = useApp();
  const [tab, setTab] = useState<'live' | 'mine'>('live');
  // Opened from a work screen or link: it belongs to the Connect side.
  if (!network)
    return (
      <Screen edges={['bottom']}>
        <Empty
          icon="radio-outline"
          title="VibeLive is on the Connect side"
          body="Open it with your Connect account."
        />
        <View style={{ padding: space.lg }}>
          <Button
            title="Open VibeLive"
            onPress={() => void openInAccount(sessions, 'network', '/live' as Href)}
          />
        </View>
      </Screen>
    );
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
          <Text variant="title" style={{ color: '#fff' }}>
            Go Live. Connect Live.
          </Text>
          <Text style={{ color: '#fff' }}>
            Watch people you know, or start your own in a minute.
          </Text>
          <Pressable
            onPress={() => router.push('/live/new' as Href)}
            accessibilityRole="button"
            style={styles.go}
          >
            <Ionicons name="radio" size={18} color="#7A1FA2" />
            <Text variant="bodyStrong" style={{ color: '#7A1FA2' }}>
              Go live
            </Text>
          </Pressable>
        </LinearGradient>
        <Chips
          label="VibeLive"
          options={[
            { key: 'live', label: 'Live now' },
            { key: 'mine', label: 'My broadcasts' },
          ]}
          selected={[tab]}
          onToggle={setTab}
        />
        {tab === 'live' ? <LiveNow /> : <Mine />}
      </ScrollView>
    </Screen>
  );
}

function LiveNow() {
  const { theme } = useTheme();
  const c = theme.colors;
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
  const { data, error, reload } = useLiveData<LivePage>(`?${query}`, 20_000);
  const filtered = filter !== 'all' || !!category || !!q;
  return (
    <View style={{ gap: space.md }}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Search by title or person"
        placeholderTextColor={c.textSubtle}
        accessibilityLabel="Search live broadcasts"
        style={[
          styles.search,
          { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
        ]}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Chips
          label="Show"
          options={LIVE_FILTERS.map((f) => ({ key: f.id, label: f.label }))}
          selected={[filter]}
          onToggle={setFilter}
        />
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Chips
          multi
          label="Category"
          options={LIVE_CATEGORIES.map((x) => ({ key: x.id, label: x.label }))}
          selected={category ? [category] : []}
          onToggle={(k) => setCategory(k === category ? null : k)}
        />
      </ScrollView>
      {data?.items.map((l) => (
        <LiveCard key={l.liveId} live={l} />
      ))}
      {!data && error ? (
        <>
          <Empty icon="cloud-offline-outline" title="Couldn’t load broadcasts" body={error} />
          <Button title="Try again" kind="quiet" onPress={() => void reload()} />
        </>
      ) : !data ? (
        <ActivityIndicator />
      ) : !data.items.length ? (
        <Empty
          icon="radio-outline"
          title={filtered && data.total ? 'Nothing matches' : 'Nobody is live right now'}
          body={
            filtered && data.total
              ? 'Try another filter or search.'
              : 'You get a notification when someone you follow goes live.'
          }
        />
      ) : null}
    </View>
  );
}

function LiveCard({ live }: { live: LiveView }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/live/[id]', params: { id: live.liveId } } as Href)}
      accessibilityRole="button"
      accessibilityLabel={`${live.title}, ${live.host.displayName}, ${live.viewers} watching`}
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <View style={styles.picture}>
        <LiveCover live={live} />
        <View style={styles.badges}>
          <LiveBadge />
          <Viewers n={live.viewers} />
          <View style={{ flex: 1 }} />
          <Since at={live.startedAt} />
        </View>
      </View>
      <View style={styles.info}>
        <Avatar name={live.host.displayName} uri={live.host.avatarUrl} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {live.title}
          </Text>
          <Text variant="label" tone="muted">
            {live.isHost ? 'You' : live.host.displayName}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name={AUDIENCE_ICON[live.audience]} size={13} color={c.textMuted} />
            <Text variant="meta" tone="muted">
              {liveAudienceLabel(live.audience)}, {liveCategoryLabel(live.category)}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

function Mine() {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const { data, error, reload } = useLiveData<LiveMinePage>('/mine');
  const [more, setMore] = useState<LiveMinePage | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  if (!data)
    return error ? (
      <Empty icon="cloud-offline-outline" title="Couldn’t load your broadcasts" body={error} />
    ) : (
      <ActivityIndicator />
    );
  const next = more ? more.next : data.next;
  const items = [...data.items, ...(more?.items ?? [])];
  const remove = (s: LiveSummary) =>
    confirmThen(
      'Delete this broadcast?',
      'Its numbers and comments are erased. This can’t be undone.',
      'Delete',
      () =>
        void engine.live('DELETE', `/${s.liveId}`).then(
          () => {
            setMore(null);
            void reload();
          },
          (e) => setFailed(netErrorText(e)),
        ),
    );
  if (!items.length)
    return (
      <Empty
        icon="radio-outline"
        title="No broadcasts yet"
        body="After you go live, the numbers of each broadcast are here. Only you see them."
      />
    );
  return (
    <View style={{ gap: space.md }}>
      {failed ? <Text tone="danger">{failed}</Text> : null}
      {items.map((s) => (
        <View
          key={s.liveId}
          style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <Pressable
            onPress={() => setOpen(open === s.liveId ? null : s.liveId)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open === s.liveId }}
            style={{ padding: space.md, gap: 3 }}
          >
            <Text variant="bodyStrong">{s.title}</Text>
            <Text variant="meta" tone="muted">
              {new Date(s.startedAt).toLocaleString([], {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
              , {liveAudienceLabel(s.audience)}
            </Text>
            <Text variant="meta" tone="muted">
              {liveDuration(s.durationSeconds)}, {liveCount(s.uniqueViewers)} watched,{' '}
              {liveCount(s.comments)} comments, {liveCount(s.reactionTotal)} reactions
            </Text>
          </Pressable>
          {open === s.liveId ? (
            <View style={{ padding: space.md, paddingTop: 0, gap: space.md }}>
              <SummaryCard s={s} />
              <SmallButton title="Delete" onPress={() => remove(s)} />
            </View>
          ) : null}
        </View>
      ))}
      {next ? (
        <Button
          title="Show more"
          kind="quiet"
          onPress={() =>
            void engine.live<LiveMinePage>('GET', `/mine?before=${encodeURIComponent(next)}`).then(
              (p) => setMore({ items: [...(more?.items ?? []), ...p.items], next: p.next }),
              (e) => setFailed(netErrorText(e)),
            )
          }
        />
      ) : null}
    </View>
  );
}

export default withSection('live', VibeLive);

const styles = StyleSheet.create({
  hero: { borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  go: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: '#fff',
  },
  search: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  picture: { aspectRatio: 16 / 9 },
  badges: { flexDirection: 'row', gap: 6, padding: 10 },
  info: { flexDirection: 'row', gap: space.md, padding: space.md },
});
