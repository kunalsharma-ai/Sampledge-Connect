import type { LiveView } from '@sampledge/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { CallVideo } from '../../calls/CallVideo';
import { useWatching } from '../../calls/useLiveMedia';
import { Button } from '../../components/Button';
import { LiveCover, StageButton, StageNote } from '../../components/live/LiveBits';
import {
  DetailsSheet,
  LiveStage,
  ViewersSheet,
  useShareLive,
} from '../../components/live/LiveStage';
import { useMessagePerson } from '../../components/NetworkBits';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { useLiveRoom } from '../../state/useLive';

const back = () => (router.canGoBack() ? router.back() : router.replace('/live'));

/** Watching a broadcast (docs/vibelive.md). */
export default function WatchLive() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { engine } = useWorkspace();
  const room = useLiveRoom(id);
  const { live } = room;
  const own = !!live?.isHost && live.state !== 'ended';
  const inCall = !!engine.calls.state.current;
  const on = live?.state === 'live' && !own && !room.removed && !room.error && !inCall;
  const tv = useWatching(id, on);
  const share = useShareLive();
  const { message } = useMessagePerson();
  const [open, setOpen] = useState<'viewers' | 'details' | null>(null);

  // Your own link: back to your broadcast, not a viewer of yourself.
  useEffect(() => {
    if (own) router.replace({ pathname: '/live/new', params: { continue: id } });
  }, [own, id]);

  if (!live || own || room.error || room.removed || live.state !== 'live' || inCall)
    return (
      <View style={styles.closed}>
        <StageNote>
          <Text variant="heading" style={styles.white}>
            {room.removed
              ? 'The host removed you from this broadcast'
              : live?.state === 'ended'
                ? 'This broadcast has ended'
                : room.error
                  ? 'This broadcast can’t be opened'
                  : inCall
                    ? 'End your call first, then watch'
                    : 'Opening the broadcast'}
          </Text>
          {room.error ? (
            <Text style={styles.white}>
              It may have ended, or it is only for certain people. {room.error}
            </Text>
          ) : null}
          <Button title="Back to VibeLive" onPress={back} />
        </StageNote>
      </View>
    );

  const rel = live.relationship;
  const follows = !!(rel?.following || rel?.followRequested);
  const follow = async () => {
    await engine.netAct({
      method: follows ? 'DELETE' : 'PUT',
      path: `/v1/network/follows/user/${live.host.userId}`,
      label: `${follows ? 'Unfollow' : 'Follow'} ${live.host.displayName}`,
      scopes: ['follows'],
    });
    room.setLive({
      ...live,
      relationship: rel ? { ...rel, following: !follows, followRequested: false } : rel,
    });
    // A private account answers with a request instead: read what it became.
    setTimeout(
      () => void engine.live<LiveView>('GET', `/${id}`).then(room.setLive, () => undefined),
      1_500,
    );
  };

  return (
    <>
      <LiveStage
        room={room}
        picture={
          <View style={StyleSheet.absoluteFill}>
            {tv.picture ? (
              <CallVideo
                video={tv.picture}
                fit={live.orientation === 'portrait' ? 'cover' : 'contain'}
              />
            ) : (
              <LiveCover live={live} dim />
            )}
          </View>
        }
        note={
          tv.error ? (
            <StageNote icon="alert-circle-outline">
              <Text style={styles.white}>{tv.error}</Text>
              <Button title="Try again" onPress={tv.retry} />
            </StageNote>
          ) : live.hostAwayUntil ? (
            <StageNote icon="cloud-offline-outline">
              The host lost their connection. The broadcast continues when they are back.
            </StageNote>
          ) : live.paused ? (
            <StageNote icon="pause-circle-outline">
              The host paused the broadcast for a moment.
            </StageNote>
          ) : tv.link !== 'on' ? (
            <StageNote>
              {tv.link === 'lost' ? 'Your connection dropped. Reconnecting' : 'Connecting'}
            </StageNote>
          ) : null
        }
        end={
          <>
            {rel?.canFollow ? (
              <Pressable
                onPress={() => void follow()}
                accessibilityRole="button"
                style={[styles.follow, follows && styles.following]}
              >
                <Text variant="label" style={{ color: follows ? '#fff' : '#0b1220' }}>
                  {rel.followRequested ? 'Requested' : rel.following ? 'Following' : 'Follow'}
                </Text>
              </Pressable>
            ) : null}
            <StageButton icon="close" label="Leave" onPress={back} />
          </>
        }
        tools={(report) => (
          <>
            <StageButton
              icon={tv.silent ? 'volume-mute' : 'volume-high'}
              label={tv.silent ? 'Sound on' : 'Sound off'}
              off={tv.silent}
              onPress={() => tv.setSilent(!tv.silent)}
            />
            <StageButton icon="share-social-outline" label="Share" onPress={() => share(live)} />
            <StageButton
              icon="information-circle-outline"
              label="About this broadcast"
              onPress={() => setOpen('details')}
            />
            {live.allow.audienceList ? (
              <StageButton
                icon="people-outline"
                label="Audience"
                onPress={() => setOpen('viewers')}
              />
            ) : null}
            {rel?.canMessage ? (
              <StageButton
                icon="chatbubble-outline"
                label={`Message ${live.host.displayName}`}
                onPress={() => void message(live.host.userId)}
              />
            ) : null}
            <StageButton
              icon="flag-outline"
              label="Report broadcast"
              onPress={() =>
                report({ targetType: 'live', targetId: live.liveId, name: live.host.displayName })
              }
            />
          </>
        )}
      />
      {open === 'viewers' ? <ViewersSheet live={live} onClose={() => setOpen(null)} /> : null}
      {open === 'details' ? <DetailsSheet live={live} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  closed: { flex: 1, backgroundColor: '#12081f' },
  follow: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#fff',
  },
  following: { backgroundColor: 'rgba(20,24,34,0.72)' },
  white: { color: '#fff', textAlign: 'center' },
});
