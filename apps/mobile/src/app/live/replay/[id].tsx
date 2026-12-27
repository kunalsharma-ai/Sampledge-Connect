import { liveDuration, type LiveReplay } from '@sampledge/contracts';
import { useEventListener } from 'expo';
import { Stack, useLocalSearchParams } from 'expo-router';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button } from '../../../components/Button';
import { ListState, liveDay, liveTo } from '../../../components/live/LiveCards';
import { ReplayDownload, useReplayLink } from '../../../components/live/LiveReplays';
import { PersonLine } from '../../../components/live/LivePeoplePick';
import { useShareLive } from '../../../components/live/LiveStage';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { useAttempt, useLiveData } from '../../../state/useLive';
import { radius, space } from '../../../theme/themes';
import { withSection } from '../../../ui/section';

/** Watching a recording; the server decides who may. */
function WatchReplay() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const got = useLiveData<LiveReplay>(`/replays/${id}`);
  const link = useReplayLink();
  const share = useShareLive();
  const { error, run } = useAttempt();
  const [url, setUrl] = useState<string | null>(null);
  const r = got.data;
  const ready = r?.state === 'ready';
  const open = useCallback(() => run(async () => setUrl(await link(id, false))), [run, link, id]);
  useEffect(() => {
    if (ready) void open();
  }, [ready, open]);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Replay' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
        {r ? (
          <>
            {url ? <Player url={url} onEnded={open} /> : null}
            {ready ? null : (
              <Text>
                {r.state === 'saving' ? 'The recording is being saved.' : 'The recording failed.'}
              </Text>
            )}
            {error ? <Text tone="danger">{error}</Text> : null}
            <Text variant="title">{r.title}</Text>
            <Text variant="meta" tone="muted">
              {liveDay(r.recordedAt)}, {liveDuration(r.durationSeconds)}
            </Text>
            <PersonLine person={r.host} />
            <Button
              kind="quiet"
              title={`${r.host.displayName}’s page`}
              onPress={() => liveTo.creator(r.host.userId)}
            />
            {r.audience !== 'private' ? (
              <Button
                kind="quiet"
                icon="share-social-outline"
                title="Share"
                onPress={() => share(id, r.title)}
              />
            ) : null}
            {ready && (r.allowDownload || r.isHost) ? <ReplayDownload replay={r} /> : null}
          </>
        ) : (
          <ListState of={got} what="this replay" />
        )}
      </ScrollView>
    </Screen>
  );
}

function Player({ url, onEnded }: { url: string; onEnded: () => Promise<boolean> }) {
  const at = useRef(0);
  const last = useRef(Date.now());
  const [failed, setFailed] = useState(false);
  const player = useVideoPlayer({ uri: url }, (p) => {
    p.timeUpdateEventInterval = 1;
    p.currentTime = at.current;
    p.play();
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (currentTime) at.current = currentTime;
  });
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status !== 'error') return;
    // The link runs out after a while; a new one continues at the same place.
    if (Date.now() - last.current < 10_000) return setFailed(true);
    last.current = Date.now();
    void onEnded();
  });
  return (
    <>
      <VideoView player={player} style={styles.video} contentFit="contain" nativeControls />
      {failed ? <Text tone="danger">This recording can’t be played here.</Text> : null}
    </>
  );
}

export default withSection('live', WatchReplay);

const styles = StyleSheet.create({
  video: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radius.md,
    backgroundColor: '#000',
  },
});
