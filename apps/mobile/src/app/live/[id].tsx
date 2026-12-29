import { LIVE_SAVING, type LiveOpen, type LiveView } from '@sampledge/contracts';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CallVideo } from '../../calls/CallVideo';
import { useBroadcast, useWatching } from '../../calls/useLiveMedia';
import { Button } from '../../components/Button';
import { DeviceButtons, deviceTools, useAway } from '../../components/live/DeviceButtons';
import {
  LiveCover,
  LiveSheet,
  StageButton,
  StageHint,
  StageNote,
  WeakHost,
} from '../../components/live/LiveBits';
import { LiveGrid } from '../../components/live/LiveGrid';
import { LiveEffectsButton } from '../../components/live/LiveEffects';
import { AskAtDoor, BELL_ICON, BellSheet, useDoor } from '../../components/live/LiveSocial';
import {
  DetailsSheet,
  LiveStage,
  ViewersSheet,
  useShareLive,
  useStageTools,
} from '../../components/live/LiveStage';
import { GuestOffer } from '../../components/live/LiveTogether';
import { SmallButton, useMessagePerson } from '../../components/NetworkBits';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { useAttempt, useLeft, useLiveRoom, useLiveSend, type LiveRoom } from '../../state/useLive';

const back = () => (router.canGoBack() ? router.back() : router.replace('/live'));

/** One address for all of VibeLive: a broadcast opens here, a plan, room or replay on its page. */
export default function OpenLive() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { engine } = useWorkspace();
  const [live, setLive] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    setLive(null);
    void engine
      .live<LiveOpen>('GET', `/open/${encodeURIComponent(id)}`)
      // Offline or refused: the broadcast's own screen says why.
      .catch((): LiveOpen => ({ what: 'live', id }))
      .then((o) => {
        if (!on) return;
        if (o.what === 'live') setLive(o.id);
        else router.replace(`/live/${o.what}/${o.id}` as Href);
      });
    return () => {
      on = false;
    };
  }, [engine, id]);
  return live ? <WatchLive id={live} /> : <Closed title="Opening the broadcast" />;
}

function Closed({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.closed}>
      <StageNote>
        <Text variant="heading" style={styles.white}>
          {title}
        </Text>
        {children}
        <Button title="Back to Vibe Live" onPress={back} />
      </StageNote>
    </View>
  );
}

function WatchLive({ id }: { id: string }) {
  const { engine } = useWorkspace();
  const room = useLiveRoom(id);
  const { live } = room;
  const own = !!live?.isHost && live.state !== 'ended';
  const inCall = !!engine.calls.state.current;
  /** Going on screen, or on it already, from this phone. */
  const [stage, setStage] = useState(false);

  // Your own link: back to your broadcast, not a viewer of yourself.
  useEffect(() => {
    if (own) router.replace({ pathname: '/live/new', params: { continue: id } });
  }, [own, id]);

  if (!live || own || room.error || room.removed || live.state !== 'live' || inCall)
    return (
      <Closed
        title={
          room.removed
            ? 'The host removed you from this broadcast'
            : live?.state === 'ended'
              ? 'This broadcast has ended'
              : room.error
                ? 'This broadcast can’t be opened'
                : inCall
                  ? 'End your call first, then watch'
                  : room.away
                    ? 'No connection right now'
                    : 'Opening the broadcast'
        }
      >
        {room.away && !room.error ? (
          <Text style={styles.white}>
            The broadcast opens by itself when you are connected again.
          </Text>
        ) : null}
        {room.error ? (
          <>
            <Text style={styles.white}>
              It may have ended, or it is only for certain people. {room.error}
            </Text>
            <AskAtDoor liveId={id} />
          </>
        ) : null}
      </Closed>
    );
  if (live.me.registerFor)
    return <Register room={room} live={live} eventId={live.me.registerFor} />;
  return stage ? (
    <OnScreen room={room} live={live} onDone={() => setStage(false)} />
  ) : (
    <Watching room={room} live={live} onReady={() => setStage(true)} />
  );
}

function Register({ room, live, eventId }: { room: LiveRoom; live: LiveView; eventId: string }) {
  const send = useLiveSend();
  const { error, busy, run } = useAttempt();
  return (
    <Closed title={live.title}>
      <Text style={styles.white}>This broadcast is for people who registered.</Text>
      {error ? <Text style={styles.white}>{error}</Text> : null}
      <Button
        title="Register and watch"
        busy={busy}
        onPress={() =>
          void run(async () => {
            await send('POST', `/events/${eventId}/me`, { going: true });
            room.setLive(await send<LiveView>('GET', `/${live.liveId}`));
          })
        }
      />
    </Closed>
  );
}

/** Follow and leave, top right. */
function Corner({ room, live }: { room: LiveRoom; live: LiveView }) {
  const { engine } = useWorkspace();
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
      () =>
        void engine.live<LiveView>('GET', `/${live.liveId}`).then(room.setLive, () => undefined),
      1_500,
    );
  };
  return (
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
  );
}

function hostNote(live: LiveView) {
  return live.hostAwayUntil ? (
    <StageNote icon="cloud-offline-outline">
      The host lost their connection. The broadcast continues when they are back.
    </StageNote>
  ) : live.paused ? (
    <StageNote icon="pause-circle-outline">The host paused the broadcast for a moment.</StageNote>
  ) : null;
}

function Watching({
  room,
  live,
  onReady,
}: {
  room: LiveRoom;
  live: LiveView;
  onReady: () => void;
}) {
  const send = useLiveSend();
  const tv = useWatching(live.liveId, true);
  const share = useShareLive();
  const { message } = useMessagePerson();
  const { error, run } = useAttempt();
  const [open, setOpen] = useState<'viewers' | 'details' | 'saving' | 'bell' | null>(null);
  const stage = useStageTools(live, room.setLive);
  const door = useDoor(live);
  const asked = door.data?.asked.length ?? 0;
  const { guest } = live.me;
  const seen = Object.values(tv.people).some((p) => p.camera || p.screen);
  return (
    <>
      <LiveStage
        room={room}
        picture={
          <View style={StyleSheet.absoluteFill}>
            {seen || live.stage.length ? (
              <LiveGrid live={live} people={tv.people} />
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
          ) : (
            (hostNote(live) ??
            (tv.link !== 'on' ? (
              <StageNote>
                {tv.link === 'lost' ? 'Your connection dropped. Reconnecting' : 'Connecting'}
              </StageNote>
            ) : error ? (
              <StageNote icon="alert-circle-outline">{error}</StageNote>
            ) : tv.guarded || tv.saving === 'sound' ? (
              <StageHint
                action={{ title: 'Show the picture', onPress: () => tv.setSaving('auto') }}
              >
                {tv.guarded
                  ? 'Your connection is weak, so you only hear the sound. The picture comes back by itself.'
                  : 'Sound only'}
              </StageHint>
            ) : null))
          )
        }
        end={<Corner room={room} live={live} />}
        cards={<GuestOffer live={live} setLive={room.setLive} onScreen={false} onReady={onReady} />}
        tools={(report) => [
          ...(live.maxGuests &&
          (live.allow.guestRequests || guest === 'asked') &&
          (guest === 'none' || guest === 'asked')
            ? [
                {
                  icon: 'hand-left-outline' as const,
                  caption: guest === 'asked' ? 'Asked' : 'Join in',
                  label: guest === 'asked' ? 'Stop asking to join' : 'Ask to join on screen',
                  off: guest === 'asked',
                  onPress: () =>
                    void run(async () =>
                      room.setLive(
                        await send<LiveView>(
                          guest === 'asked' ? 'DELETE' : 'PUT',
                          `/${live.liveId}/stage/request`,
                        ),
                      ),
                    ),
                },
              ]
            : []),
          {
            icon: 'share-social-outline',
            caption: 'Share',
            label: 'Share',
            onPress: () => share(live.liveId, live.title),
          },
          ...(live.allow.audienceList || live.me.rights.includes('viewers')
            ? [
                {
                  icon: 'people-outline' as const,
                  caption: 'Audience',
                  label: asked ? `Audience, ${asked} asking to watch` : 'Audience',
                  count: asked,
                  onPress: () => setOpen('viewers'),
                },
              ]
            : []),
          ...stage.tools,
          {
            icon: tv.silent ? 'volume-mute' : 'volume-high',
            caption: 'Sound',
            label: tv.silent ? 'Sound on' : 'Sound off',
            off: tv.silent,
            onPress: () => tv.setSilent(!tv.silent),
          },
          {
            icon: BELL_ICON[live.bell ?? 'default'],
            caption: 'Alerts',
            label: `Alerts when ${live.host.displayName} goes live`,
            onPress: () => setOpen('bell'),
          },
          {
            icon: 'speedometer-outline',
            caption: 'Data',
            label: 'Picture and data',
            off: tv.saving !== 'auto',
            onPress: () => setOpen('saving'),
          },
          {
            icon: 'information-circle-outline',
            caption: 'About',
            label: 'About this broadcast',
            onPress: () => setOpen('details'),
          },
          ...(live.relationship?.canMessage
            ? [
                {
                  icon: 'chatbubble-outline' as const,
                  caption: 'Message',
                  label: `Message ${live.host.displayName}`,
                  onPress: () => void message(live.host.userId),
                },
              ]
            : []),
          {
            icon: 'flag-outline',
            caption: 'Report',
            label: 'Report broadcast',
            danger: true,
            onPress: () =>
              report({ targetType: 'live', targetId: live.liveId, name: live.host.displayName }),
          },
        ]}
      />
      {stage.sheets}
      {open === 'bell' ? (
        <BellSheet
          host={live.host}
          bell={live.bell ?? 'default'}
          onChange={(bell) => room.setLive({ ...live, bell })}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open === 'saving' ? (
        <LiveSheet title="Picture and data" onClose={() => setOpen(null)}>
          {LIVE_SAVING.map((s) => (
            <Button
              key={s.id}
              kind={tv.saving === s.id ? 'primary' : 'quiet'}
              title={s.label}
              onPress={() => {
                tv.setSaving(s.id);
                setOpen(null);
              }}
            />
          ))}
          <Text variant="meta" tone="muted">
            Automatic takes the best picture your connection can carry. Data saver takes a small
            one. Sound only is for very weak connections.
          </Text>
        </LiveSheet>
      ) : null}
      {open === 'viewers' ? (
        <ViewersSheet live={live} door={door} onClose={() => setOpen(null)} />
      ) : null}
      {open === 'details' ? <DetailsSheet live={live} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/** On screen with the host: camera and microphone are looked at before anybody else sees them. */
function OnScreen({ room, live, onDone }: { room: LiveRoom; live: LiveView; onDone: () => void }) {
  const { selfId } = useWorkspace();
  const send = useLiveSend();
  const host = useBroadcast('480p', true);
  const { error, run } = useAttempt();
  const [agree, setAgree] = useState(false);
  const { phase, allowed } = host;
  useAway(host);
  const place = live.stage.find((s) => s.person.userId === selfId);
  const may = place
    ? { mic: place.mic, cam: place.cam, screen: place.screen }
    : { mic: true, cam: true, screen: false };
  const { mic, cam, screen } = may;
  useEffect(() => {
    if (phase === 'live' && place) void allowed({ mic, cam, screen });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when one of these changes
  }, [phase, !!place, mic, cam, screen]);
  useEffect(() => {
    if (phase === 'ended') onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, [phase]);
  // Nobody stays on screen without seeing it: closing this takes you off.
  const on = useRef(false);
  on.current = phase === 'live';
  useEffect(
    () => () => {
      if (on.current) void send('POST', `/${live.liveId}/stage/leave`).catch(() => undefined);
    },
    [send, live.liveId],
  );
  const left = useLeft(place?.until ?? null);
  const stage = useStageTools(live, room.setLive);

  if (phase !== 'live') {
    const recording = !!live.recording;
    return (
      <SafeAreaView style={styles.check}>
        <Text variant="title" style={{ color: '#fff' }}>
          Check your camera and microphone
        </Text>
        <Text style={{ color: '#d7dbe4' }}>
          Everyone watching {live.host.displayName} sees and hears you once you join.
        </Text>
        <View style={styles.preview}>
          {host.picture && host.camOn ? (
            <CallVideo video={host.picture} mirror={host.front} />
          ) : (
            <StageNote icon="videocam-off-outline">
              <Text style={styles.white}>{host.mediaError ?? 'Your camera is off'}</Text>
              {host.mediaError ? (
                <SmallButton title="Try again" onPress={() => void host.open()} />
              ) : null}
            </StageNote>
          )}
          <View style={styles.devices}>
            <DeviceButtons host={host} />
          </View>
        </View>
        {recording ? (
          <View style={styles.agree}>
            <Text style={{ color: '#fff', flex: 1 }}>
              I agree to be recorded. I can take this back at any time; the recording then stops.
            </Text>
            <Switch
              value={agree}
              onValueChange={setAgree}
              accessibilityLabel="I agree to be recorded"
            />
          </View>
        ) : null}
        {error ? <Text style={{ color: '#FFC2CF' }}>{error}</Text> : null}
        <Button
          title="Join on screen"
          busy={phase === 'connecting'}
          disabled={(recording && !agree) || (!host.camOn && !host.micOn)}
          onPress={() => void run(() => host.joinAsGuest(live.liveId, agree))}
        />
        <StageButton icon="close" label="Not now" onPress={onDone} />
      </SafeAreaView>
    );
  }
  return (
    <>
      <LiveStage
        room={room}
        picture={
          <LiveGrid
            live={live}
            people={host.people}
            me={{
              userId: selfId,
              mirror: host.front,
              sharing: host.sharing,
              media: {
                camera: host.camOn && cam ? (host.picture ?? undefined) : undefined,
                mic: host.micOn && mic,
              },
            }}
          />
        }
        note={
          host.link === 'elsewhere' ? (
            <StageNote icon="cloud-offline-outline">
              <Text style={styles.white}>You are on screen from another device now.</Text>
              <Button title="Just watch" onPress={onDone} />
            </StageNote>
          ) : host.link !== 'on' ? (
            <StageNote icon="cloud-offline-outline">
              Your connection dropped. Reconnecting
            </StageNote>
          ) : error ? (
            <StageNote icon="alert-circle-outline">{error}</StageNote>
          ) : (
            (hostNote(live) ??
            (host.weak ? (
              <WeakHost camOn={host.camOn && cam} camOff={() => void host.setCam(false)} />
            ) : null))
          )
        }
        end={<Corner room={room} live={live} />}
        cards={<GuestOffer live={live} setLive={room.setLive} onScreen onReady={() => undefined} />}
        lead={<LiveEffectsButton where="stage" />}
        tools={() => [
          ...deviceTools(host, may, (e) => void run(() => Promise.reject(e))),
          {
            icon: 'exit-outline',
            caption: 'Step down',
            danger: true,
            label: place?.until
              ? `Leave the screen and keep watching, ${left} seconds left`
              : 'Leave the screen and keep watching',
            onPress: () => void host.leaveAsGuest(),
          },
          ...stage.tools,
        ]}
      />
      {stage.sheets}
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
  check: { flex: 1, gap: 12, padding: 16, backgroundColor: '#12081f' },
  preview: {
    flex: 1,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#05070d',
  },
  devices: {
    position: 'absolute',
    bottom: 12,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  agree: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
