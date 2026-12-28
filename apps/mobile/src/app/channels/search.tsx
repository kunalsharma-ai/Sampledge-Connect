import { Ionicons } from '@expo/vector-icons';
import {
  HUB_CHANNEL_CATEGORIES,
  HUB_SEARCH_TYPES,
  addDaysYmd,
  hubSearchTypes,
  type HubHome,
  type HubPost,
  type HubSearchQuery,
  type HubSearchResult,
  type HubSearchType,
} from '@sampledge/contracts';
import { router, Stack, type Href } from 'expo-router';
import { useCallback, useDeferredValue, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatBytes, iconFor } from '../../components/Attachments';
import { DatePick } from '../../components/Calendy';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { EventCard } from '../../components/calendar/EventBits';
import { ChannelCard } from '../../components/community/HubChannels';
import { openEvent } from '../../components/community/HubEvents';
import {
  HubCard,
  PersonFace,
  PillButton,
  PillTabs,
  count,
  openPost,
  openTag,
  tryTo,
} from '../../components/community/HubBits';
import { LibraryRow } from '../../components/community/HubLibrary';
import { HubPostCard } from '../../components/community/HubPostCard';
import { PersonLink } from '../../components/PersonLink';
import { Screen } from '../../components/Screen';
import { PlatformMark } from '../../components/SocialMark';
import { Text } from '../../components/Text';
import { Choice } from '../../components/voice/VoiceBits';
import { shortAgo } from '../../lib/posts';
import { useDirectory } from '../../state/hooks';
import { todayYmd, useCalendy } from '../../state/useCalendy';
import { useHubRead, useHubSearch } from '../../state/useCommunityHub';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

const NONE = { channelId: '', category: '', authorId: '', from: '', to: '' };
const WHEN = [
  { id: '', label: 'Any time' },
  { id: '7', label: 'Last 7 days' },
  { id: '30', label: 'Last 30 days' },
  { id: '365', label: 'Last 12 months' },
  { id: 'days', label: 'Choose the days' },
] as const;
/** The first or last moment of a day on this phone. */
const edge = (day: string, end: boolean) =>
  day ? new Date(`${day}T${end ? '23:59:59.999' : '00:00:00'}`).toISOString() : undefined;

/** Search across everything in Teams & Channels the person may open. */
function Search() {
  const c = useTheme().theme.colors;
  const { data: home } = useHubRead<HubHome>('');
  const { prefs } = useCalendy();
  const people = useDirectory();
  const [q, setQ] = useState('');
  const [type, setType] = useState<HubSearchType | 'all'>('all');
  const [f, setF] = useState(NONE);
  const [when, setWhen] = useState<(typeof WHEN)[number]['id']>('');
  const [open, setOpen] = useState(false);
  const words = useDeferredValue(q.trim());
  const today = todayYmd(new Date());
  const used = [f.channelId, f.category, f.authorId, when].filter(Boolean).length;
  const query: HubSearchQuery = {
    q: words,
    channelId: f.channelId || undefined,
    category: (f.category || undefined) as HubSearchQuery['category'],
    authorId: f.authorId || undefined,
    after: edge(f.from, false),
    before: edge(f.to, true),
  };
  const types = hubSearchTypes(query);
  // A filter can leave nothing to find of the chosen kind: back to everything.
  const kind = type !== 'all' && types.includes(type) ? type : null;
  const asks = !!words || used > 0;
  const found = useHubSearch(asks ? { ...query, type: kind ?? undefined } : null);
  const d = found.data;
  const some = d && HUB_SEARCH_TYPES.some((t) => d[t.id]?.items.length);
  const set = (p: Partial<typeof NONE>) => setF({ ...f, ...p });
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Search' }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingVertical: space.lg, gap: space.md, paddingBottom: 60 }}
        testID="hub-search"
      >
        <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
          <Field
            label="Search Teams & Channels"
            placeholder="Posts, channels, people, files and more"
            value={q}
            onChangeText={setQ}
            maxLength={200}
            autoFocus
            autoCapitalize="none"
            returnKeyType="search"
          />
          <View style={{ flexDirection: 'row' }}>
            <PillButton
              icon="options-outline"
              title={used ? `Filters (${used})` : 'Filters'}
              onPress={() => setOpen(!open)}
            />
          </View>
          {open ? (
            <HubCard style={{ gap: space.md }}>
              <Choice
                label="Channel"
                value={f.channelId}
                options={[
                  { id: '', label: 'Any channel' },
                  ...(home?.channels ?? []).map((x) => ({ id: x.channelId, label: x.name })),
                ]}
                onChange={(channelId) => set({ channelId })}
              />
              <Choice
                label="Category"
                value={f.category}
                options={[
                  { id: '', label: 'Any category' },
                  ...HUB_CHANNEL_CATEGORIES.map((x) => ({ id: x.id as string, label: x.label })),
                ]}
                onChange={(category) => set({ category })}
              />
              <Choice
                label="Written by"
                value={f.authorId}
                options={[
                  { id: '', label: 'Anyone' },
                  ...people.map((p) => ({ id: p.userId, label: p.displayName })),
                ]}
                onChange={(authorId) => set({ authorId })}
              />
              <Choice
                label="When"
                value={when}
                options={WHEN}
                onChange={(w) => {
                  setWhen(w);
                  set(
                    w === ''
                      ? { from: '', to: '' }
                      : { from: addDaysYmd(today, w === 'days' ? -30 : -Number(w)), to: today },
                  );
                }}
              />
              {when === 'days' ? (
                <>
                  <DatePick
                    label="From"
                    value={f.from}
                    onChange={(from) => set({ from })}
                    prefs={prefs}
                  />
                  <DatePick
                    label="To"
                    value={f.to}
                    min={f.from}
                    onChange={(to) => set({ to })}
                    prefs={prefs}
                  />
                </>
              ) : null}
              {used ? (
                <PillButton
                  title="Clear the filters"
                  onPress={() => {
                    setF(NONE);
                    setWhen('');
                  }}
                />
              ) : null}
            </HubCard>
          ) : null}
        </View>
        {asks ? (
          <PillTabs
            label="Kind"
            value={kind ?? 'all'}
            onChange={setType}
            tabs={[
              { key: 'all' as HubSearchType | 'all', label: 'Everything' },
              ...HUB_SEARCH_TYPES.filter((t) => types.includes(t.id)).map((t) => ({
                key: t.id,
                label: t.label,
              })),
            ]}
          />
        ) : null}
        <View style={{ paddingHorizontal: space.lg, gap: space.lg }}>
          {!asks ? (
            <EmptyState
              icon="search"
              title="Find anything in your channels"
              body="Type a word, a name or a #topic, or choose a filter. You only see what you may open."
            />
          ) : found.error ? (
            <EmptyState
              icon="cloud-offline"
              title="The search didn’t work"
              body={found.error.message}
            >
              <Button title="Try again" onPress={() => void found.again()} />
            </EmptyState>
          ) : !d ? (
            <ActivityIndicator color={c.accent} />
          ) : !some ? (
            <EmptyState
              icon="search"
              title={d.partial ? 'The search took too long' : 'Nothing found'}
              body={
                d.partial
                  ? 'Try a more exact word, or a filter.'
                  : 'Try another word or fewer filters.'
              }
            />
          ) : (
            <>
              {d.partial ? (
                <Text variant="label" tone="muted">
                  Some of it took too long, so there may be more. Try a more exact word.
                </Text>
              ) : null}
              {HUB_SEARCH_TYPES.map((t) => {
                const part = d[t.id];
                if (!part?.items.length) return null;
                return (
                  <View key={t.id} style={{ gap: space.sm }}>
                    {kind ? null : (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text variant="heading" accessibilityRole="header">
                          {t.label}
                        </Text>
                        {part.next !== null ? (
                          <Text
                            variant="label"
                            tone="accent"
                            accessibilityRole="button"
                            accessibilityLabel={`See all: ${t.label}`}
                            onPress={() => setType(t.id)}
                          >
                            See all
                          </Text>
                        ) : null}
                      </View>
                    )}
                    <Results kind={t.id} d={d} />
                    {kind && part.next !== null ? (
                      <Button
                        title="Show more"
                        kind="quiet"
                        busy={found.loadingMore}
                        onPress={() => void found.loadMore()}
                      />
                    ) : null}
                  </View>
                );
              })}
            </>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}
export default withSection('channels', Search);

function Results({ kind, d }: { kind: HubSearchType; d: HubSearchResult }) {
  const c = useTheme().theme.colors;
  /** Newer copies of posts someone reacted to here; null = gone. */
  const [fresh, setFresh] = useState<Record<string, HubPost | null>>({});
  useEffect(() => setFresh({}), [d]);
  const onChange = useCallback(
    (id: string, p: HubPost | null) => setFresh((m) => ({ ...m, [id]: p })),
    [],
  );
  if (kind === 'channels')
    return d.channels!.items.map((x) => <ChannelCard key={x.channelId} channel={x} />);
  if (kind === 'posts' || kind === 'announcements')
    return d[kind]!.items.map((p) =>
      fresh[p.postId] === null ? null : (
        <HubPostCard key={p.postId} post={fresh[p.postId] ?? p} onChange={onChange} />
      ),
    );
  if (kind === 'events')
    return d.events!.items.map((e) => (
      <EventCard key={e.eventId} e={e} onOpen={() => openEvent(e.eventId)} />
    ));
  if (kind === 'library')
    return (
      <HubCard style={{ padding: 0, overflow: 'hidden' }}>
        {d.library!.items.map((x) => (
          <LibraryRow key={x.itemId} item={x} placed />
        ))}
      </HubCard>
    );
  if (kind === 'topics')
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {d.topics!.items.map((t) => (
          <PillButton
            key={t.tag}
            title={`#${t.tag} · ${count(t.posts, 'post')}`}
            onPress={() => openTag(t.tag)}
          />
        ))}
      </View>
    );
  const row = (
    key: string,
    face: ReactNode,
    title: ReactNode,
    under: string,
    onPress?: () => void,
  ) => (
    <Pressable
      key={key}
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={[styles.row, { borderBottomColor: c.border }]}
    >
      {face}
      <View style={{ flex: 1 }}>
        {title}
        <Text variant="meta" tone="subtle" numberOfLines={2}>
          {under}
        </Text>
      </View>
    </Pressable>
  );
  return (
    <HubCard style={{ paddingVertical: 0 }}>
      {kind === 'comments'
        ? d.comments!.items.map(({ comment: x, post }) =>
            row(
              x.commentId,
              <PersonFace person={x.author} size={32} />,
              <Text numberOfLines={3}>{x.text}</Text>,
              `${x.author.name} in ${post.channel.name}, ${shortAgo(x.createdAt)}`,
              () => openPost(post.postId, x.commentId),
            ),
          )
        : kind === 'people'
          ? d.people!.items.map((p) =>
              row(
                p.userId,
                <PersonFace person={p} size={36} />,
                <PersonLink userId={p.userId} name={p.name} variant="label" />,
                p.title ?? '',
              ),
            )
          : kind === 'files'
            ? d.files!.items.map((x) => (
                <View key={x.postId + x.attachmentId}>
                  {row(
                    x.attachmentId,
                    <Ionicons name={iconFor(x.mimeType)} size={24} color={c.accent} />,
                    <Text numberOfLines={1}>{x.fileName}</Text>,
                    `${formatBytes(x.sizeBytes)} · ${x.author.name} in ${x.channel.name}, ${shortAgo(x.at)}`,
                    x.url
                      ? () => void tryTo(Linking.openURL(x.url!), 'Couldn’t open the file')
                      : undefined,
                  )}
                  <Text
                    variant="label"
                    tone="accent"
                    accessibilityRole="button"
                    accessibilityLabel={`Open the post with ${x.fileName}`}
                    onPress={() => openPost(x.postId)}
                    style={{ paddingVertical: space.sm }}
                  >
                    Open post
                  </Text>
                </View>
              ))
            : d.social!.items.map((s, i) =>
                row(
                  s.socialPostId ?? s.postId ?? String(i),
                  <View style={{ flexDirection: 'row', gap: 2 }}>
                    {s.platforms.slice(0, 2).map((p) => (
                      <PlatformMark key={p} id={p} size={26} />
                    ))}
                  </View>,
                  <Text numberOfLines={3}>{s.text || 'A post without words'}</Text>,
                  new Date(s.at).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  }),
                  () =>
                    s.postId
                      ? openPost(s.postId)
                      : router.push({
                          pathname: '/channels/social',
                          params: { post: s.socialPostId ?? '' },
                        } as Href),
                ),
              )}
    </HubCard>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
