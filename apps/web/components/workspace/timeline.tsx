'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  Ban,
  Forward,
  Languages,
  MessagesSquare,
  PencilLine,
  Pin,
  RotateCcw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  useMessageTranslations,
  useSaveTranslationPrefs,
  useTranslationPrefs,
  useTranslationStatus,
  type TranslationView,
} from '@/lib/translation';
import {
  baseTag,
  translationLanguageName,
  translationSuggestion,
  translationTarget,
  type TranslationPrefs,
  messageLinks,
  forwardedOf,
  hasCodeBlock,
  gameOf,
  loopOf,
  businessMessageOf,
  greetingOf,
  avatarStickerOf,
  stickerOf,
  creativeOf,
  gifOf,
  temporaryOf,
  unreadDividerLabel,
  stripFormatting,
  type Conversation,
  type ForwardedSnapshot,
  type Receipt,
  asksForSecret,
  DEFAULT_CHAT_THEME,
} from '@sampledge/contracts';
import {
  displayStatus,
  overlayReactions,
  type LocalMessage,
  type PendingReaction,
} from '@sampledge/offline';
import {
  Avatar,
  AvatarStack,
  MessageStatusIcon,
  Skeleton,
  StateView,
  cn,
  PersonLink,
  LogoSpinner,
} from '@sampledge/ui';
import { SecretReminder } from '@/components/security/link-safety';
import { securityNoticeOf, showSecurityNotice } from '@/lib/security-gate';
import type { ThreadSummary } from '@/lib/threads';
import type { DirectoryEntry } from '@/lib/engine';
import { BusinessButtons } from './business-chat';
import { CHAT_GUTTER, avatarOf, formatDay, formatTime, nameOf, senderNameOf } from './helpers';
import { DisappearingNotice, ExpiresMark } from './message-lifecycle';
import { TemporaryBubble } from './temporary';
import { GroupNotice } from './groups/group-notice';
import { useProfileViewer } from '../profile/profile-viewer';
import { LinkPreviewCard } from './link-preview';
import { GreetingCardView } from './greetings';
import { AvatarStickerView, StickerView } from '../avatar/stickers';
import { CreativeView } from '../creative/creative-view';
import { GifMessageView } from './gif-message';
import { MessageAttachments } from './attachments';
import { ForwardedCard } from './forward';
import { useChatLook } from '@/lib/chat-theme';
import { useChatBackground } from '@/lib/chat-background';
import { ChatBackdrop } from './chat-background';
import {
  MessageActions,
  MessageText,
  ReactionChips,
  ReplyQuote,
  type ExtraActions,
} from './message-parts';
import { CallCard } from './calls';
import { MinutesCard } from './minutes';
import { MeetingCard } from './meetings';
import { CallRecordingCard } from './recordings';
import { PollCard } from './polls';
import { GameCard } from './games';
import { LoopCard } from '../loop/loop-card';
import { LoopPending } from '../loop/loop-pending';
import { ModuleActionCard, ModuleCard, WorkCard } from './work-cards';
import type { MeetingSystemMetadata } from '@sampledge/contracts';
import { useI18n, useT } from '@sampledge/i18n/react';
import { useMyBlockedIds } from '@/lib/my-safety';
import { WINDOW_EDGE_PX, hiddenCount, showOlder } from '@/lib/message-window';

const GROUP_WINDOW_MS = 5 * 60_000;

export function Timeline({
  messages,
  conversation,
  receipts,
  unread = null,
  me,
  directory,
  onRetry,
  onDiscard,
  onRewrite,
  pendingReactions = [],
  onReact,
  onReply,
  offline = false,
  onOpenMeeting,
  actions,
  replyCounts,
  allMessages,
  onOpenThread,
  threadRootId,
  highlightId,
  focusId = null,
  onLoadOlder,
  emptyState,
  canModerate = false,
  onCreateTask,
  onRequestApproval,
  onOpenForwarded,
}: {
  messages: LocalMessage[] | undefined;
  conversation: Conversation;
  receipts: Receipt[];
  /** The "N unread messages" line (docs/read-unread.md), above `beforeId`. */
  unread?: { beforeId: string; count: number } | null;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onRetry: (id: string) => void;
  onDiscard: (id: string) => void;
  /** Puts a message our rules stopped back in the composer. */
  onRewrite?: (m: LocalMessage) => void;
  pendingReactions?: PendingReaction[];
  onReact?: (m: LocalMessage, emoji: string, add: boolean) => void;
  onReply?: (m: LocalMessage) => void;
  offline?: boolean;
  onOpenMeeting?: (meta: MeetingSystemMetadata) => void;
  /** Pin, save and thread actions for a confirmed message. */
  actions?: (m: LocalMessage) => ExtraActions;
  /** Reply counts by message id; shows a "N replies" link that opens the thread. */
  replyCounts?: Map<string, ThreadSummary>;
  /** Every message of the chat, when `messages` leaves thread replies out (reply quotes). */
  allMessages?: LocalMessage[];
  onOpenThread?: (m: LocalMessage) => void;
  /** In a thread view: replies to the root don't repeat its quote. */
  threadRootId?: string;
  /** Briefly highlights a message (jump from pins or saved items). */
  highlightId?: string | null;
  /** A message about to be jumped to: brought onto the page even when it is far back. */
  focusId?: string | null;
  /** Fetches messages older than this device keeps; false when there are none. */
  onLoadOlder?: () => Promise<boolean>;
  emptyState?: React.ReactNode;
  /** Conversation owner/moderator or tenant admin: may close anyone's poll. */
  canModerate?: boolean;
  onCreateTask?: (m: LocalMessage) => void;
  onRequestApproval?: (m: LocalMessage) => void;
  /** Jump to the original of a forwarded message. */
  onOpenForwarded?: (s: ForwardedSnapshot) => void;
}) {
  const { previewProfile: openProfile } = useProfileViewer();
  const t = useT();
  const blocked = useMyBlockedIds();
  const [shown, setShown] = React.useState<ReadonlySet<string>>(new Set());
  // People a Loop component can assign or pick: everyone in this chat.
  const loopPeople = React.useMemo(
    () =>
      (conversation.memberIds ?? [me]).map((id) => ({
        userId: id,
        displayName: directory.get(id)?.displayName ?? 'Someone',
      })),
    [conversation.memberIds, directory, me],
  );
  const myLanguage = useI18n().language;
  const reduce = useReducedMotion();
  const look = useChatLook(conversation.conversationId, conversation.sharedTheme);
  const chatThemeId = look.choice;
  const chatStyle = look.css;
  const picture = useChatBackground(conversation);
  // The chat wallpaper is for a chat without a look of its own.
  const plain = !picture && !look.picture && chatThemeId === DEFAULT_CHAT_THEME;
  // Inline translation (docs/translation.md): a view for you only, the message never changes.
  const tPrefs = useTranslationPrefs();
  const tStatus = useTranslationStatus();
  const saveTPrefs = useSaveTranslationPrefs();
  const target = translationTarget(tPrefs, myLanguage);
  const tr = useMessageTranslations(target);
  const canTranslate = !!tStatus?.available;
  const autoTried = React.useRef(new Set<string>());
  // "Show translations automatically": translate others' messages in other languages as they appear.
  React.useEffect(() => {
    if (!canTranslate || tPrefs.show !== 'auto' || !messages) return;
    for (const m of messages.slice(-40)) {
      if (m.senderId === me || !m.messageId || m.deletedAt || temporaryOf(m) || !m.content.text)
        continue;
      const k = `${m.messageId}|${target}|${m.content.text.length}`;
      if (autoTried.current.has(k) || tr.views.has(m.messageId)) continue;
      if (!translationSuggestion(m.content.text, tPrefs, myLanguage)) continue;
      autoTried.current.add(k);
      void tr.translate(m.messageId, m.content.text);
    }
  }, [canTranslate, tPrefs, messages, me, target, myLanguage, tr]);
  const neverTranslate = (lang: string) => {
    const b = baseTag(lang);
    saveTPrefs({ ...tPrefs, never: [...new Set([...tPrefs.never, b])] });
    for (const [id, v] of tr.views)
      if (v.state === 'done' && v.result.sourceLanguage && baseTag(v.result.sourceLanguage) === b)
        tr.hide(id);
  };
  const scroller = React.useRef<HTMLDivElement>(null);
  const atBottom = React.useRef(true);
  const count = messages?.length ?? 0;

  // Long chats draw their newest messages first and older ones as you scroll up
  // (docs/messaging.md → Long chats). `pinned`: how many stay hidden once you scrolled away.
  const [pinned, setPinned] = React.useState<number | null>(null);
  const indexOf = (match: (m: LocalMessage) => boolean) => messages?.findIndex(match) ?? -1;
  const wanted = [
    unread ? indexOf((m) => m.clientMessageId === unread.beforeId) : -1,
    highlightId ? indexOf((m) => m.messageId === highlightId) : -1,
    focusId ? indexOf((m) => m.messageId === focusId) : -1,
  ];
  const hidden = hiddenCount(count, pinned, wanted);
  // A jump far back keeps those messages on the page after the highlight fades.
  const jumpedTo = Math.min(...wanted.slice(1).map((i) => (i < 0 ? Infinity : i)));
  React.useEffect(() => {
    if (jumpedTo !== Infinity) setPinned(hidden);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpedTo]);
  // Older messages appear above: keep what you were reading where it was.
  const keepPlace = React.useRef<{ height: number; top: number } | null>(null);
  const [fetching, setFetching] = React.useState(false);
  /** No older messages on the server, or it just failed: don't ask on every scroll. */
  const askAfter = React.useRef(0);
  const fetchOlder = async () => {
    if (!onLoadOlder || fetching || offline || Date.now() < askAfter.current) return;
    setFetching(true);
    try {
      askAfter.current = (await onLoadOlder()) ? 0 : Infinity;
    } catch {
      askAfter.current = Date.now() + 5000;
    } finally {
      setFetching(false);
    }
  };
  const loadOlder = () => {
    const el = scroller.current;
    if (!el || keepPlace.current) return;
    if (hidden === 0) return void fetchOlder();
    keepPlace.current = { height: el.scrollHeight, top: el.scrollTop };
    setPinned(showOlder(hidden));
  };
  React.useLayoutEffect(() => {
    const el = scroller.current;
    const was = keepPlace.current;
    keepPlace.current = null;
    if (el && was) el.scrollTop = was.top + (el.scrollHeight - was.height);
  }, [hidden]);
  // A fetched page lands above the first message: same rule. Measured before it is drawn.
  const firstId = messages?.[0]?.clientMessageId ?? null;
  const top = React.useRef<{ id: string | null; height: number; top: number } | null>(null);
  React.useLayoutEffect(() => {
    const el = scroller.current;
    const was = top.current;
    if (el && was && was.id && was.id !== firstId && !atBottom.current && hidden === 0)
      el.scrollTop = was.top + (el.scrollHeight - was.height);
    top.current = el ? { id: firstId, height: el.scrollHeight, top: el.scrollTop } : null;
  });
  // Only messages that arrive while the chat is open slide in, not the ones it opened with.
  const opened = React.useRef(false);
  React.useEffect(() => {
    if (count > 0) opened.current = true;
  }, [count]);

  const newest = messages?.[count - 1];
  const newestId = newest?.clientMessageId;
  // The message you just sent is always shown, even if you were reading further up.
  const newestMine = !!newest && newest.senderId === me && newest.status !== 'read';
  const lastSeen = React.useRef<string | undefined>(undefined);
  React.useLayoutEffect(() => {
    const el = scroller.current;
    const sent = newestMine && lastSeen.current !== undefined && lastSeen.current !== newestId;
    lastSeen.current = newestId;
    if (!el || !(atBottom.current || sent)) return;
    if (!atBottom.current) setPinned(null);
    atBottom.current = true;
    el.scrollTop = el.scrollHeight;
  }, [count, conversation.conversationId, newestId, newestMine]);

  // Scrolled up: a button back to the newest message, counting what arrived meanwhile.
  const [leftAt, setLeftAt] = React.useState<string | null>(null);
  const onScrolled = (el: HTMLElement) => {
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    const bottom = gap < 80;
    if (bottom !== atBottom.current) {
      atBottom.current = bottom;
      // Back at the newest messages: follow them again and drop the old ones off the page.
      setPinned(bottom ? null : hidden);
    }
    if (top.current) top.current.top = el.scrollTop;
    if (el.scrollTop < WINDOW_EDGE_PX) loadOlder();
    if (gap < 80) setLeftAt(null);
    else if (gap > 240) setLeftAt((v) => v ?? newestId ?? null);
  };
  const missed = React.useMemo(() => {
    if (!leftAt || !messages) return 0;
    const from = messages.findIndex((m) => m.clientMessageId === leftAt);
    return from < 0 ? 0 : messages.slice(from + 1).filter((m) => m.senderId !== me).length;
  }, [leftAt, messages, me]);

  // Opening a chat with unread messages starts at the "unread messages" line (once per chat).
  const jumped = React.useRef(false);
  const unreadId = unread?.beforeId ?? null;
  React.useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !unreadId || jumped.current) return;
    jumped.current = true;
    const line = el.querySelector<HTMLElement>('[data-unread-divider]');
    if (!line) return;
    const top = line.offsetTop - 24;
    if (top < el.scrollHeight - el.clientHeight) {
      el.scrollTop = top;
      atBottom.current = false;
    }
  }, [unreadId, count]);

  // A translation opening under the newest message keeps you at the bottom if you were there.
  React.useLayoutEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [tr.views]);

  React.useEffect(() => {
    if (!highlightId) return;
    const el = scroller.current?.querySelector<HTMLElement>(`[data-message-id="${highlightId}"]`);
    if (!el) return;
    atBottom.current = false;
    el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [highlightId, count, reduce]);

  if (messages === undefined) {
    return (
      <div className="flex-1 space-y-5 px-6 py-6">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className={cn('flex gap-3', i % 2 && 'flex-row-reverse')}>
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className={cn('h-14', i % 2 ? 'w-1/3' : 'w-1/2')} />
          </div>
        ))}
      </div>
    );
  }

  if (messages.length === 0) {
    if (emptyState) return <>{emptyState}</>;
    return (
      <div className="relative isolate flex flex-1 items-center justify-center">
        {plain ? <span aria-hidden className="sc-chat-paper -z-10" /> : null}
        <StateView
          state="empty"
          title="Say the first hello"
          description="Messages you send are saved on this device first, so they’re safe even if your connection drops."
        />
      </div>
    );
  }

  const byId = new Map(
    (allMessages ?? messages).filter((x) => x.messageId).map((x) => [x.messageId!, x]),
  );
  const pendingByMessage = new Map<string, PendingReaction[]>();
  for (const p of pendingReactions) {
    pendingByMessage.set(p.messageId, [...(pendingByMessage.get(p.messageId) ?? []), p]);
  }
  let lastDay = '';
  return (
    <div
      className="@container relative flex min-h-0 flex-1 flex-col"
      style={chatStyle}
      data-chat-theme={chatThemeId}
      data-chat-picture={picture || look.style.rich ? 'on' : undefined}
      data-chat-animated={look.style.animated}
    >
      {picture ? <ChatBackdrop url={picture.url} adjust={picture.adjust} /> : null}
      {plain ? <span aria-hidden className="sc-chat-paper" /> : null}
      <AnimatePresence>
        {leftAt ? (
          <motion.button
            key="latest"
            type="button"
            data-testid="jump-latest"
            aria-label={
              missed ? `${missed} new, go to the newest message` : 'Go to the newest message'
            }
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.9 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              const el = scroller.current;
              el?.scrollTo({ top: el.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
            }}
            className={cn(
              'absolute bottom-3 left-1/2 z-10 flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full border px-3 text-meta font-semibold shadow-lg',
              missed
                ? 'border-transparent bg-accent text-accent-fg'
                : 'border-border bg-surface-raised text-text-muted hover:text-text',
            )}
          >
            <ArrowDown className="size-4" aria-hidden />
            {missed ? `${missed} new` : null}
          </motion.button>
        ) : null}
      </AnimatePresence>
      <div
        ref={scroller}
        onScroll={(e) => onScrolled(e.currentTarget)}
        // A picture that finishes loading under the newest message grows the list: stay at the
        // bottom if you were there ("load" doesn't bubble, so listen on the way down).
        onLoadCapture={(e) => {
          const el = e.currentTarget;
          if (atBottom.current) el.scrollTop = el.scrollHeight;
        }}
        // Very wide screens and full screen: the conversation keeps a readable width, centred,
        // instead of pinning each side to an edge of the screen (CHAT_GUTTER, same as the box).
        className={cn('relative flex-1 overflow-y-auto overflow-x-hidden py-6', CHAT_GUTTER)}
        role="log"
        aria-live="polite"
        aria-label="Messages"
      >
        <>
          {fetching ? (
            <p
              className="flex items-center justify-center gap-2 pb-3 text-meta text-text-subtle"
              role="status"
            >
              <LogoSpinner className="size-3.5" /> Loading older messages
            </p>
          ) : null}
          {messages.slice(hidden).map((m, at) => {
            const i = at + hidden;
            const prev = messages[i - 1];
            const day = formatDay(m.createdAt);
            const showDay = day !== lastDay;
            lastDay = day;
            const own = m.senderId === me;
            const grouped =
              !showDay &&
              prev &&
              prev.messageType !== 'system' &&
              m.messageType !== 'system' &&
              prev.senderId === m.senderId &&
              Date.parse(m.createdAt) - Date.parse(prev.createdAt) < GROUP_WINDOW_MS;
            const status = own ? displayStatus(m, conversation, receipts) : null;
            const name = own ? 'You' : senderNameOf(m, directory);
            // Ticks show once under a run of your messages, and wherever the state changes.
            const next = messages[i + 1];
            const showStatus =
              own &&
              (!next ||
                next.senderId !== m.senderId ||
                next.messageType === 'system' ||
                Date.parse(next.createdAt) - Date.parse(m.createdAt) >= GROUP_WINDOW_MS ||
                m.status === 'failed' ||
                m.status === 'queued' ||
                !!m.metadata?.expiresAt ||
                displayStatus(next, conversation, receipts) !== status);
            // Loop components and polls keep one steady width; everything else hugs its content.
            const wide = !m.deletedAt && !gameOf(m) && (!!loopOf(m) || !!m.poll);
            return (
              <React.Fragment key={m.clientMessageId}>
                {showDay ? (
                  <div className="my-5 flex items-center gap-3" role="separator">
                    <span className="h-px flex-1 bg-border" />
                    <span className="rounded-full border border-border bg-surface px-3 py-0.5 text-meta text-text-subtle">
                      {day}
                    </span>
                    <span className="h-px flex-1 bg-border" />
                  </div>
                ) : null}
                {unread && unread.beforeId === m.clientMessageId ? (
                  <UnreadLine count={unread.count} reduce={!!reduce} />
                ) : null}
                {m.messageType !== 'system' &&
                blocked.has(m.senderId) &&
                conversation.kind !== 'dm' &&
                !shown.has(m.clientMessageId) ? (
                  // Someone you blocked, in a group you share: only when you ask for it.
                  <p
                    className="my-2 flex items-center gap-2 px-1 text-meta text-text-subtle"
                    data-testid="message-from-blocked"
                  >
                    <Ban className="size-3.5" aria-hidden />
                    {t('Message from someone you blocked')}
                    <button
                      type="button"
                      className="font-semibold text-accent hover:underline"
                      onClick={() => setShown((s) => new Set(s).add(m.clientMessageId))}
                    >
                      {t('Show')}
                    </button>
                  </p>
                ) : m.messageType === 'system' && m.metadata?.meeting && !m.deletedAt ? (
                  <MeetingCard
                    message={m}
                    me={me}
                    directory={directory}
                    onOpen={() => onOpenMeeting?.(m.metadata.meeting as MeetingSystemMetadata)}
                  />
                ) : m.messageType === 'system' && m.metadata?.recording && !m.deletedAt ? (
                  <CallRecordingCard message={m} me={me} directory={directory} />
                ) : m.messageType === 'system' && m.metadata?.module && !m.deletedAt ? (
                  <ModuleCard message={m} directory={directory} />
                ) : m.messageType === 'system' && m.metadata?.work && !m.deletedAt ? (
                  <WorkCard message={m} directory={directory} />
                ) : m.messageType === 'system' && m.metadata?.moduleAction && !m.deletedAt ? (
                  <ModuleActionCard message={m} directory={directory} />
                ) : m.messageType === 'system' && m.metadata?.minutes && !m.deletedAt ? (
                  <MinutesCard message={m} me={me} directory={directory} />
                ) : m.messageType === 'system' &&
                  (m.metadata?.disappearing || m.metadata?.sharedTheme) &&
                  !m.deletedAt ? (
                  <DisappearingNotice
                    message={m}
                    me={me}
                    directory={directory}
                    dm={conversation.kind === 'dm'}
                  />
                ) : m.messageType === 'system' && m.metadata?.group && !m.deletedAt ? (
                  <GroupNotice message={m} me={me} directory={directory} />
                ) : m.messageType === 'system' && m.metadata?.call && !m.deletedAt ? (
                  <CallCard message={m} me={me} directory={directory} offline={offline} />
                ) : (
                  <motion.div
                    initial={
                      reduce || !opened.current || i < messages.length - 3
                        ? false
                        : { opacity: 0, y: 8, scale: 0.98 }
                    }
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                    className={cn(
                      'group flex gap-2 rounded-lg transition-colors duration-700 @[34rem]:gap-3',
                      own && 'flex-row-reverse',
                      grouped ? 'mt-1' : 'mt-4',
                      highlightId && m.messageId === highlightId && 'bg-accent-soft/60',
                    )}
                    data-status={status ?? undefined}
                    data-message-id={m.messageId ?? undefined}
                  >
                    <div
                      className={cn(
                        'w-9 shrink-0',
                        // Narrow chats give your own messages the room (as on WhatsApp).
                        own && 'hidden @[34rem]:block',
                      )}
                    >
                      {!grouped ? (
                        <button
                          type="button"
                          className="rounded-full transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          onClick={() =>
                            m.senderId && !businessMessageOf(m) && openProfile(m.senderId)
                          }
                        >
                          <Avatar
                            name={own ? nameOf(me, directory) : name}
                            src={avatarOf(m.senderId, directory)}
                            size="sm"
                            userId={m.senderId}
                          />
                          <span className="sr-only">, open profile</span>
                        </button>
                      ) : null}
                    </div>
                    <div
                      className={cn(
                        'flex min-w-0 flex-col',
                        wide
                          ? 'w-full max-w-[min(720px,100%)] @[34rem]:max-w-[min(720px,86%)]'
                          : 'max-w-[min(640px,86%)] @[34rem]:max-w-[min(640px,78%)]',
                        own ? 'items-end' : 'items-start',
                      )}
                    >
                      {!grouped ? (
                        <div
                          className={cn(
                            'mb-1 flex max-w-full items-baseline gap-2 px-1',
                            own && 'flex-row-reverse',
                          )}
                        >
                          <button
                            type="button"
                            className="min-w-0 truncate text-label text-text hover:underline"
                            onClick={() =>
                              m.senderId && !businessMessageOf(m) && openProfile(m.senderId)
                            }
                          >
                            {name}
                            {m.senderId && directory.get(m.senderId)?.mood ? (
                              <span
                                className="ml-1"
                                title={directory.get(m.senderId)!.mood!.text ?? undefined}
                              >
                                {directory.get(m.senderId)!.mood!.emoji}
                              </span>
                            ) : null}
                          </button>
                          <span className="shrink-0 whitespace-nowrap text-meta text-text-subtle">
                            {formatTime(m.createdAt)}
                          </span>
                          {m.deletedAt || own ? null : (
                            <ExpiresMark expiresAt={m.metadata?.expiresAt} />
                          )}
                        </div>
                      ) : null}
                      {m.pinned && !m.deletedAt ? (
                        <span className="mb-1 flex items-center gap-1 px-1 text-meta text-accent">
                          <Pin className="size-3" aria-hidden />
                          Pinned by{' '}
                          {m.pinned.pinnedBy === me ? (
                            'you'
                          ) : (
                            <PersonLink
                              userId={m.pinned.pinnedBy}
                              name={nameOf(m.pinned.pinnedBy, directory)}
                            />
                          )}
                        </span>
                      ) : null}
                      {m.replyToMessageId && m.replyToMessageId !== threadRootId ? (
                        <ReplyQuote
                          parent={(() => {
                            const p = byId.get(m.replyToMessageId);
                            return p
                              ? {
                                  senderId: p.senderId,
                                  text: temporaryOf(p)
                                    ? 'Temporary message'
                                    : stripFormatting(p.content.text) ||
                                      (gifOf(p)
                                        ? `GIF${gifOf(p)!.title ? ` · ${gifOf(p)!.title}` : ''}`
                                        : p.attachments?.length
                                          ? `${p.attachments.length} attachment${p.attachments.length > 1 ? 's' : ''}`
                                          : ''),
                                  deleted: !!p.deletedAt,
                                }
                              : null;
                          })()}
                          directory={directory}
                          me={me}
                          own={own}
                        />
                      ) : null}
                      {/* Hover target for the action bar: just the bubble, not the row. */}
                      <div
                        className={cn('group/bubble relative max-w-full', wide && 'w-full')}
                        title={
                          grouped
                            ? `${formatDay(m.createdAt)}, ${formatTime(m.createdAt)}`
                            : undefined
                        }
                        data-testid="message-bubble"
                      >
                        {m.messageId && !m.deletedAt && onReact && onReply ? (
                          <MessageActions
                            own={own}
                            onReact={(e) => {
                              const mine = overlayReactions(
                                m.reactions ?? [],
                                pendingByMessage.get(m.messageId!) ?? [],
                                me,
                              ).find((r) => r.emoji === e)?.mine;
                              onReact(m, e, !mine);
                            }}
                            onReply={() => onReply(m)}
                            {...actions?.(m)}
                            onCreateTask={onCreateTask ? () => onCreateTask(m) : undefined}
                            onRequestApproval={
                              onRequestApproval ? () => onRequestApproval(m) : undefined
                            }
                            onTranslate={
                              canTranslate && m.content.text && !temporaryOf(m)
                                ? () => void tr.translate(m.messageId!, m.content.text)
                                : undefined
                            }
                          />
                        ) : null}
                        {temporaryOf(m) ? (
                          <div className={cn('flex', own ? 'justify-end' : 'justify-start')}>
                            <TemporaryBubble
                              message={m}
                              me={me}
                              own={own}
                              directory={directory}
                              offline={offline}
                            />
                          </div>
                        ) : gameOf(m) && !m.deletedAt && m.messageId ? (
                          <div className={cn('flex', own ? 'justify-end' : 'justify-start')}>
                            <GameCard
                              message={m}
                              game={gameOf(m)!}
                              me={me}
                              directory={directory}
                              offline={offline}
                            />
                          </div>
                        ) : loopOf(m) && !m.deletedAt ? (
                          <div className={cn('flex', own ? 'justify-end' : 'justify-start')}>
                            {m.messageId ? (
                              <LoopCard
                                message={m}
                                view={loopOf(m)!}
                                me={me}
                                directory={directory}
                                people={loopPeople}
                                offline={offline}
                              />
                            ) : (
                              <LoopPending view={loopOf(m)!} failed={m.status === 'failed'} />
                            )}
                          </div>
                        ) : m.poll && !m.deletedAt && m.messageId ? (
                          <PollCard
                            message={m}
                            poll={m.poll}
                            me={me}
                            directory={directory}
                            own={own}
                            offline={offline}
                            canModerate={canModerate}
                          />
                        ) : stickerOf(m) && !m.deletedAt ? (
                          <div className={cn('flex flex-col', own ? 'items-end' : 'items-start')}>
                            <StickerView
                              sticker={stickerOf(m)!}
                              pending={m.status === 'queued' || m.status === 'sending'}
                              className={cn(
                                m.status === 'failed' && 'rounded-lg ring-2 ring-danger',
                              )}
                            />
                          </div>
                        ) : creativeOf(m) && !m.deletedAt ? (
                          <CreativeView
                            creative={creativeOf(m)!}
                            text={m.content.text}
                            own={own}
                            pending={m.status === 'queued' || m.status === 'sending'}
                            className={cn(m.status === 'failed' && 'rounded-lg ring-2 ring-danger')}
                          />
                        ) : gifOf(m) && !m.deletedAt ? (
                          <div
                            className={cn(
                              'flex max-w-full flex-col gap-1',
                              own ? 'items-end' : 'items-start',
                            )}
                          >
                            {forwardedOf(m) ? (
                              <span className="flex items-center gap-1 px-1 text-meta italic text-text-subtle">
                                <Forward className="size-3" aria-hidden /> Forwarded
                              </span>
                            ) : null}
                            <GifMessageView
                              gif={gifOf(m)!}
                              attachments={m.attachments ?? []}
                              own={own}
                              pending={m.status === 'queued' || m.status === 'sending'}
                              failed={m.status === 'failed'}
                              messageId={
                                m.status === 'queued' ||
                                m.status === 'sending' ||
                                m.status === 'failed'
                                  ? null
                                  : m.messageId
                              }
                            />
                            {m.content.text ? (
                              <div
                                className={cn(
                                  'max-w-full whitespace-pre-wrap break-words rounded-xl px-3 py-1.5 text-message shadow-sm [overflow-wrap:anywhere]',
                                  own
                                    ? 'sc-bubble sc-bubble-own bg-bubble-own text-bubble-own-fg'
                                    : 'sc-bubble sc-bubble-other border border-border bg-bubble-other text-bubble-other-fg',
                                )}
                              >
                                <MessageText
                                  text={m.content.text}
                                  mentions={m.content.mentions}
                                  directory={directory}
                                  me={me}
                                  own={own}
                                />
                                {m.editedAt ? (
                                  <EditedMark onHistory={actions?.(m).onHistory} />
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        ) : avatarStickerOf(m) && !m.deletedAt ? (
                          <div className={cn('flex flex-col', own ? 'items-end' : 'items-start')}>
                            <AvatarStickerView
                              sticker={avatarStickerOf(m)!}
                              pending={m.status === 'queued' || m.status === 'sending'}
                              className={cn(
                                m.status === 'failed' && 'rounded-lg ring-2 ring-danger',
                              )}
                            />
                          </div>
                        ) : greetingOf(m) && !m.deletedAt ? (
                          <div className={cn('flex flex-col', own ? 'items-end' : 'items-start')}>
                            <GreetingCardView
                              card={greetingOf(m)!}
                              text={m.content.text}
                              from={own ? nameOf(me, directory) : name}
                              pending={m.status === 'queued' || m.status === 'sending'}
                              className={cn(m.status === 'failed' && 'ring-2 ring-danger')}
                            />
                            {m.editedAt || (m as { pendingChange?: boolean }).pendingChange ? (
                              <span className="mt-1 text-meta text-text-subtle">
                                {m.editedAt ? (
                                  <EditedMark onHistory={actions?.(m).onHistory} />
                                ) : null}
                                {(m as { pendingChange?: boolean }).pendingChange
                                  ? ' · not synced yet'
                                  : ''}
                              </span>
                            ) : null}
                          </div>
                        ) : m.deletedAt || m.content.text ? (
                          <div
                            className={cn(
                              // Long words and links wrap instead of widening the chat.
                              'max-w-full whitespace-pre-wrap break-words rounded-xl px-3.5 py-2.5 text-message shadow-sm [overflow-wrap:anywhere]',
                              // A snippet gets the bubble's full width (it scrolls inside).
                              // Anything else hugs its words, also above a wider picture or file.
                              !m.deletedAt && hasCodeBlock(m.content.text)
                                ? 'w-full'
                                : cn('w-fit', own && 'ml-auto'),
                              own
                                ? 'sc-bubble sc-bubble-own rounded-tr-sm bg-bubble-own text-bubble-own-fg'
                                : 'sc-bubble sc-bubble-other rounded-tl-sm border border-border bg-bubble-other text-bubble-other-fg',
                              grouped && (own ? 'rounded-tr-xl' : 'rounded-tl-xl'),
                              m.deletedAt && 'italic opacity-60',
                              (m.status === 'queued' || m.status === 'sending') && 'opacity-80',
                              m.status === 'failed' && 'ring-1 ring-danger',
                              // A translation in the bubble gets a soft accent edge (the line
                              // under it says so); the original never changes.
                              shownText(m, tr.views.get(m.messageId ?? '')) !== m.content.text &&
                                'ring-1 ring-accent/35 transition-shadow',
                            )}
                            lang={
                              shownText(m, tr.views.get(m.messageId ?? '')) !== m.content.text
                                ? target
                                : undefined
                            }
                            data-translated={
                              shownText(m, tr.views.get(m.messageId ?? '')) !== m.content.text ||
                              undefined
                            }
                          >
                            {m.deletedAt ? (
                              <span
                                className="inline-flex items-center gap-1.5"
                                data-testid="message-deleted"
                              >
                                <Ban className="size-3.5 shrink-0" aria-hidden />
                                {own ? 'You deleted this message' : 'This message was deleted'}
                              </span>
                            ) : (
                              <>
                                {businessMessageOf(m)?.title ? (
                                  <strong className="mb-1 block">
                                    {businessMessageOf(m)!.title}
                                  </strong>
                                ) : null}
                                <MessageText
                                  text={shownText(m, tr.views.get(m.messageId ?? ''))}
                                  mentions={m.content.mentions}
                                  directory={directory}
                                  me={me}
                                  own={own}
                                />
                              </>
                            )}
                            {!own && !m.deletedAt && asksForSecret(m.content.text) ? (
                              <SecretReminder />
                            ) : null}
                            {m.editedAt && !m.deletedAt ? (
                              <EditedMark onHistory={actions?.(m).onHistory} />
                            ) : null}
                            {(m as { pendingChange?: boolean }).pendingChange ? (
                              <span className="ml-1.5 text-meta opacity-70">· not synced yet</span>
                            ) : null}
                          </div>
                        ) : null}
                        {!m.deletedAt ? <BusinessButtons message={m} /> : null}
                        {!m.deletedAt && forwardedOf(m) && !gifOf(m) ? (
                          <div
                            className={cn(
                              'max-w-full',
                              m.content.text && 'mt-1',
                              (m.status === 'queued' || m.status === 'sending') && 'opacity-80',
                            )}
                          >
                            <ForwardedCard
                              snapshot={forwardedOf(m)!}
                              directory={directory}
                              me={me}
                              own={own}
                              onOpen={
                                onOpenForwarded ? () => onOpenForwarded(forwardedOf(m)!) : undefined
                              }
                            />
                          </div>
                        ) : null}
                        {!m.deletedAt && m.messageId && messageLinks(m.content.text)[0] ? (
                          <LinkPreviewCard url={messageLinks(m.content.text)[0]!} own={own} />
                        ) : null}
                        {!m.deletedAt && m.messageId && m.content.text && !temporaryOf(m) ? (
                          <TranslationBar
                            text={m.content.text}
                            own={own}
                            view={currentView(m, tr.views.get(m.messageId))}
                            prefs={tPrefs}
                            appLanguage={myLanguage}
                            target={target}
                            canTranslate={canTranslate}
                            onTranslate={() => void tr.translate(m.messageId!, m.content.text)}
                            onToggle={() => tr.toggleOriginal(m.messageId!)}
                            onHide={() => tr.hide(m.messageId!)}
                            onNever={neverTranslate}
                          />
                        ) : null}
                        {!m.deletedAt && m.attachments?.length && !gifOf(m) ? (
                          <div
                            className={cn(
                              (m.status === 'queued' || m.status === 'sending') && 'opacity-80',
                            )}
                          >
                            <MessageAttachments attachments={m.attachments} own={own} />
                          </div>
                        ) : null}
                      </div>
                      {m.messageId && !m.deletedAt ? (
                        <ReactionChips
                          reactions={overlayReactions(
                            m.reactions ?? [],
                            pendingByMessage.get(m.messageId) ?? [],
                            me,
                          )}
                          directory={directory}
                          me={me}
                          own={own}
                          messageId={m.messageId}
                          onToggle={(e, add) => onReact?.(m, e, add)}
                        />
                      ) : null}
                      {showStatus ? (
                        <div className="mt-0.5 flex min-h-4 max-w-full flex-wrap items-center justify-end gap-1.5 px-1 text-meta text-text-subtle">
                          {grouped ? (
                            <span className="opacity-0 transition-opacity group-hover:opacity-100">
                              {formatTime(m.createdAt)}
                            </span>
                          ) : null}
                          {m.deletedAt ? null : <ExpiresMark expiresAt={m.metadata?.expiresAt} />}
                          <MessageStatusIcon status={status!} />
                          {m.status === 'queued' ? (
                            <span className="text-warning">Queued</span>
                          ) : null}
                          {m.status === 'failed' &&
                          (m.error?.code === 'CONTENT_BLOCKED' ||
                            m.error?.code === 'SECURITY_BLOCKED') ? (
                            // Platform safety (docs/safety.md): retrying the same words won't help.
                            <span
                              className="flex items-center gap-2 text-danger"
                              data-testid="message-blocked"
                            >
                              <ShieldAlert className="size-3.5 shrink-0" aria-hidden />
                              {m.error.message}
                              {onRewrite && m.content.text && !m.attachments?.length ? (
                                <button
                                  onClick={() => onRewrite(m)}
                                  className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-sm px-1 font-semibold hover:bg-danger/10"
                                >
                                  <PencilLine className="size-3" /> {t('Edit message')}
                                </button>
                              ) : null}
                              {securityNoticeOf(m.error.details) ? (
                                <button
                                  onClick={() =>
                                    showSecurityNotice(securityNoticeOf(m.error!.details)!)
                                  }
                                  className="rounded-sm px-1 font-semibold hover:bg-danger/10"
                                >
                                  Details
                                </button>
                              ) : null}
                              <button
                                onClick={() => onDiscard(m.clientMessageId)}
                                className="inline-flex items-center gap-1 rounded-sm px-1 font-semibold hover:bg-danger/10"
                              >
                                <Trash2 className="size-3" /> Remove
                              </button>
                            </span>
                          ) : m.status === 'failed' ? (
                            <span className="flex items-center gap-2 text-danger">
                              {m.error?.message ?? 'Not sent'}
                              <button
                                onClick={() => onRetry(m.clientMessageId)}
                                className="inline-flex items-center gap-1 rounded-sm px-1 font-semibold hover:bg-danger/10"
                              >
                                <RotateCcw className="size-3" /> Retry
                              </button>
                              <button
                                onClick={() => onDiscard(m.clientMessageId)}
                                className="inline-flex items-center gap-1 rounded-sm px-1 hover:bg-danger/10"
                                aria-label="Discard message"
                              >
                                <Trash2 className="size-3" />
                              </button>
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                      {m.messageId && replyCounts?.get(m.messageId) && onOpenThread
                        ? (() => {
                            const t = replyCounts.get(m.messageId)!;
                            return (
                              <button
                                onClick={() => onOpenThread(m)}
                                data-testid="thread-summary"
                                className="mt-1 inline-flex items-center gap-2 rounded-md px-1.5 py-0.5 text-meta hover:bg-surface-raised"
                              >
                                <AvatarStack
                                  size="xs"
                                  ringClassName="ring-bg"
                                  people={t.people.map((id) => ({
                                    id,
                                    name: nameOf(id, directory),
                                    src: avatarOf(id, directory),
                                  }))}
                                />
                                <span className="inline-flex items-center gap-1 font-medium text-accent">
                                  <MessagesSquare className="size-3.5" aria-hidden />
                                  {t.count} {t.count === 1 ? 'reply' : 'replies'}
                                </span>
                                <span className="text-text-subtle">
                                  Last reply{' '}
                                  {formatDay(t.lastAt) === formatDay(m.createdAt)
                                    ? ''
                                    : `${formatDay(t.lastAt)} `}
                                  {formatTime(t.lastAt)}
                                </span>
                              </button>
                            );
                          })()
                        : null}
                    </div>
                  </motion.div>
                )}
              </React.Fragment>
            );
          })}
        </>
      </div>
    </div>
  );
}

type View = TranslationView & { text: string };

/** The view for a message, unless its text changed since (an edit): then it's stale. */
function currentView(m: LocalMessage, v: View | undefined): View | undefined {
  return v && v.text === m.content.text ? v : undefined;
}

/** The text in the bubble: the translation while it is showing, else the original. */
function shownText(m: LocalMessage, v: View | undefined): string {
  const cur = currentView(m, v);
  return cur?.state === 'done' && cur.showing === 'translation' && cur.result.text
    ? cur.result.text
    : m.content.text;
}

const LINK =
  'rounded-sm font-medium text-accent underline-offset-2 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40';

/**
 * Teams-style line under a message (docs/translation.md):
 *   Hindi · Translate · Never translate Hindi          (suggestion)
 *   Translating…                                       (working)
 *   Translated from Hindi · Show original · Hide translation
 *   Couldn't translate… · Retry · Dismiss              (the original is untouched)
 */
function TranslationBar({
  text,
  own,
  view,
  prefs,
  appLanguage,
  target,
  canTranslate,
  onTranslate,
  onToggle,
  onHide,
  onNever,
}: {
  text: string;
  own: boolean;
  view: View | undefined;
  prefs: TranslationPrefs;
  appLanguage: string;
  target: string;
  canTranslate: boolean;
  onTranslate: () => void;
  onToggle: () => void;
  onHide: () => void;
  onNever: (lang: string) => void;
}) {
  const suggested = React.useMemo(
    () => (own ? null : translationSuggestion(text, prefs, appLanguage)),
    [own, text, prefs, appLanguage],
  );
  if (!view && (!suggested || !canTranslate)) return null;
  const sep = <span aria-hidden>·</span>;
  return (
    <motion.div
      initial={{ opacity: 0, y: -3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      data-testid="translation-bar"
      data-state={view?.state ?? 'suggest'}
      data-language={suggested ?? undefined}
      aria-live="polite"
      className={cn(
        'mt-0.5 flex max-w-full items-start gap-1.5 px-1 text-meta text-text-subtle',
        own && 'justify-end',
      )}
    >
      <Languages className="mt-[3px] size-3 shrink-0" aria-hidden />
      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {!view ? (
          <>
            <span>{translationLanguageName(suggested)}</span>
            {sep}
            <button type="button" onClick={onTranslate} className={LINK}>
              Translate
            </button>
            {sep}
            <button
              type="button"
              onClick={() => onNever(suggested!)}
              className={cn(LINK, 'font-normal text-text-subtle hover:text-text')}
            >
              Never translate {translationLanguageName(suggested)}
            </button>
          </>
        ) : view.state === 'loading' ? (
          <span className="inline-flex items-center gap-1.5" data-testid="translation-loading">
            <LogoSpinner className="size-2.5" />
            Translating…
          </span>
        ) : view.state === 'error' ? (
          <>
            <span className="text-danger" data-testid="translation-error">
              {view.message}
            </span>
            {sep}
            <button type="button" onClick={onTranslate} className={LINK}>
              Retry
            </button>
            {sep}
            <button
              type="button"
              onClick={onHide}
              className={cn(LINK, 'font-normal text-text-subtle')}
            >
              Dismiss
            </button>
          </>
        ) : view.result.text === null ? (
          <>
            <span>Already in {translationLanguageName(target)}</span>
            {sep}
            <button type="button" onClick={onHide} className={LINK}>
              OK
            </button>
          </>
        ) : (
          <>
            <span data-testid="translation-label">
              {view.showing === 'translation' ? 'Translated' : 'Original'}
              {view.result.sourceLanguages.length
                ? ` from ${view.result.sourceLanguages.map((l) => translationLanguageName(l)).join(' + ')}`
                : ''}
            </span>
            {sep}
            <button
              type="button"
              onClick={onToggle}
              className={LINK}
              data-testid="translation-toggle"
            >
              {view.showing === 'translation' ? 'Show original' : 'Show translation'}
            </button>
            {sep}
            <button
              type="button"
              onClick={onHide}
              className={cn(LINK, 'font-normal text-text-subtle hover:text-text')}
            >
              Hide translation
            </button>
          </>
        )}
      </span>
    </motion.div>
  );
}

/** "Edited" on a changed message; a button that opens its earlier versions when allowed. */
function EditedMark({ onHistory }: { onHistory?: () => void }) {
  const look = 'ml-1.5 inline-flex items-center gap-0.5 align-baseline text-meta opacity-75';
  const body = (
    <>
      <PencilLine className="size-3" aria-hidden />
      Edited
    </>
  );
  if (!onHistory)
    return (
      <span className={look} data-testid="edited-mark">
        {body}
      </span>
    );
  return (
    <button
      type="button"
      onClick={onHistory}
      title="See earlier versions"
      data-testid="edited-mark"
      className={cn(look, 'underline decoration-dotted underline-offset-2 hover:opacity-100')}
    >
      {body}
    </button>
  );
}

function UnreadLine({ count, reduce }: { count: number; reduce: boolean }) {
  return (
    <motion.div
      data-unread-divider=""
      data-testid="unread-divider"
      role="separator"
      aria-label={unreadDividerLabel(count)}
      initial={reduce ? false : { opacity: 0, scaleX: 0.9 }}
      animate={{ opacity: 1, scaleX: 1 }}
      transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
      className="my-4 flex items-center gap-3"
    >
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-accent/70" />
      <span className="flex items-center gap-1.5 rounded-full bg-accent px-3 py-0.5 text-meta font-semibold text-accent-fg shadow-sm">
        <span aria-hidden className="size-1.5 rounded-full bg-accent-fg/90" />
        {unreadDividerLabel(count)}
      </span>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-accent/70" />
    </motion.div>
  );
}
