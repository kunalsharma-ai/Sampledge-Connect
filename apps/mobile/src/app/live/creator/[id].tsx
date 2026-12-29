import { liveCategoryLabel, liveCount, type LiveCreator } from '@sampledge/contracts';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Avatar } from '../../../components/Avatar';
import { Button } from '../../../components/Button';
import {
  EventCard,
  ListState,
  LiveCard,
  LiveSection,
  PastRow,
  ReplayCard,
  RoomCard,
} from '../../../components/live/LiveCards';
import { BELL_ICON, BellSheet } from '../../../components/live/LiveSocial';
import { Tag, useMessagePerson } from '../../../components/NetworkBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useWorkspace } from '../../../state/AppProvider';
import { useAttempt, useLiveData } from '../../../state/useLive';
import { space } from '../../../theme/themes';
import { withSection } from '../../../ui/section';

/** Somebody's VibeLive page: what they broadcast, planned and recorded, as far as you may see it. */
function Creator() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { engine } = useWorkspace();
  const got = useLiveData<LiveCreator>(`/creators/${id}`, 30_000);
  const { message } = useMessagePerson();
  const { error, busy, run } = useAttempt();
  const [bell, setBell] = useState(false);
  const c = got.data;
  if (!c)
    return (
      <Screen edges={['bottom']}>
        <ListState of={got} what="this page" />
      </Screen>
    );
  const rel = c.relationship;
  const on = !!rel && (rel.following || rel.followRequested);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: c.person.displayName }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}>
        <View style={styles.head}>
          <Avatar name={c.person.displayName} uri={c.person.avatarUrl} size={88} />
          <Text variant="title">{c.person.displayName}</Text>
          <Text variant="meta" tone="muted">
            @{c.person.handle}
          </Text>
          {c.bio ? <Text style={{ textAlign: 'center' }}>{c.bio}</Text> : null}
          <Text variant="label" tone="muted">
            {liveCount(c.followers)} followers, {liveCount(c.following)} following, {c.broadcasts}{' '}
            {c.broadcasts === 1 ? 'broadcast' : 'broadcasts'}
          </Text>
          <View style={styles.wrap}>
            {c.badges.map((b) => (
              <Tag key={b.id} text={b.label} accent />
            ))}
            {c.categories.map((x) => (
              <Tag key={x} text={liveCategoryLabel(x)} />
            ))}
          </View>
          {c.badges.map((b) => (
            <Text key={b.id} variant="meta" tone="muted" style={{ textAlign: 'center' }}>
              {b.label}: {b.rule}
            </Text>
          ))}
        </View>
        {rel ? (
          <View style={styles.wrap}>
            <Button
              kind={on ? 'quiet' : 'primary'}
              busy={busy}
              title={rel.following ? 'Following' : rel.followRequested ? 'Requested' : 'Follow'}
              onPress={() =>
                void run(async () => {
                  await engine.netAct({
                    method: on ? 'DELETE' : 'PUT',
                    path: `/v1/network/follows/user/${id}`,
                    label: `${on ? 'Unfollow' : 'Follow'} ${c.person.displayName}`,
                    scopes: ['follows'],
                  });
                  await got.reload();
                })
              }
            />
            <Button
              kind="quiet"
              icon={BELL_ICON[c.bell]}
              title={c.bell === 'on' ? 'Alerts on' : c.bell === 'off' ? 'Alerts off' : 'Alerts'}
              onPress={() => setBell(true)}
            />
            {rel.canMessage ? (
              <Button kind="quiet" title="Message" onPress={() => void message(id)} />
            ) : null}
            <Button
              kind="quiet"
              title="Full profile"
              onPress={() => router.push({ pathname: '/network/person/[id]', params: { id } })}
            />
          </View>
        ) : null}
        {bell ? (
          <BellSheet
            host={c.person}
            bell={c.bell}
            onChange={() => setTimeout(() => void got.reload(), 300)}
            onClose={() => setBell(false)}
          />
        ) : null}
        {error ? <Text tone="danger">{error}</Text> : null}
        {c.live ? (
          <LiveSection title="Live now">
            <LiveCard live={c.live} />
          </LiveSection>
        ) : null}
        {c.upcoming.length ? (
          <LiveSection title="Coming up">
            {c.upcoming.map((e) => (
              <EventCard key={e.eventId} event={e} />
            ))}
          </LiveSection>
        ) : null}
        {c.replays.length ? (
          <LiveSection title="Replays">
            {c.replays.map((r) => (
              <ReplayCard key={r.replayId} replay={r} />
            ))}
          </LiveSection>
        ) : null}
        {c.rooms.length ? (
          <LiveSection title="Rooms">
            {c.rooms.map((r) => (
              <RoomCard key={r.roomId} room={r} />
            ))}
          </LiveSection>
        ) : null}
        {c.recent.length ? (
          <LiveSection title="Recent broadcasts">
            <View>
              {c.recent.map((p) => (
                <PastRow key={p.liveId} past={p} />
              ))}
            </View>
          </LiveSection>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

export default withSection('live', Creator);

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm },
});
