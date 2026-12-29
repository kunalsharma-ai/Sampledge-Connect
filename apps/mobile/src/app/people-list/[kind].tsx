import {
  PROFILE_PEOPLE_KINDS,
  type ProfilePeopleItem,
  type ProfilePeopleKind,
  type ProfilePeopleList,
} from '@sampledge/contracts';
import { AvatarNameBadge } from '../../components/AvatarStatus';
import { Ionicons } from '@expo/vector-icons';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Chips } from '../../components/Chips';
import { Empty, PersonRow, SmallButton, Tag, useMessagePerson } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { confirmThen } from '../../lib/confirm';
import { useWorkspace } from '../../state/AppProvider';
import { useInNetwork } from '../../state/useNetwork';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

const LABEL: Record<ProfilePeopleKind, string> = {
  followers: 'Followers',
  following: 'Following',
  connections: 'Connections',
};

type Sort = 'recent' | 'name' | 'mutual';
const SORTS: { key: Sort; label: string }[] = [
  { key: 'recent', label: 'Recent' },
  { key: 'name', label: 'A to Z' },
  { key: 'mutual', label: 'Mutual first' },
];

/** The list, cached copy first; reloaded when follows or connections change anywhere. */
function usePeopleList(userId: string | null, kind: ProfilePeopleKind) {
  const { engine } = useWorkspace();
  const [data, setData] = useState<ProfilePeopleList | undefined>(undefined);
  const [loading, setLoading] = useState(!!userId);
  useEffect(() => {
    if (!userId) return setLoading(false);
    let live = true;
    setData(undefined);
    setLoading(true);
    const load = () =>
      void engine.profilePeople(userId, kind).then((v) => {
        if (!live) return;
        if (v) setData(v);
        setLoading(false);
      });
    void engine.profilePeople(userId, kind, { cachedOnly: true }).then((v) => {
      if (live && v) setData(v);
      load();
    });
    const off = engine.events.on('network', load);
    return () => {
      live = false;
      off();
    };
  }, [engine, userId, kind]);
  return { data, loading: loading && data === undefined };
}

function sortItems(items: readonly ProfilePeopleItem[], sort: Sort): ProfilePeopleItem[] {
  const out = [...items];
  if (sort === 'name') out.sort((a, b) => a.person.displayName.localeCompare(b.person.displayName));
  else if (sort === 'mutual')
    out.sort((a, b) => Number(b.mutual) - Number(a.mutual) || b.since.localeCompare(a.since));
  else out.sort((a, b) => b.since.localeCompare(a.since));
  return out;
}

/**
 * Followers, following or connections of a profile (yours with userId "me"): search, sort,
 * mutuals, and message / follow / unfollow / remove right from the row.
 */
function PeopleListScreen() {
  const params = useLocalSearchParams<{ kind: string; userId?: string; name?: string }>();
  const first = (PROFILE_PEOPLE_KINDS as readonly string[]).includes(params.kind)
    ? (params.kind as ProfilePeopleKind)
    : 'followers';
  const userId = params.userId || 'me';
  const [kind, setKind] = useState<ProfilePeopleKind>(first);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const { engine, selfId } = useWorkspace();
  const inNetwork = useInNetwork();
  const { theme } = useTheme();
  const c = theme.colors;
  const own = userId === 'me' || userId === selfId;
  const { data, loading } = usePeopleList(inNetwork ? userId : null, kind);
  const { message } = useMessagePerson();

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const all = data?.items ?? [];
    const hit = needle
      ? all.filter(
          (x) =>
            x.person.displayName.toLowerCase().includes(needle) ||
            x.person.handle.toLowerCase().includes(needle) ||
            (x.person.headline ?? '').toLowerCase().includes(needle),
        )
      : all;
    return sortItems(hit, sort);
  }, [data, q, sort]);

  const act = (
    method: 'PUT' | 'DELETE',
    path: string,
    label: string,
    scope: 'follows' | 'connections',
  ) => void engine.netAct({ method, path, label, scopes: [scope] });

  const title = params.name && !own ? `${params.name} · ${LABEL[kind]}` : LABEL[kind];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title }} />
      <FlatList
        data={items}
        keyExtractor={(x) => x.person.userId}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: 80 }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: space.md, marginBottom: space.sm }}>
            <Chips
              label="List"
              options={PROFILE_PEOPLE_KINDS.map((k) => ({ key: k, label: LABEL[k] }))}
              selected={[kind]}
              onToggle={setKind}
            />
            <View
              style={[styles.search, { backgroundColor: c.surfaceSunken, borderColor: c.border }]}
            >
              <Ionicons name="search" size={18} color={c.textSubtle} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder={`Search ${LABEL[kind].toLowerCase()}`}
                placeholderTextColor={c.textSubtle}
                accessibilityLabel={`Search ${LABEL[kind].toLowerCase()}`}
                autoCorrect={false}
                style={[styles.searchInput, { color: c.text }]}
              />
            </View>
            <View style={styles.sortRow}>
              <Text variant="meta" tone="muted">
                {data ? `${data.total} ${data.total === 1 ? 'person' : 'people'}` : ' '}
              </Text>
              <Chips label="Sort" options={SORTS} selected={[sort]} onToggle={setSort} />
            </View>
          </View>
        }
        renderItem={({ item: x, index }) => (
          <Animated.View
            entering={FadeInDown.delay(Math.min(index, 10) * 40).springify()}
            style={[styles.card, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          >
            <PersonRow
              person={x.person}
              onPress={() =>
                x.isSelf
                  ? router.push('/(tabs)/profile')
                  : router.push({
                      pathname: '/network/person/[id]',
                      params: { id: x.person.userId },
                    })
              }
              tags={
                <>
                  <AvatarNameBadge userId={x.person.userId} />
                  {x.isSelf ? <Tag text="You" accent /> : null}
                  {x.mutual && !x.isSelf ? <Tag text="Mutual" accent /> : null}
                  {x.relationship.followsYou && !(own && kind === 'followers') && !x.isSelf ? (
                    <Tag text="Follows you" />
                  ) : null}
                </>
              }
              actions={
                x.isSelf ? null : (
                  <>
                    <SmallButton
                      icon="chatbubble-ellipses-outline"
                      accessibilityLabel={`Message ${x.person.displayName}`}
                      onPress={() => void message(x.person.userId)}
                    />
                    {own && kind === 'connections' ? (
                      <SmallButton
                        icon="person-remove-outline"
                        kind="danger"
                        accessibilityLabel={`Remove ${x.person.displayName} from connections`}
                        onPress={() =>
                          confirmThen(
                            'Remove connection?',
                            `${x.person.displayName} won't be told, and you can connect again later.`,
                            'Remove',
                            () =>
                              act(
                                'DELETE',
                                `/v1/network/connections/${x.person.userId}`,
                                `Removing ${x.person.displayName}`,
                                'connections',
                              ),
                          )
                        }
                      />
                    ) : x.relationship.following ? (
                      <SmallButton
                        title="Following"
                        accessibilityLabel={`Unfollow ${x.person.displayName}`}
                        onPress={() =>
                          confirmThen(`Unfollow ${x.person.displayName}?`, '', 'Unfollow', () =>
                            act(
                              'DELETE',
                              `/v1/network/follows/user/${x.person.userId}`,
                              `Unfollowing ${x.person.displayName}`,
                              'follows',
                            ),
                          )
                        }
                      />
                    ) : x.relationship.canFollow ? (
                      <SmallButton
                        title={x.relationship.followsYou ? 'Follow back' : 'Follow'}
                        kind="primary"
                        onPress={() =>
                          act(
                            'PUT',
                            `/v1/network/follows/user/${x.person.userId}`,
                            `Following ${x.person.displayName}`,
                            'follows',
                          )
                        }
                      />
                    ) : null}
                  </>
                )
              }
            />
          </Animated.View>
        )}
        ListEmptyComponent={
          loading ? (
            <LogoLoader style={{ marginTop: space.xl }} />
          ) : (
            <Empty
              icon={kind === 'connections' ? 'people-outline' : 'heart-outline'}
              title={
                !inNetwork
                  ? 'Followers live in your personal account'
                  : q
                    ? 'Nobody matches that search'
                    : `No ${LABEL[kind].toLowerCase()} yet`
              }
              body={
                !inNetwork
                  ? 'Switch to your personal SampConnect account to see followers and connections.'
                  : data
                    ? undefined
                    : 'This list needs a connection the first time.'
              }
            />
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    minHeight: 44,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  sortRow: { gap: space.xs },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.sm,
  },
});

export default withSection('people', PeopleListScreen);
