import { Ionicons } from '@expo/vector-icons';
import {
  formatClipDuration,
  MAX_STATUS_MEDIA_MS,
  STATUS_BACKGROUNDS,
  STATUS_FONTS,
  statusRingKind,
  studioPlainText,
  uuidv7,
  type Connection,
  type NetworkStatus,
  type StatusList,
  DEFAULT_STATUS_HOURS,
  STATUS_DURATION_PRESETS,
  resolveStatusExpiry,
  statusDurationLabel,
  statusEndLabel,
} from '@sampledge/contracts';
import { STATUS_FONT_FACES } from '@sampledge/design-tokens';
import * as DocumentPicker from 'expo-document-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Button } from '../../../components/Button';
import { Chips } from '../../../components/Chips';
import { ScheduleSheet } from '../../../components/ScheduleSheet';
import { Glass } from '../../../components/Glass';
import { Screen } from '../../../components/Screen';
import { RingChip, statusFontStyle } from '../../../components/StatusRing';
import { StudioView } from '../../../components/studio/StudioView';
import { Text } from '../../../components/Text';
import { useVoiceRecorder } from '../../../components/VoiceRecorder';
import { keepPickedFile, localFileSize } from '../../../lib/localFiles';
import { serverNow } from '../../../lib/server-clock';
import { AUDIENCE_LABEL, STATUS_GRADIENT } from '../../../lib/network';
import { setStudioDraft, useStudioDraft } from '../../../lib/studioDraft';
import { useWorkspace } from '../../../state/AppProvider';
import { useNet } from '../../../state/useNetwork';
import { weights, radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';

type Kind = NetworkStatus['kind'] | 'studio';
type Audience = NetworkStatus['audience'];
type Media = { localUri: string; fileName: string; mimeType: string; sizeBytes: number };

const EMOJI = [
  '😀',
  '😂',
  '🥹',
  '😍',
  '🥳',
  '😎',
  '🙏',
  '🔥',
  '✨',
  '🎉',
  '❤️',
  '💯',
  '🌅',
  '☕',
  '🚀',
  '🎶',
];
const AUDIENCES: Audience[] = ['public', 'connections', 'followers', 'selected', 'lists', 'except'];
const AUDIENCE_HINT: Record<Audience, string> = {
  public: 'Anyone who can see your profile, and your public page.',
  connections: 'Only people you’re connected with.',
  followers: 'Your connections and the people who follow you.',
  selected: 'Only the people you pick. A private status: never on your public page.',
  lists: 'Only the people in the groups you pick, like Close friends. Private.',
  except: 'Your connections, apart from the people you pick.',
};
/** Status Duration: 1h to 7 days (24 hours by default), then Custom for a date and time. */
const HOURS: { key: string; label: string }[] = [
  ...STATUS_DURATION_PRESETS.map((p) => ({
    key: String(p.hours),
    label: p.hours === DEFAULT_STATUS_HOURS ? `${p.label} · default` : p.label,
  })),
  { key: 'custom', label: 'Custom…' },
];
const MAX_BYTES = 64 * 1024 * 1024;

/**
 * A new status: text on a colour in one of five fonts, a photo, a video or a voice note,
 * for an audience and a time. Works offline: it is kept on the phone (media too) and goes
 * up once you're online.
 */
export default function NewStatus() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const connections = useNet<Connection[]>('/v1/network/connections');
  const lists = useNet<StatusList[]>('/v1/network/status-lists');
  const voice = useVoiceRecorder();
  const [kind, setKind] = useState<Kind>('studio');
  const design = useStudioDraft();
  // A new screen starts with no design from an earlier status.
  useEffect(() => () => setStudioDraft(null), []);
  const [text, setText] = useState('');
  const [bg, setBg] = useState<NetworkStatus['background']>('ocean');
  const [font, setFont] = useState<NetworkStatus['font']>('sans');
  const [media, setMedia] = useState<Media | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  // MySpace → Social Circles opens this with ?group=<name> to start a circle (status list).
  const { group } = useLocalSearchParams<{ group?: string }>();
  const [audience, setAudience] = useState<Audience>(group ? 'lists' : 'connections');
  const [picked, setPicked] = useState<string[]>([]);
  const [except, setExcept] = useState<string[]>([]);
  const [listIds, setListIds] = useState<string[]>([]);
  const [hours, setHours] = useState('24');
  /** Custom duration: the exact end, in this phone's time zone (sent as UTC). */
  const [customAt, setCustomAt] = useState<number | null>(null);
  const [pickingEnd, setPickingEnd] = useState(false);
  const [allowReplies, setAllowReplies] = useState(true);
  const [allowComments, setAllowComments] = useState(true);
  const [allowSharing, setAllowSharing] = useState(true);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [newGroup, setNewGroup] = useState<{ name: string; ids: string[] } | null>(
    group ? { name: group.slice(0, 40), ids: [] } : null,
  );
  const [error, setError] = useState<string | null>(null);

  const people = (connections.data ?? []).map((x) => ({
    key: x.person.userId,
    label: x.person.displayName,
  }));
  const toggle = (set: (f: (p: string[]) => string[]) => void) => (id: string) =>
    set((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const pick = async (k: 'image' | 'video') => {
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: [k === 'image' ? 'images' : 'videos'],
      quality: 0.85,
      videoMaxDuration: MAX_STATUS_MEDIA_MS / 1000,
      // iPhone videos are often HEVC, which Android phones and browsers may not play: ask iOS
      // for the most compatible version (H.264) so everyone can watch it.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    const picked = r.canceled ? null : r.assets[0];
    if (!picked) return;
    const a = k === 'image' ? await shrinkStatusPhoto(picked) : picked;
    const mimeType = a.mimeType ?? (k === 'image' ? 'image/jpeg' : 'video/mp4');
    const fileName = a.fileName ?? `status.${mimeType.split('/')[1] ?? 'bin'}`;
    const sizeBytes = a.fileSize ?? 0;
    if (sizeBytes > MAX_BYTES) return setError('That file is over 64 MB.');
    if (a.duration && a.duration > MAX_STATUS_MEDIA_MS) {
      return setError('Videos can be up to 3 minutes long.');
    }
    setMedia({ localUri: await keepPickedFile(a.uri, fileName), fileName, mimeType, sizeBytes });
    setDurationMs(a.duration ? Math.round(a.duration) : null);
    setKind(k);
  };

  const pickAudio = async () => {
    setError(null);
    const r = await DocumentPicker.getDocumentAsync({
      type: 'audio/*',
      copyToCacheDirectory: true,
    });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    const sizeBytes = a.size ?? 0;
    if (sizeBytes > MAX_BYTES) return setError('That file is over 64 MB.');
    const mimeType = a.mimeType ?? 'audio/mpeg';
    setMedia({
      localUri: await keepPickedFile(a.uri, a.name),
      fileName: a.name,
      mimeType,
      sizeBytes,
    });
    setDurationMs(null);
  };

  const record = async () => {
    if (voice.active) {
      const clip = await voice.finish(true);
      if (!clip) return;
      const ms = Math.min(clip.durationMs ?? 0, MAX_STATUS_MEDIA_MS);
      setMedia({
        localUri: clip.localUri,
        fileName: clip.fileName.replace('Voice message', 'Voice status'),
        mimeType: clip.mimeType,
        sizeBytes: clip.sizeBytes,
      });
      setDurationMs(ms);
    } else {
      setMedia(null);
      await voice.start();
    }
  };
  // A voice status stops by itself at three minutes.
  const tooLong = voice.active && voice.elapsedMs >= MAX_STATUS_MEDIA_MS;
  useEffect(() => {
    if (tooLong) void record();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tooLong]);

  const chooseKind = (k: Kind) => {
    if (k === kind) return;
    if (voice.active) void voice.finish(false);
    setMedia(null);
    setDurationMs(null);
    if (k === 'image' || k === 'video') return void pick(k);
    setKind(k);
  };

  const audienceOk =
    audience === 'selected'
      ? picked.length > 0
      : audience === 'lists'
        ? listIds.length > 0
        : audience === 'except'
          ? except.length > 0
          : true;
  const ready =
    (kind === 'studio' ? !!design : kind === 'text' ? text.trim().length > 0 : !!media) &&
    audienceOk &&
    !voice.active;

  // The ring your connections will see, so the colour is no surprise.
  const preview: NetworkStatus = {
    kind: kind === 'studio' ? 'text' : kind,
    private: audience === 'selected' || audience === 'lists',
  } as NetworkStatus;
  const ring = statusRingKind([preview]);

  const post = async () => {
    if (!ready) return;
    await engine.netAct({
      method: 'POST',
      path: '/v1/network/statuses',
      body: {
        clientStatusId: uuidv7(),
        kind: kind === 'studio' ? 'text' : kind,
        text: kind === 'studio' ? studioPlainText(design!) : text.trim(),
        design: kind === 'studio' ? design : null,
        background: bg,
        font,
        attachmentId: null,
        durationMs: kind === 'audio' || kind === 'video' ? durationMs : null,
        audience,
        userIds: audience === 'selected' ? picked : [],
        listIds: audience === 'lists' ? listIds : [],
        exceptUserIds: audience === 'except' ? except : [],
        ...(hours === 'custom' && customAt
          ? { expiresInHours: DEFAULT_STATUS_HOURS, expiresAt: new Date(customAt).toISOString() }
          : { expiresInHours: Number(hours), expiresAt: null }),
        allowReplies,
        allowComments,
        allowSharing,
      },
      label:
        kind === 'text' || kind === 'studio'
          ? 'New status'
          : `New ${kind === 'image' ? 'photo' : kind === 'video' ? 'video' : 'voice'} status`,
      scopes: ['statuses'],
      ...(kind !== 'text' && kind !== 'studio' && media ? { media } : {}),
    });
    router.back();
  };

  const saveGroup = async () => {
    if (!newGroup || !newGroup.name.trim()) return;
    const clientListId = uuidv7();
    await engine.netAct({
      method: 'POST',
      path: '/v1/network/status-lists',
      body: { clientListId, name: newGroup.name.trim(), emoji: '💚', userIds: newGroup.ids },
      label: `New group ${newGroup.name.trim()}`,
      scopes: ['statusLists'],
    });
    setNewGroup(null);
  };

  return (
    <Screen edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
        keyboardShouldPersistTaps="handled"
      >
        <Chips
          label="Kind"
          options={[
            { key: 'studio', label: 'Studio' },
            { key: 'text', label: 'Text' },
            { key: 'image', label: 'Photo' },
            { key: 'video', label: 'Video' },
            { key: 'audio', label: 'Voice' },
          ]}
          selected={[kind]}
          onToggle={chooseKind}
        />

        {kind === 'studio' ? (
          <View style={{ gap: space.sm }}>
            {design ? (
              <StudioView
                design={design}
                playing
                loop
                style={{ height: 360, alignSelf: 'center', borderRadius: radius.xl }}
              />
            ) : (
              <Text tone="muted">
                Animated text with 33 fonts, gradients, effects and 40+ templates. Make it in the
                Studio, then post it here.
              </Text>
            )}
            <Button
              title={design ? 'Edit in Studio' : 'Create with Studio'}
              icon="sparkles"
              kind={design ? 'quiet' : 'primary'}
              onPress={() => router.push('/network/status/studio')}
            />
          </View>
        ) : kind === 'text' ? (
          <>
            <LinearGradient
              colors={STATUS_GRADIENT[bg]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.card}
            >
              <TextInput
                value={text}
                onChangeText={setText}
                maxLength={700}
                multiline
                placeholder="What’s new?"
                placeholderTextColor="rgba(255,255,255,0.6)"
                accessibilityLabel="Status text"
                scrollEnabled
                style={[styles.cardText, statusFontStyle(font)]}
              />
            </LinearGradient>
            <View style={styles.toolRow}>
              <Pressable
                onPress={() => setEmojiOpen((o) => !o)}
                accessibilityRole="button"
                accessibilityLabel="Emoji"
                style={[styles.tool, { borderColor: c.border }]}
              >
                <Text>😀</Text>
              </Pressable>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View
                  style={styles.fontRow}
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Font"
                >
                  {STATUS_FONTS.map((f) => (
                    <Pressable
                      key={f}
                      onPress={() => setFont(f)}
                      accessibilityRole="radio"
                      accessibilityLabel={`${STATUS_FONT_FACES[f].label} font`}
                      aria-checked={font === f}
                      style={[
                        styles.fontChip,
                        {
                          borderColor: font === f ? c.accent : c.border,
                          backgroundColor: font === f ? c.surfaceRaised : 'transparent',
                        },
                      ]}
                    >
                      <Text style={[{ color: c.text, fontSize: 15 }, statusFontStyle(f)]}>
                        {STATUS_FONT_FACES[f].label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </View>
            {emojiOpen ? (
              <View style={styles.emojiGrid}>
                {EMOJI.map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => setText((t) => (t + e).slice(0, 700))}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${e}`}
                    style={styles.emoji}
                  >
                    <Text style={{ fontSize: 24 }}>{e}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View
              style={styles.swatches}
              accessibilityRole="radiogroup"
              accessibilityLabel="Colour"
            >
              {STATUS_BACKGROUNDS.map((b) => (
                <Pressable
                  key={b}
                  onPress={() => setBg(b)}
                  accessibilityRole="radio"
                  accessibilityLabel={b}
                  aria-checked={bg === b}
                >
                  <LinearGradient
                    colors={STATUS_GRADIENT[b]}
                    style={[styles.swatch, { borderColor: bg === b ? c.text : 'transparent' }]}
                  />
                </Pressable>
              ))}
            </View>
          </>
        ) : kind === 'audio' ? (
          <View style={{ gap: space.sm }}>
            <LinearGradient
              colors={STATUS_GRADIENT[bg]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.card, { gap: space.md }]}
            >
              <Pressable
                onPress={() => void record()}
                accessibilityRole="button"
                accessibilityLabel={voice.active ? 'Stop recording' : 'Record a voice status'}
                style={[
                  styles.mic,
                  { backgroundColor: voice.active ? c.danger : 'rgba(255,255,255,0.22)' },
                ]}
              >
                <Ionicons name={voice.active ? 'stop' : 'mic'} size={34} color="#fff" />
              </Pressable>
              <Text style={styles.white} accessibilityLiveRegion="polite">
                {voice.active
                  ? `Recording ${formatClipDuration(voice.elapsedMs)} of 3:00`
                  : media
                    ? `Voice status ready${durationMs ? `, ${formatClipDuration(durationMs)}` : ''}`
                    : 'Tap to record, up to 3 minutes'}
              </Text>
            </LinearGradient>
            {voice.error ? (
              <Text tone="danger" variant="meta">
                {voice.error}
              </Text>
            ) : null}
            <Button
              title="Or choose an audio file"
              kind="quiet"
              icon="musical-notes-outline"
              onPress={() => void pickAudio()}
            />
            <View
              style={styles.swatches}
              accessibilityRole="radiogroup"
              accessibilityLabel="Colour"
            >
              {STATUS_BACKGROUNDS.map((b) => (
                <Pressable
                  key={b}
                  onPress={() => setBg(b)}
                  accessibilityRole="radio"
                  accessibilityLabel={b}
                  aria-checked={bg === b}
                >
                  <LinearGradient
                    colors={STATUS_GRADIENT[b]}
                    style={[styles.swatch, { borderColor: bg === b ? c.text : 'transparent' }]}
                  />
                </Pressable>
              ))}
            </View>
            <Caption value={text} onChange={setText} />
          </View>
        ) : media ? (
          <View style={{ gap: space.sm }}>
            <View
              style={[styles.card, { backgroundColor: '#000', padding: 0, overflow: 'hidden' }]}
            >
              {kind === 'image' ? (
                <Image
                  source={{ uri: media.localUri }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                />
              ) : (
                <VideoPreview uri={media.localUri} />
              )}
            </View>
            <Caption value={text} onChange={setText} />
            <Button
              title={`Choose another ${kind === 'image' ? 'photo' : 'video'}`}
              kind="quiet"
              onPress={() => void pick(kind === 'image' ? 'image' : 'video')}
            />
          </View>
        ) : (
          <Button
            title={`Choose a ${kind === 'image' ? 'photo' : 'video'}`}
            icon="images-outline"
            onPress={() => void pick(kind === 'image' ? 'image' : 'video')}
          />
        )}

        <Glass style={{ padding: space.lg, gap: space.md }}>
          <Text variant="label" tone="muted">
            Who can see it
          </Text>
          <Chips
            label="Who can see it"
            options={AUDIENCES.map((k) => ({ key: k, label: AUDIENCE_LABEL[k] }))}
            selected={[audience]}
            onToggle={setAudience}
          />
          <Text variant="meta" tone="muted">
            {AUDIENCE_HINT[audience]}
          </Text>

          {audience === 'selected' || audience === 'except' ? (
            people.length ? (
              <Chips
                multi
                label={audience === 'selected' ? 'Share with' : 'Hide from'}
                options={people}
                selected={audience === 'selected' ? picked : except}
                onToggle={toggle(audience === 'selected' ? setPicked : setExcept)}
              />
            ) : (
              <Text variant="meta" tone="muted">
                Connect with people first to pick some of them.
              </Text>
            )
          ) : null}

          {audience === 'lists' ? (
            <View style={{ gap: space.sm }}>
              {lists.data?.length ? (
                <Chips
                  multi
                  label="Groups"
                  options={lists.data.map((l) => ({
                    key: l.listId,
                    label: `${l.emoji} ${l.name} (${l.members.length})`,
                  }))}
                  selected={listIds}
                  onToggle={toggle(setListIds)}
                />
              ) : (
                <Text variant="meta" tone="muted">
                  No groups yet. Make one, like Close friends.
                </Text>
              )}
              {newGroup ? (
                <View style={{ gap: space.sm }}>
                  <TextInput
                    value={newGroup.name}
                    onChangeText={(name) => setNewGroup({ ...newGroup, name })}
                    maxLength={40}
                    placeholder="Group name, like Close friends"
                    placeholderTextColor={c.textSubtle}
                    accessibilityLabel="Group name"
                    style={[
                      styles.input,
                      { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
                    ]}
                  />
                  <Chips
                    multi
                    label="Members"
                    options={people}
                    selected={newGroup.ids}
                    onToggle={(id) =>
                      setNewGroup({
                        ...newGroup,
                        ids: newGroup.ids.includes(id)
                          ? newGroup.ids.filter((x) => x !== id)
                          : [...newGroup.ids, id],
                      })
                    }
                  />
                  <View style={styles.toolRow}>
                    <Button title="Cancel" kind="quiet" onPress={() => setNewGroup(null)} />
                    <Button
                      title="Save group"
                      disabled={!newGroup.name.trim()}
                      onPress={() => void saveGroup()}
                    />
                  </View>
                </View>
              ) : (
                <Button
                  title="New group"
                  kind="quiet"
                  icon="people-outline"
                  onPress={() => setNewGroup({ name: '', ids: [] })}
                />
              )}
            </View>
          ) : null}

          <View style={styles.rowBetween}>
            <Text variant="meta" tone="muted">
              Ring your connections will see
            </Text>
            <RingChip tone={ring ?? 'text'} />
          </View>

          <Text variant="label" tone="muted">
            Status duration
          </Text>
          <Chips
            label="Status duration"
            options={HOURS}
            selected={[hours]}
            onToggle={(k) => (k === 'custom' ? setPickingEnd(true) : setHours(k))}
          />
          <View
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
            testID="status-duration-summary"
          >
            <Ionicons name="time-outline" size={14} color={c.textMuted} />
            <Text variant="meta" tone="muted" style={{ flex: 1 }}>
              {(() => {
                const now = serverNow();
                const end =
                  hours === 'custom' && customAt ? customAt : now + Number(hours) * 3_600_000;
                return `Visible for ${statusDurationLabel((end - now) / 60_000)} · disappears ${statusEndLabel(end, now)}`;
              })()}
            </Text>
          </View>
          <ScheduleSheet
            visible={pickingEnd}
            title="Disappears at"
            subtitle="Pick when this status disappears (up to 7 days from now)."
            pickVerb="Disappear"
            quickPicks={() => []}
            problemOf={(at) => {
              const r = resolveStatusExpiry(serverNow(), { expiresAt: at.toISOString() });
              return r.ok ? null : r.error;
            }}
            onPick={(at) => {
              setCustomAt(at.getTime());
              setHours('custom');
              setPickingEnd(false);
            }}
            onClose={() => setPickingEnd(false)}
          />
          <Toggle
            label="Allow replies"
            hint="Replies arrive in your chat with that person."
            value={allowReplies}
            onChange={setAllowReplies}
          />
          <Toggle
            label="Allow comments"
            hint="Everyone who can see it can read and add comments."
            value={allowComments}
            onChange={setAllowComments}
          />
          <Toggle
            label="Allow sharing"
            hint="People can send it on to someone who is also allowed to see it."
            value={allowSharing}
            onChange={setAllowSharing}
          />
        </Glass>

        {error ? (
          <Text tone="danger" variant="label">
            {error}
          </Text>
        ) : null}
        <Button title="Post status" icon="send" disabled={!ready} onPress={() => void post()} />
        <View style={styles.note}>
          <Ionicons name="cloud-offline-outline" size={14} color={c.textSubtle} />
          <Text variant="meta" tone="subtle" style={{ flex: 1 }}>
            Offline, it waits on this phone, media included, and goes up when you’re back online.
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

function Caption({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      maxLength={700}
      placeholder="Add a caption"
      placeholderTextColor={c.textSubtle}
      accessibilityLabel="Caption"
      style={[
        styles.input,
        { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
      ]}
    />
  );
}

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.rowBetween}>
      <View style={{ flex: 1 }}>
        <Text variant="label">{label}</Text>
        <Text variant="meta" tone="muted">
          {hint}
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        aria-checked={value}
        trackColor={{ true: c.accent, false: c.border }}
      />
    </View>
  );
}

function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = true;
    p.muted = true;
  });
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    height: 260,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
    overflow: 'hidden',
  },
  // Stays inside the coloured card and scrolls there: long text never spills out (#141).
  cardText: {
    width: '100%',
    maxHeight: '100%',
    textAlignVertical: 'center',
    color: '#fff',
    fontSize: 24,
    lineHeight: 32,
    textAlign: 'center',
  },
  white: { color: '#fff', fontWeight: weights.medium, fontSize: 15, textAlign: 'center' },
  mic: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tool: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontRow: { flexDirection: 'row', gap: space.sm },
  fontChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  emoji: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2 },
  input: {
    fontWeight: weights.regular,
    fontSize: 16,
    paddingHorizontal: space.md,
    paddingVertical: 11,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  note: { flexDirection: 'row', gap: 6, alignItems: 'center' },
});

/**
 * A camera photo (12+ megapixels, several MB) is sized for phone screens before it uploads:
 * long side up to 2560 px, high-quality JPEG. Statuses then open fast for everyone and still
 * look sharp. GIFs and photos already that small are sent as they are.
 */
async function shrinkStatusPhoto(
  a: ImagePicker.ImagePickerAsset,
): Promise<ImagePicker.ImagePickerAsset> {
  const max = 2560;
  if (a.mimeType === 'image/gif' || !a.width || !a.height) return a;
  if (Math.max(a.width, a.height) <= max && (a.fileSize ?? 0) <= 1_500_000) return a;
  try {
    const k = Math.min(1, max / Math.max(a.width, a.height));
    const ctx = ImageManipulator.manipulate(a.uri);
    ctx.resize({ width: Math.round(a.width * k), height: Math.round(a.height * k) });
    const img = await ctx.renderAsync();
    const out = await img.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
    // The upload must declare the exact size of the new file.
    const size = await localFileSize(out.uri);
    if (!size) return a;
    return {
      ...a,
      uri: out.uri,
      width: out.width,
      height: out.height,
      mimeType: 'image/jpeg',
      fileName: (a.fileName ?? 'status').replace(/\.[^.]+$/, '') + '.jpg',
      fileSize: size,
    };
  } catch {
    return a;
  }
}
