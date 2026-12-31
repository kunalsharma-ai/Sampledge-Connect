'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { CreativeMessage, LoopDraft, LoopType, ReadyPlace } from '@sampledge/contracts';
import { loadLoopDraft } from '@/lib/loop';
import { withReadyLine } from '@sampledge/contracts';
import { ReadyButton, ReadyStrip } from '../ready-lines/ready-lines';
import {
  BarChart3,
  Gamepad2,
  Infinity as InfinityIcon,
  Gift,
  Plus,
  Sticker,
  CaseSensitive,
  Clock,
  CornerUpLeft,
  Mic,
  MonitorUp,
  Paperclip,
  SendHorizontal,
  Smile,
  Video,
  WandSparkles,
  X,
  UserRound,
} from 'lucide-react';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_MESSAGE_LENGTH,
  codeFence,
  detectCodeLanguage,
  fileFingerprint,
  clearFormatting,
  insertLink,
  toggleFormatting,
  toggleLines,
  type Attachment,
  type GifConfig,
  type GifItem,
  type GifMessageInput,
  type TemporaryOptions,
} from '@sampledge/contracts';
import { Avatar, Kbd, Tooltip, cn, PersonLink } from '@sampledge/ui';
import { schedulePresets } from '@/lib/polls';
import { useAuth } from '@/lib/auth';
import {
  rejectReason,
  shareAttachment,
  startUpload,
  type DraggedFile,
  type UploadHandle,
} from '@/lib/uploads';
import type { ApiFailure } from '@/lib/api';
import { useFileSharing } from '@/lib/file-sharing';
import { recordUnavailableReason, type ClipKind, type RecordedClip } from '@/lib/recorder';
import { EmojiPicker } from './emoji-picker';
import type { StudioTab } from '../creative/studio';
import { useCardActions } from '../creative/card-actions';
import { preloadEmojiLibrary } from '@/lib/creative';
import { GifPicker, readGifFile } from './gif-picker';
import { DraftTray, type DraftAttachment } from './draft-tray';
import { FormatToolbar, type FormatAction } from './format-toolbar';
import { loadDraft, saveDraft } from '@/lib/drafts';

/** What the chat around a composer can do with it (drop files anywhere on the chat). */
export interface ComposerHandle {
  addFiles(files: Iterable<File>): void;
  addShared(file: DraggedFile): void;
  /** Puts this text in the box, before anything already there. */
  write(text: string): void;
}
import { useActivitySignal, useTypingSignal } from '@/lib/typing';
import { CodeDisplayMenu, CodeLanguagePicker } from './code-snippet';
import { useChatDisplay } from '@/lib/chat-display';
import { TemporaryPicker, TemporaryPill } from './temporary';
import type { ShortcutActionId } from '@sampledge/contracts';
import { useShortcut } from '@/lib/shortcuts';
import { ShortcutKeys } from '../shortcuts/keys';
import { CHAT_GUTTER, avatarUrl } from './helpers';
import { EXTENSION_OPT_OUT } from '@/lib/extension-optout';
import { useFeatures } from '@/lib/features';
import { featureShown, type TypingActivity } from '@sampledge/contracts';
import dynamic from 'next/dynamic';
import { NO_FILES } from '@/lib/no-files';
import { onDemand } from '@/lib/on-demand';

const CreativeStudio = onDemand(
  () => import('../creative/studio').then((m) => m.CreativeStudio),
  (p) => p.open,
);
const LoopComposer = dynamic(() => import('../loop/loop-composer').then((m) => m.LoopComposer), {
  ssr: false,
});
const RecordClipDialog = dynamic(() => import('./recordings').then((m) => m.RecordClipDialog), {
  ssr: false,
});

const RECORD_TOOLS: { kind: ClipKind; icon: typeof Mic; label: string }[] = [
  { kind: 'voice', icon: Mic, label: 'Record a voice message' },
  { kind: 'video', icon: Video, label: 'Record a video message' },
  { kind: 'screen', icon: MonitorUp, label: 'Record your screen' },
];

const BAR_BTN =
  'flex size-8 items-center justify-center rounded-sm text-text-muted hover:bg-surface hover:text-text disabled:opacity-40 disabled:hover:bg-transparent';

export interface MentionCandidate {
  userId: string;
  displayName: string;
  subtitle?: string;
  avatarUrl?: string | null;
}

/** The `@query` immediately before the caret, if any. */
function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|\s)@([\p{L}\p{N}._-]{0,30})$/u.exec(text.slice(0, caret));
  if (!m) return null;
  return { start: caret - m[2]!.length - 1, query: m[2]! };
}

/**
 * Composer. Enter sends, Shift+Enter adds a line, @ mentions a member.
 * Sending writes to IndexedDB first, so it works the same online and offline.
 */
export function Composer({
  placeholder,
  disabled,
  disabledReason,
  offline,
  onSend,
  onTyping,
  members = [],
  mentions: mentionsEnabled = true,
  replyTo,
  onCancelReply,
  conversationId,
  onSchedule: onScheduleProp,
  onCreatePoll: onCreatePollProp,
  onGames: onGamesProp,
  onGreeting: onGreetingProp,
  cardNames,
  onAvatarSticker: onAvatarStickerProp,
  onCreative: onCreativeProp,
  onAvatar: onAvatarProp,
  onLoop: onLoopProp,
  loopMe,
  loopKey,
  prefill,
  temporary: temporaryEnabled = false,
  handleRef,
  dropZone = 'self',
  draftKey,
  gifs: gifsProp,
  sendMark,
  noFiles = false,
  starters,
}: {
  /**
   * No files, voice notes, recordings, GIFs or Creative Studio. The server refuses them on the
   * Connect side for everybody; stickers, greeting cards, polls and games stay
   * (docs/panel-network.md → No files).
   */
  noFiles?: boolean;
  /** On the Send button, in place of its arrow: the app this chat goes to (docs/app-chats.md). */
  sendMark?: React.ReactNode;
  placeholder: string;
  disabled?: boolean;
  disabledReason?: string;
  offline: boolean;
  onSend: (
    text: string,
    mentions: string[],
    attachments: Attachment[],
    opts?: { temporary?: TemporaryOptions; gif?: GifMessageInput },
  ) => Promise<void> | void;
  /**
   * The GIF button and picker (docs/gifs.md). `onSend` sends a picked GIF with its caption;
   * GIF files (picked, pasted or dropped) go through the normal upload tray and are sent as GIFs.
   */
  gifs?: { config: GifConfig | null; onSend: (item: GifItem, caption: string) => void };
  /** Offers temporary messages (view once, limited, timed, expiring; docs/temporary-messages.md). */
  temporary?: boolean;
  onTyping: (typing: boolean, activity?: TypingActivity) => void;
  members?: MentionCandidate[];
  /** @mentions (the @ button and the member list). Off in one-to-one chats. */
  mentions?: boolean;
  replyTo?: { name: string; text: string } | null;
  onCancelReply?: () => void;
  conversationId: string;
  /** Offers "Schedule send" for text-only messages. Needs a connection. */
  onSchedule?: (text: string, mentions: string[], sendAt: Date) => Promise<void>;
  /** Offers the poll button. */
  onCreatePoll?: () => void;
  /** Offers the Games button (docs/games.md). */
  onGames?: () => void;
  /** Offers the greeting card button (works offline: cards queue like messages). */
  onGreeting?: () => void;
  /** Names to start a greeting card with. */
  cardNames?: { to?: string; from?: string };
  /** Offers avatar stickers (docs/avatar-studio.md); they queue offline like messages. */
  onAvatarSticker?: () => void;
  /** Sends from the Creative Studio (docs/creative-studio.md); queues offline like messages. */
  onCreative?: (text: string, creative: CreativeMessage) => Promise<void> | void;
  /** Avatar reactions (docs/avatar-studio.md): your avatar in ~130 moods, beside Stickers. */
  onAvatar?: () => void;
  /** Offers Loop components (docs/loop-components.md); they queue offline like messages. */
  onLoop?: (draft: LoopDraft) => Promise<void>;
  /** Your user id (Loop components: assigning and editing rights). */
  loopMe?: string;
  /** Where the Loop draft is kept (defaults to the chat; a thread passes its own). */
  loopKey?: string;
  /** Puts text in the box (e.g. an AI suggested reply). The person still presses send. */
  prefill?: { text: string; nonce: number } | null;
  /** Lets the chat around the composer hand it dropped files (docs/file-sharing.md). */
  handleRef?: React.Ref<ComposerHandle>;
  /** Ready-made messages (docs/ready-messages.md). `fresh`: nothing of yours is in this chat yet. */
  starters?: { place: ReadyPlace; first?: string; fresh?: boolean };
  /** 'parent': the whole chat is the drop area (useChatDrop), so the box doesn't take drops itself. */
  dropZone?: 'self' | 'parent';
  /** Where the unsent text is kept on this device (default: the conversation). */
  draftKey?: string;
}) {
  // What the console switched off or hid (docs/feature-control.md) isn't offered here.
  const features = useFeatures();
  const onSchedule = featureShown(features, 'messaging.scheduled') ? onScheduleProp : undefined;
  const onCreatePoll = featureShown(features, 'messaging.polls') ? onCreatePollProp : undefined;
  const onGames = featureShown(features, 'messaging.games') ? onGamesProp : undefined;
  const onGreeting = featureShown(features, 'messaging.greetings') ? onGreetingProp : undefined;
  const [onAvatarSticker, onAvatar] = [onAvatarStickerProp, onAvatarProp];
  const [onCreative, gifs] = noFiles ? [] : ([onCreativeProp, gifsProp] as const);
  const onLoop = featureShown(features, 'messaging.loop') ? onLoopProp : undefined;
  const voiceNotes = !noFiles && featureShown(features, 'messaging.voice_notes');
  const [scheduleOpen, setScheduleOpen] = React.useState(false);
  // Loop components: the editor takes the place of the box; a saved draft reopens it.
  const [loop, setLoop] = React.useState<{ type: LoopType | null } | null>(null);
  React.useEffect(() => {
    setLoop(onLoop && loadLoopDraft(loopKey ?? conversationId) ? { type: null } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, loopKey]);
  const [temporary, setTemporary] = React.useState<TemporaryOptions | null>(null);
  const { getAccessToken } = useAuth();
  const [drafts, setDrafts] = React.useState<DraftAttachment[]>([]);
  const [dragging, setDragging] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const { policy } = useFileSharing();
  const fileInput = React.useRef<HTMLInputElement>(null);
  const handles = React.useRef(new Map<string, UploadHandle>());
  const draftsRef = React.useRef(drafts);
  draftsRef.current = drafts;
  const patch = (key: string, p: Partial<DraftAttachment>) =>
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...p } : d)));

  /**
   * Starts (or carries on) one upload. Progress is written at most ~8 times a second, so a big
   * file never makes typing or scrolling stutter.
   */
  const begin = React.useCallback(
    (d: DraftAttachment) => {
      if (!d.file) return;
      let last = 0;
      let lastBytes = -1;
      let lastAt = 0;
      const h = startUpload(d.file, conversationId, getAccessToken, {
        resumeUploadId: d.uploadId,
        extra: d.recording
          ? { recording: d.recording.kind, durationMs: d.recording.durationMs }
          : {},
        onTicket: (uploadId) => patch(d.key, { uploadId }),
        onPhase: (phase) =>
          patch(
            d.key,
            phase === 'paused' ? { state: 'paused', phase } : { state: 'uploading', phase },
          ),
        onProgress: (sent, total) => {
          const now = performance.now();
          if (now - last < 120 && sent < total) return;
          const speed =
            lastBytes >= 0 && now > lastAt
              ? ((sent - lastBytes) * 1000) / (now - lastAt)
              : undefined;
          last = now;
          lastBytes = sent;
          lastAt = now;
          patch(d.key, {
            progress: total ? sent / total : 1,
            ...(speed !== undefined && speed >= 0 ? { speed } : {}),
          });
        },
      });
      handles.current.set(d.key, h);
      patch(d.key, { state: 'uploading', phase: 'uploading', error: undefined });
      h.promise
        .then(async (attachment) => {
          // A .gif must really be a GIF (its first bytes), never just the name or type.
          const g = d.file && isGifFile(d.file) ? await readGifFile(d.file, Infinity) : null;
          if (g && !g.ok) {
            patch(d.key, { state: 'failed', phase: undefined, error: g.reason, blocked: true });
            return;
          }
          patch(d.key, {
            state: 'ready',
            progress: 1,
            attachment,
            phase: undefined,
            ...(g?.ok ? { gif: { width: g.width, height: g.height, format: g.format } } : {}),
          });
        })
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError') return;
          const reason = (e as ApiFailure).error?.details as { reason?: string } | undefined;
          patch(d.key, {
            state: 'failed',
            phase: undefined,
            error: e instanceof Error ? e.message : 'Upload failed',
            // Refused by the rules or the security checks: trying again won't help.
            blocked: reason?.reason === 'scan' || reason?.reason === 'file-rules',
          });
        })
        .finally(() => {
          if (handles.current.get(d.key) === h) handles.current.delete(d.key);
        });
    },
    [conversationId, getAccessToken],
  );

  // Three files at a time, so a big drop doesn't flood the connection; the rest wait in line.
  React.useEffect(() => {
    const running = drafts.filter((d) => d.state === 'uploading').length;
    const next = drafts.filter((d) => d.state === 'queued').slice(0, Math.max(0, 3 - running));
    next.forEach(begin);
  }, [drafts, begin]);

  /** Files from the picker, a paste or a drop: checked, de-duplicated, then queued. */
  const addFiles = React.useCallback(
    (files: Iterable<File>, asGif?: DraftAttachment['gif']) => {
      if (noFiles) return setNotice(NO_FILES);
      const current = draftsRef.current;
      const seen = new Set(current.filter((d) => d.state !== 'failed').map((d) => d.fingerprint));
      let duplicates = 0;
      let overflow = 0;
      const next: DraftAttachment[] = [];
      for (const file of files) {
        const fingerprint = fileFingerprint(file);
        if (seen.has(fingerprint)) {
          duplicates++;
          continue;
        }
        seen.add(fingerprint);
        if (current.length + next.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
          overflow++;
          continue;
        }
        const reason = rejectReason(file, policy);
        next.push({
          key: crypto.randomUUID(),
          file,
          name: file.name,
          size: file.size,
          type: file.type,
          fingerprint,
          progress: 0,
          state: reason ? 'failed' : 'queued',
          error: reason ?? undefined,
          blocked: !!reason,
          previewUrl:
            !reason && /^(image|video)\//.test(file.type) ? URL.createObjectURL(file) : undefined,
          // From the GIF picker (already checked there): goes as a GIF message.
          ...(asGif ? { gif: asGif } : {}),
        });
      }
      const notes: string[] = [];
      if (duplicates)
        notes.push(
          duplicates === 1
            ? 'That file is already added.'
            : `${duplicates} files were already added.`,
        );
      if (overflow)
        notes.push(
          `Up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message: ${overflow} left out. Send these first, then add the rest.`,
        );
      setNotice(notes.length ? notes.join(' ') : null);
      if (next.length) setDrafts((ds) => [...ds, ...next]);
    },
    [policy, noFiles],
  );

  /** A file dragged in from another chat: shared from there, no new upload. */
  const addShared = React.useCallback(
    (f: DraggedFile) => {
      if (noFiles) return setNotice(NO_FILES);
      const current = draftsRef.current;
      const fingerprint = `shared:${f.attachmentId}`;
      if (current.some((d) => d.fingerprint === fingerprint)) {
        setNotice('That file is already added.');
        return;
      }
      if (current.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
        setNotice(`Up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`);
        return;
      }
      const key = crypto.randomUUID();
      setDrafts((ds) => [
        ...ds,
        {
          key,
          name: f.fileName,
          size: f.sizeBytes,
          type: f.mimeType,
          fingerprint,
          progress: 0,
          state: 'uploading',
          phase: 'finishing',
          shared: f.fromVault ? 'vault' : 'chat',
        },
      ]);
      shareAttachment(f.attachmentId, conversationId, getAccessToken, f.fromVault).then(
        (attachment) => patch(key, { state: 'ready', progress: 1, attachment, phase: undefined }),
        (e: unknown) =>
          patch(key, {
            state: 'failed',
            phase: undefined,
            blocked: true,
            error: e instanceof Error ? e.message : 'Couldn’t share this file here',
          }),
      );
    },
    [conversationId, getAccessToken, noFiles],
  );

  const [recordKind, setRecordKind] = React.useState<ClipKind | null>(null);
  const [recordingNow, setRecordingNow] = React.useState(false);
  const [sendWhenReady, setSendWhenReady] = React.useState(false);
  const addRecording = (clip: RecordedClip, sendNow: boolean) => {
    if (drafts.length >= MAX_ATTACHMENTS_PER_MESSAGE) return;
    const reason = rejectReason(clip.file, policy, true);
    const d: DraftAttachment = {
      key: crypto.randomUUID(),
      file: clip.file,
      name: clip.file.name,
      size: clip.file.size,
      type: clip.file.type,
      fingerprint: fileFingerprint(clip.file),
      progress: 0,
      state: reason ? 'failed' : 'queued',
      error: reason ?? undefined,
      blocked: !!reason,
      recording: { kind: clip.kind, durationMs: clip.durationMs },
    };
    setDrafts((ds) => [...ds, d]);
    if (sendNow && !reason) setSendWhenReady(true);
  };

  const removeDraft = (key: string) => {
    handles.current.get(key)?.cancel();
    handles.current.delete(key);
    setDrafts((ds) => {
      const d = ds.find((x) => x.key === key);
      if (d?.previewUrl) URL.revokeObjectURL(d.previewUrl);
      return ds.filter((x) => x.key !== key);
    });
  };

  const clearDrafts = () => {
    handles.current.forEach((h) => h.cancel());
    handles.current.clear();
    setDrafts((ds) => {
      ds.forEach((d) => d.previewUrl && URL.revokeObjectURL(d.previewUrl));
      return [];
    });
    setNotice(null);
  };

  const retryDraft = (key: string) => {
    const d = draftsRef.current.find((x) => x.key === key);
    if (!d || d.blocked) return;
    // Carries on from the last piece the server has (same upload id).
    patch(key, { state: 'queued', error: undefined });
  };
  const pauseDraft = (key: string) => handles.current.get(key)?.pause();
  const resumeDraft = (key: string) => {
    const h = handles.current.get(key);
    if (h) {
      h.resume();
      patch(key, { state: 'uploading', phase: 'uploading' });
    } else patch(key, { state: 'queued' });
  };

  // Drafts belong to one conversation: switching conversations discards them.
  React.useEffect(() => {
    const current = handles.current;
    return () => {
      current.forEach((h) => h.cancel());
      current.clear();
      setNotice(null);
      setDrafts((ds) => {
        ds.forEach((d) => d.previewUrl && URL.revokeObjectURL(d.previewUrl));
        return [];
      });
    };
  }, [conversationId]);

  const uploading = drafts.some(
    (d) => d.state === 'uploading' || d.state === 'queued' || d.state === 'paused',
  );
  const ready = drafts.filter((d) => d.state === 'ready' && d.attachment);

  // Unsent text belongs to its chat and survives switching chats and reloads (lib/drafts.ts).
  const draftId = draftKey ?? conversationId;
  const [text, setText] = React.useState(() => loadDraft(draftId));
  const textRef = React.useRef(text);
  textRef.current = text;
  const firstDraft = React.useRef(true);
  React.useLayoutEffect(() => {
    if (firstDraft.current) firstDraft.current = false;
    else setText(loadDraft(draftId));
    return () => saveDraft(draftId, textRef.current);
  }, [draftId]);
  React.useEffect(() => {
    const t = setTimeout(() => saveDraft(draftId, text), 400);
    return () => clearTimeout(t);
  }, [draftId, text]);
  const [formatOpen, setFormatOpen] = React.useState(false);
  const [mentioned, setMentioned] = React.useState<MentionCandidate[]>([]);
  const [query, setQuery] = React.useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = React.useState(0);
  const ref = React.useRef<HTMLTextAreaElement>(null);
  React.useImperativeHandle(
    handleRef,
    () => ({
      addFiles,
      addShared,
      write: (s) => {
        setText((now) => (now.trim() ? `${s}\n${now}` : s));
        requestAnimationFrame(() => ref.current?.focus());
      },
    }),
    [addFiles, addShared],
  );
  React.useEffect(() => {
    if (!prefill) return;
    setText(prefill.text);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(prefill.text.length, prefill.text.length);
    });
  }, [prefill]);
  const { ping: pingTyping, stop: stopTyping } = useTypingSignal(onTyping, conversationId);
  useActivitySignal(
    recordingNow ? 'recording' : drafts.some((d) => d.state === 'uploading') ? 'uploading' : null,
    onTyping,
    conversationId,
  );
  // Code snippet mode: the box takes code (Enter adds a line, Ctrl+Enter sends) and the
  // message goes out as a ``` snippet in the chosen or detected language.
  const display = useChatDisplay();
  const [code, setCode] = React.useState<{ language: string; manual: boolean } | null>(null);
  const autoLanguage = !!code && !code.manual && display.autoDetectCode;
  const codeLanguage = !code ? null : autoLanguage ? detectCodeLanguage(text) : code.language;
  const trimmed = code
    ? text.trim()
      ? codeFence(codeLanguage!, text.replace(/^\s*\n/, ''))
      : ''
    : text.trim();
  const tooLong = trimmed.length > MAX_MESSAGE_LENGTH;
  const startCode = () => {
    setCode({ language: 'text', manual: false });
    setQuery(null);
    requestAnimationFrame(() => ref.current?.focus());
  };
  const endCode = () => {
    setCode(null);
    requestAnimationFrame(() => ref.current?.focus());
  };

  const candidates =
    query && mentionsEnabled
      ? members
          .filter((m) => m.displayName.toLowerCase().includes(query.query.toLowerCase()))
          .sort(
            (a, b) =>
              Number(!a.displayName.toLowerCase().startsWith(query.query.toLowerCase())) -
              Number(!b.displayName.toLowerCase().startsWith(query.query.toLowerCase())),
          )
          .slice(0, 6)
      : [];

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.min(el.scrollHeight, code ? 320 : 200)}px`;
  }, [text, code]);

  React.useEffect(() => {
    if (replyTo) ref.current?.focus();
  }, [replyTo]);

  // Opening a chat (one-to-one, group or channel) puts the caret in the message box, so people
  // can type straight away. Skipped on touch screens, where focusing would pop the keyboard up
  // over the conversation they just opened.
  React.useEffect(() => {
    if (disabled) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) return;
    const id = requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [conversationId, disabled]);

  // Ready-made messages: open by themselves in a new chat, until something is sent or they are
  // closed; everywhere else behind the small button.
  const [startersOpen, setStartersOpen] = React.useState<boolean | null>(null);
  React.useEffect(() => setStartersOpen(null), [conversationId]);
  const showStarters = !!starters && !code && (startersOpen ?? !!starters.fresh);
  const [emojiOpen, setEmojiOpen] = React.useState(false);
  const [studio, setStudio] = React.useState<StudioTab | null>(null);
  const studioOn = !!onCreative && featureShown(features, 'messaging.creative');
  const waiting = useCardActions()?.editing;
  React.useEffect(() => {
    if (studioOn && waiting) setStudio((s) => s ?? 'create');
  }, [studioOn, waiting]);
  const stickersOn = studioOn && featureShown(features, 'messaging.stickers');
  React.useEffect(preloadEmojiLibrary, []);
  // Where the caret goes after a programmatic edit; applied right after React renders the new
  // text (before the next keystroke), so fast typing can't land in the wrong place.
  const pendingSelection = React.useRef<[number, number] | null>(null);
  React.useLayoutEffect(() => {
    const sel = pendingSelection.current;
    const el = ref.current;
    if (!sel || !el) return;
    pendingSelection.current = null;
    el.focus();
    el.setSelectionRange(sel[0], sel[1]);
  }, [text]);
  const closeEmoji = React.useCallback(() => setEmojiOpen(false), []);
  const [gifOpen, setGifOpen] = React.useState(false);
  const closeGif = React.useCallback(() => setGifOpen(false), []);

  /** Rich text: markers around the selection or on its lines (shown formatted once sent). */
  const applyFormat = (a: FormatAction) => {
    if (a.kind === 'snippet') {
      startCode();
      return;
    }
    const el = ref.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const r =
      a.kind === 'wrap'
        ? toggleFormatting(text, start, end, a.marker)
        : a.kind === 'lines'
          ? toggleLines(text, start, end, a.format)
          : a.kind === 'link'
            ? insertLink(text, start, end, a.url, a.words)
            : clearFormatting(text, start, end);
    pendingSelection.current = [r.start, r.end];
    setText(r.text);
  };
  const format = (marker: '**' | '_' | '++' | '~~') => applyFormat({ kind: 'wrap', marker });

  /** Inserts at the caret (replacing any selection). */
  const insertAtCaret = (s: string) => {
    const el = ref.current;
    const a = el?.selectionStart ?? text.length;
    const b = el?.selectionEnd ?? text.length;
    pendingSelection.current = [a + s.length, a + s.length];
    setText(text.slice(0, a) + s + text.slice(b));
  };

  const pick = (c: MentionCandidate) => {
    if (!query) return;
    const caret = ref.current?.selectionStart ?? text.length;
    const insert = `@${c.displayName} `;
    const next = text.slice(0, query.start) + insert + text.slice(caret);
    setText(next);
    setMentioned((m) => (m.some((x) => x.userId === c.userId) ? m : [...m, c]));
    setQuery(null);
    requestAnimationFrame(() => {
      const pos = query.start + insert.length;
      ref.current?.setSelectionRange(pos, pos);
      ref.current?.focus();
    });
  };

  /** People @mentioned in the text: picked from the list, or in a draft restored from before. */
  const mentionIds = () => {
    const ids = new Set(
      mentioned.filter((m) => trimmed.includes(`@${m.displayName}`)).map((m) => m.userId),
    );
    if (mentionsEnabled)
      for (const m of members) if (trimmed.includes(`@${m.displayName}`)) ids.add(m.userId);
    return [...ids];
  };

  const canSend = (trimmed.length > 0 || ready.length > 0) && !tooLong && !uploading;
  const failed = drafts.some((d) => d.state === 'failed' && !d.blocked);

  // "Send" in the recorder: send as soon as the clip has uploaded.
  React.useEffect(() => {
    if (!sendWhenReady) return;
    if (failed) setSendWhenReady(false);
    else if (canSend) {
      setSendWhenReady(false);
      void submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendWhenReady, canSend, failed]);

  const submit = async () => {
    if (!canSend || disabled) return;
    const files = ready.map((d) => d.attachment!);
    // One GIF file on its own goes as a GIF message (plays in the chat like any GIF).
    const gifDraft =
      gifs?.config?.enabled && gifs.config.allowUploads && ready.length === 1 && ready[0]!.gif
        ? ready[0]!
        : null;
    const ids = mentionIds();
    setText('');
    setMentioned([]);
    setQuery(null);
    setCode(null);
    drafts.forEach((d) => d.previewUrl && URL.revokeObjectURL(d.previewUrl));
    setDrafts([]);
    setNotice(null);
    stopTyping();
    const temp = temporary;
    // One temporary message at a time, like Snapchat: the next one is ordinary again.
    setTemporary(null);
    setStartersOpen(false);
    await onSend(
      trimmed,
      ids,
      files,
      temp
        ? { temporary: temp }
        : gifDraft
          ? {
              gif: {
                source: 'upload',
                title: gifDraft.name.replace(/\.(gif|webp|mp4)$/i, '').slice(0, 140),
                width: gifDraft.gif!.width,
                height: gifDraft.gif!.height,
              },
            }
          : undefined,
    );
    ref.current?.focus();
  };

  const schedule = async (sendAt: Date) => {
    if (!onSchedule || !trimmed || drafts.length || tooLong) return;
    const ids = mentionIds();
    setScheduleOpen(false);
    try {
      await onSchedule(trimmed, ids, sendAt);
      setText('');
      setCode(null);
      setMentioned([]);
      stopTyping();
    } catch {
      /* the caller shows the error; keep the text so nothing is lost */
    }
  };

  // "Attach a file" key: the chat box you are looking at (not one hidden behind another).
  const canAttach =
    !noFiles && !disabled && !offline && drafts.length < MAX_ATTACHMENTS_PER_MESSAGE;
  useShortcut('chat.attach', () => fileInput.current?.click(), {
    available: () => canAttach && !!ref.current?.getClientRects().length,
  });

  if (disabled) {
    return (
      <div className="border-t border-border px-4 py-4 text-center text-label font-normal text-text-subtle sm:px-6">
        {disabledReason}
      </div>
    );
  }

  if (loop && onLoop)
    return (
      <div className={cn('relative pb-4', CHAT_GUTTER)}>
        <LoopComposer
          key={loopKey ?? conversationId}
          conversationId={loopKey ?? conversationId}
          me={loopMe ?? ''}
          people={[
            ...(loopMe ? [{ userId: loopMe, displayName: 'You' }] : []),
            ...members.map((m) => ({ userId: m.userId, displayName: m.displayName })),
          ]}
          avatarSrc={(u) => members.find((m) => m.userId === u)?.avatarUrl ?? undefined}
          offline={offline}
          initialType={loop.type}
          onSend={onLoop}
          onClose={() => {
            setLoop(null);
            requestAnimationFrame(() => ref.current?.focus());
          }}
        />
      </div>
    );

  const attachBlocked = offline
    ? 'Needs a connection'
    : drafts.length >= MAX_ATTACHMENTS_PER_MESSAGE
      ? `Up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message`
      : null;
  return (
    <div className={cn('pb-4', CHAT_GUTTER)}>
      {starters && showStarters ? (
        <ReadyStrip
          key={conversationId}
          place={starters.place}
          first={starters.first}
          fresh={starters.fresh}
          className="mb-2"
          onPick={(line, lines) => {
            const next = withReadyLine(text, line, lines);
            pendingSelection.current = [next.length, next.length];
            setText(next);
          }}
          onSend={async (line) => {
            // The same words may be waiting in the box; anything else there stays.
            if (trimmed === line) setText('');
            setStartersOpen(false);
            stopTyping();
            await onSend(line, [], []);
          }}
          onClose={() => {
            setStartersOpen(false);
            requestAnimationFrame(() => ref.current?.focus());
          }}
        />
      ) : null}
      {/* Pop-ups are placed from this box, so they stay on it at every width. */}
      <div className="relative">
        {emojiOpen ? (
          <EmojiPicker
            onPick={insertAtCaret}
            onClose={closeEmoji}
            onStudio={
              studioOn
                ? () => {
                    setEmojiOpen(false);
                    setStudio('3d');
                  }
                : undefined
            }
          />
        ) : null}
        {studioOn ? (
          <CreativeStudio
            open={!!studio}
            tab={studio ?? '3d'}
            onOpenChange={(o) => setStudio(o ? studio : null)}
            onInsert={insertAtCaret}
            onSend={onCreative!}
            stickers={stickersOn}
            greetings={featureShown(features, 'messaging.greetings')}
            names={cardNames}
            offline={!!offline}
          />
        ) : null}
        {gifOpen && gifs?.config?.enabled ? (
          <GifPicker
            config={gifs.config}
            offline={offline}
            onClose={closeGif}
            onSend={gifs.onSend}
            onUpload={(file, size) => addFiles([file], size)}
          />
        ) : null}
        <AnimatePresence>
          {candidates.length > 0 ? (
            <motion.ul
              role="listbox"
              aria-label="Mention a member"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.15 }}
              className="absolute bottom-full left-0 z-20 mb-2 w-72 overflow-hidden rounded-lg border border-border bg-surface p-1 shadow-lg"
            >
              {candidates.map((c, i) => (
                <li key={c.userId} role="option" aria-selected={i === active}>
                  <button
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(c);
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left',
                      i === active ? 'bg-accent-soft' : '',
                    )}
                  >
                    <Avatar
                      name={c.displayName}
                      who={c.userId}
                      src={avatarUrl(c.avatarUrl)}
                      size="xs"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label text-text">
                        <PersonLink userId={c.userId} name={c.displayName} />
                      </span>
                      {c.subtitle ? (
                        <span className="block truncate text-meta text-text-subtle">
                          {c.subtitle}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              ))}
            </motion.ul>
          ) : null}
        </AnimatePresence>
        <div
          data-composer-box
          onDragOver={(e) => {
            if (dropZone !== 'self' || offline || !e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            setDragging(false);
            if (dropZone !== 'self' || offline || e.dataTransfer.files.length === 0) return;
            e.preventDefault();
            addFiles(e.dataTransfer.files);
            requestAnimationFrame(() => ref.current?.focus());
          }}
          className={cn(
            'relative rounded-xl border border-border bg-surface-raised shadow-md transition-[border-color,box-shadow] duration-[var(--sc-duration-fast)] focus-within:border-accent focus-within:shadow-lg',
            dragging && 'border-accent shadow-lg',
          )}
        >
          {dragging ? (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-accent-soft text-label text-accent">
              Drop files to attach
            </div>
          ) : null}
          {replyTo ? (
            <div className="flex items-center gap-2 border-b border-border px-4 py-2 text-meta">
              <CornerUpLeft className="size-3.5 shrink-0 text-accent" />
              <span className="shrink-0 text-text-muted">
                Replying to <span className="font-semibold text-text">{replyTo.name}</span>
              </span>
              <span className="min-w-0 flex-1 truncate text-text-subtle">{replyTo.text}</span>
              <button
                onClick={onCancelReply}
                aria-label="Cancel reply"
                className="rounded-sm p-1 text-text-subtle hover:bg-surface hover:text-text"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : null}
          {temporary ? (
            <TemporaryPill value={temporary} onClear={() => setTemporary(null)} />
          ) : null}
          <DraftTray
            drafts={drafts}
            notice={notice}
            onDismissNotice={() => setNotice(null)}
            onRemove={removeDraft}
            onRetry={retryDraft}
            onPause={pauseDraft}
            onResume={resumeDraft}
            onClear={clearDrafts}
          />
          {recordKind ? (
            <RecordClipDialog
              key={recordKind}
              kind={recordKind}
              open
              onOpenChange={(o) => !o && setRecordKind(null)}
              onDone={addRecording}
              onRecording={setRecordingNow}
            />
          ) : null}
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
              // Back to the message box, so Enter sends the file instead of pressing the
              // paperclip (which still has focus after the file picker closes) again.
              requestAnimationFrame(() => ref.current?.focus());
            }}
          />
          {code ? (
            <div
              data-testid="code-composer"
              className="flex items-center gap-2 border-b border-border px-2 py-1"
            >
              <CodeLanguagePicker
                value={codeLanguage!}
                auto={autoLanguage}
                onPick={(id) => setCode({ language: id, manual: true })}
              />
              <span className="min-w-0 flex-1 truncate text-meta text-text-subtle">
                Code snippet
              </span>
              <CodeDisplayMenu />
              <Tooltip content="Back to a normal message (Esc)" side="top">
                <button
                  type="button"
                  aria-label="Close code snippet"
                  onClick={endCode}
                  className="flex size-7 items-center justify-center rounded-md text-text-muted hover:bg-surface hover:text-text"
                >
                  <X className="size-4" />
                </button>
              </Tooltip>
            </div>
          ) : null}
          {formatOpen && !code ? (
            <FormatToolbar
              onAction={applyFormat}
              onClose={() => {
                setFormatOpen(false);
                requestAnimationFrame(() => ref.current?.focus());
              }}
              selectedText={() => {
                const el = ref.current;
                return el ? text.slice(el.selectionStart, el.selectionEnd) : '';
              }}
            />
          ) : null}
          <textarea
            {...EXTENSION_OPT_OUT}
            ref={ref}
            value={text}
            rows={code ? 3 : 1}
            aria-label={code ? 'Code snippet' : 'Message'}
            data-shortcut="chat.write"
            placeholder={code ? 'Paste or type code' : placeholder}
            wrap={code && !display.wrapText ? 'off' : 'soft'}
            spellCheck={code ? false : undefined}
            onChange={(e) => {
              setText(e.target.value);
              const q =
                !mentionsEnabled || code
                  ? null
                  : mentionQuery(e.target.value, e.target.selectionStart ?? e.target.value.length);
              setQuery(q);
              setActive(0);
              if (e.target.value.trim()) pingTyping();
              else stopTyping();
            }}
            onBlur={() => setQuery(null)}
            onPaste={(e) => {
              if (offline || e.clipboardData.files.length === 0) return;
              e.preventDefault();
              addFiles(e.clipboardData.files);
            }}
            onKeyDown={(e) => {
              if (candidates.length > 0) {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const d = e.key === 'ArrowDown' ? 1 : -1;
                  setActive((a) => (a + d + candidates.length) % candidates.length);
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  pick(candidates[active] ?? candidates[0]!);
                  return;
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setQuery(null);
                  return;
                }
              }
              if (code) {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  endCode();
                  return;
                }
                // In a snippet Enter adds a line; Ctrl+Enter (Cmd+Enter) sends.
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (uploading && !failed && !tooLong) setSendWhenReady(true);
                  else void submit();
                }
                return;
              }
              if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                const k = e.key.toLowerCase();
                const marker = e.shiftKey
                  ? k === 'x'
                    ? '~~'
                    : null
                  : k === 'b'
                    ? '**'
                    : k === 'i'
                      ? '_'
                      : k === 'u'
                        ? '++'
                        : null;
                if (marker) {
                  e.preventDefault();
                  format(marker);
                  return;
                }
              }
              if (e.key === 'Escape' && replyTo) {
                e.preventDefault();
                onCancelReply?.();
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                // Still uploading: send as soon as the files are ready.
                if (uploading && !failed && !tooLong) setSendWhenReady(true);
                else void submit();
              }
            }}
            className={cn(
              'block w-full resize-none bg-transparent px-4 pt-3.5 text-message text-text outline-none placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap placeholder:text-text-subtle',
              code
                ? cn(
                    'max-h-[320px] font-mono text-[0.8125rem] leading-relaxed',
                    !display.wrapText && 'overflow-x-auto whitespace-pre',
                  )
                : 'max-h-[200px]',
            )}
          />
          {/* The tools wrap onto a second line when the chat is narrow, instead of being cut off
            or scrolled sideways inside the box (issue #203). */}
          <div className="flex items-end justify-between gap-2 px-2 pb-2 pt-1">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5 [&>*]:shrink-0">
              {/* Teams-style bar, each option in one place (docs/messaging.md): Format (Aa),
            emoji, GIF and stickers, attach, Loop, then everything else in one "+" menu.
            Voice notes stay on the bar; mentions start by typing @. */}
              {!code ? (
                <Tooltip content={formatOpen ? 'Hide formatting' : 'Format'} side="top">
                  <button
                    type="button"
                    aria-label="Format"
                    aria-pressed={formatOpen}
                    data-testid="composer-format"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setFormatOpen((o) => !o)}
                    className={cn(BAR_BTN, formatOpen && 'bg-accent-soft text-accent')}
                  >
                    <CaseSensitive className="size-[18px]" />
                  </button>
                </Tooltip>
              ) : null}
              <Tooltip content="Emoji" side="top">
                <button
                  type="button"
                  aria-label="Emoji"
                  aria-expanded={emojiOpen}
                  data-emoji-toggle
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setEmojiOpen((o) => !o)}
                  className={cn(BAR_BTN, emojiOpen && 'bg-surface text-text')}
                >
                  <Smile className="size-4" />
                </button>
              </Tooltip>
              {starters && !code ? (
                <ReadyButton
                  open={showStarters}
                  onToggle={() => setStartersOpen(!showStarters)}
                  className={cn(BAR_BTN, showStarters && 'bg-accent-soft text-accent')}
                />
              ) : null}
              {gifs?.config?.enabled ? (
                <Tooltip content="GIF" side="top">
                  <button
                    type="button"
                    aria-label="GIF"
                    aria-expanded={gifOpen}
                    data-gif-toggle
                    data-testid="gif-button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setEmojiOpen(false);
                      setGifOpen((o) => !o);
                    }}
                    className={cn(
                      'flex h-8 items-center justify-center rounded-sm px-1.5 text-text-muted hover:bg-surface hover:text-text',
                      gifOpen && 'bg-surface text-text',
                    )}
                  >
                    <span className="rounded-[4px] border-[1.5px] border-current px-[3px] text-[10px] font-extrabold leading-[13px] tracking-wide">
                      GIF
                    </span>
                  </button>
                </Tooltip>
              ) : null}
              {studioOn ? (
                <Tooltip content="Creative Studio: 3D emoji, stickers and cards" side="top">
                  <button
                    type="button"
                    aria-label="Creative Studio"
                    data-testid="composer-studio"
                    onClick={() => {
                      setEmojiOpen(false);
                      setGifOpen(false);
                      setStudio('3d');
                    }}
                    className={cn(BAR_BTN, 'text-accent hover:text-accent')}
                  >
                    <WandSparkles className="size-4" />
                  </button>
                </Tooltip>
              ) : null}
              {onAvatar ? (
                <Tooltip content="Avatar reactions" side="top">
                  <button
                    type="button"
                    aria-label="Avatar reactions"
                    data-testid="composer-avatar"
                    onClick={onAvatar}
                    className={BAR_BTN}
                  >
                    <UserRound className="size-4" />
                  </button>
                </Tooltip>
              ) : null}
              {onAvatarSticker ? (
                <Tooltip content="Stickers" side="top">
                  <button
                    type="button"
                    aria-label="Stickers"
                    data-testid="composer-sticker"
                    onClick={stickersOn ? () => setStudio('stickers') : onAvatarSticker}
                    className={BAR_BTN}
                  >
                    <Sticker className="size-4" />
                  </button>
                </Tooltip>
              ) : null}
              {noFiles ? null : (
                <Tooltip content={attachBlocked ?? 'Attach photos, videos and files'} side="top">
                  <span>
                    <button
                      type="button"
                      aria-label="Attach files"
                      data-testid="composer-attach"
                      disabled={!!attachBlocked}
                      onClick={() => fileInput.current?.click()}
                      className={BAR_BTN}
                    >
                      <Paperclip className="size-4" />
                    </button>
                  </span>
                </Tooltip>
              )}
              {onLoop ? (
                <Tooltip content="Loop components" side="top">
                  <button
                    type="button"
                    aria-label="Loop components"
                    data-testid="composer-loop"
                    onClick={() => setLoop({ type: null })}
                    className={BAR_BTN}
                  >
                    <InfinityIcon className="size-4" strokeWidth={2.5} />
                  </button>
                </Tooltip>
              ) : null}
              {RECORD_TOOLS.filter((t) => t.kind === 'voice' && voiceNotes).map((t) => {
                const unavailable =
                  attachBlocked ?? (offline ? null : recordUnavailableReason(t.kind));
                return (
                  <Tooltip key={t.kind} content={unavailable ?? t.label} side="top">
                    <span>
                      <button
                        type="button"
                        aria-label={t.label}
                        disabled={!!unavailable}
                        onClick={() => setRecordKind(t.kind)}
                        className={BAR_BTN}
                      >
                        <t.icon className="size-4" />
                      </button>
                    </span>
                  </Tooltip>
                );
              })}
              <AddMenu
                items={[
                  ...RECORD_TOOLS.filter((t) => t.kind !== 'voice' && !noFiles).map((t) => ({
                    id: t.kind,
                    label: t.label,
                    icon: t.icon,
                    blocked: attachBlocked ?? (offline ? null : recordUnavailableReason(t.kind)),
                    run: () => setRecordKind(t.kind),
                  })),
                  ...(onCreatePoll
                    ? [
                        {
                          id: 'poll',
                          label: 'Poll',
                          icon: BarChart3,
                          blocked: offline ? 'Polls need a connection' : null,
                          run: onCreatePoll,
                        },
                      ]
                    : []),
                  ...(onGames
                    ? [
                        {
                          id: 'game',
                          label: 'Game',
                          icon: Gamepad2,
                          blocked: offline ? 'Games need a connection' : null,
                          run: onGames,
                          testId: 'games-button',
                        },
                      ]
                    : []),
                  ...(onGreeting
                    ? [
                        {
                          id: 'greeting',
                          label: 'Greeting card',
                          icon: Gift,
                          run: studioOn ? () => setStudio('cards') : onGreeting,
                        },
                      ]
                    : []),
                ]}
              />
              {temporaryEnabled && featureShown(features, 'messaging.disappearing') ? (
                <TemporaryPicker
                  value={temporary}
                  onChange={setTemporary}
                  disabled={offline ? 'Temporary messages need a connection' : null}
                />
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <span
                className={cn(
                  'hidden whitespace-nowrap text-meta 2xl:inline',
                  tooLong ? 'text-danger' : offline ? 'text-warning' : 'text-text-subtle',
                )}
              >
                {tooLong ? (
                  `${text.length}/${MAX_MESSAGE_LENGTH}`
                ) : uploading ? (
                  'Uploading…'
                ) : offline ? (
                  'Offline · sends on reconnect'
                ) : (
                  <>
                    {code ? (
                      <>
                        <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd>
                      </>
                    ) : (
                      <Kbd>Enter</Kbd>
                    )}{' '}
                    to send
                  </>
                )}
              </span>
              {onSchedule ? (
                // Nothing to schedule yet: on a phone the tools get that room.
                <div className={cn('relative', !trimmed && 'hidden sm:block')}>
                  <Tooltip
                    content={
                      offline
                        ? 'Scheduling needs a connection'
                        : drafts.length
                          ? 'Attachments can’t be scheduled yet'
                          : 'Schedule send'
                    }
                    side="top"
                  >
                    <span>
                      <button
                        type="button"
                        aria-label="Schedule send"
                        aria-expanded={scheduleOpen}
                        disabled={
                          offline || !trimmed || drafts.length > 0 || tooLong || !!temporary
                        }
                        onClick={() => setScheduleOpen((o) => !o)}
                        className="flex size-9 items-center justify-center rounded-md border border-border text-text-muted hover:bg-surface hover:text-text disabled:opacity-40 disabled:hover:bg-transparent"
                      >
                        <Clock className="size-4" />
                      </button>
                    </span>
                  </Tooltip>
                  {scheduleOpen ? (
                    <SchedulePopover
                      onPick={(d) => void schedule(d)}
                      onClose={() => setScheduleOpen(false)}
                    />
                  ) : null}
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => void submit()}
                disabled={!canSend}
                data-composer-send
                aria-label={offline ? 'Queue message' : 'Send message'}
                className="flex h-9 items-center gap-2 rounded-md bg-accent px-3.5 text-label text-accent-fg shadow-sm transition-[transform,opacity,background-color] duration-[var(--sc-duration-fast)] hover:-translate-y-px hover:bg-accent-hover disabled:translate-y-0 disabled:opacity-40"
              >
                {sendMark ?? <SendHorizontal className="size-4" />}
                <span className="hidden sm:inline">{offline ? 'Queue' : 'Send'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SchedulePopover({ onPick, onClose }: { onPick: (d: Date) => void; onClose: () => void }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [custom, setCustom] = React.useState('');
  const presets = React.useMemo(() => schedulePresets(), []);
  const fmt = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  React.useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  const customDate = custom ? new Date(custom) : null;
  const customOk = !!customDate && customDate.getTime() > Date.now() + 60_000;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Schedule send"
      className="absolute bottom-full right-0 z-30 mb-2 w-72 rounded-xl border border-border bg-surface p-2 shadow-xl"
    >
      <p className="px-2 pb-1.5 pt-1 text-meta font-medium uppercase tracking-wide text-text-subtle">
        Schedule send
      </p>
      {presets.map((p) => (
        <button
          key={p.label}
          type="button"
          onClick={() => onPick(p.at)}
          className="flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-label text-text hover:bg-surface-raised"
        >
          {p.label}
          <span className="text-meta text-text-subtle">{fmt.format(p.at)}</span>
        </button>
      ))}
      <form
        className="mt-1 flex items-end gap-2 border-t border-border px-2 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (customOk) onPick(customDate!);
        }}
      >
        <label className="flex-1 text-meta text-text-subtle">
          Custom time
          <input
            type="datetime-local"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            className="mt-1 h-9 w-full rounded-md border border-border bg-surface-sunken px-2 text-label text-text"
          />
        </label>
        <button
          type="submit"
          disabled={!customOk}
          className="h-9 rounded-md bg-accent px-3 text-label text-accent-fg disabled:opacity-40"
        >
          Set
        </button>
      </form>
    </div>
  );
}

type AddItem = {
  id: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Why it can't be used right now, or null/undefined when it can. */
  blocked?: string | null;
  run: () => void;
  testId?: string;
  /** Its keyboard shortcut, shown at the end of the row (docs/shortcuts.md). */
  shortcut?: ShortcutActionId;
};

/** The composer's "+" menu: one labelled list of everything you can add to a message. */
function AddMenu({ items }: { items: AddItem[] }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const list = [
          ...(ref.current?.querySelectorAll<HTMLButtonElement>(
            '[role="menuitem"]:not(:disabled)',
          ) ?? []),
        ];
        const i = list.indexOf(document.activeElement as HTMLButtonElement);
        list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
        e.preventDefault();
      }
    };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  if (!items.length) return null;
  return (
    <div ref={ref} className="relative">
      <Tooltip content="Add" side="top">
        <button
          type="button"
          aria-label="Add to message"
          aria-haspopup="menu"
          aria-expanded={open}
          data-testid="composer-add"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'flex size-8 items-center justify-center rounded-sm text-text-muted hover:bg-surface hover:text-text',
            open && 'bg-surface text-text',
          )}
        >
          <Plus className={cn('size-4 transition-transform', open && 'rotate-45')} />
        </button>
      </Tooltip>
      {open ? (
        <div
          role="menu"
          aria-label="Add to message"
          className="absolute bottom-full start-0 z-30 mb-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface p-1 shadow-xl"
        >
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitem"
              disabled={!!it.blocked}
              data-testid={it.testId}
              onClick={() => {
                setOpen(false);
                it.run();
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-start hover:bg-surface-raised focus-visible:bg-surface-raised focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                <it.icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label text-text">{it.label}</span>
                {it.blocked || it.hint ? (
                  <span className="block truncate text-meta text-text-subtle">
                    {it.blocked ?? it.hint}
                  </span>
                ) : null}
              </span>
              {it.shortcut && !it.blocked ? <ShortcutKeys id={it.shortcut} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A file that says it's a GIF (its content is checked before it can be sent as one). */
function isGifFile(f: File) {
  return f.type === 'image/gif' || /\.gif$/i.test(f.name);
}
