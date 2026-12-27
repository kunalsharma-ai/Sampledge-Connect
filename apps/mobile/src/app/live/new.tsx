import {
  LIVE_AUDIENCES,
  LIVE_CATEGORIES,
  LIVE_COUNTDOWN_SECONDS,
  LIVE_COVER_MAX_BYTES,
  LIVE_DESCRIPTION_MAX,
  LIVE_INVITE_MAX,
  LIVE_TITLE_MAX,
  LIVE_VIDEO,
  uuidv7,
  type Connection,
  type CreateLiveRequest,
  type LiveAudience,
  type LiveCategory,
  type LiveQuality,
  type LiveSetup,
  type LiveView,
  type NetworkPerson,
  type PersonWithRelationship,
} from '@sampledge/contracts';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { CallVideo } from '../../calls/CallVideo';
import { useBroadcast } from '../../calls/useLiveMedia';
import { Avatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Chips } from '../../components/Chips';
import {
  LiveCover,
  LiveSheet,
  StageButton,
  StageNote,
  SummaryCard,
} from '../../components/live/LiveBits';
import {
  LiveStage,
  SettingsSheet,
  ViewersSheet,
  useShareLive,
} from '../../components/live/LiveStage';
import { Empty, Field, SmallButton, netErrorText } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { useLiveData, useLiveRoom } from '../../state/useLive';
import { useNet } from '../../state/useNetwork';
import { radius, space } from '../../theme/themes';
import { withSection } from '../../ui/section';

const leave = () => router.replace('/live' as Href);

/** Going live from the phone (docs/vibelive.md): set it up, count down, broadcast. */
function GoLive() {
  const { engine } = useWorkspace();
  const setup = useLiveData<LiveSetup>('/setup');
  if (!setup.data)
    return (
      <Screen edges={['bottom']}>
        {setup.error ? (
          <Empty icon="cloud-offline-outline" title="Couldn’t open Go live" body={setup.error} />
        ) : (
          <ActivityIndicator style={{ marginTop: space.xl }} />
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
  return <Studio setup={setup.data} />;
}

function Studio({ setup }: { setup: LiveSetup }) {
  const { engine } = useWorkspace();
  const { continue: from } = useLocalSearchParams<{ continue?: string }>();
  // What was open when this screen opened: starting one here must not look like it.
  const [current, setCurrent] = useState(setup.current);
  const [quality, setQuality] = useState<LiveQuality>(
    setup.qualities.includes('720p') ? '720p' : setup.qualities[0]!,
  );
  const host = useBroadcast(quality);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<LiveCategory>(setup.last?.category ?? 'social');
  const [audience, setAudience] = useState<LiveAudience>(
    setup.audiences.includes('followers') ? 'followers' : setup.audiences[0]!,
  );
  const [groupId, setGroupId] = useState<string | null>(null);
  const [invited, setInvited] = useState<string[]>([]);
  const [allow, setAllow] = useState({
    comments: setup.comments,
    reactions: setup.reactions,
    audienceList: false,
  });
  const [cover, setCover] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const made = useRef<string | null>(null);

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
    for (let n = LIVE_COUNTDOWN_SECONDS; n > 0; n--) {
      setCount(n);
      await new Promise((r) => setTimeout(r, 1_000));
    }
    setCount(0);
    try {
      const req: CreateLiveRequest = {
        clientLiveId: uuidv7(),
        title: title.trim(),
        description: description.trim(),
        category,
        language: setup.last?.language ?? 'en',
        audience,
        groupId: audience === 'group' ? groupId : null,
        invitedUserIds: audience === 'private' ? invited : [],
        quality,
        orientation: 'portrait',
        allow,
      };
      const live = await engine.live<LiveView>('POST', '', req);
      made.current = live.liveId;
      // A cover that doesn't arrive is no reason not to go live.
      if (cover) await engine.liveCover(live.liveId, cover).catch(() => undefined);
      await host.go(live.liveId, true);
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setCount(null);
    }
  };
  const resume = async () => {
    setError(null);
    try {
      const live = await engine.live<LiveView>('GET', `/${current!.liveId}`);
      await host.go(live.liveId, live.state === 'starting');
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
                  : 'Your broadcast has ended. Only you see these numbers.'}
          </Text>
          {host.summary ? <SummaryCard s={host.summary} /> : null}
          <Button title="Done" onPress={leave} />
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
        {audience === 'private' ? <Invite value={invited} onChange={setInvited} /> : null}
        <Text variant="heading">Category</Text>
        <Chips
          label="Category"
          options={LIVE_CATEGORIES.map((c) => ({ key: c.id, label: c.label }))}
          selected={[category]}
          onToggle={setCategory}
        />
        <Text variant="heading">Viewers may</Text>
        {(
          [
            ['comments', 'Comment', setup.comments],
            ['reactions', 'React', setup.reactions],
            ['audienceList', 'See who is watching', true],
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
        <Button
          title="Go live now"
          icon="radio"
          busy={count !== null || host.phase === 'connecting'}
          onPress={() => void go()}
        />
        <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
          Up to {setup.maxViewers} viewers and {setup.maxMinutes} minutes. Broadcasts are not
          recorded.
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

type Host = ReturnType<typeof useBroadcast>;

function DeviceButtons({ host }: { host: Host }) {
  return (
    <>
      <StageButton
        icon={host.micOn ? 'mic' : 'mic-off'}
        label={host.micOn ? 'Turn microphone off' : 'Turn microphone on'}
        off={!host.micOn}
        onPress={() => void host.setMic(!host.micOn)}
      />
      <StageButton
        icon={host.camOn ? 'videocam' : 'videocam-off'}
        label={host.camOn ? 'Turn camera off' : 'Turn camera on'}
        off={!host.camOn}
        onPress={() => void host.setCam(!host.camOn)}
      />
      <StageButton
        icon="camera-reverse-outline"
        label="Switch camera"
        onPress={() => void host.flip().catch(() => undefined)}
      />
    </>
  );
}

function OnAir({ host, liveId }: { host: Host; liveId: string }) {
  const { engine } = useWorkspace();
  const room = useLiveRoom(liveId);
  const { live } = room;
  const share = useShareLive();
  const [open, setOpen] = useState<'viewers' | 'settings' | 'end' | null>(null);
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
  // Phones stop the camera of an app that isn't on screen: viewers are told it is paused.
  const now = useRef({ paused, hold });
  now.current = { paused, hold };
  useEffect(() => {
    const s = AppState.addEventListener('change', (state) => {
      if (state === 'background' && !now.current.paused)
        void now.current.hold(true).catch(() => undefined);
    });
    return () => s.remove();
  }, []);

  const attempt = (what: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    void what()
      .catch((e) => setError(netErrorText(e)))
      .finally(() => setBusy(false));
  };
  return (
    <View style={{ flex: 1, backgroundColor: '#05070d' }}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {!live ? (
        <StageNote>{room.error ?? 'You are live'}</StageNote>
      ) : (
        <LiveStage
          room={room}
          picture={
            <View style={StyleSheet.absoluteFill}>
              {host.picture && host.camOn && !paused ? (
                <CallVideo video={host.picture} mirror={host.front} />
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
              <StageNote icon="cloud-offline-outline">
                Your connection dropped. Reconnecting; your viewers are waiting.
              </StageNote>
            ) : paused ? (
              <StageNote icon="pause-circle-outline">
                <Text style={{ color: '#fff' }}>Paused. Viewers see a pause picture.</Text>
                <Button title="Continue" onPress={() => attempt(() => hold(false))} />
              </StageNote>
            ) : error ? (
              <StageNote icon="alert-circle-outline">{error}</StageNote>
            ) : null
          }
          end={
            <StageButton icon="stop" label="End broadcast" danger onPress={() => setOpen('end')} />
          }
          tools={() => (
            <>
              <DeviceButtons host={host} />
              <StageButton
                icon={paused ? 'play' : 'pause'}
                label={paused ? 'Continue' : 'Pause'}
                onPress={() => attempt(() => hold(!paused))}
              />
              <StageButton
                icon="people-outline"
                label="Audience"
                onPress={() => setOpen('viewers')}
              />
              <StageButton icon="share-social-outline" label="Share" onPress={() => share(live)} />
              <StageButton
                icon="options-outline"
                label="Settings"
                onPress={() => setOpen('settings')}
              />
            </>
          )}
        />
      )}
      {open === 'viewers' && live ? (
        <ViewersSheet live={live} onClose={() => setOpen(null)} />
      ) : null}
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

/** Connections and followers: the people the server lets you invite. */
function Invite({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const connections = useNet<Connection[]>('/v1/network/connections');
  const follows = useNet<{ followers: PersonWithRelationship[] }>('/v1/network/follows');
  const [q, setQ] = useState('');
  const people = useMemo(() => {
    const by = new Map<string, NetworkPerson>();
    for (const p of [...(connections.data ?? []), ...(follows.data?.followers ?? [])])
      by.set(p.person.userId, p.person);
    return [...by.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [connections.data, follows.data]);
  const shown = people
    .filter((p) => `${p.displayName} ${p.handle}`.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 50);
  if (!people.length) return <Text tone="muted">You can invite connections and followers.</Text>;
  return (
    <View style={{ gap: space.sm }}>
      <Field
        label={`Invite people (${value.length} chosen)`}
        value={q}
        onChangeText={setQ}
        placeholder="Search"
      />
      {shown.map((p) => {
        const on = value.includes(p.userId);
        return (
          <View key={p.userId} style={styles.row}>
            <Avatar name={p.displayName} uri={p.avatarUrl} size={32} />
            <Text style={{ flex: 1 }}>{p.displayName}</Text>
            <Switch
              value={on}
              disabled={!on && value.length >= LIVE_INVITE_MAX}
              onValueChange={() =>
                onChange(on ? value.filter((id) => id !== p.userId) : [...value, p.userId])
              }
              accessibilityLabel={`Invite ${p.displayName}`}
            />
          </View>
        );
      })}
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
    backgroundColor: '#05070d',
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
