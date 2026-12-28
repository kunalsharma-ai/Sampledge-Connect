import {
  liveAudienceLabel,
  liveCategoryLabel,
  liveCount,
  type LiveCommunityRoom,
  type LivePast,
  type LiveSetup,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../../components/Button';
import {
  CATEGORY_LOOK,
  LiveBadge,
  LiveSheet,
  StagePill,
  LiveOffline,
} from '../../../components/live/LiveBits';
import {
  EventCard,
  ListState,
  LiveSection,
  PastRow,
  liveTo,
  roomTimes,
} from '../../../components/live/LiveCards';
import { PersonLine, useKnownPeople } from '../../../components/live/LivePeoplePick';
import { RoomPosts, RoomSheet } from '../../../components/live/LiveRooms';
import { useShareLive } from '../../../components/live/LiveStage';
import { ModeratorList } from '../../../components/live/LiveTogether';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { confirmThen } from '../../../lib/confirm';
import {
  useAttempt,
  useLiveData,
  useLiveLater,
  useLiveQueued,
  useLiveSend,
} from '../../../state/useLive';
import { radius, space } from '../../../theme/themes';
import { withSection } from '../../../ui/section';

function CommunityRoom() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const got = useLiveData<LiveCommunityRoom>(`/rooms/${id}`, 30_000);
  const past = useLiveData<{ items: LivePast[] }>(`/rooms/${id}/past`);
  const setup = useLiveData<LiveSetup>('/setup');
  const known = useKnownPeople();
  const send = useLiveSend();
  const later = useLiveLater();
  const queued = useLiveQueued().findLast((a) => a.path.endsWith(`/rooms/${id}/follow`));
  const share = useShareLive();
  const { error, run } = useAttempt();
  const [open, setOpen] = useState<'edit' | 'mods' | null>(null);
  // A follow that waits for a connection shows here already.
  const r = got.data && queued ? { ...got.data, following: queued.method === 'PUT' } : got.data;
  if (!r)
    return (
      <Screen edges={['bottom']}>
        <ListState of={got} what="this room" />
      </Screen>
    );
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: r.name }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <LiveOffline />
        <LinearGradient colors={CATEGORY_LOOK[r.category]} style={styles.hero}>
          <View style={styles.wrap}>
            <Text variant="title" style={{ color: '#fff', flex: 1 }}>
              {r.name}
            </Text>
            {r.liveId ? <LiveBadge /> : null}
          </View>
          {r.description ? <Text style={{ color: '#fff' }}>{r.description}</Text> : null}
          <Text variant="label" style={{ color: '#fff' }}>
            {liveCategoryLabel(r.category)}, {liveAudienceLabel(r.audience)},{' '}
            {liveCount(r.followers)} following, {r.sessions}{' '}
            {r.sessions === 1 ? 'broadcast' : 'broadcasts'} so far
          </Text>
          <Text variant="label" style={{ color: '#fff' }}>
            {roomTimes(r)}
          </Text>
          <View style={styles.wrap}>
            {r.liveId ? (
              <StagePill
                main
                icon="radio"
                title="Watch now"
                onPress={() => liveTo.watch(r.liveId!)}
              />
            ) : r.mayHost ? (
              <StagePill
                main
                icon="radio"
                title="Go live in this room"
                onPress={() =>
                  liveTo.go({ room: id, ...(r.next?.isHost ? { event: r.next.eventId } : {}) })
                }
              />
            ) : null}
            {r.isOwner ? null : (
              <StagePill
                title={r.following ? 'Unfollow' : 'Follow'}
                onPress={() =>
                  void run(() =>
                    later(
                      r.following ? 'DELETE' : 'PUT',
                      `/rooms/${id}/follow`,
                      `${r.following ? 'Unfollow' : 'Follow'} “${r.name}”`,
                    ),
                  )
                }
              />
            )}
            <StagePill title="Share" onPress={() => share(id, r.name)} />
            {r.isOwner ? (
              <>
                <StagePill title="Moderators" onPress={() => setOpen('mods')} />
                <StagePill title="Change" onPress={() => setOpen('edit')} />
                <StagePill
                  title="Delete"
                  onPress={() =>
                    confirmThen(
                      `Delete ${r.name}?`,
                      'Its discussion and planned broadcasts are erased for everyone. This can’t be undone.',
                      'Delete',
                      () =>
                        void run(async () => {
                          await send('DELETE', `/rooms/${id}`);
                          if (router.canGoBack()) router.back();
                          else router.replace('/live');
                        }),
                    )
                  }
                />
              </>
            ) : null}
          </View>
        </LinearGradient>
        {error ? <Text tone="danger">{error}</Text> : null}
        {r.next ? (
          <LiveSection title="Next">
            <EventCard event={r.next} />
          </LiveSection>
        ) : null}
        <RoomPosts id={id} />
        <LiveSection title="Who runs it">
          <View>
            <PersonLine person={r.owner} note="Owner" />
            {r.moderators.map((m) => (
              <PersonLine key={m.person.userId} person={m.person} note="Moderator" />
            ))}
          </View>
        </LiveSection>
        <LiveSection title="Earlier">
          {past.data?.items.length ? (
            <View>
              {past.data.items.map((p) => (
                <PastRow key={p.liveId} past={p} />
              ))}
            </View>
          ) : (
            <Text tone="muted">Broadcasts of this room appear here.</Text>
          )}
        </LiveSection>
      </ScrollView>
      {open === 'edit' && setup.data ? (
        <RoomSheet
          room={r}
          setup={setup.data}
          onClose={() => setOpen(null)}
          onSaved={() => setOpen(null)}
        />
      ) : null}
      {open === 'mods' ? (
        <LiveSheet title="Moderators of this room" onClose={() => setOpen(null)}>
          <Text variant="meta" tone="muted">
            They can also start its broadcasts.
          </Text>
          {error ? <Text tone="danger">{error}</Text> : null}
          <ModeratorList
            list={r.moderators}
            people={known}
            onSet={(userId, rights) =>
              void run(() => send('PUT', `/rooms/${id}/moderators/${userId}`, { rights }))
            }
          />
          <Button title="Done" onPress={() => setOpen(null)} />
        </LiveSheet>
      ) : null}
    </Screen>
  );
}

export default withSection('live', CommunityRoom);

const styles = StyleSheet.create({
  hero: { borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
});
