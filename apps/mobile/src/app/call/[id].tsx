import { Ionicons } from '@expo/vector-icons';
import {
  CALL_VIDEO_PRESETS,
  callShareLabel,
  JITSI_PRESENCE_EVERY_SECONDS,
  guestIdentity,
  isGuestIdentity,
  liveTranscriptOn,
  resolutionLabel,
  isOneToOneCall,
  outgoingCallLabel,
  callConnectedAt,
} from '@sampledge/contracts';
import type { Call } from '@sampledge/contracts';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CallVideo } from '../../calls/CallVideo';
import { AddPeoplePanel, BurstsRow, KeypadPanel, ReactionsPanel } from '../../calls/CallPanels';
import { VoiceEffectsPanel } from '../../calls/VoiceEffectsPanel';
import { NoiseLevelSync } from '../../calls/NoiseCancellation';
import { useVoiceEffect, useVoiceEffectsInCall, voiceEffectActive } from '../../calls/voiceEffects';
import {
  CallNotesPanel,
  RecordPanel,
  RecordingConsentBar,
  recordingChipLabel,
  useCallRecord,
} from '../../calls/CallRecording';
import { NO_JITSI_CAMERA, type JitsiCamera } from '../../calls/jitsiBridge';
import { FilterSheet, stopFilterPreview } from '../../filters/FilterSheet';
import { useWorn } from '../../filters/worn';
import { JitsiCallView } from '../../calls/JitsiCallView';
import { useCallSession, useTalkedFor } from '../../calls/CallSession';
import type { CallTile } from '../../calls/useCallMedia';
import { nextVideoQuality } from '../../calls/videoQuality';
import { playOnce, startLoop, stopLoop } from '../../lib/ringtone';
import { useCallSounds } from '../../state/useCallSounds';
import { useLiveCaptions } from '../../calls/useLiveCaptions';
import { Avatar, PersonAvatar } from '../../components/Avatar';
import { CameraOffAvatar } from '../../components/avatar/CameraOffAvatar';
import { Text } from '../../components/Text';
import type { LocalConversation } from '../../db/store';
import { outputIcon, outputLabel } from '../../lib/audioRoute';
import { captionsNotice } from '../../lib/captions';
import { guestLabel } from '../../lib/guests';
import { formatDuration } from '../../lib/systemMessages';
import { useWorkspace } from '../../state/AppProvider';
import { conversationTitle, useCalls, useConversations, usePeople } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { ALL_CALL_RIGHTS, featureShown, wearsFilters } from '@sampledge/contracts';
import { useFeatures } from '../../lib/features';

/** The call you are in: people, their video, and the controls. Media goes to the self-hosted SFU. */
export default function CallScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { engine, store, selfId } = useWorkspace();
  const nameOf = usePeople();
  const { current, config, error: callError } = useCalls();
  const [recBusy, setRecBusy] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [audioOpen, setAudioOpen] = useState(false);
  const [sheet, setSheet] = useState<
    null | 'keypad' | 'add' | 'react' | 'record' | 'notes' | 'voice' | 'filters'
  >(null);
  const [jitsiCamera, setJitsiCamera] = useState(NO_JITSI_CAMERA);
  const filtersOn = wearsFilters(useWorn().worn);
  const [notice, setNotice] = useState<'audio' | 'video' | null>(null);
  const { conversations } = useConversations();
  const lobbySeen = useRef(new Set<string>());
  const call = current?.call.callId === id ? current : null;
  const [conv, setConv] = useState<LocalConversation | undefined>();
  const [now, setNow] = useState(Date.now());
  const leaving = useRef(false);

  // Jitsi Meet calls are drawn by the organization's Jitsi server in a WebView instead.
  const isJitsi = call?.join.engine === 'jitsi';
  // What the console allows me in this call (docs/feature-control.md).
  const can = call?.join.can ?? ALL_CALL_RIGHTS;
  const features = useFeatures();
  const canKeep =
    featureShown(features, 'calls.recording') || featureShown(features, 'calls.transcription');
  const myVoice = useVoiceEffect();
  const myVoiceOn = voiceEffectActive(myVoice);
  // Sound, camera, recording and captions live outside this screen, so the call goes on when
  // you leave it (calls/CallSession.tsx).
  const session = useCallSession(id);
  const media = session?.media ?? null;

  useEffect(() => {
    if (call) void store.getConversation(call.call.conversationId).then(setConv);
  }, [store, call?.call.conversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The call ended, or you left it from elsewhere: close the screen. If the chat is open on
  // top, wait until this screen is showing again, so the chat isn't the one that closes.
  const navigation = useNavigation();
  const close = useCallback(() => {
    if (engine.calls.state.current?.call.callId === id) return;
    if (router.canGoBack()) router.back();
    else router.replace('/messages');
  }, [engine, id]);
  useEffect(() => {
    if (!call && navigation.isFocused()) close();
  }, [call, navigation, close]);
  useFocusEffect(close);

  // A Jitsi call is drawn on this screen, so it can't go on without it: leaving it hangs up.
  // Any other call goes on; the bar at the top of every screen brings you back.
  const jitsiNow = useRef(isJitsi);
  jitsiNow.current = isJitsi;
  useEffect(
    () => () => {
      if (!leaving.current && jitsiNow.current && engine.calls.state.current?.call.callId === id)
        void engine.calls.leave();
    },
    [engine, id],
  );

  // Someone new is waiting in the lobby: a nudge, since they can't get in until someone answers.
  const lobby = call?.call.lobby ?? [];
  useEffect(() => {
    const fresh = lobby.filter((g) => !lobbySeen.current.has(g.guestId));
    fresh.forEach((g) => lobbySeen.current.add(g.guestId));
    if (fresh.length) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  }, [lobby.map((g) => g.guestId).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Jitsi calls: tell SampConnect we're still here (the Jitsi server can't).
  useEffect(() => {
    if (!isJitsi) return;
    void engine.calls.presence();
    const t = setInterval(() => void engine.calls.presence(), JITSI_PRESENCE_EVERY_SECONDS * 1000);
    return () => clearInterval(t);
  }, [isJitsi, engine]);

  // People in the room, then people still being rung.
  const tiles = useMemo(() => {
    const inRoom = (media?.tiles ?? []).map((t) => ({ ...t, ringing: false }));
    const present = new Set(inRoom.map((t) => t.userId));
    if (!present.has(selfId))
      inRoom.unshift({
        userId: selfId,
        isLocal: true,
        speaking: false,
        micOn: media?.micOn ?? true,
        camOn: false,
        handUp: !!media?.handUp,
        onHold: !!media?.onHold,
        voiceFx: voiceEffectActive(myVoice) ? myVoice.label : null,
        video: null,
        weak: false,
        videoHeight: null,
        ringing: false,
      });
    const ringing = (call?.call.participants ?? [])
      .filter((p) => p.state === 'ringing' && !present.has(p.userId) && p.userId !== selfId)
      .map((p): CallTile & { ringing: boolean } => ({
        userId: p.userId,
        isLocal: false,
        speaking: false,
        micOn: false,
        camOn: false,
        handUp: false,
        onHold: false,
        voiceFx: null,
        video: null,
        weak: false,
        videoHeight: null,
        ringing: true,
      }));
    return [...inRoom, ...ringing];
  }, [media?.tiles, media?.micOn, media?.handUp, media?.onHold, myVoice, call, selfId]);

  // Someone else switched the call between voice and video: tell me, the camera stays mine.
  const kind = call?.call.media;
  const prevKind = useRef(kind);
  useEffect(() => {
    if (
      kind &&
      prevKind.current &&
      kind !== prevKind.current &&
      call?.call.mediaChangedBy !== selfId
    )
      setNotice(kind);
    prevKind.current = kind;
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const talkedFor = useTalkedFor(call?.call ?? null, now);
  if (!call) return null;
  if (!session || !media) return <View style={[styles.fill, { backgroundColor: '#04302B' }]} />;
  const { recCtl, captions } = session;
  /** Members by name; guests as "Name (guest)" so nobody mistakes them for colleagues. */
  const who = (id: string) => {
    if (!isGuestIdentity(id)) return nameOf(id);
    const g = call.call.guests?.find((x) => guestIdentity(x.guestId) === id);
    return guestLabel(g?.name ?? 'Guest');
  };
  const chatUnread =
    conversations.find((x) => x.conversationId === call.call.conversationId)?.unread ?? 0;
  const minimise = () => (router.canGoBack() ? router.back() : router.replace('/messages'));
  // The chat opens on top; the call keeps running underneath and "Back to call" returns here.
  const openChat = () =>
    router.push({ pathname: '/conversation/[id]', params: { id: call.call.conversationId } });
  const decide = async (guestId: string, decision: 'admit' | 'deny') => {
    setDeciding(`${decision}:${guestId}`);
    await engine.calls.decideGuest(guestId, decision);
    setDeciding(null);
  };
  const title = conv ? conversationTitle(conv, nameOf, selfId) : 'Call';
  const othersJoined = call.call.participants.some(
    (p) => p.userId !== selfId && p.state === 'joined',
  );
  const ringing = call.call.participants.filter((p) => p.state === 'ringing');
  const ringingStatus = !ringing.length
    ? null
    : ringing.every((p) => p.busy)
      ? 'On another call · Ringing…'
      : outgoingCallLabel(ringing.some((p) => p.rang) ? 'ringing' : 'calling');
  const away = call.call.participants.find((p) => p.userId !== selfId && p.reconnecting);
  const status =
    media.status === 'failed'
      ? 'Could not connect audio and video'
      : media.status === 'reconnecting'
        ? 'Reconnecting…'
        : media.status === 'connecting'
          ? 'Connecting…'
          : !othersJoined
            ? (ringingStatus ?? 'Waiting for others to join')
            : away
              ? `${who(away.userId)} lost connection. Reconnecting…`
              : talkedFor;
  const cols = tiles.length <= 1 ? 1 : tiles.length <= 4 ? 2 : 3;
  const tileW = (Math.min(width, 900) - space.md * 2 - space.sm * (cols - 1)) / cols;
  const canEnd = call.call.startedBy === selfId;
  const rec = call.call.recording ?? null;
  const recLabel = !rec
    ? null
    : rec.status === 'starting'
      ? 'Starting recording…'
      : rec.status === 'stopping'
        ? 'Saving recording…'
        : `Recording · ${formatDuration((now - new Date(rec.startedAt).getTime()) / 1000)}`;
  const recordChip = recordingChipLabel(recCtl.state?.record, now);
  const recSession = recCtl.state?.record?.session ?? null;
  const toggleRecording = async () => {
    if (recBusy) return;
    setRecBusy(true);
    await engine.calls.setRecording(!rec);
    setRecBusy(false);
  };

  const leave = async (forAll = false) => {
    leaving.current = true;
    await (forAll ? engine.calls.endForAll() : engine.calls.leave());
  };

  const lobbyView = lobby.length ? (
    <View
      style={[styles.lobby, { borderColor: alpha(c.warning, 0.5) }]}
      accessibilityLabel={`${lobby.length} waiting in the lobby`}
      accessibilityLiveRegion="polite"
    >
      <Text variant="label" style={{ color: '#FDE68A' }}>
        Waiting in the lobby · {lobby.length}
      </Text>
      {lobby.map((g) => (
        <View key={g.guestId} style={styles.lobbyRow}>
          <Avatar name={g.name} size={34} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ color: '#FFFFFF' }}>
              {g.name}
            </Text>
            <Text variant="meta" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.65)' }}>
              Guest from outside · {g.email}
            </Text>
          </View>
          <Pressable
            onPress={() => void decide(g.guestId, 'deny')}
            disabled={!!deciding}
            accessibilityRole="button"
            accessibilityLabel={`Deny ${g.name}`}
            style={[styles.lobbyBtn, { backgroundColor: alpha('#FFFFFF', 0.14) }]}
          >
            <Text variant="label" style={{ color: '#FFFFFF' }}>
              {deciding === `deny:${g.guestId}` ? '…' : 'Deny'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => void decide(g.guestId, 'admit')}
            disabled={!!deciding}
            accessibilityRole="button"
            accessibilityLabel={`Admit ${g.name}`}
            style={[styles.lobbyBtn, { backgroundColor: c.accent }]}
          >
            <Text variant="label" style={{ color: c.onAccent }}>
              {deciding === `admit:${g.guestId}` ? '…' : 'Admit'}
            </Text>
          </Pressable>
        </View>
      ))}
    </View>
  ) : null;

  if (isJitsi)
    return (
      <View style={[styles.fill, { backgroundColor: '#06150F', paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Text variant="heading" numberOfLines={1} style={{ color: '#FFFFFF' }}>
            {title}
          </Text>
          <Text variant="meta" style={{ color: 'rgba(255,255,255,0.7)' }}>
            {call.media === 'video' ? 'Video call' : 'Voice call'} ·{' '}
            {othersJoined ? talkedFor : (ringingStatus ?? 'Waiting for others to join')} · Jitsi
            Meet
          </Text>
        </View>
        {lobbyView}
        <JitsiCallView url={call.join.url} onLeft={() => void leave()} onCamera={setJitsiCamera} />
        {sheet === 'notes' ? (
          <CallNotesPanel
            callId={call.call.callId}
            callStartedAt={call.call.startedAt}
            liveAt={null}
            selfId={selfId}
            onClose={() => setSheet(null)}
          />
        ) : null}
        {sheet === 'voice' ? <VoiceEffectsPanel onClose={() => setSheet(null)} /> : null}
        {sheet === 'filters' ? (
          <FilterSheet
            where="call"
            camOn={jitsiCamera.on}
            note={jitsiFilterNote(jitsiCamera)}
            onClose={() => setSheet(null)}
          />
        ) : null}
        <TrimControls.Provider value={sheet === 'voice' || sheet === 'filters'}>
          <View style={[styles.controls, { paddingBottom: insets.bottom + space.md }]}>
            <Control
              icon="pulse"
              label={myVoiceOn ? myVoice.label : 'Voices'}
              active={sheet === 'voice' || myVoiceOn}
              keep
              onPress={() => setSheet((cur) => (cur === 'voice' ? null : 'voice'))}
            />
            {call.media === 'video' && featureShown(features, 'calls.backgrounds') ? (
              <Control
                icon="glasses"
                label="Filters"
                active={sheet === 'filters' || filtersOn}
                keep
                onPress={() => setSheet((cur) => (cur === 'filters' ? null : 'filters'))}
              />
            ) : null}
            <Control
              icon="chatbubble-ellipses"
              label={chatUnread ? `Chat · ${chatUnread}` : 'Chat'}
              active={chatUnread > 0}
              onPress={openChat}
            />
            <Control
              icon="create-outline"
              label="Notes"
              active={sheet === 'notes'}
              onPress={() => setSheet((cur) => (cur === 'notes' ? null : 'notes'))}
            />
            <Control icon="call" label="Leave" danger keep onPress={() => void leave()} />
            {canEnd ? (
              <Control
                icon="stop-circle"
                label="End for all"
                danger
                onPress={() => void leave(true)}
              />
            ) : null}
          </View>
        </TrimControls.Provider>
      </View>
    );

  const voice = call.call.media === 'audio';
  const others = tiles.filter((t) => !t.isLocal);
  const memberOfChat = !call.call.participants.find((p) => p.userId === selfId)?.addedBy;
  const toggleSheet = (x: typeof sheet) => setSheet((cur) => (cur === x ? null : x));
  const voiceView = (
    <ScrollView contentContainerStyle={styles.voice} testID="voice-call">
      {others.length <= 1 ? (
        <View style={{ alignItems: 'center', gap: space.md }}>
          <View
            style={[
              styles.bigRing,
              {
                borderColor: others[0]?.speaking ? '#6EE7B7' : 'rgba(255,255,255,0.12)',
                opacity: others[0]?.onHold || others[0]?.ringing ? 0.6 : 1,
              },
            ]}
          >
            <PersonAvatar
              userId={others[0]?.userId ?? selfId}
              name={others[0] ? who(others[0].userId) : title}
              size={150}
            />
          </View>
          <Text variant="title" style={{ color: '#FFFFFF', textAlign: 'center' }}>
            {others[0] ? who(others[0].userId) : title}
          </Text>
          <Text variant="body" style={{ color: 'rgba(255,255,255,0.75)' }} testID="call-status">
            {media.onHold ? 'You put the call on hold' : others[0]?.onHold ? 'On hold' : status}
          </Text>
          {others[0]?.voiceFx ? <FxTag label={others[0].voiceFx} /> : null}
        </View>
      ) : (
        <View style={{ alignItems: 'center', gap: space.lg }}>
          <Text variant="body" style={{ color: 'rgba(255,255,255,0.75)' }} testID="call-status">
            {media.onHold ? 'You put the call on hold' : status} · {tiles.length} in the call
          </Text>
          <View style={styles.voiceGrid}>
            {tiles.map((t) => (
              <View key={t.userId} style={{ alignItems: 'center', width: 96, gap: 6 }}>
                <View
                  style={[
                    styles.smallRing,
                    {
                      borderColor: t.speaking ? '#6EE7B7' : 'rgba(255,255,255,0.12)',
                      opacity: t.onHold || t.ringing ? 0.55 : 1,
                    },
                  ]}
                >
                  <PersonAvatar
                    userId={t.isLocal ? selfId : t.userId}
                    name={t.isLocal ? nameOf(selfId, { asWritten: true }) : who(t.userId)}
                    size={72}
                  />
                </View>
                <Text variant="meta" numberOfLines={1} style={{ color: '#FFFFFF' }}>
                  {t.isLocal ? 'You' : who(t.userId)}
                </Text>
                <Text variant="meta" style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11 }}>
                  {t.ringing ? 'Ringing…' : t.onHold ? 'On hold' : !t.micOn ? 'Muted' : ' '}
                </Text>
                {t.voiceFx ? <FxTag label={t.voiceFx} /> : null}
              </View>
            ))}
          </View>
        </View>
      )}
      {media.error ? (
        <Text variant="meta" style={{ color: '#FCA5A5', textAlign: 'center' }}>
          {media.error}
        </Text>
      ) : null}
    </ScrollView>
  );

  return (
    <View
      style={[
        styles.fill,
        { backgroundColor: voice ? '#04302B' : '#050A08', paddingTop: insets.top },
      ]}
    >
      <View style={styles.header}>
        <Pressable
          onPress={minimise}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Use the app while the call goes on"
          testID="call-minimise"
          style={styles.minimise}
        >
          <Ionicons name="chevron-down" size={26} color="#FFFFFF" />
        </Pressable>
        <Text variant="heading" numberOfLines={1} style={{ color: '#FFFFFF' }}>
          {title}
        </Text>
        <Text
          variant="meta"
          style={{ color: media.status === 'failed' ? c.danger : 'rgba(255,255,255,0.7)' }}
          accessibilityLiveRegion="polite"
        >
          {voice ? 'Voice call · audio only' : `Video call · ${status}`}
        </Text>
        {!voice ? (
          <Pressable
            onPress={() => void media.setQuality(nextVideoQuality(media.quality))}
            accessibilityRole="button"
            accessibilityLabel={`Video quality: ${CALL_VIDEO_PRESETS[media.quality].label}. Tap to change.`}
            accessibilityHint={CALL_VIDEO_PRESETS[nextVideoQuality(media.quality)].hint}
            style={styles.qualityPill}
            testID="call-quality-chip"
          >
            <Ionicons name="sparkles" size={12} color="#FEBD56" />
            <Text variant="meta" style={{ color: '#FFFFFF', fontWeight: '600' }}>
              {CALL_VIDEO_PRESETS[media.quality].label}
            </Text>
            <Ionicons name="chevron-forward" size={12} color="rgba(255,255,255,0.6)" />
          </Pressable>
        ) : null}
        {media.status === 'reconnecting' ? (
          <View style={styles.reconnecting} accessibilityLiveRegion="polite">
            <Ionicons name="wifi-outline" size={14} color="#FCD58A" />
            <Text variant="meta" style={{ color: '#FCD58A' }}>
              Connection lost. Reconnecting you… the call carries on for everyone else.
            </Text>
          </View>
        ) : null}
        {recordChip ? (
          <View
            style={[styles.recPill, { backgroundColor: alpha('#EF4444', 0.18) }]}
            accessibilityRole="text"
            accessibilityLabel={`${recordChip}. Everyone in the call can see this.`}
            accessibilityLiveRegion="polite"
            testID="call-rec-chip"
          >
            <View style={styles.recDot} />
            <Text variant="meta" style={{ color: '#FECACA' }}>
              {recordChip}
            </Text>
          </View>
        ) : rec ? (
          <View
            style={[styles.recPill, { backgroundColor: alpha('#EF4444', 0.18) }]}
            accessibilityRole="text"
            accessibilityLabel={`${recLabel}. Started by ${rec.startedBy === selfId ? 'you' : nameOf(rec.startedBy)}. Everyone in the call can see this.`}
            accessibilityLiveRegion="polite"
          >
            <View style={styles.recDot} />
            <Text variant="meta" style={{ color: '#FECACA' }}>
              {recLabel}
              {rec.startedBy === selfId ? '' : ` · started by ${nameOf(rec.startedBy)}`}
            </Text>
          </View>
        ) : null}
        {callError ? (
          <Pressable onPress={() => engine.calls.dismissError()} accessibilityRole="button">
            <Text variant="meta" style={{ color: '#FCA5A5', textAlign: 'center' }}>
              {callError} (tap to dismiss)
            </Text>
          </Pressable>
        ) : null}
      </View>
      {notice ? (
        <View style={styles.notice} accessibilityLiveRegion="polite">
          <Text variant="meta" style={{ color: '#FFFFFF', flex: 1 }}>
            {notice === 'video'
              ? `${nameOf(call.call.mediaChangedBy ?? '')} switched to video. Your camera stays off until you turn it on.`
              : `${nameOf(call.call.mediaChangedBy ?? '')} switched to voice only.`}
          </Text>
          {notice === 'video' && !media.camOn ? (
            <Pressable
              onPress={() => {
                void media.toggleCamera();
                setNotice(null);
              }}
              accessibilityRole="button"
              style={[styles.lobbyBtn, { backgroundColor: c.accent }]}
            >
              <Text variant="label" style={{ color: c.onAccent }}>
                Turn on
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => setNotice(null)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          >
            <Ionicons name="close" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      ) : null}
      {!voice && media.share ? (
        <View style={styles.share} testID="call-share">
          <CallVideo video={media.share.video} fit="contain" />
          <View style={styles.shareLabel}>
            <Ionicons
              name={media.share.info.kind === 'video' ? 'film' : 'desktop-outline'}
              size={14}
              color="#FFFFFF"
            />
            <Text
              variant="meta"
              numberOfLines={1}
              style={{ color: '#FFFFFF', flexShrink: 1 }}
              testID="call-share-label"
            >
              {callShareLabel(
                media.share.isLocal ? null : who(media.share.userId),
                media.share.info,
              )}
              {media.share.info.sound ? ' · with sound' : ''}
            </Text>
          </View>
        </View>
      ) : null}
      {voice ? (
        voiceView
      ) : (
        <ScrollView contentContainerStyle={styles.grid}>
          {(sheet === 'filters'
            ? // My own picture first, above the filters.
              [...tiles.filter((t) => t.isLocal), ...others]
            : tiles
          ).map((t) => (
            <View
              key={t.userId}
              style={[
                styles.tile,
                {
                  width: tileW,
                  height: cols === 1 ? Math.max(tileW * 0.75, 320) : tileW * 1.15,
                  borderColor: t.speaking ? c.accent : 'transparent',
                  backgroundColor: '#0F1D17',
                },
              ]}
              accessibilityLabel={`${t.isLocal ? 'You' : who(t.userId)}${t.ringing ? ', ringing' : ''}${t.micOn ? '' : ', muted'}${t.handUp ? ', hand raised' : ''}`}
            >
              {t.video ? (
                <CallVideo video={t.video} mirror={t.isLocal && media.facing === 'user'} />
              ) : (
                <CameraOffAvatar
                  userId={t.isLocal ? selfId : t.userId}
                  name={t.isLocal ? 'You' : who(t.userId)}
                  size={Math.min(tileW, 300) * 0.95}
                  speaking={t.speaking}
                >
                  <View style={styles.center}>
                    <PersonAvatar
                      userId={t.isLocal ? selfId : t.userId}
                      name={t.isLocal ? nameOf(selfId, { asWritten: true }) : who(t.userId)}
                      size={cols === 1 ? 96 : 64}
                    />
                  </View>
                </CameraOffAvatar>
              )}
              <View style={styles.nameTag}>
                {!t.micOn && !t.ringing ? (
                  <Ionicons name="mic-off" size={12} color="#FCA5A5" />
                ) : null}
                <Text variant="meta" numberOfLines={1} style={{ color: '#FFFFFF', flexShrink: 1 }}>
                  {t.isLocal ? 'You' : who(t.userId)}
                  {t.ringing ? ' · Ringing' : ''}
                </Text>
                {t.voiceFx ? <FxTag label={t.voiceFx} compact /> : null}
              </View>
              {t.weak && !t.ringing ? (
                <View style={styles.weak} accessibilityLabel="Weak connection">
                  <Ionicons name="cellular-outline" size={12} color="#202D27" />
                  <Text variant="meta" style={{ color: '#202D27', fontWeight: '600' }}>
                    {t.isLocal ? 'Your connection is weak' : 'Weak connection'}
                  </Text>
                </View>
              ) : t.videoHeight && t.videoHeight >= 700 && !t.handUp ? (
                <View style={styles.hdChip}>
                  <Text style={styles.hdText}>{resolutionLabel(t.videoHeight)}</Text>
                </View>
              ) : null}
              {t.handUp ? (
                <View style={[styles.hand, { backgroundColor: c.warning }]}>
                  <Text style={{ fontSize: 16 }}>✋</Text>
                </View>
              ) : null}
            </View>
          ))}
          {media.error ? (
            <View style={{ width: '100%', alignItems: 'center', gap: space.sm }}>
              <Text variant="meta" style={{ color: '#FCA5A5', textAlign: 'center', width: '100%' }}>
                {media.error}
                {Platform.OS === 'web' ? ' (the web preview needs a camera and microphone)' : ''}
              </Text>
              {media.status === 'failed' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/settings/call-test')}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 999,
                    backgroundColor: 'rgba(255,255,255,0.15)',
                  }}
                >
                  <Text variant="label" style={{ color: '#FFFFFF' }}>
                    Test calls
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      )}
      <BurstsRow bursts={media.bursts} nameOf={(id) => (id === selfId ? 'You' : who(id))} />
      {lobbyView}
      <RecordingConsentBar ctl={recCtl} selfId={selfId} onLeave={() => void leave()} />
      {sheet === 'record' ? (
        <RecordPanel ctl={recCtl} voice={voice} selfId={selfId} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === 'notes' ? (
        <CallNotesPanel
          callId={call.call.callId}
          callStartedAt={call.call.startedAt}
          liveAt={recSession?.liveAt ?? null}
          ctl={recCtl}
          selfId={selfId}
          captions={captions.history}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'keypad' ? <KeypadPanel onKey={media.sendDtmf} /> : null}
      {sheet === 'voice' ? <VoiceEffectsPanel onClose={() => setSheet(null)} /> : null}
      {sheet === 'filters' && !voice ? (
        <FilterSheet where="call" camOn={media.camOn} onClose={() => setSheet(null)} />
      ) : null}
      {sheet === 'react' ? (
        <ReactionsPanel
          onPick={(e) => {
            media.sendReaction(e);
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'add' ? (
        <AddPeoplePanel
          call={call.call}
          onRing={(ids) => engine.calls.invite(ids)}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {audioOpen ? (
        <View
          style={[styles.lobby, { borderColor: alpha('#FFFFFF', 0.18) }]}
          accessibilityLabel="Audio output"
        >
          <Text variant="label" style={{ color: '#FFFFFF' }}>
            Play the call through
          </Text>
          {media.outputs.map((o) => {
            const on = media.output === o.id;
            return (
              <Pressable
                key={o.id}
                onPress={() => {
                  void media.chooseOutput(o.id);
                  setAudioOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={o.label}
                style={styles.lobbyRow}
              >
                <Ionicons name={outputIcon(o.id)} size={20} color="#FFFFFF" />
                <Text variant="bodyStrong" style={{ flex: 1, color: '#FFFFFF' }}>
                  {o.label}
                </Text>
                {on ? <Ionicons name="checkmark" size={20} color="#86EFAC" /> : null}
              </Pressable>
            );
          })}
          {!media.outputs.length ? (
            <Text variant="meta" style={{ color: 'rgba(255,255,255,0.7)' }}>
              Only this device's own speaker is available.
            </Text>
          ) : null}
          {media.hasRoutePicker ? (
            <Pressable
              onPress={() => {
                void media.showRoutePicker();
                setAudioOpen(false);
              }}
              accessibilityRole="button"
              style={styles.lobbyRow}
            >
              <Ionicons name="bluetooth" size={20} color="#FFFFFF" />
              <Text variant="bodyStrong" style={{ flex: 1, color: '#FFFFFF' }}>
                Bluetooth, AirPlay and more…
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {captions.on || captions.active ? (
        <View style={styles.captions} pointerEvents="none">
          {captions.on
            ? captions.lines.map((l) => (
                <Text
                  key={l.id}
                  testID="caption-line"
                  style={[styles.captionLine, { color: '#FFFFFF' }]}
                  accessibilityLiveRegion="polite"
                >
                  <Text variant="bodyStrong" style={{ color: 'rgba(255,255,255,0.8)' }}>
                    {l.name}:{' '}
                  </Text>
                  {l.text}
                </Text>
              ))
            : null}
          <Text variant="meta" style={styles.captionNotice} testID="captions-notice">
            {captionsNotice({
              on: captions.on,
              lines: captions.lines.length,
              error: captions.error,
              canSend: captions.canSend,
            })}
          </Text>
        </View>
      ) : null}
      <TrimControls.Provider value={sheet === 'voice' || (sheet === 'filters' && !voice)}>
        <View style={[styles.controls, { paddingBottom: insets.bottom + space.lg }]}>
          <Control
            icon={media.micOn ? 'mic' : 'mic-off'}
            label={media.micOn ? 'Mute' : 'Unmute'}
            active={!media.micOn}
            disabled={media.onHold}
            keep
            onPress={() => void media.toggleMic()}
          />
          {voice || (!can.video && !media.camOn) ? null : (
            <Control
              icon={media.camOn ? 'videocam' : 'videocam-off'}
              label={media.camOn ? 'Camera off' : 'Camera on'}
              active={!media.camOn}
              keep={sheet === 'filters'}
              onPress={() => {
                stopFilterPreview();
                void media.toggleCamera();
              }}
            />
          )}
          {voice ||
          (!can.video && !media.camOn) ||
          !featureShown(features, 'calls.backgrounds') ? null : (
            <Control
              icon="glasses"
              label="Filters"
              active={sheet === 'filters' || filtersOn}
              keep={sheet === 'filters'}
              onPress={() => toggleSheet('filters')}
            />
          )}
          {!voice && media.camOn ? (
            <Control icon="camera-reverse" label="Flip" onPress={() => void media.flipCamera()} />
          ) : null}
          {!voice && media.canShareScreen && (can.screenShare || media.share?.isLocal) ? (
            <Control
              icon={media.share?.isLocal ? 'stop-circle-outline' : 'phone-portrait-outline'}
              label={media.share?.isLocal ? 'Stop share' : 'Share screen'}
              active={!!media.share?.isLocal}
              disabled={!!media.share && !media.share.isLocal}
              onPress={() => void media.toggleScreenShare()}
            />
          ) : null}
          <Control
            icon={media.output ? outputIcon(media.output) : 'volume-high'}
            label={media.output ? outputLabel(media.output) : 'Speaker'}
            active={audioOpen}
            onPress={() => {
              void media.refreshOutputs();
              setAudioOpen((o) => !o);
            }}
          />
          <Control
            icon="keypad"
            label="Keypad"
            active={sheet === 'keypad'}
            onPress={() => toggleSheet('keypad')}
          />
          <Control
            icon={media.onHold ? 'play' : 'pause'}
            label={media.onHold ? 'Resume' : 'Hold'}
            active={media.onHold}
            onPress={() => void media.toggleHold()}
          />
          {featureShown(features, 'calls.add_people') ? (
            <Control
              icon="person-add"
              label="Add"
              active={sheet === 'add'}
              onPress={() => toggleSheet('add')}
            />
          ) : null}
          {voice ? null : (
            <Control
              icon="hand-left"
              label={media.handUp ? 'Lower hand' : 'Raise hand'}
              active={media.handUp}
              onPress={() => void media.toggleHand()}
            />
          )}
          <Control
            icon="pulse"
            label={myVoiceOn ? myVoice.label : 'Voices'}
            active={sheet === 'voice' || myVoiceOn}
            keep
            onPress={() => toggleSheet('voice')}
          />
          <Control
            icon="happy"
            label="React"
            active={sheet === 'react'}
            onPress={() => toggleSheet('react')}
          />
          {config?.captionsEnabled ? (
            <Control
              icon={captions.on ? 'text' : 'text-outline'}
              label={captions.on ? 'Captions off' : 'Captions'}
              active={captions.on}
              onPress={() => captions.setOn(!captions.on)}
            />
          ) : null}
          {rec && !recSession ? (
            // A recording started the old way (server button): stop it here.
            <Control
              icon="stop"
              label="Stop rec"
              active
              disabled={recBusy || rec.status === 'stopping'}
              onPress={() => void toggleRecording()}
            />
          ) : recSession || canKeep ? (
            <Control
              icon={recSession ? 'stop' : 'radio-button-on'}
              label={recSession ? 'Recording' : 'Record'}
              active={sheet === 'record' || !!recSession}
              onPress={() => toggleSheet('record')}
            />
          ) : null}
          <Control
            icon="create-outline"
            label="Notes"
            active={sheet === 'notes'}
            onPress={() => toggleSheet('notes')}
          />
          {(voice ? can.video : can.voice) ? (
            <Control
              icon={voice ? 'videocam' : 'call'}
              label={voice ? 'Video' : 'Voice only'}
              onPress={() => void engine.calls.switchMedia(voice ? 'video' : 'audio')}
            />
          ) : null}
          {memberOfChat ? (
            <Control
              icon="chatbubble-ellipses"
              label={chatUnread ? `Chat · ${chatUnread}` : 'Chat'}
              active={chatUnread > 0}
              onPress={openChat}
            />
          ) : null}
          <Control icon="call" label="End" danger keep onPress={() => void leave()} />
          {canEnd ? (
            <Control
              icon="stop-circle"
              label="End for all"
              danger
              onPress={() => void leave(true)}
            />
          ) : null}
        </View>
      </TrimControls.Provider>
    </View>
  );
}

const jitsiFilterNote = (c: JitsiCamera): string | null =>
  !c.ready
    ? 'Filters start when the call has connected. If they don’t, this Jitsi server needs SampConnect’s camera tools: your administrator can update the jitsi-web image.'
    : c.failed
      ? 'Camera effects couldn’t start in this call.'
      : c.face === 'unavailable'
        ? 'Face filters can’t run on this phone. Colours and backgrounds still work.'
        : null;

/** On while the voices or filters sheet is open: it needs the room, so only the `keep` buttons stay. */
const TrimControls = createContext(false);

/**
 * One round button. It has to stay outside CallScreen: defined inside, every redraw (each second,
 * and whenever someone speaks) replaced all the buttons, and a press in progress was lost.
 */
function Control({
  icon,
  label,
  onPress,
  active,
  danger,
  disabled,
  keep,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** Stays while such a sheet is open; End must stay in reach. */
  keep?: boolean;
}) {
  const c = useTheme().theme.colors;
  const trimmed = useContext(TrimControls);
  if (trimmed && !keep) return null;
  return (
    <View style={{ alignItems: 'center', gap: 6, width: 64 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: !!active, disabled: !!disabled }}
        disabled={disabled}
        style={({ pressed }) => [
          styles.ctl,
          {
            opacity: disabled ? 0.5 : 1,
            backgroundColor: danger
              ? c.danger
              : active
                ? '#FFFFFF'
                : alpha('#FFFFFF', pressed ? 0.24 : 0.14),
          },
        ]}
      >
        <Ionicons
          name={icon}
          size={24}
          color={
            danger
              ? '#FFFFFF'
              : icon === 'radio-button-on'
                ? '#F87171'
                : active
                  ? icon === 'stop'
                    ? '#DC2626'
                    : '#050A08'
                  : '#FFFFFF'
          }
          style={icon === 'call' ? { transform: [{ rotate: '135deg' }] } : undefined}
        />
      </Pressable>
      <Text variant="meta" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.75)' }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  voice: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
    gap: space.md,
  },
  voiceGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.md },
  bigRing: { padding: 6, borderRadius: 999, borderWidth: 4 },
  smallRing: { padding: 3, borderRadius: 999, borderWidth: 3 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.md,
    marginBottom: space.sm,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  header: { alignItems: 'center', paddingVertical: space.md, paddingHorizontal: space.lg, gap: 2 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    padding: space.md,
    justifyContent: 'center',
  },
  tile: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: 3 },
  share: {
    marginHorizontal: space.md,
    marginBottom: space.sm,
    aspectRatio: 16 / 9,
    maxHeight: '45%',
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  shareLabel: {
    position: 'absolute',
    left: 8,
    top: 8,
    right: 8,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  nameTag: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  minimise: { position: 'absolute', left: space.md, top: 0, padding: 6, zIndex: 1 },
  captions: { alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingBottom: space.sm },
  captionLine: {
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    textAlign: 'center',
    overflow: 'hidden',
  },
  captionNotice: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    color: 'rgba(255,255,255,0.8)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 2,
    overflow: 'hidden',
    textAlign: 'center',
  },
  hand: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lobby: {
    marginHorizontal: space.md,
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    backgroundColor: 'rgba(17,24,39,0.96)',
  },
  lobbyRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  lobbyBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  recPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  weak: {
    position: 'absolute',
    top: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(251,191,36,0.92)',
  },
  hdChip: {
    position: 'absolute',
    top: 8,
    right: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  hdText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  qualityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'center',
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(196,181,253,0.45)',
    backgroundColor: 'rgba(139,92,246,0.18)',
  },
  reconnecting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(245,184,61,0.16)',
  },
  recDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#EF4444' },
  controls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.md,
    paddingTop: space.lg,
    paddingHorizontal: space.md,
  },
  ctl: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
});

/** "Voice effect" tag next to someone whose voice is changed (everyone sees it). */
function FxTag({ label, compact }: { label: string; compact?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: '#A74F21',
        borderRadius: 999,
        paddingHorizontal: 6,
        paddingVertical: 2,
        maxWidth: compact ? 90 : 160,
      }}
      accessibilityLabel={`Voice effect: ${label}`}
      testID="voice-fx-tag"
    >
      <Ionicons name="pulse" size={11} color="#FFFFFF" />
      <Text
        variant="meta"
        numberOfLines={1}
        style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700' }}
      >
        {label}
      </Text>
    </View>
  );
}
