import {
  LIVE_AUDIENCES,
  LIVE_CATEGORIES,
  LIVE_COUNTDOWN_SECONDS,
  LIVE_COVER_MAX_BYTES,
  LIVE_DESCRIPTION_MAX,
  LIVE_INVITE_MAX,
  LIVE_TITLE_MAX,
  LIVE_VIDEO,
  LIVE_MODES,
  uuidv7,
  type CreateLiveRequest,
  type LiveAudience,
  type LiveCategory,
  type LiveCommunityRoom,
  type LiveEvent,
  type LiveQuality,
  type LiveJoin,
  type LiveSetup,
  type LiveView,
  liveMilestones,
} from '@sampledge/contracts';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Image, Modal, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { CallVideo } from '../../calls/CallVideo';
import { useBroadcast } from '../../calls/useLiveMedia';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import {
  LiveCover,
  LiveSheet,
  StageCard,
  StagePill,
  StageButton,
  StageNote,
  SummaryCard,
  Dropped,
  WeakHost,
} from '../../components/live/LiveBits';
import { AchievementSheet, type LiveAchievement } from '../../components/live/LiveAchievement';
import {
  DeviceButtons,
  deviceTools,
  useAway,
  type Broadcast,
} from '../../components/live/DeviceButtons';
import { LiveEffectsButton } from '../../components/live/LiveEffects';
import { LiveGrid } from '../../components/live/LiveGrid';
import { LivePeoplePick } from '../../components/live/LivePeoplePick';
import {
  LiveStage,
  SettingsSheet,
  ViewersSheet,
  useShareLive,
  useStageTools,
} from '../../components/live/LiveStage';
import { InviteWatchSheet, PulseSheet, useDoor } from '../../components/live/LiveSocial';
import { Empty, Field, SmallButton, netErrorText } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { useLiveData, useLiveRoom, useLiveSend } from '../../state/useLive';
import { radius, space } from '../../theme/themes';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

const leave = () => router.replace('/live' as Href);

/** Going live from the phone (docs/vibelive.md): set it up, count down, broadcast. */
function GoLive() {
  const { engine } = useWorkspace();
  const params = useLocalSearchParams<{ event?: string; room?: string }>();
  const setup = useLiveData<LiveSetup>('/setup');
  // A plan to start, or a room to go live in: the form is filled in from it.
  const event = useLiveData<LiveEvent>(params.event ? `/events/${params.event}` : null);
  const room = useLiveData<LiveCommunityRoom>(params.room ? `/rooms/${params.room}` : null);
  const failed = setup.error ?? event.error ?? room.error;
  if (!setup.data || (params.event && !event.data) || (params.room && !room.data))
    return (
      <Screen edges={['bottom']}>
        {failed ? (
          <Empty icon="cloud-offline-outline" title="Couldn’t open Go live" body={failed} />
        ) : (
          <LogoLoader style={{ marginTop: space.xl }} />
        )}
      </Screen>
    );
  if (engine.calls.state.current)
    return (
      <Screen edges={['bottom']}>
        <Empty
          icon="call-outline"
          title="You’re in a call"
          body="End the call first, then go live."
        />
      </Screen>
    );
  return <Studio setup={setup.data} event={event.data} room={room.data} />;
}

function Studio({
  setup,
  event,
  room,
}: {
  setup: LiveSetup;
  event: LiveEvent | null;
  room: LiveCommunityRoom | null;
}) {
  const { engine } = useWorkspace();
  const { continue: from } = useLocalSearchParams<{ continue?: string }>();
  // What was open when this screen opened: starting one here must not look like it.
  const [current, setCurrent] = useState(setup.current);
  const [quality, setQuality] = useState<LiveQuality>(
    setup.qualities.includes('720p') ? '720p' : setup.qualities[0]!,
  );
  const host = useBroadcast(quality);
  const [title, setTitle] = useState(event?.title ?? room?.name ?? '');
  const [description, setDescription] = useState(event?.description ?? room?.description ?? '');
  const [category, setCategory] = useState<LiveCategory>(
    event?.category ?? room?.category ?? setup.last?.category ?? 'social',
  );
  const [audience, setAudience] = useState<LiveAudience>(
    event?.audience ??
      room?.audience ??
      (setup.audiences.includes('followers') ? 'followers' : setup.audiences[0]!),
  );
  const [groupId, setGroupId] = useState<string | null>(event?.groupId ?? null);
  const [invited, setInvited] = useState<string[]>(event?.invitedUserIds ?? []);
  const [allow, setAllow] = useState({
    comments: setup.comments,
    reactions: setup.reactions,
    audienceList: false,
    questions: true,
    guestRequests: setup.maxGuests > 0,
    media: true,
    /** Only counts for followers and connections, where the switch is shown. */
    watchRequests: true,
    ...LIVE_MODES[category]?.allow,
  });
  const chooseCategory = (c: LiveCategory) => {
    setCategory(c);
    setAllow((a) => ({ ...a, ...LIVE_MODES[c]?.allow }));
  };
  const [cover, setCover] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState<LiveAchievement | null>(null);

  const problem = !title.trim()
    ? 'Give your broadcast a title'
    : audience === 'group' && !groupId
      ? 'Choose a group'
      : audience === 'private' && !invited.length
        ? 'Invite at least one person'
        : !host.camOn && !host.micOn
          ? 'Turn on your camera or microphone'
          : null;

  const go = async () => {
    if (problem) return setError(problem);
    setError(null);
    setBusy(true);
    try {
      const req: CreateLiveRequest = {
        clientLiveId: uuidv7(),
        title: title.trim(),
        description: description.trim(),
        category,
        language: event?.language ?? room?.language ?? setup.last?.language ?? 'en',
        audience,
        groupId: audience === 'group' ? groupId : null,
        invitedUserIds: audience === 'private' ? invited : [],
        quality,
        orientation: 'portrait',
        allow,
        slowModeSeconds: LIVE_MODES[category]?.slowModeSeconds ?? 0,
        eventId: event?.eventId ?? null,
        roomId: room?.roomId ?? event?.room?.roomId ?? null,
      };
      const j = await engine.live<LiveJoin>('POST', '', req);
      // A cover that doesn't arrive is no reason not to go live.
      if (cover) await engine.liveCover(j.live.liveId, cover).catch(() => undefined);
      await host.go(j, async () => {
        for (let n = LIVE_COUNTDOWN_SECONDS; n > 0; n--) {
          setCount(n);
          await new Promise((r) => setTimeout(r, 1_000));
        }
        setCount(0);
      });
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setCount(null);
      setBusy(false);
    }
  };
  const resume = async () => {
    setError(null);
    try {
      await host.go(await engine.live<LiveJoin>('POST', `/${current!.liveId}/join`));
      setCurrent(null);
    } catch (e) {
      setError(netErrorText(e));
    }
  };
  const pickCover = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    try {
      // Drawn again as a JPEG: small enough, and without its hidden data (place, camera).
      const side = Math.min(1, 1280 / Math.max(a.width, a.height));
      const small = await ImageManipulator.manipulate(a.uri)
        .resize({ width: Math.round(a.width * side), height: Math.round(a.height * side) })
        .renderAsync();
      for (const compress of [0.8, 0.6, 0.4]) {
        const f = await small.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
        if (((f.base64?.length ?? 0) * 3) / 4 <= LIVE_COVER_MAX_BYTES) return setCover(f.uri);
      }
      setError('This picture is too large');
    } catch {
      setError('This picture can’t be used. Try another one.');
    }
  };

  if (host.phase === 'live' && host.liveId) return <OnAir host={host} liveId={host.liveId} />;
  if (host.phase === 'ended')
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Broadcast ended', headerShown: true }} />
        <ScrollView contentContainerStyle={styles.page}>
          <Text variant="title">{host.summary?.title ?? 'Your broadcast has ended'}</Text>
          <Text tone="muted">
            {host.summary?.endReason === 'time_limit'
              ? 'The time limit was reached.'
              : host.summary?.endReason === 'moderator'
                ? 'The SampConnect team ended it.'
                : host.summary?.endReason === 'host_lost'
                  ? 'Your connection was away for too long.'
                  : host.summary
                    ? 'Your broadcast has ended. Only you see these numbers.'
                    : 'Your camera and microphone are off. Without a connection the broadcast ends by itself in a moment. Its numbers are under My broadcasts.'}
          </Text>
          {host.summary ? (
            <>
              <SummaryCard s={host.summary} />
              <Button
                icon="trophy-outline"
                title="Share your achievement"
                onPress={() => {
                  const s = host.summary!;
                  setShare({ title: s.title, startedAt: s.startedAt, numbers: s });
                }}
              />
            </>
          ) : null}
          {share ? <AchievementSheet of={share} onClose={() => setShare(null)} /> : null}
          {host.summary?.replayId ? (
            <Text>
              Your recording is being saved. Only you can see it until you choose who may watch.
            </Text>
          ) : null}
          <Button title="Done" onPress={leave} />
          <Button
            kind="quiet"
            title={host.summary?.replayId ? 'Share the replay' : 'My broadcasts'}
            onPress={() =>
              router.replace({
                pathname: '/live',
                params: { tab: 'mine', mine: host.summary?.replayId ? 'recordings' : 'sessions' },
              } as Href)
            }
          />
        </ScrollView>
      </Screen>
    );
  if (current)
    return (
      <Screen edges={['bottom']}>
        <View style={styles.page}>
          <Text variant="title">You already have a broadcast open</Text>
          <Text tone="muted">
            “{current.title}” is {current.state === 'live' ? 'live' : 'getting ready'}, perhaps on
            another device.
          </Text>
          {error ? <Text tone="danger">{error}</Text> : null}
          <Button
            title="Continue it here"
            busy={host.phase === 'connecting'}
            onPress={() => void resume()}
          />
          <Button
            title="End it"
            kind="danger"
            onPress={() =>
              void engine.live('POST', `/${current.liveId}/end`).then(
                () => (from ? leave() : setCurrent(null)),
                (e) => setError(netErrorText(e)),
              )
            }
          />
        </View>
      </Screen>
    );
  if (!setup.canGoLive)
    return (
      <Screen edges={['bottom']}>
        <Empty
          icon="radio-outline"
          title="You can’t go live right now"
          body={setup.reason ?? 'Try again later.'}
        />
      </Screen>
    );
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.preview}>
          {host.picture && host.camOn ? (
            <CallVideo video={host.picture} mirror={host.front} />
          ) : (
            <StageNote icon="videocam-off-outline">
              <Text style={{ color: '#fff', textAlign: 'center' }}>
                {host.mediaError ?? 'Your camera is off'}
              </Text>
              {host.mediaError ? (
                <SmallButton title="Try again" onPress={() => void host.open()} />
              ) : null}
            </StageNote>
          )}
          <View style={styles.tools}>
            <DeviceButtons host={host} />
          </View>
        </View>
        <Field
          label="Title"
          value={title}
          onChangeText={setTitle}
          maxLength={LIVE_TITLE_MAX}
          placeholder="What is it about?"
        />
        <Field
          label="Description (optional)"
          value={description}
          onChangeText={setDescription}
          maxLength={LIVE_DESCRIPTION_MAX}
          multiline
        />
        <Text variant="heading">Who can watch</Text>
        <Chips
          label="Who can watch"
          options={LIVE_AUDIENCES.filter((a) => setup.audiences.includes(a.id)).map((a) => ({
            key: a.id,
            label: a.label,
          }))}
          selected={[audience]}
          onToggle={setAudience}
        />
        <Text variant="label" tone="muted">
          {LIVE_AUDIENCES.find((a) => a.id === audience)!.hint}
        </Text>
        {audience === 'group' ? (
          setup.groups.length ? (
            <Chips
              label="Group"
              options={setup.groups.map((g) => ({
                key: g.groupId,
                label: `${g.name} (${g.members})`,
              }))}
              selected={groupId ? [groupId] : []}
              onToggle={setGroupId}
            />
          ) : (
            <Text tone="muted">You are not in a group yet.</Text>
          )
        ) : null}
        {audience === 'private' ? (
          <LivePeoplePick
            label="Invite people"
            max={LIVE_INVITE_MAX}
            value={invited}
            onChange={setInvited}
          />
        ) : null}
        <Text variant="heading">Category</Text>
        <Chips
          label="Category"
          options={LIVE_CATEGORIES.map((c) => ({ key: c.id, label: c.label }))}
          selected={[category]}
          onToggle={chooseCategory}
        />
        <Text variant="heading">Viewers may</Text>
        {(
          [
            ['comments', 'Comment', setup.comments],
            ['reactions', 'React', setup.reactions],
            ['media', 'Send stickers, GIFs and pictures', setup.comments],
            ['questions', 'Ask questions', true],
            ['guestRequests', 'Ask to come on screen', setup.maxGuests > 0],
            ['audienceList', 'See who is watching', true],
            [
              'watchRequests',
              'Ask to watch, when it isn’t for them. They see the title; you decide who comes in',
              audience === 'followers' || audience === 'connections',
            ],
          ] as const
        ).map(([k, label, can]) =>
          can ? (
            <View key={k} style={styles.row}>
              <Text style={{ flex: 1 }}>{label}</Text>
              <Switch
                value={allow[k]}
                onValueChange={(v) => setAllow({ ...allow, [k]: v })}
                accessibilityLabel={label}
              />
            </View>
          ) : null,
        )}
        <Text variant="heading">Quality</Text>
        <Chips
          label="Quality"
          options={setup.qualities.map((q) => ({ key: q, label: LIVE_VIDEO[q].label }))}
          selected={[quality]}
          onToggle={setQuality}
        />
        <Text variant="heading">Cover (optional)</Text>
        {cover ? (
          <Image source={{ uri: cover }} style={styles.cover} accessibilityLabel="Your cover" />
        ) : null}
        <View style={styles.row}>
          <SmallButton
            title={cover ? 'Change picture' : 'Choose a picture'}
            onPress={() => void pickCover()}
          />
          {cover ? <SmallButton title="Remove" onPress={() => setCover(null)} /> : null}
        </View>
        {error ? (
          <Text tone="danger" accessibilityLiveRegion="assertive">
            {error}
          </Text>
        ) : null}
        <Button title="Go live now" icon="radio" busy={busy} onPress={() => void go()} />
        <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
          Up to {setup.maxViewers} viewers and {setup.maxMinutes} minutes.{' '}
          {setup.recording
            ? 'Nothing is recorded unless you press Record.'
            : 'Broadcasts are not recorded.'}
        </Text>
      </ScrollView>
      {count !== null ? (
        <Modal transparent animationType="fade">
          <View style={styles.count} accessibilityLiveRegion="assertive">
            <Text style={styles.countText}>{count || 'Going live'}</Text>
          </View>
        </Modal>
      ) : null}
    </Screen>
  );
}

const airTime = (l: LiveView) => (l.startedAt ? (Date.now() - Date.parse(l.startedAt)) / 1000 : 0);

function OnAir({ host, liveId }: { host: Broadcast; liveId: string }) {
  const { selfId } = useWorkspace();
  const send = useLiveSend();
  const room = useLiveRoom(liveId);
  const { live } = room;
  const share = useShareLive();
  const [open, setOpen] = useState<'viewers' | 'settings' | 'end' | 'numbers' | 'invite' | null>(
    null,
  );
  const [won, setWon] = useState<LiveAchievement | null>(null);
  const stage = useStageTools(live, room.setLive);
  const door = useDoor(live);
  const asked = door.data?.asked.length ?? 0;
  const devices = deviceTools(host, { mic: true, cam: true, screen: !!live?.can.screen }, (e) =>
    setError(netErrorText(e)),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const paused = !!live?.paused;

  // The server ended it: the time limit, a moderator, or away too long.
  const { ended, hold } = host;
  const over = live?.state === 'ended';
  useEffect(() => {
    if (over) void ended();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it ends
  }, [over]);
  // Back asks first; it never ends a broadcast by accident.
  useEffect(() => {
    const s = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen('end');
      return true;
    });
    return () => s.remove();
  }, []);
  useAway(host, () => !paused && void hold(true).catch(() => undefined));

  const rec = live?.recording ?? null;
  const record = (on: boolean) =>
    attempt(async () =>
      room.setLive(await send<LiveView>(on ? 'POST' : 'DELETE', `/${liveId}/recording`)),
    );
  const attempt = (what: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    void what()
      .catch((e) => setError(netErrorText(e)))
      .finally(() => setBusy(false));
  };
  return (
    <View style={{ flex: 1, backgroundColor: '#050a08' }}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {!live ? (
        <StageNote>{room.error ?? 'You are live'}</StageNote>
      ) : (
        <LiveStage
          room={room}
          picture={
            <View style={StyleSheet.absoluteFill}>
              {(host.camOn && !paused) || host.sharing || live.stage.length ? (
                <LiveGrid
                  live={live}
                  people={host.people}
                  me={{
                    userId: selfId,
                    mirror: host.front,
                    sharing: host.sharing,
                    media: {
                      camera: host.camOn && !paused ? (host.picture ?? undefined) : undefined,
                      mic: host.micOn,
                    },
                  }}
                />
              ) : (
                <LiveCover live={live} dim />
              )}
            </View>
          }
          note={
            host.link === 'elsewhere' ? (
              <StageNote icon="phone-portrait-outline">
                <Text style={{ color: '#fff', textAlign: 'center' }}>
                  Your broadcast moved to another device.
                </Text>
                <Button title="Bring it back here" onPress={() => attempt(host.bringBack)} />
                <Button title="Close" kind="quiet" onPress={leave} />
              </StageNote>
            ) : host.link !== 'on' ? (
              <Dropped lostAt={host.lostAt} graceSeconds={live.graceSeconds} />
            ) : paused ? (
              <StageNote icon="pause-circle-outline">
                <Text style={{ color: '#fff' }}>Paused. Viewers see a pause picture.</Text>
                <Button title="Continue" onPress={() => attempt(() => hold(false))} />
              </StageNote>
            ) : error ? (
              <StageNote icon="alert-circle-outline">{error}</StageNote>
            ) : host.weak ? (
              <WeakHost camOn={host.camOn} camOff={() => void host.setCam(false)} />
            ) : null
          }
          end={
            <StageButton icon="stop" label="End broadcast" danger onPress={() => setOpen('end')} />
          }
          cards={
            rec?.state === 'asking' ? (
              <StageCard>
                <Text style={{ color: '#fff' }}>
                  {rec.refused.length
                    ? `${rec.refused.join(', ')} said no to being recorded. Take them off the screen to record, or cancel.`
                    : `Waiting for ${rec.waitingFor.join(', ')} to agree to the recording.`}
                </Text>
                <StagePill title="Don’t record" onPress={() => record(false)} />
              </StageCard>
            ) : null
          }
          lead={<LiveEffectsButton where="stage" />}
          tools={() => [
            ...devices.slice(0, 3),
            {
              icon: 'people-outline',
              caption: 'Audience',
              label: asked ? `Audience, ${asked} asking to watch` : 'Audience',
              count: asked,
              onPress: () => setOpen('viewers'),
            },
            {
              icon: 'trending-up-outline',
              caption: 'Numbers',
              label: 'Your numbers',
              onPress: () => setOpen('numbers'),
            },
            ...devices.slice(3),
            ...stage.tools,
            {
              icon: 'person-add-outline',
              caption: 'Invite',
              label: 'Invite people to watch',
              onPress: () => setOpen('invite'),
            },
            {
              icon: 'share-social-outline',
              caption: 'Share',
              label: 'Share',
              onPress: () => share(live.liveId, live.title),
            },
            {
              icon: paused ? 'play' : 'pause',
              caption: 'Pause',
              label: paused ? 'Continue' : 'Pause',
              onPress: () => attempt(() => hold(!paused)),
            },
            ...(live.can.record || rec
              ? [
                  {
                    icon: rec ? ('stop-circle-outline' as const) : ('recording-outline' as const),
                    caption: 'Record',
                    label: rec ? 'Stop recording' : 'Record',
                    off: !!rec,
                    onPress: () => void (rec?.state !== 'stopping' && record(!rec)),
                  },
                ]
              : []),
            {
              icon: 'options-outline',
              caption: 'Settings',
              label: 'Settings',
              onPress: () => setOpen('settings'),
            },
          ]}
        />
      )}
      {open === 'viewers' && live ? (
        <ViewersSheet live={live} door={door} onClose={() => setOpen(null)} />
      ) : null}
      {stage.sheets}
      {open === 'invite' && live ? (
        <InviteWatchSheet live={live} setLive={room.setLive} onClose={() => setOpen(null)} />
      ) : null}
      {open === 'numbers' && live ? (
        <PulseSheet
          live={live}
          milestones={(p) => liveMilestones({ ...p, durationSeconds: airTime(live) })}
          onShare={(p, milestone) => {
            setOpen(null);
            setWon({
              title: live.title,
              startedAt: live.startedAt!,
              numbers: { ...p, durationSeconds: airTime(live) },
              milestone,
            });
          }}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {won ? <AchievementSheet of={won} onClose={() => setWon(null)} /> : null}
      {open === 'settings' && live ? (
        <SettingsSheet live={live} onClose={() => setOpen(null)} />
      ) : null}
      {open === 'end' ? (
        <LiveSheet title="End your broadcast?" onClose={() => setOpen(null)}>
          <Text tone="muted">It ends for everyone watching.</Text>
          {error ? <Text tone="danger">{error}</Text> : null}
          <Button
            title="End broadcast"
            kind="danger"
            busy={busy}
            onPress={() => attempt(host.end)}
          />
          <Button title="Keep going" kind="quiet" onPress={() => setOpen(null)} />
        </LiveSheet>
      ) : null}
    </View>
  );
}

export default withSection('live', GoLive);

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: 60 },
  preview: {
    aspectRatio: 3 / 4,
    maxHeight: 420,
    alignSelf: 'center',
    width: '100%',
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: '#050a08',
  },
  tools: {
    position: 'absolute',
    bottom: 12,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  cover: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md },
  count: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5,7,13,0.85)',
  },
  countText: { color: '#fff', fontSize: 72, lineHeight: 88, textAlign: 'center' },
});
