import {
  uuidv7,
  type Circle,
  type Connection,
  type ConnectionRequest,
  type NetworkPerson,
  type NetworkProfile,
  type PersonWithRelationship,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Chips } from '../../components/Chips';
import { Glass } from '../../components/Glass';
import {
  Empty,
  NotLoaded,
  PersonRow,
  QueuedTag,
  Section,
  SmallButton,
  Tag,
  useMessagePerson,
} from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import {
  CIRCLE_LABEL,
  pendingFor,
  withPendingConnections,
  withPendingRelationship,
  withPendingRequests,
} from '../../lib/network';
import { useWorkspace } from '../../state/AppProvider';
import { useNet, useNetPending } from '../../state/useNetwork';
import { alpha, fonts, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { FeatureHelp } from '../../components/FeatureHelp';
import { Discover } from '../../components/DiscoverBits';
import { PeopleSearchBar } from '../../components/PeopleSearch';
import { AppHeader, BackToConnect } from '../../ui/AppHeader';
import { withSection } from '../../ui/section';

type Tab = 'find' | 'requests' | 'connections' | 'followers' | 'following';
type Requests = { incoming: ConnectionRequest[]; outgoing: ConnectionRequest[] };

/** People in SampConnect Network: find by Connect ID, requests, connections and followers. */
function People() {
  const t = useT();
  const { theme } = useTheme();
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'find');
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const me = useNet<NetworkProfile>('/v1/network/me');
  const counts = me.data?.counts;
  useEffect(() => {
    if (params.tab) setTab(params.tab);
  }, [params.tab]);
  const requests = useNet<Requests>('/v1/network/requests');
  const pending = useNetPending();
  const waiting = requests.data ? withPendingRequests(requests.data, pending).incoming.length : 0;
  return (
    <Screen>
      <AppHeader
        title={t('People')}
        left={<BackToConnect />}
        right={<FeatureHelp id="network-people" />}
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: space.lg,
          paddingTop: space.xs,
          gap: space.lg,
          paddingBottom: 120,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: space.xs }}>
          <Text tone="muted">Find anyone on SampConnect, inside or outside your organization.</Text>
        </View>
        <PeopleSearchBar
          value={typed}
          onChange={setTyped}
          onFocusChange={setSearching}
          onSubmit={(q) => {
            setQuery(q);
            setTab('find');
          }}
        />
        {searching ? null : (
          <>
            <View style={styles.stats} testID="people-stats">
              {(
                [
                  ['connections', 'Connections', counts?.connections],
                  ['followers', 'Followers', counts?.followers],
                  ['following', 'Following', counts?.following],
                  ['requests', 'Requests', requests.data ? waiting : undefined],
                ] as const
              ).map(([key, label, n]) => (
                <Pressable
                  key={key}
                  onPress={() => setTab(key)}
                  accessibilityRole="button"
                  accessibilityLabel={`${n ?? 0} ${label}`}
                  style={[
                    styles.stat,
                    {
                      backgroundColor:
                        tab === key ? alpha(theme.colors.accent, 0.14) : theme.colors.surface,
                      borderColor: tab === key ? theme.colors.accent : theme.colors.border,
                    },
                  ]}
                >
                  <Text variant="title">{n ?? '–'}</Text>
                  <Text variant="meta" tone="muted" numberOfLines={1}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Chips
              label="People"
              options={[
                { key: 'find', label: 'Find' },
                { key: 'requests', label: waiting ? `Requests (${waiting})` : 'Requests' },
                { key: 'connections', label: 'Connections' },
                { key: 'followers', label: 'Followers' },
                { key: 'following', label: 'Following' },
              ]}
              selected={[tab]}
              onToggle={setTab}
            />
            {tab === 'find' ? (
              <Discover
                q={query}
                onClearQuery={() => {
                  setQuery('');
                  setTyped('');
                }}
              />
            ) : null}
            {tab === 'requests' ? (
              <RequestLists
                data={requests.data}
                loading={requests.loading}
                onRetry={() => void requests.reload()}
              />
            ) : null}
            {tab === 'connections' ? <Connections /> : null}
            {tab === 'followers' ? <Followers show="followers" /> : null}
            {tab === 'following' ? <Followers show="following" /> : null}
            <Glass>
              <View style={styles.links}>
                <SmallButton
                  icon="person-add-outline"
                  title="Invite"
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
            </Glass>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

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
  const { engine } = useWorkspace();
  const pending = useNetPending();
  const [circles, setCircles] = useState<Record<string, Circle>>({});
  const lists = data ? withPendingRequests(data, pending) : null;
  if (loading && !lists) return <ActivityIndicator style={{ marginTop: space.lg }} />;
  if (!lists)
    return (
      <NotLoaded offlineBody={t('Requests show here once you’ve been online.')} onRetry={onRetry} />
    );
  const respond = (r: ConnectionRequest, accept: boolean) => {
    const circle = circles[r.requestId] ?? r.circle;
    void engine.netAct({
      method: 'POST',
      path: `/v1/network/requests/${r.requestId}/respond`,
      body: { clientActionId: uuidv7(), accept, circle },
      label: `${accept ? 'Accepting' : 'Declining'} ${r.person.displayName}`,
      scopes: ['requests', 'connections'],
    });
  };
  return (
    <View style={{ gap: space.lg }}>
      <FollowRequests />
      <Section title={`Waiting for you (${lists.incoming.length})`}>
        {lists.incoming.length ? (
          lists.incoming.map((r, i) => {
            const circle = circles[r.requestId] ?? r.circle;
            return (
              <View key={r.requestId}>
                <PersonRow
                  person={r.person}
                  divider={i > 0}
                  tags={<Tag accent text={`Wants you in ${CIRCLE_LABEL[r.circle]}`} />}
                />
                {r.message ? (
                  <Text tone="muted" variant="meta" style={styles.note}>
                    “{r.message}”
                  </Text>
                ) : null}
                <View style={styles.respond}>
                  <Chips
                    label={`Circle for ${r.person.displayName}`}
                    options={[
                      { key: 'business', label: 'Business' },
                      { key: 'friends', label: 'Friends' },
                    ]}
                    selected={[circle]}
                    onToggle={(c) => setCircles((m) => ({ ...m, [r.requestId]: c }))}
                  />
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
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
                </View>
              </View>
            );
          })
        ) : (
          <Empty icon="mail-open-outline" title="No requests waiting" />
        )}
      </Section>
      <Section title={`Sent (${lists.outgoing.length})`}>
        {lists.outgoing.length ? (
          lists.outgoing.map((r, i) => (
            <PersonRow
              key={r.requestId}
              person={r.person}
              divider={i > 0}
              tags={
                <>
                  <Tag text={CIRCLE_LABEL[r.circle]} />
                  {r.requestId.startsWith('local:') || pendingFor(r.person.userId, pending) ? (
                    <QueuedTag />
                  ) : null}
                </>
              }
              actions={
                r.requestId.startsWith('local:') ? null : (
                  <SmallButton
                    title="Withdraw"
                    accessibilityLabel={`Withdraw request to ${r.person.displayName}`}
                    onPress={() =>
                      void engine.netAct({
                        method: 'DELETE',
                        path: `/v1/network/requests/${r.requestId}`,
                        label: `Withdrawing your request to ${r.person.displayName}`,
                        scopes: ['requests'],
                      })
                    }
                  />
                )
              }
            />
          ))
        ) : (
          <Empty icon="paper-plane-outline" title="No requests sent" />
        )}
      </Section>
    </View>
  );
}

function Connections() {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const { data, loading } = useNet<Connection[]>('/v1/network/connections');
  const pending = useNetPending();
  const { message, error } = useMessagePerson();
  const [circle, setCircle] = useState<'all' | Circle>('all');
  const list = useMemo(
    () => (data ? withPendingConnections(data, pending) : null),
    [data, pending],
  );
  if (loading && !list) return <ActivityIndicator style={{ marginTop: space.lg }} />;
  const shown = (list ?? []).filter((c) => circle === 'all' || c.circle === circle);
  const count = (c: Circle) => (list ?? []).filter((x) => x.circle === c).length;
  return (
    <View style={{ gap: space.md }}>
      <Chips
        label="Circle"
        options={[
          { key: 'all', label: `All (${list?.length ?? 0})` },
          { key: 'business', label: `Business (${count('business')})` },
          { key: 'friends', label: `Friends (${count('friends')})` },
        ]}
        selected={[circle]}
        onToggle={setCircle}
      />
      {error ? (
        <Text tone="danger" variant="label">
          {error}
        </Text>
      ) : null}
      {shown.length ? (
        <Glass>
          {shown.map((c, i) => (
            <PersonRow
              key={c.person.userId}
              person={c.person}
              divider={i > 0}
              tags={
                <>
                  <Tag accent text={CIRCLE_LABEL[c.circle]} />
                  {pendingFor(c.person.userId, pending) ? <QueuedTag /> : null}
                </>
              }
              actions={
                <>
                  <SmallButton
                    icon="chatbubble-outline"
                    accessibilityLabel={`Message ${c.person.displayName}`}
                    onPress={() => void message(c.person.userId)}
                  />
                  <SmallButton
                    icon="swap-horizontal"
                    accessibilityLabel={`Move ${c.person.displayName} to ${c.circle === 'business' ? 'Friends' : 'Business'}`}
                    onPress={() =>
                      void engine.netAct({
                        method: 'PUT',
                        path: `/v1/network/connections/${c.person.userId}/circle`,
                        body: {
                          clientActionId: uuidv7(),
                          circle: c.circle === 'business' ? 'friends' : 'business',
                        },
                        label: `Moving ${c.person.displayName}`,
                        scopes: ['connections'],
                      })
                    }
                  />
                </>
              }
            />
          ))}
        </Glass>
      ) : (
        <Empty
          icon="people-outline"
          title={list?.length ? 'No one in this circle' : 'No connections yet'}
          body={list?.length ? undefined : 'Find people by their Connect ID and send a request.'}
        />
      )}
      <Text
        variant="meta"
        tone="subtle"
        style={{ textAlign: 'center', color: theme.colors.textSubtle }}
      >
        Swap moves someone between Business and Friends. Remove or block from their profile.
      </Text>
    </View>
  );
}

function Followers({ show }: { show: 'followers' | 'following' }) {
  const { data, loading } = useNet<{
    followers: PersonWithRelationship[];
    following: PersonWithRelationship[];
  }>('/v1/network/follows');
  const pending = useNetPending();
  if (loading && !data) return <ActivityIndicator style={{ marginTop: space.lg }} />;
  const following = (data?.following ?? []).filter(
    (f) => withPendingRelationship(f.person.userId, f.relationship, pending).following,
  );
  const list = (title: string, people: NetworkPerson[]) => (
    <Section title={`${title} (${people.length})`}>
      {people.length ? (
        people.map((p, i) => (
          <PersonRow
            key={p.userId}
            person={p}
            divider={i > 0}
            tags={pendingFor(p.userId, pending) ? <QueuedTag /> : undefined}
          />
        ))
      ) : (
        <Empty
          icon="eye-outline"
          title={title === 'Followers' ? 'No followers yet' : 'Not following anyone'}
        />
      )}
    </Section>
  );
  return (
    <View style={{ gap: space.lg }}>
      {show === 'followers'
        ? list(
            'Followers',
            (data?.followers ?? []).map((f) => f.person),
          )
        : list(
            'Following',
            following.map((f) => f.person),
          )}
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: space.sm },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, padding: space.md },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 16, paddingVertical: 11 },
  note: { paddingHorizontal: space.lg, marginTop: -4 },
  respond: { paddingHorizontal: space.md, paddingBottom: space.md, gap: space.sm },
});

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
    <Section title={`Follow requests (${data.incoming.length})`}>
      {data.incoming.map(({ person }, i) => (
        <View key={person.userId} testID="follow-request">
          <PersonRow
            person={person}
            divider={i > 0}
            tags={<Tag accent text="Wants to follow you" />}
          />
          <View style={[styles.respond, { flexDirection: 'row', gap: space.sm }]}>
            <SmallButton
              kind="primary"
              icon="checkmark"
              title="Approve"
              accessibilityLabel={`Approve ${person.displayName}`}
              onPress={() => answer(person.userId, person.displayName, true)}
            />
            <SmallButton
              title="Decline"
              accessibilityLabel={`Decline ${person.displayName}`}
              onPress={() => answer(person.userId, person.displayName, false)}
            />
          </View>
        </View>
      ))}
    </Section>
  );
}

export default withSection('people', People);
