import { Ionicons } from '@expo/vector-icons';
import {
  HUB_CHANNEL_CATEGORIES,
  HUB_CHANNEL_TYPE_INFO,
  HUB_WHO_LABEL,
  type HubChannelPage,
  type HubHome,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/Button';
import {
  ChannelIcon,
  Cover,
  FollowButton,
  HubCard,
  PersonFace,
  PillButton,
  TypeBadge,
  count,
  openTag,
  tryTo,
  useSheet,
} from '../../components/community/HubBits';
import { HubFeed } from '../../components/community/HubFeed';
import { HubLibrary } from '../../components/community/HubLibrary';
import { PeoplePicker } from '../../components/PeoplePicker';
import { PersonLink } from '../../components/PersonLink';
import { LimitNotice } from '../../components/community/HubManage';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { confirmThen } from '../../lib/confirm';
import { useDirectory } from '../../state/hooks';
import { useHubActions, useHubPeople, useHubRead } from '../../state/useCommunityHub';
import { weights, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

type Tab = 'posts' | 'library' | 'about' | 'members' | 'followers';

/** One channel: cover, follow, chat, and its posts, details and people. */
function ChannelScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const { data: ch, missing, set } = useHubRead<HubChannelPage>(`/channels/${id}`);
  const { data: home } = useHubRead<HubHome>('');
  const { show, sheet } = useSheet();
  const [tab, setTab] = useState<Tab>('posts');
  const [suggest, setSuggest] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => void act.opened(id), [act, id]);
  if (!ch)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Channel' }} />
        {missing ? (
          <EmptyState
            icon="lock-closed"
            title="This channel isn’t available"
            body="It was removed, it is private and you aren’t in it, or you’re offline."
          />
        ) : (
          <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
        )}
      </Screen>
    );
  const member = async (join: boolean) => {
    setBusy(true);
    await tryTo(
      act.member(id, join).then((r) => (r.channel ? set(() => r.channel!) : router.back())),
      join ? 'Couldn’t join' : 'Couldn’t leave',
    );
    setBusy(false);
  };
  const more = () =>
    show(ch.name, [
      ch.visibility === 'open' &&
        !ch.archived && {
          label: 'Suggest to colleagues',
          icon: 'person-add-outline',
          run: () => setTimeout(() => setSuggest(true), 350),
        },
      ch.can.manage && {
        label: 'Channel settings',
        icon: 'settings-outline',
        run: () => router.push({ pathname: '/channels/edit/[id]', params: { id } }),
      },
      !!ch.me.role && {
        label: 'Chat, icon and people',
        icon: 'information-circle-outline',
        run: () => router.push({ pathname: '/conversation-info/[id]', params: { id } }),
      },
      ch.can.leave && {
        label: 'Leave the channel',
        icon: 'exit-outline',
        run: () =>
          confirmThen(
            `Leave ${ch.name}?`,
            ch.visibility === 'open'
              ? 'Its chat leaves your list. You can join again any time.'
              : 'You no longer see it. Someone in it has to add you again.',
            'Leave',
            () => void member(false),
          ),
      },
    ]);
  const tabs: [Tab, string][] = [
    ['posts', 'Posts'],
    ...(home?.menu.some((m) => m.id === 'library')
      ? [['library', 'Library'] as [Tab, string]]
      : []),
    ['about', 'About'],
    ['members', `Members ${ch.members}`],
    ['followers', `Followers ${ch.followers}`],
  ];
  const header = (
    <View style={{ gap: space.md }}>
      <View style={{ backgroundColor: c.surface }}>
        <Cover channel={ch} height={130} />
        <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
          <View style={{ marginTop: -38 }}>
            <ChannelIcon channel={ch} size={72} ring={c.surface} />
          </View>
          <Text variant="title" accessibilityRole="header">
            {ch.name}
          </Text>
          <View style={styles.row}>
            <TypeBadge type={ch.type} />
            <Text variant="meta" tone="muted">
              {count(ch.followers, 'follower')} · {count(ch.members, 'member')}
              {ch.archived ? ' · archived' : ''}
            </Text>
          </View>
          {ch.about ? <Text>{ch.about}</Text> : null}
          <View style={styles.row}>
            {ch.can.join ? (
              <PillButton
                solid
                icon="person-add"
                title="Join"
                disabled={busy}
                onPress={() => void member(true)}
              />
            ) : null}
            {ch.me.role ? (
              <PillButton
                solid
                icon="chatbubble"
                title="Open chat"
                onPress={() => router.push({ pathname: '/conversation/[id]', params: { id } })}
              />
            ) : null}
            <FollowButton channel={ch} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {tabs.map(([t, label]) => (
              <Pressable
                key={t}
                onPress={() => setTab(t)}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === t }}
                aria-selected={tab === t}
                style={[styles.tab, { borderBottomColor: tab === t ? c.accent : 'transparent' }]}
              >
                <Text variant="label" tone={tab === t ? 'default' : 'muted'}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
      {tab === 'posts' && ch.me.limited ? (
        <View style={{ paddingHorizontal: space.lg }}>
          <LimitNotice limited={ch.me.limited} where="in this channel" />
        </View>
      ) : null}
      {tab === 'posts' && ch.can.post ? (
        <View style={{ paddingHorizontal: space.lg }}>
          <Button
            title="Write a post"
            icon="create-outline"
            kind="quiet"
            onPress={() => router.push({ pathname: '/channels/write', params: { channel: id } })}
          />
        </View>
      ) : null}
    </View>
  );
  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{
          title: ch.name,
          headerRight: () => (
            <Pressable
              onPress={more}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="More about this channel"
              style={{ paddingHorizontal: space.sm }}
            >
              <Ionicons name="ellipsis-vertical" size={20} color={c.accent} />
            </Pressable>
          ),
        }}
      />
      {tab === 'posts' ? (
        <HubFeed
          query={{ view: 'latest', channelId: id }}
          inChannel
          header={header}
          empty={{
            icon: 'newspaper',
            title: 'No posts yet',
            body: ch.can.post
              ? 'Be the first to share something here.'
              : 'Follow it, and you hear about the first one.',
          }}
        />
      ) : tab === 'library' ? (
        <HubLibrary home={home} channelId={id} header={header} />
      ) : tab === 'about' ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
          {header}
          <About channel={ch} guidelines={home?.settings.guidelines ?? ''} />
        </ScrollView>
      ) : (
        <People key={tab} channel={ch} list={tab} header={header} />
      )}
      {sheet}
      <Suggest
        channel={ch}
        me={home?.me.userId ?? null}
        open={suggest}
        onClose={() => setSuggest(false)}
      />
    </Screen>
  );
}
export default withSection('channels', ChannelScreen);

function About({ channel: ch, guidelines }: { channel: HubChannelPage; guidelines: string }) {
  const rows: [string, ReactNode][] = [
    ['Kind', HUB_CHANNEL_TYPE_INFO[ch.type].label],
    ['Who can see it', ch.visibility === 'open' ? 'Everyone at work' : 'Only invited people'],
    ['Category', HUB_CHANNEL_CATEGORIES.find((x) => x.id === ch.category)?.label],
    ...(ch.departmentName ? ([['Department', ch.departmentName]] as [string, string][]) : []),
    ['Who can post', HUB_WHO_LABEL[ch.rules.post]],
    ['Who can comment', HUB_WHO_LABEL[ch.rules.comment]],
    ['Created', new Date(ch.createdAt).toLocaleDateString(undefined, { dateStyle: 'long' })],
  ];
  const people = [
    ...(ch.owner ? [{ p: ch.owner, as: 'Owner' }] : []),
    ...ch.admins.filter((a) => a.userId !== ch.owner?.userId).map((p) => ({ p, as: 'Admin' })),
  ];
  return (
    <View style={{ padding: space.lg, gap: space.md }}>
      <HubCard style={{ gap: space.md }}>
        {rows.map(([k, v]) => (
          <View key={k}>
            <Text variant="meta" tone="subtle">
              {k}
            </Text>
            <Text>{v}</Text>
          </View>
        ))}
        {ch.tags.length ? (
          <View style={styles.row}>
            {ch.tags.map((t) => (
              <PillButton key={t} title={`#${t}`} onPress={() => openTag(t)} />
            ))}
          </View>
        ) : null}
      </HubCard>
      {people.length ? (
        <HubCard style={{ gap: space.md }}>
          <Text variant="heading">Who runs it</Text>
          {people.map(({ p, as }) => (
            <View key={p.userId} style={styles.person}>
              <PersonFace person={p} size={36} />
              <View style={{ flex: 1 }}>
                <PersonLink userId={p.userId} name={p.name} variant="label" />
                <Text variant="meta" tone="muted">
                  {as}
                  {p.title ? ` · ${p.title}` : ''}
                </Text>
              </View>
            </View>
          ))}
        </HubCard>
      ) : null}
      {guidelines ? (
        <HubCard style={{ gap: space.sm }}>
          <Text variant="heading">Community guidelines</Text>
          <Text tone="muted">{guidelines}</Text>
        </HubCard>
      ) : null}
    </View>
  );
}

function People({
  channel: ch,
  list,
  header,
}: {
  channel: HubChannelPage;
  list: 'members' | 'followers';
  header: ReactNode;
}) {
  const c = useTheme().theme.colors;
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 250);
    return () => clearTimeout(t);
  }, [typed]);
  const people = useHubPeople(ch.channelId, list, q);
  return (
    <FlatList
      data={people.items ?? []}
      keyExtractor={(p) => p.userId}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 110 }}
      onEndReached={() => void people.loadMore()}
      ListHeaderComponent={
        <View style={{ gap: space.md, paddingBottom: space.sm }}>
          {header}
          <TextInput
            value={typed}
            onChangeText={setTyped}
            placeholder="Search people"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Search people"
            style={[
              typeScale.body,
              styles.search,
              { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
            ]}
          />
          {list === 'members' && ch.can.manage && ch.me.role && !ch.archived ? (
            <View style={{ paddingHorizontal: space.lg }}>
              <Button
                title="Add people"
                icon="person-add-outline"
                kind="quiet"
                onPress={() =>
                  router.push({ pathname: '/add-members/[id]', params: { id: ch.channelId } })
                }
              />
            </View>
          ) : null}
        </View>
      }
      renderItem={({ item: p }) => (
        <View style={[styles.person, { paddingHorizontal: space.lg, minHeight: 56 }]}>
          <PersonFace person={p} />
          <View style={{ flex: 1 }}>
            <PersonLink userId={p.userId} name={p.name} variant="bodyStrong" />
            {p.title ? (
              <Text variant="meta" tone="muted">
                {p.title}
              </Text>
            ) : null}
          </View>
          {p.role && p.role !== 'member' ? (
            <Text variant="label" tone="accent" style={{ fontWeight: weights.semibold }}>
              {p.role === 'owner' ? 'Owner' : 'Admin'}
            </Text>
          ) : null}
        </View>
      )}
      ListEmptyComponent={
        people.items ? (
          <Text tone="muted" style={{ textAlign: 'center', padding: space.xl }}>
            Nobody found.
          </Text>
        ) : (
          <ActivityIndicator color={c.accent} />
        )
      }
    />
  );
}

function Suggest({
  channel,
  me,
  open,
  onClose,
}: {
  channel: HubChannelPage;
  me: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const people = useDirectory();
  const [to, setTo] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        style={{ flex: 1, backgroundColor: c.background, padding: space.lg, gap: space.md }}
      >
        <Text variant="title">Suggest {channel.name}</Text>
        <Text tone="muted">They get a notification that opens the channel.</Text>
        <View style={{ flex: 1 }}>
          <PeoplePicker
            people={people.filter((p) => p.userId !== me)}
            selected={to}
            onChange={(ids) => setTo(ids.slice(0, 50))}
          />
        </View>
        <Button
          title={to.length ? `Send to ${to.length}` : 'Send'}
          disabled={!to.length}
          busy={busy}
          onPress={async () => {
            setBusy(true);
            const ok = await tryTo(act.recommend(channel.channelId, to), 'Couldn’t send it');
            setBusy(false);
            if (!ok) return;
            setTo([]);
            onClose();
          }}
        />
        <Button title="Cancel" kind="quiet" onPress={onClose} />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tab: { borderBottomWidth: 2.5, paddingVertical: 10, marginRight: space.lg },
  search: {
    marginHorizontal: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
});
