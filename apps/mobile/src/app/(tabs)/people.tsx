import { Ionicons } from '@expo/vector-icons';
import {
  NETWORK_TOPICS,
  uuidv7,
  type Circle,
  type ConnectPeoplePage,
  type Connection,
  type ConnectionRequest,
  type NetworkProfile,
  type PersonWithRelationship,
  type RequestHistory,
  type SuggestedPerson,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { FeatureHelp } from '../../components/FeatureHelp';
import { Discover } from '../../components/DiscoverBits';
import { Glass } from '../../components/Glass';
import {
  Empty,
  NotLoaded,
  QueuedTag,
  SmallButton,
  netErrorText,
  useMessagePerson,
} from '../../components/NetworkBits';
import { PeopleSearchBar } from '../../components/PeopleSearch';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import {
  AllowanceMeter,
  useNetworkConfig,
  useNetworkSection,
  withdraw,
} from '../../components/network/Connect';
import { PersonItem, PersonTile, headlineOf } from '../../components/network/PersonCard';
import { PersonAvatar } from '../../components/Avatar';
import {
  CIRCLE_LABEL,
  pendingFor,
  withPendingConnections,
  withPendingRelationship,
  withPendingRequests,
} from '../../lib/network';
import { useApp, useWorkspace } from '../../state/AppProvider';
import { useNet, useNetPending } from '../../state/useNetwork';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { AppHeader, BackToConnect, HeaderButton } from '../../ui/AppHeader';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

/** `find` is the older name of Discover: links and notifications still use it. */
type Tab = 'find' | 'requests' | 'connections' | 'followers' | 'following';
type Requests = { incoming: ConnectionRequest[]; outgoing: ConnectionRequest[] };
type Row = ConnectPeoplePage['items'][number];

/**
 * The Network section on the phone (docs/network.md), the same as on the web: discover people,
 * look after who you know, and your privacy. The Console names it and switches its parts.
 */
function People() {
  const t = useT();
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'find');
  const section = useNetworkSection();
  const config = useNetworkConfig();
  const me = useNet<NetworkProfile>('/v1/network/me');
  const counts = me.data?.counts;
  useEffect(() => {
    if (params.tab) setTab(params.tab);
  }, [params.tab]);
  const requests = useNet<Requests>('/v1/network/requests');
  const pending = useNetPending();
  const waiting = requests.data ? withPendingRequests(requests.data, pending).incoming.length : 0;
  const header = (
    <AppHeader
      title={t(section.name)}
      left={<BackToConnect />}
      right={
        <>
          <HeaderButton
            icon="options-outline"
            label={t('Privacy & visibility')}
            onPress={() => router.push('/network/privacy')}
            testID="network-privacy"
          />
          <FeatureHelp id="network-people" />
        </>
      }
    />
  );
  if (!section.enabled)
    return (
      <Screen>
        {header}
        <Empty
          icon="people-outline"
          title={`${section.name} is switched off`}
          body="Your connections and chats are still there. You can write to people from Messages."
        />
      </Screen>
    );
  const follow = config?.parts.follow !== false;
  const tabs = (
    <Pills
      label={section.name}
      value={tab}
      onChange={setTab}
      items={[
        { id: 'find', label: 'Discover' },
        { id: 'requests', label: 'Requests', count: waiting || undefined, hot: true },
        { id: 'connections', label: 'Connections', count: counts?.connections ?? undefined },
        ...(follow
          ? [
              {
                id: 'followers' as const,
                label: 'Followers',
                count: counts?.followers ?? undefined,
              },
              {
                id: 'following' as const,
                label: 'Following',
                count: counts?.following ?? undefined,
              },
            ]
          : []),
      ]}
    />
  );
  return (
    <Screen>
      {header}
      {tab === 'find' ? (
        <DiscoverPage tabs={tabs} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          testID={`network-${tab}`}
        >
          {tabs}
          {tab === 'requests' ? (
            <>
              <AllowanceMeter config={config} />
              <RequestLists
                data={requests.data}
                loading={requests.loading}
                onRetry={() => void requests.reload()}
              />
            </>
          ) : tab === 'connections' ? (
            <Connections onFind={() => setTab('find')} />
          ) : (
            <Followers show={tab} />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

/** Small tabs that slide sideways. */
function Pills<T extends string>({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  items: { id: T; label: string; count?: number; hot?: boolean }[];
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{ flexGrow: 0, marginHorizontal: -space.lg }}
      contentContainerStyle={{ gap: 6, paddingHorizontal: space.lg }}
      keyboardShouldPersistTaps="handled"
    >
      {items.map((x) => {
        const on = value === x.id;
        return (
          <Pressable
            key={x.id}
            onPress={() => onChange(x.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            testID={`pill-${x.id}`}
            style={[
              styles.pill,
              {
                backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
                borderColor: on ? c.accent : c.border,
              },
            ]}
          >
            <Text variant="label" tone={on ? 'default' : 'muted'}>
              {x.label}
            </Text>
            {x.count !== undefined ? (
              <Text
                variant="meta"
                style={
                  x.hot
                    ? [styles.hot, { backgroundColor: c.accent, color: c.onAccent }]
                    : { color: c.textSubtle }
                }
              >
                {x.count}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// ─── Discover ────────────────────────────────────────────────────────────────

function DiscoverPage({ tabs }: { tabs: ReactElement }) {
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const parts = useNetworkConfig()?.parts;
  const pending = useNetPending();
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [topic, setTopic] = useState('');
  const [sort, setSort] = useState<'newest' | 'name'>('newest');
  const [items, setItems] = useState<Row[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(0);
  const off = parts ? !parts.discovery : false;
  const base = useMemo(() => {
    const p = new URLSearchParams({ limit: '30', sort });
    if (topic) p.set('interest', topic);
    return p.toString();
  }, [sort, topic]);

  const load = useCallback(
    async (cursor: string | null) => {
      const run = ++asked.current;
      setBusy(true);
      try {
        const r = await engine.netPeople<ConnectPeoplePage>(
          `${base}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        );
        if (run !== asked.current) return;
        setItems((old) => (cursor && old ? [...old, ...r.items] : r.items));
        if (!cursor) setTotal(r.total);
        setNext(r.next);
        setError(null);
      } catch (e) {
        if (run === asked.current) setError(netErrorText(e));
      } finally {
        if (run === asked.current) setBusy(false);
      }
    },
    [base, engine],
  );
  useEffect(() => {
    if (off) return;
    setItems(null);
    void load(null);
  }, [load, off]);
  // Somebody accepted, removed or blocked, here or elsewhere: what is on screen follows.
  const seen = useRef(0);
  seen.current = items?.length ?? 0;
  useEffect(
    () =>
      engine.events.on('network', (e) => {
        if (!off && e.scope && /^(connections|requests|blocks|follows|config)$/.test(e.scope))
          if (seen.current <= 30) void load(null);
      }),
    [engine, load, off],
  );

  const head = (
    <View style={{ gap: space.lg, paddingBottom: space.sm }}>
      {tabs}
      {off ? null : (
        <PeopleSearchBar
          value={typed}
          onChange={(v) => {
            setTyped(v);
            if (!v) setQuery('');
          }}
          onFocusChange={setSearching}
          onSubmit={(q) => {
            setTopic('');
            setQuery(q);
          }}
        />
      )}
      {searching || query ? null : (
        <>
          {off ? null : <Topics value={topic} onChange={setTopic} />}
          {topic ? null : (
            <>
              {parts?.recentlyActive ? <RecentlyActive /> : null}
              {parts?.suggestions ? <Suggestions /> : null}
              {parts?.invites ? <InviteRow /> : null}
            </>
          )}
          {off ? null : (
            <View style={styles.headRow}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {topic || 'Everyone'}
                {total !== null ? (
                  <Text variant="meta" tone="subtle">
                    {'  '}
                    {total.toLocaleString()}
                  </Text>
                ) : null}
              </Text>
              <SmallButton
                icon="swap-vertical"
                title={sort === 'newest' ? 'Newest' : 'A to Z'}
                accessibilityLabel={`Sorted by ${sort === 'newest' ? 'newest' : 'name'}. Change`}
                onPress={() => setSort(sort === 'newest' ? 'name' : 'newest')}
              />
            </View>
          )}
        </>
      )}
    </View>
  );
  if (searching || query || off)
    return (
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {head}
        {searching ? null : query ? (
          <Discover
            q={query}
            onClearQuery={() => {
              setQuery('');
              setTyped('');
            }}
          />
        ) : parts?.suggestions ? null : (
          <Empty icon="compass-outline" title="Discovering people is switched off" />
        )}
      </ScrollView>
    );
  return (
    <FlatList
      testID="network-discover"
      data={items ?? []}
      keyExtractor={(x) => x.person.userId}
      numColumns={2}
      columnWrapperStyle={{ gap: space.sm }}
      contentContainerStyle={[styles.page, { gap: space.sm }]}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={8}
      windowSize={7}
      onEndReachedThreshold={0.6}
      onEndReached={() => next && !busy && void load(next)}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load(null)} />}
      ListHeaderComponent={head}
      renderItem={({ item, index }) => (
        <>
          <PersonTile
            person={item.person}
            relation={withPendingRelationship(item.person.userId, item.relationship, pending)}
            card={item.card}
          />
          {/* A last card on its own keeps the size of the others. */}
          {index === (items?.length ?? 0) - 1 && index % 2 === 0 ? (
            <View style={{ flex: 1 }} />
          ) : null}
        </>
      )}
      ListEmptyComponent={
        busy || (!items && !error) ? (
          <LogoLoader style={{ margin: space.xl }} />
        ) : error ? (
          <NotLoaded offlineBody={error} onRetry={() => void load(null)} />
        ) : (
          <Empty
            icon="search-outline"
            title={topic ? `Nobody shows ${topic} yet` : 'Nobody here yet'}
            body={engineState?.networkUp ? undefined : 'You’re offline. This needs a connection.'}
          />
        )
      }
      ListFooterComponent={busy && items?.length ? <ActivityIndicator /> : undefined}
    />
  );
}

function Topics({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  const all = [...NETWORK_TOPICS.Professional, ...NETWORK_TOPICS.Social];
  return (
    <Pills
      label="Browse by topic"
      value={value}
      onChange={(t) => onChange(t === value ? '' : t)}
      items={all.map((x) => ({ id: x as string, label: x }))}
    />
  );
}

function Shelf({ title, children }: { title: string; children: ReactElement[] }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="bodyStrong">{title}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -space.lg }}
        contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

const LIKE_YOU = new Set(['skills', 'industry', 'title', 'school']);
/** People you may know and people like you, each with why. */
function Suggestions() {
  const { engine } = useWorkspace();
  const pending = useNetPending();
  const { data } = useNet<SuggestedPerson[]>('/v1/network/suggestions');
  if (!data?.length) return null;
  const like = data.filter((s) => LIKE_YOU.has(s.reasons[0] ?? ''));
  const alike = like.length >= 3 ? like : [];
  const know = data.filter((s) => !alike.includes(s));
  const cards = (list: SuggestedPerson[]) =>
    list.map((s) => (
      <PersonTile
        key={s.person.userId}
        person={s.person}
        relation={withPendingRelationship(s.person.userId, s.relationship, pending)}
        card={s.card}
        reason={s.reason}
        width={168}
        onDismiss={() =>
          void engine.netAct({
            method: 'DELETE',
            path: `/v1/network/suggestions/${s.person.userId}`,
            label: `Hiding ${s.person.displayName}`,
            scopes: ['connections'],
          })
        }
      />
    ));
  return (
    <>
      {know.length ? <Shelf title="People you may know">{cards(know)}</Shelf> : null}
      {alike.length ? <Shelf title="Like you">{cards(alike)}</Shelf> : null}
    </>
  );
}

/** Who was here lately. Only people who show it. */
function RecentlyActive() {
  const { theme } = useTheme();
  const { data } = useNet<PersonWithRelationship[]>('/v1/network/active');
  if (!data?.length) return null;
  return (
    <Shelf title="Recently active">
      {data.map(({ person }) => (
        <Pressable
          key={person.userId}
          onPress={() =>
            router.push({ pathname: '/network/person/[id]', params: { id: person.userId } })
          }
          accessibilityRole="button"
          accessibilityLabel={person.displayName}
          style={{ width: 68, alignItems: 'center', gap: 4 }}
        >
          <View style={[styles.ring, { borderColor: theme.colors.accent }]}>
            <PersonAvatar
              userId={person.userId}
              name={person.displayName}
              uri={person.avatarUrl}
              size={54}
            />
          </View>
          <Text variant="meta" numberOfLines={1}>
            {person.displayName.split(' ')[0]}
          </Text>
        </Pressable>
      ))}
    </Shelf>
  );
}

function InviteRow() {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <SmallButton
        icon="person-add-outline"
        title="Invite people"
        onPress={() => router.push('/network/invite')}
      />
      <SmallButton
        icon="list-outline"
        title="To invite"
        onPress={() => router.push('/network/to-invite')}
      />
      <SmallButton
        icon="ban-outline"
        title="Blocked"
        onPress={() => router.push('/settings/safety')}
      />
    </View>
  );
}

// ─── Requests ────────────────────────────────────────────────────────────────

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
};

function RequestLists({
  data,
  loading,
  onRetry,
}: {
  data: Requests | undefined;
  loading: boolean;
  onRetry: () => void;
}) {
  const t = useT();
  const { theme } = useTheme();
  const { engine } = useWorkspace();
  const pending = useNetPending();
  const [show, setShow] = useState<'received' | 'sent' | 'declined' | 'withdrawn'>('received');
  const past = show === 'declined' || show === 'withdrawn';
  const history = useNet<RequestHistory>(past ? '/v1/network/requests/history' : null);
  const lists = data ? withPendingRequests(data, pending) : null;
  const respond = (r: ConnectionRequest, accept: boolean) =>
    void engine.netAct({
      method: 'POST',
      path: `/v1/network/requests/${r.requestId}/respond`,
      body: { clientActionId: uuidv7(), accept, circle: r.circle },
      label: `${accept ? 'Accepting' : 'Declining'} ${r.person.displayName}`,
      scopes: ['requests', 'connections'],
    });
  const items = past
    ? show === 'declined'
      ? history.data?.declined
      : history.data?.cancelled
    : show === 'received'
      ? lists?.incoming
      : lists?.outgoing;
  const waiting = past ? history.loading : loading;
  return (
    <View style={{ gap: space.md }}>
      <FollowRequests />
      <Pills
        label="Requests"
        value={show}
        onChange={setShow}
        items={[
          { id: 'received', label: 'Received', count: lists?.incoming.length },
          { id: 'sent', label: 'Sent', count: lists?.outgoing.length },
          { id: 'declined', label: 'Declined' },
          { id: 'withdrawn', label: 'Withdrawn' },
        ]}
      />
      {!items ? (
        waiting ? (
          <ActivityIndicator style={{ marginTop: space.lg }} />
        ) : (
          <NotLoaded
            offlineBody={t('Requests show here once you’ve been online.')}
            onRetry={past ? () => void history.reload() : onRetry}
          />
        )
      ) : items.length ? (
        <Glass>
          {items.map((r, i) => (
            <View key={r.requestId} testID={`${show}-request`}>
              <PersonItem person={r.person} divider={i > 0}>
                <Text variant="meta" tone="subtle">
                  {ago(r.respondedAt ?? r.createdAt)}
                </Text>
              </PersonItem>
              {r.message ? (
                <View style={[styles.note, { backgroundColor: theme.colors.surfaceSunken }]}>
                  <Text>{r.message}</Text>
                </View>
              ) : null}
              {show === 'received' ? (
                <View style={styles.respond}>
                  <SmallButton
                    kind="primary"
                    icon="checkmark"
                    title="Accept"
                    accessibilityLabel={`Accept ${r.person.displayName}`}
                    onPress={() => respond(r, true)}
                  />
                  <SmallButton
                    title="Decline"
                    accessibilityLabel={`Decline ${r.person.displayName}`}
                    onPress={() => respond(r, false)}
                  />
                </View>
              ) : show === 'sent' ? (
                <View style={styles.respond}>
                  {r.requestId.startsWith('local:') || pendingFor(r.person.userId, pending) ? (
                    <QueuedTag />
                  ) : (
                    <SmallButton
                      title="Withdraw"
                      accessibilityLabel={`Withdraw request to ${r.person.displayName}`}
                      onPress={() => withdraw(engine, r.person, r.requestId)}
                    />
                  )}
                </View>
              ) : null}
            </View>
          ))}
        </Glass>
      ) : (
        <Empty
          icon="mail-open-outline"
          title={
            show === 'received'
              ? 'No requests are waiting for you'
              : show === 'sent'
                ? 'Nothing is waiting for an answer'
                : 'Nothing here'
          }
          body={show === 'declined' ? 'The sender is not told when you decline.' : undefined}
        />
      )}
    </View>
  );
}

// ─── Connections and follows ─────────────────────────────────────────────────

function Connections({ onFind }: { onFind: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { data, loading } = useNet<Connection[]>('/v1/network/connections');
  const pending = useNetPending();
  const { message, error } = useMessagePerson();
  const [circle, setCircle] = useState<'all' | Circle>('all');
  const [q, setQ] = useState('');
  const list = useMemo(
    () => (data ? withPendingConnections(data, pending) : null),
    [data, pending],
  );
  if (loading && !list) return <ActivityIndicator style={{ marginTop: space.lg }} />;
  if (!list?.length)
    return (
      <View style={{ alignItems: 'center' }}>
        <Empty
          icon="people-outline"
          title="No connections yet"
          body="Once somebody accepts, you can write to and call each other."
        />
        <SmallButton title="Find people" kind="primary" onPress={onFind} />
      </View>
    );
  const words = q.trim().toLowerCase();
  const count = (x: Circle) => list.filter((y) => y.circle === x).length;
  const shown = list.filter(
    (x) =>
      (circle === 'all' || x.circle === circle) &&
      `${x.person.displayName} ${x.person.handle} ${x.person.headline}`
        .toLowerCase()
        .includes(words),
  );
  return (
    <View style={{ gap: space.md }}>
      {list.length > 8 ? (
        <View style={[styles.search, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="search" size={16} color={c.textSubtle} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search your connections"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Search your connections"
            style={[styles.searchInput, { color: c.text }]}
          />
        </View>
      ) : null}
      <Pills
        label="Circle"
        value={circle}
        onChange={setCircle}
        items={[
          { id: 'all', label: 'All', count: list.length },
          { id: 'business', label: CIRCLE_LABEL.business, count: count('business') },
          { id: 'friends', label: CIRCLE_LABEL.friends, count: count('friends') },
        ]}
      />
      {error ? (
        <Text tone="danger" variant="label">
          {error}
        </Text>
      ) : null}
      {shown.length ? (
        <Glass>
          {shown.map((x, i) => (
            <PersonItem key={x.person.userId} person={x.person} divider={i > 0}>
              {pendingFor(x.person.userId, pending) ? <QueuedTag /> : null}
              <SmallButton
                icon="chatbubble-outline"
                accessibilityLabel={`Message ${x.person.displayName}`}
                onPress={() => void message(x.person.userId)}
              />
            </PersonItem>
          ))}
        </Glass>
      ) : (
        <Empty icon="search-outline" title="Nobody matches" />
      )}
    </View>
  );
}

function Followers({ show }: { show: 'followers' | 'following' }) {
  const { data, loading } = useNet<{
    followers: PersonWithRelationship[];
    following: PersonWithRelationship[];
  }>('/v1/network/follows');
  const { engine } = useWorkspace();
  const pending = useNetPending();
  if (loading && !data) return <ActivityIndicator style={{ marginTop: space.lg }} />;
  const list = (show === 'followers' ? data?.followers : data?.following)
    ?.map((f) => ({
      ...f,
      relationship: withPendingRelationship(f.person.userId, f.relationship, pending),
    }))
    .filter((f) => show === 'followers' || f.relationship.following);
  if (!list?.length)
    return (
      <Empty
        icon="heart-outline"
        title={show === 'followers' ? 'No followers yet' : 'You don’t follow anyone yet'}
      />
    );
  return (
    <Glass>
      {list.map(({ person, relationship: r }, i) => (
        <PersonItem key={person.userId} person={person} divider={i > 0}>
          {pendingFor(person.userId, pending) ? <QueuedTag /> : null}
          {r.following || r.canFollow ? (
            <SmallButton
              title={r.following ? 'Following' : 'Follow back'}
              kind={r.following ? 'quiet' : 'primary'}
              accessibilityLabel={`${r.following ? 'Unfollow' : 'Follow'} ${person.displayName}`}
              onPress={() =>
                void engine.netAct({
                  method: r.following ? 'DELETE' : 'PUT',
                  path: `/v1/network/follows/user/${person.userId}`,
                  label: `${r.following ? 'Unfollowing' : 'Following'} ${person.displayName}`,
                  scopes: ['follows'],
                })
              }
            />
          ) : null}
        </PersonItem>
      ))}
    </Glass>
  );
}

/** People asking to follow your private account. */
function FollowRequests() {
  const { engine } = useWorkspace();
  const { data, reload } = useNet<{ incoming: PersonWithRelationship[] }>(
    '/v1/network/follow-requests',
  );
  if (!data?.incoming.length) return null;
  const answer = (userId: string, name: string, accept: boolean) =>
    void engine
      .netAct({
        method: accept ? 'POST' : 'DELETE',
        path: `/v1/network/follow-requests/${userId}${accept ? '/accept' : ''}`,
        label: `${accept ? 'Approving' : 'Declining'} ${name}`,
        scopes: ['follows'],
      })
      .then(() => reload());
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="bodyStrong">Want to follow you</Text>
      <Glass>
        {data.incoming.map(({ person }, i) => (
          <View key={person.userId} testID="follow-request">
            <PersonItem person={person} divider={i > 0} detail={headlineOf(person)}>
              <SmallButton
                kind="primary"
                icon="checkmark"
                accessibilityLabel={`Approve ${person.displayName}`}
                onPress={() => answer(person.userId, person.displayName, true)}
              />
              <SmallButton
                icon="close"
                accessibilityLabel={`Decline ${person.displayName}`}
                onPress={() => answer(person.userId, person.displayName, false)}
              />
            </PersonItem>
          </View>
        ))}
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.lg, paddingTop: space.xs, gap: space.lg, paddingBottom: 120 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hot: {
    borderRadius: 9,
    overflow: 'hidden',
    paddingHorizontal: 6,
    minWidth: 18,
    textAlign: 'center',
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  ring: { borderWidth: 2, borderRadius: 32, padding: 2 },
  note: {
    marginLeft: 74,
    marginRight: space.md,
    marginBottom: space.sm,
    borderRadius: 16,
    borderTopLeftRadius: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  respond: {
    flexDirection: 'row',
    gap: space.sm,
    marginLeft: 74,
    paddingBottom: space.md,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: { flex: 1, fontWeight: weights.regular, fontSize: 15, paddingVertical: 9 },
});

export default withSection('people', People);
