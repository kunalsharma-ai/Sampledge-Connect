import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAudioPlayer } from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg';
import {
  TEMPORARY_EXPIRY_PRESETS,
  TEMPORARY_KIND_LABEL,
  TEMPORARY_MAX_VIEWS,
  TEMPORARY_MODE_INFO,
  TEMPORARY_MODES,
  TEMPORARY_VIEW_SECONDS_PRESETS,
  myTemporaryState,
  temporaryOf,
  type TemporaryContentKind,
  type TemporaryInfo,
  type TemporaryMode,
  type TemporaryOptions,
  type TemporaryView,
} from '@sampledge/contracts';
import type { LocalMessage } from '../db/store';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from './Button';
import { Text } from './Text';

/**
 * Temporary messages on the phone (docs/temporary-messages.md): the composer's sheet, the sealed
 * bubble and the full-screen viewer. Every limit is enforced by the server.
 */

const GRADIENT = ['#d946ef', '#fb923c'] as const;

const KIND_ICON: Record<TemporaryContentKind, keyof typeof Ionicons.glyphMap> = {
  text: 'chatbubble-ellipses',
  image: 'image',
  video: 'videocam',
  audio: 'musical-notes',
  voice: 'mic',
  document: 'document-text',
};
const MODE_ICON: Record<TemporaryMode, keyof typeof Ionicons.glyphMap> = {
  once: 'eye',
  limited: 'repeat',
  timed: 'timer',
  expiring: 'hourglass',
};
const DEFAULTS: Record<TemporaryMode, TemporaryOptions> = {
  once: { mode: 'once' },
  limited: { mode: 'limited', maxViews: 3 },
  timed: { mode: 'timed', viewSeconds: 10 },
  expiring: { mode: 'expiring', expiresInSeconds: 86_400 },
};

export function temporaryShort(o: TemporaryOptions): string {
  if (o.mode === 'once') return 'View once';
  if (o.mode === 'limited') return `${o.maxViews ?? 2} views`;
  if (o.mode === 'timed') return `${o.viewSeconds ?? 10}s view`;
  const p = TEMPORARY_EXPIRY_PRESETS.find((x) => x.seconds === o.expiresInSeconds);
  return `Expires ${p ? p.label : 'later'}`;
}

// ---------- composer ----------

export function TemporarySheet({
  visible,
  value,
  onChange,
  onClose,
}: {
  visible: boolean;
  value: TemporaryOptions | null;
  onChange: (v: TemporaryOptions | null) => void;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  const set = (p: Partial<TemporaryOptions>) => value && onChange({ ...value, ...p });
  const chip = (on: boolean) => [
    styles.chip,
    { backgroundColor: on ? c.accent : alpha(c.text, 0.06), borderColor: on ? c.accent : c.border },
  ];
  const toggle = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    on: boolean,
    flip: (v: boolean) => void,
  ) => (
    <Pressable
      key={label}
      onPress={() => flip(!on)}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      style={[
        styles.toggle,
        {
          borderColor: on ? c.accent : c.border,
          backgroundColor: on ? alpha(c.accent, 0.12) : 'transparent',
        },
      ]}
    >
      <Ionicons name={icon} size={15} color={on ? c.accent : c.textMuted} />
      <Text variant="meta" style={{ color: on ? c.accent : c.textMuted }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View
        style={[styles.backdrop, { backgroundColor: alpha('#000000', theme.dark ? 0.55 : 0.3) }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View
          testID="temporary-sheet"
          style={[
            styles.sheet,
            {
              backgroundColor: c.surfaceRaised,
              borderColor: c.border,
              marginBottom: insets.bottom + space.sm,
            },
          ]}
        >
          <ScrollView contentContainerStyle={{ gap: space.md }}>
            <View style={styles.headRow}>
              <LinearGradient colors={GRADIENT} style={styles.headIcon}>
                <Ionicons name="flame" size={18} color="#fff" />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <Text variant="heading">Temporary message</Text>
                <Text variant="meta" tone="muted">
                  Text, photos, videos, audio and files. The server enforces the limits.
                </Text>
              </View>
            </View>
            <View style={{ gap: 4 }} accessibilityRole="radiogroup">
              {[null, ...TEMPORARY_MODES].map((m) => {
                const on = m === null ? !value : value?.mode === m;
                return (
                  <Pressable
                    key={m ?? 'standard'}
                    onPress={() =>
                      onChange(
                        m === null
                          ? null
                          : value?.mode === m
                            ? value
                            : {
                                ...DEFAULTS[m],
                                allowReplay: value?.allowReplay,
                                allowDownload: value?.allowDownload,
                                allowForward: value?.allowForward,
                                allowSave: value?.allowSave,
                              },
                      )
                    }
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={[styles.modeRow, on && { backgroundColor: alpha(c.accent, 0.12) }]}
                  >
                    {on && m ? (
                      <LinearGradient colors={GRADIENT} style={styles.modeIcon}>
                        <Ionicons name={MODE_ICON[m]} size={16} color="#fff" />
                      </LinearGradient>
                    ) : (
                      <View style={[styles.modeIcon, { backgroundColor: alpha(c.text, 0.06) }]}>
                        <Ionicons
                          name={m ? MODE_ICON[m] : 'chatbubble-outline'}
                          size={16}
                          color={on ? c.accent : c.textMuted}
                        />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyStrong">
                        {m ? TEMPORARY_MODE_INFO[m].label : 'Standard'}
                      </Text>
                      <Text variant="meta" tone="muted" numberOfLines={1}>
                        {m ? TEMPORARY_MODE_INFO[m].description : 'Stays like any other message.'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {value?.mode === 'limited' ? (
              <View style={styles.stepRow}>
                <Text variant="bodyStrong">Views</Text>
                <View style={styles.stepper}>
                  <Pressable
                    accessibilityLabel="Fewer views"
                    disabled={(value.maxViews ?? 2) <= 2}
                    onPress={() => set({ maxViews: (value.maxViews ?? 2) - 1 })}
                    style={[styles.stepBtn, { borderColor: c.border }]}
                  >
                    <Ionicons name="remove" size={16} color={c.text} />
                  </Pressable>
                  <Text variant="bodyStrong">{value.maxViews ?? 2}</Text>
                  <Pressable
                    accessibilityLabel="More views"
                    disabled={(value.maxViews ?? 2) >= TEMPORARY_MAX_VIEWS}
                    onPress={() => set({ maxViews: (value.maxViews ?? 2) + 1 })}
                    style={[styles.stepBtn, { borderColor: c.border }]}
                  >
                    <Ionicons name="add" size={16} color={c.text} />
                  </Pressable>
                </View>
              </View>
            ) : null}
            {value?.mode === 'timed' ? (
              <View style={{ gap: 6 }}>
                <Text variant="label" tone="muted">
                  Seconds per view
                </Text>
                <View style={styles.chips}>
                  {TEMPORARY_VIEW_SECONDS_PRESETS.map((s) => (
                    <Pressable
                      key={s}
                      onPress={() => set({ viewSeconds: s })}
                      style={chip(value.viewSeconds === s)}
                    >
                      <Text
                        variant="label"
                        style={{ color: value.viewSeconds === s ? c.onAccent : c.text }}
                      >
                        {s}s
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
            {value ? (
              <>
                <View style={{ gap: 6 }}>
                  <Text variant="label" tone="muted">
                    {value.mode === 'expiring' ? 'Expires after' : 'If not opened, expires after'}
                  </Text>
                  <View style={styles.chips}>
                    {TEMPORARY_EXPIRY_PRESETS.map((p) => {
                      const cur =
                        value.expiresInSeconds ??
                        (value.mode === 'expiring' ? 86_400 : 30 * 86_400);
                      return (
                        <Pressable
                          key={p.seconds}
                          onPress={() => set({ expiresInSeconds: p.seconds })}
                          style={chip(cur === p.seconds)}
                        >
                          <Text
                            variant="label"
                            style={{ color: cur === p.seconds ? c.onAccent : c.text }}
                          >
                            {p.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
                <View style={styles.toggles}>
                  {value.mode !== 'expiring'
                    ? toggle('repeat', 'Allow replay', !!value.allowReplay, (v) =>
                        set({ allowReplay: v }),
                      )
                    : null}
                  {toggle('download', 'Allow download', !!value.allowDownload, (v) =>
                    set({ allowDownload: v }),
                  )}
                  {toggle('arrow-redo', 'Allow forwarding', !!value.allowForward, (v) =>
                    set({ allowForward: v }),
                  )}
                  {toggle('bookmark', 'Allow keeping', !!value.allowSave, (v) =>
                    set({ allowSave: v }),
                  )}
                </View>
                <Text variant="meta" tone="subtle">
                  Screenshots and screen recordings can’t be blocked on every phone. Only send what
                  you’re comfortable with.
                </Text>
              </>
            ) : null}
            <Button title="Done" onPress={onClose} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function TemporaryPill({
  value,
  onClear,
}: {
  value: TemporaryOptions;
  onClear: () => void;
}) {
  return (
    <LinearGradient
      colors={GRADIENT}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={styles.pill}
    >
      <Ionicons name={MODE_ICON[value.mode]} size={13} color="#fff" />
      <Text variant="label" style={{ color: '#fff' }} testID="temporary-pill">
        {temporaryShort(value)}
      </Text>
      <Pressable onPress={onClear} accessibilityLabel="Turn off temporary message" hitSlop={8}>
        <Ionicons name="close" size={14} color="#fff" />
      </Pressable>
    </LinearGradient>
  );
}

// ---------- bubble ----------

function leftLabel(expiresAt: unknown): string | null {
  if (typeof expiresAt !== 'string') return null;
  const ms = Date.parse(expiresAt) - Date.now();
  if (ms <= 0) return 'expiring now';
  if (ms > 86_400_000) return `${Math.ceil(ms / 86_400_000)}d left`;
  if (ms > 3_600_000) return `${Math.ceil(ms / 3_600_000)}h left`;
  return `${Math.max(1, Math.ceil(ms / 60_000))}m left`;
}

export function TemporaryBubble({
  message,
  own,
  selfId,
  nameOf,
  onLongPress,
}: {
  message: LocalMessage;
  own: boolean;
  selfId: string;
  nameOf: (userId: string) => string;
  onLongPress: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const info = temporaryOf(message)!;
  const [viewing, setViewing] = useState(false);
  const state = myTemporaryState(info, selfId);
  const ended = info.ended ?? (message.deletedAt ? { reason: 'expired' as const, at: '' } : null);
  const pending = !message.messageId;
  const used = !own && !ended && state.left === 0;
  const canOpen = !ended && !pending && !used;
  const kind = TEMPORARY_KIND_LABEL[info.kind];
  const opened = info.viewers.filter((v) => v.userId !== selfId);
  const title = ended
    ? ended.reason === 'viewed'
      ? 'Opened'
      : 'Expired'
    : used
      ? 'Opened'
      : own
        ? kind
        : info.mode === 'once'
          ? `View once ${kind.toLowerCase()}`
          : `Tap to view ${kind.toLowerCase()}`;
  const sub = ended
    ? ended.reason === 'viewed'
      ? 'Everyone has seen it. It’s gone now.'
      : `This temporary ${kind.toLowerCase()} expired.`
    : pending
      ? 'Sending…'
      : own
        ? opened.length
          ? `${opened.some((v) => v.kept) ? 'Kept' : 'Opened'} by ${opened
              .slice(0, 2)
              .map((v) => nameOf(v.userId))
              .join(', ')}${opened.length > 2 ? ` +${opened.length - 2}` : ''}`
          : 'Not opened yet'
        : used
          ? 'No views left'
          : state.kept
            ? 'Kept in chat'
            : state.left === null
              ? 'Open as often as you like'
              : `${state.left} view${state.left === 1 ? '' : 's'} left`;
  const left = ended ? null : leftLabel(message.metadata?.expiresAt);
  const bright = !ended && !used;
  const fg = bright && own ? '#fff' : c.text;

  const body = (
    <>
      <View
        style={[
          styles.bubbleIcon,
          bright
            ? { backgroundColor: own ? 'rgba(255,255,255,0.22)' : '#d946ef' }
            : { borderWidth: 2, borderStyle: 'dashed', borderColor: c.border },
        ]}
      >
        <Ionicons
          name={bright ? KIND_ICON[info.kind] : 'eye-off'}
          size={18}
          color={bright ? '#fff' : c.textMuted}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong" style={{ color: fg }} numberOfLines={1}>
          {title}
        </Text>
        <Text variant="meta" style={{ color: fg, opacity: 0.85 }} numberOfLines={1}>
          {sub}
        </Text>
        {left ? (
          <Text variant="meta" style={{ color: fg, opacity: 0.7, fontSize: 11 }}>
            ⏳ {left}
          </Text>
        ) : null}
      </View>
    </>
  );
  return (
    <>
      <Pressable
        testID="temporary-bubble"
        onPress={canOpen ? () => setViewing(true) : undefined}
        onLongPress={onLongPress}
        delayLongPress={300}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${sub}`}
        style={({ pressed }) => [{ transform: [{ scale: pressed && canOpen ? 0.98 : 1 }] }]}
      >
        {bright && own ? (
          <LinearGradient
            colors={GRADIENT}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.bubble}
          >
            {body}
          </LinearGradient>
        ) : (
          <View
            style={[
              styles.bubble,
              {
                backgroundColor: bright ? alpha('#d946ef', 0.1) : c.surface,
                borderColor: bright ? alpha('#d946ef', 0.4) : c.border,
                borderWidth: 1,
              },
            ]}
          >
            {body}
          </View>
        )}
      </Pressable>
      {viewing && message.messageId ? (
        <TemporaryViewer
          messageId={message.messageId}
          own={own}
          info={info}
          sender={nameOf(message.senderId)}
          onClose={() => setViewing(false)}
        />
      ) : null}
    </>
  );
}

// ---------- viewer ----------

function TemporaryViewer({
  messageId,
  own,
  info,
  sender,
  onClose,
}: {
  messageId: string;
  own: boolean;
  info: TemporaryInfo;
  sender: string;
  onClose: () => void;
}) {
  const { engine } = useWorkspace();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<TemporaryView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  const [now, setNow] = useState(Date.now());
  const started = useRef(Date.now());

  useEffect(() => {
    let live = true;
    engine.temporary<TemporaryView>(messageId, 'view').then(
      (v) => {
        if (!live) return;
        started.current = Date.now();
        setView(v);
        setKept(v.kept);
      },
      (e: unknown) => live && setError(e instanceof Error ? e.message : 'Couldn’t open it'),
    );
    return () => {
      live = false;
      void engine.temporary(messageId, 'view/close').catch(() => undefined);
    };
  }, [engine, messageId]);
  useEffect(() => {
    if (!view) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [view]);
  const total = view?.viewSeconds && !own && !kept ? view.viewSeconds * 1000 : null;
  const left = total ? Math.max(0, total - (now - started.current)) : null;
  const sessionLeft = view ? Date.parse(view.sessionEndsAt) - now : 1;
  useEffect(() => {
    if (view && ((left !== null && left <= 0) || sessionLeft <= 0)) onClose();
  }, [left, sessionLeft, view, onClose]);

  const keep = async () => {
    try {
      await engine.temporary(messageId, 'keep');
      setKept(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t keep it');
    }
  };
  const R = 16;
  const C = 2 * Math.PI * R;
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View
        style={[
          styles.viewer,
          { paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.sm },
        ]}
        testID="temporary-viewer"
      >
        <View style={styles.viewerHead}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" style={{ color: '#fff' }}>
              {own ? 'Your temporary message' : `From ${sender}`}
            </Text>
            <Text variant="meta" style={{ color: 'rgba(255,255,255,0.7)' }}>
              🔥 {TEMPORARY_MODE_INFO[info.mode].label}
              {view && !own && view.left !== null
                ? ` · ${view.left} view${view.left === 1 ? '' : 's'} left`
                : ''}
              {kept ? ' · Kept' : ''}
            </Text>
          </View>
          {left !== null && total ? (
            <View
              style={styles.ring}
              accessibilityRole="timer"
              accessibilityLabel={`${Math.ceil(left / 1000)} seconds left`}
            >
              <Svg width={40} height={40} style={StyleSheet.absoluteFill}>
                <Defs>
                  <SvgGradient id="ring" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={GRADIENT[0]} />
                    <Stop offset="1" stopColor={GRADIENT[1]} />
                  </SvgGradient>
                </Defs>
                <Circle
                  cx={20}
                  cy={20}
                  r={R}
                  stroke="rgba(255,255,255,0.15)"
                  strokeWidth={3}
                  fill="none"
                />
                <Circle
                  cx={20}
                  cy={20}
                  r={R}
                  stroke="url(#ring)"
                  strokeWidth={3}
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={`${C}`}
                  strokeDashoffset={C * (1 - left / total)}
                  transform="rotate(-90 20 20)"
                />
              </Svg>
              <Text variant="bodyStrong" style={{ color: '#fff' }}>
                {Math.ceil(left / 1000)}
              </Text>
            </View>
          ) : null}
          <Pressable
            onPress={onClose}
            accessibilityLabel="Close"
            hitSlop={10}
            style={{ marginLeft: space.sm }}
          >
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.viewerBody}>
          {error ? (
            <Animated.View entering={FadeIn} style={styles.center}>
              <Ionicons name="eye-off" size={34} color="rgba(255,255,255,0.5)" />
              <Text variant="bodyStrong" style={{ color: '#fff', textAlign: 'center' }}>
                {error}
              </Text>
            </Animated.View>
          ) : !view ? (
            <View style={styles.center}>
              <ActivityIndicator color={GRADIENT[1]} />
            </View>
          ) : (
            <Animated.View entering={ZoomIn.duration(220)} style={{ gap: space.md }}>
              {view.files.map((f) =>
                f.mimeType.startsWith('image/') ? (
                  <Image
                    key={f.attachmentId}
                    source={{ uri: f.url }}
                    style={styles.media}
                    resizeMode="contain"
                    accessibilityLabel={f.fileName}
                  />
                ) : f.mimeType.startsWith('video/') ? (
                  <TempVideo key={f.attachmentId} uri={f.url} />
                ) : f.mimeType.startsWith('audio/') ? (
                  <TempAudio key={f.attachmentId} uri={f.url} voice={f.recording === 'voice'} />
                ) : (
                  <Pressable
                    key={f.attachmentId}
                    onPress={() => void Linking.openURL(f.url)}
                    style={styles.doc}
                  >
                    <Ionicons name="document-text" size={24} color="#fff" />
                    <Text variant="bodyStrong" style={{ color: '#fff', flex: 1 }} numberOfLines={1}>
                      {f.fileName}
                    </Text>
                  </Pressable>
                ),
              )}
              {view.text ? (
                <View style={styles.textCard}>
                  <Text variant="body" style={{ color: '#fff' }} selectable={false}>
                    {view.text}
                  </Text>
                </View>
              ) : null}
            </Animated.View>
          )}
        </ScrollView>
        {view ? (
          <View style={styles.viewerFoot}>
            <Text variant="meta" style={{ color: 'rgba(255,255,255,0.5)', flex: 1 }}>
              🔒 Screenshots can’t be blocked on every phone.
            </Text>
            {view.canKeep && !kept ? (
              <Button title="Keep" icon="bookmark" kind="quiet" onPress={() => void keep()} />
            ) : null}
            {view.files.some((f) => f.downloadUrl) ? (
              <Button
                title="Download"
                icon="download"
                kind="quiet"
                onPress={() =>
                  void Linking.openURL(view.files.find((f) => f.downloadUrl)!.downloadUrl!)
                }
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function TempVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer({ uri }, (p) => p.play());
  return (
    <VideoView
      player={player}
      style={styles.media}
      contentFit="contain"
      nativeControls
      allowsPictureInPicture={false}
    />
  );
}

function TempAudio({ uri, voice }: { uri: string; voice: boolean }) {
  const player = useAudioPlayer({ uri });
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    player.play();
    setPlaying(true);
  }, [player]);
  return (
    <Pressable
      onPress={() => {
        if (playing) player.pause();
        else player.play();
        setPlaying(!playing);
      }}
      style={styles.doc}
      accessibilityLabel={playing ? 'Pause' : 'Play'}
    >
      <Ionicons name={playing ? 'pause' : 'play'} size={24} color="#fff" />
      <Text variant="bodyStrong" style={{ color: '#fff' }}>
        {voice ? 'Voice message' : 'Audio'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', padding: space.sm },
  sheet: { borderRadius: radius.lg, borderWidth: 1, padding: space.lg, maxHeight: '88%' },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  headIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
  },
  modeIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  toggles: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    width: '48.5%',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginHorizontal: space.md,
    marginTop: space.xs,
  },
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: 220,
    maxWidth: 290,
  },
  bubbleIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewer: { flex: 1, backgroundColor: '#0a0a0a' },
  viewerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    gap: space.sm,
  },
  viewerBody: { flexGrow: 1, justifyContent: 'center', padding: space.lg },
  viewerFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
  },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.sm, minHeight: 240 },
  media: { width: '100%', height: 420, borderRadius: radius.md, backgroundColor: '#000' },
  doc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  textCard: {
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  ring: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
