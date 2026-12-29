import type { HubPerson, HubReaderList, HubReaders } from '@sampledge/contracts';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { dayTime } from '../../components/community/HubAnnouncements';
import { PersonFace, PillTabs, count, tryTo } from '../../components/community/HubBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useHubActions, useHubPost, useHubReaders } from '../../state/useCommunityHub';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

const LABEL: Record<HubReaderList, string> = {
  waiting: 'Not confirmed',
  confirmed: 'Confirmed',
  unread: 'Not read',
  read: 'Read',
};

/** Who has read or confirmed an announcement, and a reminder for the others. */
function Readers() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const { data: post, missing } = useHubPost(id);
  const [chosen, setList] = useState<HubReaderList | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const mustAck = !!post?.announcement?.mustAck;
  const list = chosen ?? (mustAck ? 'waiting' : 'unread');
  const got = useHubReaders(post ? id : null, list, q.trim());
  // The numbers stay while another list or name loads, so typing goes on.
  const kept = useRef<HubReaders | null>(null);
  if (got.data) kept.current = got.data;
  const page = kept.current;
  if (!post || !page)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Who has read it' }} />
        {missing || got.missing ? (
          <EmptyState icon="people" title="Couldn’t load this" body="It needs a connection." />
        ) : (
          <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
        )}
      </Screen>
    );
  const n = page.counts;
  const done = mustAck ? n.confirmed : n.read;
  const left = n.asked - done;
  const share = n.asked ? Math.round((done / n.asked) * 100) : 0;
  const numbers: Record<HubReaderList, number> = {
    waiting: n.asked - n.confirmed,
    confirmed: n.confirmed,
    unread: n.asked - n.read,
    read: n.read,
  };
  const tabs: HubReaderList[] = mustAck
    ? ['waiting', 'confirmed', 'unread', 'read']
    : ['unread', 'read'];
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Who has read it' }} />
      <FlatList<HubPerson & { at: string | null }>
        data={got.items ?? []}
        keyExtractor={(p) => p.userId}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: space.xl }}
        onEndReached={() => void got.loadMore()}
        ListHeaderComponent={
          <View style={{ gap: space.md, paddingVertical: space.md }}>
            <View style={{ paddingHorizontal: space.lg, gap: 6 }}>
              <Text variant="bodyStrong">
                {done} of {n.asked} {mustAck ? 'confirmed' : 'have read it'} · {share}%
              </Text>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceSunken }}>
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    width: `${share}%`,
                    backgroundColor: c.success,
                  }}
                />
              </View>
            </View>
            <PillTabs
              label="Readers"
              value={list}
              onChange={setList}
              tabs={tabs.map((key) => ({ key, label: `${LABEL[key]} ${numbers[key]}` }))}
            />
            <View style={{ paddingHorizontal: space.lg }}>
              <Field label="Find a person" value={q} onChangeText={setQ} />
            </View>
          </View>
        }
        renderItem={({ item: p }) => (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              paddingHorizontal: space.lg,
              paddingVertical: space.sm,
            }}
          >
            <PersonFace person={p} size={38} />
            <View style={{ flex: 1 }}>
              <Text variant="label">{p.name}</Text>
              {p.at || p.title ? (
                <Text variant="meta" tone="muted">
                  {p.at ? dayTime(p.at) : p.title}
                </Text>
              ) : null}
            </View>
          </View>
        )}
        ListEmptyComponent={
          got.items ? (
            <Text tone="subtle" style={{ textAlign: 'center', padding: space.lg }}>
              Nobody here.
            </Text>
          ) : (
            <ActivityIndicator color={c.accent} />
          )
        }
      />
      {left > 0 && !post.announcement?.expired ? (
        <View style={{ padding: space.md, gap: space.sm }}>
          <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
            {page.remindAgainAt
              ? `You can send another reminder from ${new Date(page.remindAgainAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.`
              : 'Everyone who is left gets one notification.'}
          </Text>
          <Button
            title={`Remind ${count(left, 'person', 'people')}`}
            busy={busy}
            disabled={!!page.remindAgainAt || busy}
            onPress={() => {
              setBusy(true);
              void tryTo(act.remind(id), 'Couldn’t send the reminder')
                .then(() => got.reload())
                .finally(() => setBusy(false));
            }}
          />
        </View>
      ) : null}
    </Screen>
  );
}
export default withSection('channels', Readers);
