import type { ChatSide } from '@sampledge/contracts';
import { sideColors, sideName } from '../lib/appChats';
import { SideTile } from './ChatDock';
import { useAvatarRights } from '../lib/avatar';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import {
  DEFAULT_FILE_SHARING_POLICY,
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_CLIP_DURATION_MS,
  MAX_MESSAGE_LENGTH,
  codeFence,
  detectCodeLanguage,
  fileFingerprint,
  fileRejectReason,
  formatLimit,
  offeredOccasions,
  clearFormatting,
  toggleFormatting,
  toggleLines,
  type FormatMarker,
  type LineFormat,
  type FileSharingPolicy,
  type GreetingPolicy,
  TYPING_IDLE_MS,
  TYPING_REFRESH_MS,
  type TemporaryOptions,
  type ReadyPlace,
  withReadyLine,
} from '@sampledge/contracts';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import type { LocalMessage, PendingFileInput } from '../db/store';
import { keepPickedFile } from '../lib/localFiles';
import { formatBytes } from './Attachments';
import {
  activeMentionQuery,
  filterCandidates,
  insertMention,
  mentionsInText,
  type MentionCandidate,
} from '../lib/mentions';
import { useWorkspace } from '../state/AppProvider';
import { alpha, weights, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { formatSendAt } from '../lib/schedule';
import { PersonAvatar } from './Avatar';
import { ScheduleSheet } from './ScheduleSheet';
import { TemporaryPill, TemporarySheet } from './TemporaryMessage';
import { ReadyStrip } from './ReadyLines';
import { Text } from './Text';
import { useVoiceRecorder, VoiceRecordBar } from './VoiceRecorder';
import { CODE_INPUT_FONT, CodeSnippetBar, useChatDisplay } from './CodeSnippet';
import { GifSheet, useGifConfig } from './Gifs';
import { featureShown, featureUsable, gifMessageFor } from '@sampledge/contracts';

export type ComposerMode =
  | { kind: 'reply'; message: LocalMessage; senderName: string }
  | { kind: 'edit'; message: LocalMessage }
  | null;

/** Formatting chips (same markers as the web toolbar, packages/contracts formatting.ts). */
const FORMAT_CHIPS: readonly (readonly [
  FormatMarker | LineFormat | 'clear',
  string,
  string,
  'bold' | 'italic' | 'underline' | 'strike' | 'mark' | 'code' | 'icon',
])[] = [
  ['**', 'Bold', 'B', 'bold'],
  ['_', 'Italic', 'I', 'italic'],
  ['++', 'Underline', 'U', 'underline'],
  ['~~', 'Strike', 'S', 'strike'],
  ['==', 'Highlight', 'H', 'mark'],
  ['bullets', 'Bullets', 'list', 'icon'],
  ['numbers', 'Numbers', '1.', 'bold'],
  ['quote', 'Quote', 'chatbox-ellipses-outline', 'icon'],
  ['`', 'Code', '</>', 'code'],
  ['clear', 'Clear', 'close-circle-outline', 'icon'],
];

/**
 * Message composer. The draft autosaves to the local database, so it survives app kills.
 * Sending writes to the durable outbox first; the button never waits on the network.
 * Typing "@" suggests conversation members; replying and editing show a banner above the field.
 */
export function Composer({
  conversationId,
  placeholder,
  members,
  mode,
  onCancelMode,
  thread,
  side = null,
  fill = null,
  starters,
}: {
  /** Ready-made messages (docs/ready-messages.md). `fresh`: nothing of yours is in this chat yet. */
  starters?: { place: ReadyPlace; first?: string; fresh?: boolean };
  /** Words put back in the box: a message the safety check blocked, to change and send again. */
  fill?: { text: string } | null;
  /** The app this chat goes to: its colour on the box and Send, its logo on Send (docs/app-chats.md). */
  side?: ChatSide | null;
  conversationId: string;
  placeholder: string;
  /** Conversation members other than you, for @mention suggestions. */
  members: MentionCandidate[];
  mode: ComposerMode;
  onCancelMode: () => void;
  /**
   * Replying inside a Teams-style thread (docs/messaging.md → Threads): every send answers
   * the thread, and the + menu keeps only what belongs in a reply.
   */
  thread?: { rootId: string; alsoInChat: boolean };
}) {
  const { theme, motion } = useTheme();
  const { store, engine } = useWorkspace();
  const c = theme.colors;
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<MentionCandidate[]>([]);
  const [files, setFiles] = useState<PendingFileInput[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  // The Avatar button shows only while the workspace allows avatar stickers.
  const rights = useAvatarRights();
  const avatarOn = featureUsable(rights, 'avatar.stickers');
  // Code snippet mode: the message goes out as a ``` snippet (docs/chat-display.md).
  const display = useChatDisplay();
  const [code, setCode] = useState<{ language: string; manual: boolean } | null>(null);
  const autoLanguage = !!code && !code.manual && display.autoDetectCode;
  const codeLanguage = !code ? null : autoLanguage ? detectCodeLanguage(text) : code.language;
  /** What is sent: the text, or the snippet fence around it. */
  const outgoing = (t: string) =>
    code && t.trim() ? codeFence(codeLanguage!, t.replace(/^\s*\n/, '')) : t;
  // Temporary messages (docs/temporary-messages.md): applies to the next message only.
  const [temporary, setTemporary] = useState<TemporaryOptions | null>(null);
  const [temporaryOpen, setTemporaryOpen] = useState(false);
  // Bold / italic wrap the selection; the caret is put back once, then left to the person.
  const sel = useRef({ start: 0, end: 0 });
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  const format = (f: FormatMarker | LineFormat | 'clear') => {
    const { start, end } = sel.current;
    const r =
      f === 'clear'
        ? clearFormatting(text, start, end)
        : f === 'bullets' || f === 'numbers' || f === 'quote'
          ? toggleLines(text, start, end, f)
          : toggleFormatting(text, start, end, f);
    setText(r.text);
    setSelection({ start: r.start, end: r.end });
    sel.current = { start: r.start, end: r.end };
    setAttachOpen(false);
    input.current?.focus();
  };
  // Greeting cards follow the organization's switch, live.
  const [greetingsOn, setGreetingsOn] = useState(true);
  useEffect(() => {
    const apply = (p: GreetingPolicy) => setGreetingsOn(offeredOccasions(p).length > 0);
    void engine.getGreetingPolicy().then(apply);
    return engine.events.on('greetingPolicy', apply);
  }, [engine]);
  // File sharing rules (docs/file-sharing.md): checked before a file is queued, live.
  const [filePolicy, setFilePolicy] = useState<FileSharingPolicy>(DEFAULT_FILE_SHARING_POLICY);
  useEffect(() => {
    void engine.getFileSharing().then(setFilePolicy);
    return engine.events.on('fileSharing', setFilePolicy);
  }, [engine]);
  const loaded = useRef(false);
  const typingSent = useRef(false);
  /** The text last seen by the typing signal (restored drafts and edits don't count). */
  const typedText = useRef('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const editing = mode?.kind === 'edit';
  const savedDraft = useRef('');
  const voice = useVoiceRecorder();

  useEffect(() => {
    loaded.current = false;
    void store.getDraft(conversationId).then((d) => {
      typedText.current = d; // a restored draft isn't typing
      setText(d);
      loaded.current = true;
    });
  }, [store, conversationId]);

  // Entering edit mode swaps the draft out for the message text; leaving restores it.
  useEffect(() => {
    if (mode?.kind === 'edit') {
      savedDraft.current = text;
      setText(mode.message.text);
      setPicked(members.filter((m) => mode.message.mentions.includes(m.userId)));
    }
    if (mode) input.current?.focus();
  }, [mode]);

  useEffect(() => {
    if (!fill) return;
    typedText.current = fill.text;
    setText((t) => (t.trim() ? `${fill.text}\n${t}` : fill.text));
    input.current?.focus();
  }, [fill]);

  useEffect(() => {
    if (!loaded.current || editing) return;
    const t = setTimeout(() => void store.saveDraft(conversationId, text), 400);
    return () => clearTimeout(t);
  }, [text, store, engine, conversationId, editing]);

  // Typing dots (docs/presence.md → Typing): "typing" on the first keystroke, repeated every
  // TYPING_REFRESH_MS while you keep writing, "stopped" after TYPING_IDLE_MS of quiet, on send,
  // on an empty field and when you leave the chat. Never a push notification.
  const typingAt = useRef(0);
  const typingIdle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopTyping = useCallback(() => {
    if (typingIdle.current) clearTimeout(typingIdle.current);
    typingIdle.current = null;
    if (!typingSent.current) return;
    typingSent.current = false;
    typingAt.current = 0;
    engine.setTyping(conversationId, false);
  }, [engine, conversationId]);
  useEffect(() => {
    if (!loaded.current || editing || text === typedText.current) return;
    typedText.current = text;
    if (!text.trim()) return stopTyping();
    const now = Date.now();
    if (!typingSent.current || now - typingAt.current >= TYPING_REFRESH_MS) {
      typingSent.current = true;
      typingAt.current = now;
      engine.setTyping(conversationId, true);
    }
    if (typingIdle.current) clearTimeout(typingIdle.current);
    typingIdle.current = setTimeout(stopTyping, TYPING_IDLE_MS);
  }, [text, engine, conversationId, editing, stopTyping]);
  useEffect(() => stopTyping, [stopTyping]);
  useEffect(() => {
    if (voice.active) return engine.showActivity(conversationId, 'recording');
  }, [voice.active, engine, conversationId]);

  const query = activeMentionQuery(text);
  const suggestions = useMemo(
    () => (query === null || code ? [] : filterCandidates(query, members)),
    [query, members, code],
  );

  const canSend =
    (text.trim().length > 0 || (files.length > 0 && !editing)) && text.length <= MAX_MESSAGE_LENGTH;
  const canSchedule =
    featureShown(rights, 'messaging.scheduled') &&
    !editing &&
    files.length === 0 &&
    text.trim().length > 0 &&
    text.length <= MAX_MESSAGE_LENGTH;
  // Ready-made messages: open by themselves in a new chat until something is sent or they are
  // closed; everywhere else behind the small button.
  const [startersOpen, setStartersOpen] = useState<boolean | null>(null);
  useEffect(() => setStartersOpen(null), [conversationId]);
  const showStarters =
    !!starters && !code && !editing && !voice.active && (startersOpen ?? !!starters.fresh);
  const sendReady = async (line: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // The same words may be waiting in the box; anything else there stays.
    if (text.trim() === line) setText('');
    setStartersOpen(false);
    stopTyping();
    await engine.send(conversationId, line, { replyTo: takeReply(), ...threadOpts });
  };
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // AI suggested replies: null when not asked, [] while loading.
  const [replies, setReplies] = useState<string[] | null>(null);

  const suggestReplies = async () => {
    setAttachOpen(false);
    setFileError(null);
    setReplies([]);
    try {
      const r = await engine.aiReplies(conversationId);
      if (!r.suggestions.length) {
        setReplies(null);
        setNotice('No reply suggestions for the latest message.');
        setTimeout(() => setNotice(null), 4000);
        return;
      }
      setReplies(r.suggestions);
    } catch (e) {
      setReplies(null);
      setFileError(e instanceof Error ? e.message : String(e));
    }
  };
  /** With nothing typed or attached, the send button becomes the voice message mic. */
  const showMic =
    featureShown(rights, 'messaging.voice_notes') &&
    !editing &&
    !canSend &&
    text.trim().length === 0;

  /** Checks limits the server enforces, then copies the file into app storage. */
  const addPicked = async (
    picks: {
      uri: string;
      name: string;
      mimeType?: string | null;
      size?: number | null;
      width?: number;
      height?: number;
      recording?: 'video' | null;
      durationMs?: number | null;
    }[],
  ) => {
    setAttachOpen(false);
    setFileError(null);
    const next: PendingFileInput[] = [];
    // The same file picked twice is added once; refused files are listed with the reason.
    const seen = new Set(
      files.map((f) => fileFingerprint({ name: f.fileName, size: f.sizeBytes })),
    );
    const notes: string[] = [];
    let duplicates = 0;
    for (const p of picks) {
      const fp = fileFingerprint({ name: p.name, size: p.size ?? 0 });
      if (seen.has(fp)) {
        duplicates++;
        continue;
      }
      seen.add(fp);
      const refused = fileRejectReason(
        { name: p.name, size: p.size ?? 0, type: p.mimeType, recording: !!p.recording },
        filePolicy,
      );
      if (refused) {
        notes.push(`${p.name}: ${refused}`);
        continue;
      }
      if (files.length + next.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
        notes.push(`Up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message`);
        break;
      }
      next.push({
        localUri: await keepPickedFile(p.uri, p.name),
        fileName: p.name,
        mimeType: p.mimeType || 'application/octet-stream',
        sizeBytes: p.size ?? 0,
        width: p.width ?? null,
        height: p.height ?? null,
        recording: p.recording ?? null,
        durationMs: p.durationMs ?? null,
      });
    }
    if (duplicates)
      notes.unshift(
        duplicates === 1 ? 'That file is already added' : `${duplicates} files were already added`,
      );
    setFileError(notes.length ? notes.join('\n') : null);
    setFiles((f) => [...f, ...next]);
  };

  const pickPhotos = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.9,
    });
    if (r.canceled) return setAttachOpen(false);
    await addPicked(
      r.assets.map((a, i) => ({
        uri: a.uri,
        name: a.fileName ?? `photo-${Date.now()}-${i}.jpg`,
        mimeType: a.mimeType ?? 'image/jpeg',
        size: a.fileSize,
        width: a.width,
        height: a.height,
      })),
    );
  };

  /** Phones only: records a video message with the system camera (up to 30 minutes). */
  const recordVideo = async () => {
    setFileError(null);
    const cam = await ImagePicker.requestCameraPermissionsAsync();
    if (!cam.granted) {
      setAttachOpen(false);
      return setFileError('Allow camera access to record a video message.');
    }
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ['videos'],
      videoMaxDuration: MAX_CLIP_DURATION_MS / 1000,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
    });
    if (r.canceled) return setAttachOpen(false);
    const a = r.assets[0]!;
    const ext = a.mimeType === 'video/quicktime' ? 'mov' : 'mp4';
    await addPicked([
      {
        uri: a.uri,
        name: a.fileName ?? `Video message ${Date.now()}.${ext}`,
        mimeType: a.mimeType ?? 'video/mp4',
        size: a.fileSize,
        width: a.width,
        height: a.height,
        recording: 'video',
        durationMs: a.duration ? Math.min(MAX_CLIP_DURATION_MS, Math.round(a.duration)) : null,
      },
    ]);
  };

  // In a thread, a send answers the chosen reply or else the thread's first message.
  const replyTarget = () =>
    (mode?.kind === 'reply' ? mode.message.messageId : null) ?? thread?.rootId ?? null;
  const threadOpts = thread ? { thread: { alsoInChat: thread.alsoInChat } } : {};

  const sendClip = async (clip: PendingFileInput) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const replyTo = replyTarget();
    onCancelMode();
    const temp = temporary;
    setTemporary(null);
    await engine.send(conversationId, '', {
      replyTo,
      ...threadOpts,
      files: [clip],
      ...(temp ? { temporary: temp } : {}),
    });
  };

  // GIFs (docs/gifs.md): native GIF messages, queued like any message.
  const gifConfig = useGifConfig();
  const [gifOpen, setGifOpen] = useState(false);
  const takeReply = () => {
    const replyTo = replyTarget();
    onCancelMode();
    return replyTo;
  };
  const sendGif = async (item: Parameters<typeof gifMessageFor>[0], caption: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await engine.changeGifs([{ op: 'used', item }]).catch(() => undefined);
    await engine.send(conversationId, caption, {
      replyTo: takeReply(),
      ...threadOpts,
      gif: gifMessageFor(item),
    });
  };
  const sendGifFile = async (file: PendingFileInput, size: { width: number; height: number }) => {
    const title = file.fileName.replace(/\.(gif|webp|mp4)$/i, '').slice(0, 140);
    await engine.send(conversationId, '', {
      replyTo: takeReply(),
      ...threadOpts,
      files: [file],
      gif: { source: 'upload', title, width: size.width, height: size.height },
    });
  };

  const pickFiles = async () => {
    const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (r.canceled) return setAttachOpen(false);
    await addPicked(
      r.assets.map((a) => ({ uri: a.uri, name: a.name, mimeType: a.mimeType, size: a.size })),
    );
  };
  const leaveEdit = () => {
    typedText.current = savedDraft.current;
    setText(savedDraft.current);
    savedDraft.current = '';
    setPicked([]);
    onCancelMode();
  };

  const send = async () => {
    if (!canSend) return;
    const body = outgoing(text);
    const mentions = code ? [] : mentionsInText(body, picked);
    setCode(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (mode?.kind === 'edit') {
      const target = mode.message;
      leaveEdit();
      if (body.trim() !== target.text) await engine.edit(target.clientId, body, mentions);
      return;
    }
    const attached = files;
    setText('');
    setPicked([]);
    setFiles([]);
    setFileError(null);
    stopTyping();
    const replyTo = replyTarget();
    onCancelMode();
    const temp = temporary;
    setTemporary(null);
    setStartersOpen(false);
    await engine.send(conversationId, body, {
      replyTo,
      ...threadOpts,
      mentions,
      files: attached,
      ...(temp ? { temporary: temp } : {}),
    });
  };

  const openSchedule = () => {
    setAttachOpen(false);
    if (files.length) return setFileError('Files can’t be scheduled. Send them now instead.');
    if (!canSchedule) return setFileError('Write the message first, then choose Send later.');
    setScheduleError(null);
    setScheduleOpen(true);
  };

  const schedule = async (at: Date) => {
    const body = outgoing(text);
    setScheduleBusy(true);
    setScheduleError(null);
    try {
      const m = await engine.scheduleMessage(conversationId, body, at, {
        mentions: mentionsInText(body, picked),
        replyTo: mode?.kind === 'reply' ? mode.message.messageId : null,
      });
      setScheduleOpen(false);
      setText('');
      setCode(null);
      setPicked([]);
      onCancelMode();
      setNotice(`Scheduled for ${formatSendAt(m.sendAt, new Date())}`);
      setTimeout(() => setNotice(null), 4000);
    } catch (e) {
      setScheduleError(e instanceof Error ? e.message : String(e));
    } finally {
      setScheduleBusy(false);
    }
  };

  const pick = (m: MentionCandidate) => {
    setText((t) => insertMention(t, m.name));
    setPicked((p) => (p.some((x) => x.userId === m.userId) ? p : [...p, m]));
    input.current?.focus();
  };

  const sendStyle = useAnimatedStyle(() => ({
    transform: [{ scale: withTiming(canSend ? 1 : 0.88, { duration: motion.fast }) }],
    opacity: withTiming(canSend ? 1 : 0.45, { duration: motion.fast }),
  }));
  const over = text.length > MAX_MESSAGE_LENGTH;

  return (
    <View
      style={[
        styles.wrap,
        { borderTopColor: c.border, backgroundColor: alpha(c.background, 0.92) },
      ]}
    >
      {suggestions.length ? (
        <Animated.View
          entering={motion.fast ? FadeIn.duration(motion.fast) : undefined}
          exiting={motion.fast ? FadeOut.duration(motion.fast) : undefined}
          style={[styles.suggest, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          accessibilityLabel="Mention suggestions"
        >
          {suggestions.map((m, i) => (
            <Pressable
              key={m.userId}
              onPress={() => pick(m)}
              accessibilityRole="button"
              accessibilityLabel={`Mention ${m.name}`}
              style={({ pressed }) => [
                styles.suggestRow,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                pressed && { backgroundColor: alpha(c.accent, 0.1) },
              ]}
            >
              <PersonAvatar userId={m.userId} name={m.name} size={28} />
              <Text variant="bodyStrong">{m.name}</Text>
            </Pressable>
          ))}
        </Animated.View>
      ) : null}
      {mode ? (
        <View style={[styles.banner, { borderLeftColor: c.accent }]}>
          <Ionicons
            name={mode.kind === 'edit' ? 'create-outline' : 'arrow-undo-outline'}
            size={16}
            color={c.accent}
          />
          <View style={{ flex: 1 }}>
            <Text variant="label" tone="accent">
              {mode.kind === 'edit' ? 'Editing message' : `Replying to ${mode.senderName}`}
            </Text>
            <Text variant="meta" tone="muted" numberOfLines={1}>
              {mode.message.text}
            </Text>
          </View>
          <Pressable
            onPress={mode.kind === 'edit' ? leaveEdit : onCancelMode}
            accessibilityRole="button"
            accessibilityLabel={mode.kind === 'edit' ? 'Cancel editing' : 'Cancel reply'}
            hitSlop={10}
          >
            <Ionicons name="close-circle" size={20} color={c.textSubtle} />
          </Pressable>
        </View>
      ) : null}
      {files.length ? (
        <View style={styles.files} accessibilityLabel="Attached files">
          {files.map((f, i) => (
            <View
              key={`${f.localUri}-${i}`}
              style={[styles.fileChip, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            >
              <Ionicons
                name={f.mimeType.startsWith('image/') ? 'image-outline' : 'document-outline'}
                size={16}
                color={c.accent}
              />
              <Text variant="meta" numberOfLines={1} style={{ maxWidth: 150 }}>
                {f.fileName}
              </Text>
              <Text variant="meta" tone="subtle">
                {formatBytes(f.sizeBytes)}
              </Text>
              <Pressable
                onPress={() => setFiles((all) => all.filter((_, j) => j !== i))}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${f.fileName}`}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={16} color={c.textSubtle} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <ScheduleSheet
        visible={scheduleOpen}
        busy={scheduleBusy}
        error={scheduleError}
        onPick={(at) => void schedule(at)}
        onClose={() => setScheduleOpen(false)}
      />
      {replies ? (
        <View style={styles.replies} accessibilityLabel="Suggested replies">
          <Ionicons name="sparkles" size={14} color={c.accent} />
          {replies.length ? (
            replies.map((r) => (
              <Pressable
                key={r}
                onPress={() => {
                  setText(r);
                  setReplies(null);
                  input.current?.focus();
                }}
                accessibilityRole="button"
                accessibilityLabel={`Use reply: ${r}`}
                style={[
                  styles.replyChip,
                  { borderColor: c.accent, backgroundColor: alpha(c.accent, 0.1) },
                ]}
              >
                <Text variant="label" numberOfLines={1} style={{ color: c.accent }}>
                  {r}
                </Text>
              </Pressable>
            ))
          ) : (
            <Text variant="meta" tone="muted">
              Thinking of replies…
            </Text>
          )}
          <Pressable
            onPress={() => setReplies(null)}
            accessibilityRole="button"
            accessibilityLabel="Hide suggested replies"
            hitSlop={8}
          >
            <Ionicons name="close" size={16} color={c.textSubtle} />
          </Pressable>
        </View>
      ) : null}
      {notice ? (
        <Text
          variant="meta"
          tone="accent"
          style={{ marginLeft: 6 }}
          accessibilityLiveRegion="polite"
        >
          {notice}
        </Text>
      ) : null}
      {fileError || voice.error ? (
        <Text variant="meta" tone="danger" style={{ marginLeft: 6 }}>
          {fileError ?? voice.error}
        </Text>
      ) : null}
      {attachOpen ? (
        <Animated.View
          entering={motion.fast ? FadeIn.duration(motion.fast) : undefined}
          style={[styles.attachMenu, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            accessibilityLabel="Formatting"
            contentContainerStyle={[styles.attachRow, { gap: space.sm }]}
          >
            {FORMAT_CHIPS.map(([f, label, glyph, look]) => (
              <Pressable
                key={label}
                onPress={() => format(f)}
                accessibilityRole="button"
                accessibilityLabel={`${label}: select words first, or type between the marks`}
                testID={`format-${label.toLowerCase().replace(/\s+/g, '-')}`}
                style={[styles.formatChip, { borderColor: c.border }]}
              >
                {look === 'icon' ? (
                  <Ionicons name={glyph as never} size={18} color={c.text} />
                ) : (
                  <RNText
                    style={[
                      { color: c.text, fontSize: 16 },
                      look === 'bold' && { fontWeight: '700' },
                      look === 'italic' && { fontStyle: 'italic' },
                      look === 'underline' && { textDecorationLine: 'underline' },
                      look === 'strike' && { textDecorationLine: 'line-through' },
                      look === 'mark' && { backgroundColor: alpha(c.warning, 0.35) },
                      look === 'code' && { fontFamily: CODE_INPUT_FONT, fontSize: 14 },
                    ]}
                  >
                    {glyph}
                  </RNText>
                )}
                <Text variant="meta" tone="muted">
                  {label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            onPress={() => void pickPhotos()}
            accessibilityRole="button"
            style={styles.attachRow}
          >
            <Ionicons name="images-outline" size={20} color={c.accent} />
            <Text variant="bodyStrong">Photos</Text>
          </Pressable>
          <Pressable
            onPress={() => void pickFiles()}
            accessibilityRole="button"
            style={[
              styles.attachRow,
              { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
            ]}
          >
            <Ionicons name="document-attach-outline" size={20} color={c.accent} />
            <Text variant="bodyStrong">Documents and files</Text>
            <Text variant="meta" tone="subtle" style={{ marginLeft: 'auto' }}>
              Up to {formatLimit(filePolicy.maxFileMb)}
            </Text>
          </Pressable>
          {featureShown(rights, 'messaging.disappearing') ? (
            <Pressable
              onPress={() => {
                setAttachOpen(false);
                setTemporaryOpen(true);
              }}
              accessibilityRole="button"
              testID="temporary-button"
              style={[
                styles.attachRow,
                { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
              ]}
            >
              <Ionicons name="flame-outline" size={20} color={c.accent} />
              <Text variant="bodyStrong">Temporary message</Text>
            </Pressable>
          ) : null}
          {thread || !featureShown(rights, 'messaging.scheduled') ? null : (
            <Pressable
              onPress={openSchedule}
              accessibilityRole="button"
              accessibilityHint="Write the message first"
              style={[
                styles.attachRow,
                { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
              ]}
            >
              <Ionicons name="time-outline" size={20} color={c.accent} />
              <Text variant="bodyStrong">Send later</Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => {
              setAttachOpen(false);
              setCode({ language: 'text', manual: false });
              input.current?.focus();
            }}
            accessibilityRole="button"
            testID="code-snippet-button"
            style={[
              styles.attachRow,
              { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
            ]}
          >
            <Ionicons name="code-slash-outline" size={20} color={c.accent} />
            <Text variant="bodyStrong">Code snippet</Text>
          </Pressable>
          {thread ? null : (
            <>
              {featureShown(rights, 'messaging.loop') ? (
                <Pressable
                  onPress={() => {
                    setAttachOpen(false);
                    router.push({
                      pathname: '/loop/new',
                      params: {
                        conversationId,
                        ...(mode?.kind === 'reply' && mode.message.messageId
                          ? { replyTo: mode.message.messageId }
                          : {}),
                      },
                    });
                  }}
                  accessibilityRole="button"
                  testID="loop-button"
                  style={[
                    styles.attachRow,
                    { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                  ]}
                >
                  <Ionicons name="infinite" size={20} color={c.accent} />
                  <Text variant="bodyStrong">Loop component</Text>
                </Pressable>
              ) : null}
              {featureShown(rights, 'messaging.polls') ? (
                <Pressable
                  onPress={() => {
                    setAttachOpen(false);
                    router.push({ pathname: '/poll/new', params: { conversationId } });
                  }}
                  accessibilityRole="button"
                  style={[
                    styles.attachRow,
                    { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                  ]}
                >
                  <Ionicons name="stats-chart-outline" size={20} color={c.accent} />
                  <Text variant="bodyStrong">Poll</Text>
                </Pressable>
              ) : null}
              {featureShown(rights, 'messaging.games') ? (
                <Pressable
                  onPress={() => {
                    setAttachOpen(false);
                    router.push({ pathname: '/games/new', params: { conversationId } });
                  }}
                  accessibilityRole="button"
                  testID="games-button"
                  style={[
                    styles.attachRow,
                    { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                  ]}
                >
                  <Ionicons name="game-controller-outline" size={20} color={c.accent} />
                  <Text variant="bodyStrong">Games</Text>
                </Pressable>
              ) : null}
              {featureShown(rights, 'messaging.creative') ? (
                <Pressable
                  onPress={() => {
                    setAttachOpen(false);
                    router.push({
                      pathname: '/creative',
                      params: {
                        conversationId,
                        ...(mode?.kind === 'reply' && mode.message.messageId
                          ? { replyTo: mode.message.messageId }
                          : {}),
                      },
                    });
                  }}
                  accessibilityRole="button"
                  testID="creative-button"
                  style={[
                    styles.attachRow,
                    { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                  ]}
                >
                  <Ionicons name="color-wand-outline" size={20} color={c.accent} />
                  <Text variant="bodyStrong">Creative Studio</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => {
                  setAttachOpen(false);
                  // The studio holds the stickers; the older screen is for plans without it.
                  if (
                    featureShown(rights, 'messaging.creative') &&
                    featureShown(rights, 'messaging.stickers')
                  )
                    router.push({
                      pathname: '/creative',
                      params: {
                        conversationId,
                        tab: 'stickers',
                        ...(mode?.kind === 'reply' && mode.message.messageId
                          ? { replyTo: mode.message.messageId }
                          : {}),
                      },
                    });
                  else router.push({ pathname: '/avatar/stickers', params: { conversationId } });
                }}
                accessibilityRole="button"
                testID="sticker-button"
                style={[
                  styles.attachRow,
                  { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                ]}
              >
                <Ionicons name="happy-outline" size={20} color={c.accent} />
                <Text variant="bodyStrong">Stickers</Text>
              </Pressable>
              {greetingsOn && featureShown(rights, 'messaging.greetings') ? (
                <Pressable
                  onPress={() => {
                    setAttachOpen(false);
                    // The studio holds the cards; the older screen is for plans without it.
                    if (featureShown(rights, 'messaging.creative'))
                      router.push({
                        pathname: '/creative',
                        params: {
                          conversationId,
                          tab: 'cards',
                          ...(mode?.kind === 'reply' && mode.message.messageId
                            ? { replyTo: mode.message.messageId }
                            : {}),
                        },
                      });
                    else router.push({ pathname: '/greeting/new', params: { conversationId } });
                  }}
                  accessibilityRole="button"
                  testID="greeting-button"
                  style={[
                    styles.attachRow,
                    { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                  ]}
                >
                  <Ionicons name="gift-outline" size={20} color={c.accent} />
                  <Text variant="bodyStrong">Greeting card</Text>
                </Pressable>
              ) : null}
            </>
          )}
          <Pressable
            onPress={() => void suggestReplies()}
            accessibilityRole="button"
            style={[
              styles.attachRow,
              { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
            ]}
          >
            <Ionicons name="sparkles-outline" size={20} color={c.accent} />
            <Text variant="bodyStrong">Suggest replies</Text>
          </Pressable>
          {thread ? null : (
            <Pressable
              onPress={() => {
                setAttachOpen(false);
                router.push({ pathname: '/summary/[id]', params: { id: conversationId } });
              }}
              accessibilityRole="button"
              style={[
                styles.attachRow,
                { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
              ]}
            >
              <Ionicons name="reader-outline" size={20} color={c.accent} />
              <Text variant="bodyStrong">Summarize conversation</Text>
            </Pressable>
          )}
          {Platform.OS !== 'web' ? (
            <Pressable
              onPress={() => void recordVideo()}
              accessibilityRole="button"
              style={[
                styles.attachRow,
                { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
              ]}
            >
              <Ionicons name="videocam-outline" size={20} color={c.accent} />
              <Text variant="bodyStrong">Video message</Text>
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}
      {code && !voice.active && !editing ? (
        <CodeSnippetBar
          language={codeLanguage!}
          auto={autoLanguage}
          onPick={(id) => setCode({ language: id, manual: true })}
          onClose={() => setCode(null)}
        />
      ) : null}
      {temporary ? <TemporaryPill value={temporary} onClear={() => setTemporary(null)} /> : null}
      <GifSheet
        visible={gifOpen}
        config={gifConfig}
        onClose={() => setGifOpen(false)}
        onSend={(item, caption) => void sendGif(item, caption)}
        onUpload={(file, size) => void sendGifFile(file, size)}
      />
      <TemporarySheet
        visible={temporaryOpen}
        value={temporary}
        onChange={setTemporary}
        onClose={() => setTemporaryOpen(false)}
      />
      {starters && showStarters ? (
        <ReadyStrip
          key={conversationId}
          place={starters.place}
          first={starters.first}
          fresh={starters.fresh}
          onPick={(line, lines) => {
            setText((now) => withReadyLine(now, line, lines));
            input.current?.focus();
          }}
          onSend={sendReady}
          onClose={() => setStartersOpen(false)}
        />
      ) : null}
      {voice.active ? (
        <VoiceRecordBar voice={voice} onSend={(clip) => void sendClip(clip)} />
      ) : (
        <View
          style={[
            styles.field,
            {
              backgroundColor: c.surfaceRaised,
              borderColor: over ? c.danger : side ? sideColors(side)[0] : c.border,
            },
          ]}
        >
          {!editing ? (
            <Pressable
              onPress={() => setAttachOpen((o) => !o)}
              accessibilityRole="button"
              accessibilityLabel="Attach"
              accessibilityState={{ expanded: attachOpen }}
              hitSlop={6}
              style={styles.attach}
            >
              <Ionicons name={attachOpen ? 'close' : 'add'} size={22} color={c.accent} />
            </Pressable>
          ) : null}
          {starters && !editing && !code ? (
            <Pressable
              onPress={() => {
                setAttachOpen(false);
                setStartersOpen(!showStarters);
              }}
              accessibilityRole="button"
              accessibilityLabel="Ready-made messages"
              accessibilityState={{ expanded: showStarters }}
              testID="ready-button"
              hitSlop={6}
              style={styles.attach}
            >
              <Ionicons name={showStarters ? 'bulb' : 'bulb-outline'} size={20} color={c.accent} />
            </Pressable>
          ) : null}
          {!editing && gifConfig?.enabled ? (
            <Pressable
              onPress={() => {
                setAttachOpen(false);
                setGifOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="GIFs"
              testID="gif-button"
              hitSlop={6}
              style={[styles.gifBtn, { borderColor: c.accent }]}
            >
              <RNText style={[styles.gifBtnText, { color: c.accent }]}>GIF</RNText>
            </Pressable>
          ) : null}
          {!editing && conversationId && avatarOn ? (
            <Pressable
              onPress={() => {
                setAttachOpen(false);
                const replyTo = takeReply();
                router.push({
                  pathname: '/avatar/stickers',
                  params: { conversationId, mode: 'avatar', ...(replyTo ? { replyTo } : null) },
                });
              }}
              accessibilityRole="button"
              accessibilityLabel="Avatar reactions"
              testID="avatar-button"
              hitSlop={6}
              style={styles.attach}
            >
              <Ionicons name="person-circle-outline" size={22} color={c.accent} />
            </Pressable>
          ) : null}
          <TextInput
            ref={input}
            value={text}
            onChangeText={(t) => {
              setText(t);
              if (voice.error) voice.clearError();
            }}
            selection={selection ?? undefined}
            onSelectionChange={(e) => {
              sel.current = e.nativeEvent.selection;
              if (selection) setSelection(null);
            }}
            placeholder={code ? 'Paste or type code' : placeholder}
            placeholderTextColor={c.textSubtle}
            multiline
            autoCorrect={code ? false : undefined}
            autoCapitalize={code ? 'none' : undefined}
            style={[
              styles.input,
              { color: c.text },
              code && { fontFamily: CODE_INPUT_FONT, fontSize: 13 },
            ]}
            accessibilityLabel={code ? 'Code snippet' : 'Message'}
            submitBehavior="newline"
          />
          {showMic ? (
            <Pressable
              onPress={() => {
                setAttachOpen(false);
                void voice.start();
              }}
              accessibilityRole="button"
              accessibilityLabel="Record voice message"
              style={[styles.send, { backgroundColor: alpha(c.accent, 0.14) }]}
            >
              <Ionicons name="mic" size={19} color={c.accent} />
            </Pressable>
          ) : (
            <Animated.View style={sendStyle}>
              <Pressable
                onPress={send}
                onLongPress={canSchedule ? openSchedule : undefined}
                disabled={!canSend}
                accessibilityRole="button"
                accessibilityLabel={
                  editing
                    ? 'Save edit'
                    : side
                      ? `Send message in ${sideName(side)}`
                      : 'Send message'
                }
                style={[
                  styles.send,
                  { backgroundColor: side ? sideColors(side)[0] : c.accent },
                  side && !editing && styles.sendSide,
                ]}
              >
                {side && !editing ? <SideTile side={side} size={24} /> : null}
                <Ionicons
                  name={editing ? 'checkmark' : 'arrow-up'}
                  size={18}
                  color={side ? '#fff' : c.onAccent}
                />
              </Pressable>
            </Animated.View>
          )}
        </View>
      )}
      {over ? (
        <Text variant="meta" tone="danger" style={{ marginTop: 4, marginLeft: 6 }}>
          {text.length - MAX_MESSAGE_LENGTH} characters over the limit
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gifBtn: {
    alignSelf: 'center',
    borderWidth: 1.5,
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 1,
    marginRight: 2,
  },
  gifBtnText: { fontSize: 10, fontWeight: weights.semibold, letterSpacing: 0.4 },
  replies: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 6,
    marginBottom: 2,
  },
  replyChip: {
    maxWidth: 260,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  wrap: {
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: space.sm,
  },
  suggest: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderLeftWidth: 3,
    paddingLeft: space.sm,
    marginHorizontal: space.xs,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: space.sm,
    paddingRight: 5,
    paddingVertical: 5,
  },
  input: {
    flex: 1,
    fontWeight: weights.regular,
    fontSize: 15.5,
    lineHeight: 21,
    maxHeight: 140,
    paddingTop: 7,
    paddingBottom: 7,
  },
  attach: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  files: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  formatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  attachMenu: {
    alignSelf: 'flex-start',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    minWidth: 180,
  },
  attachRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  sendSide: { width: 60, flexDirection: 'row', gap: 5 },
  send: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
