import { Ionicons } from '@expo/vector-icons';
import {
  featureUsable,
  messageReadAction,
  personalReadCursor,
  unreadDivider,
  unreadDividerLabel,
  unreadFromAfterRead,
  type TypingActivity,
  reportableOf,
} from '@sampledge/contracts';
import { useMyEntitlements } from '../../components/PlanBits';
import { HeaderAvatar, useProfilePreview } from '../../components/ProfilePreviewSheet';
import {
  TYPING_TTL_MS,
  baseTag,
  inMainChat,
  threadReplies,
  threadReplyOf,
  threadSummaries,
  translationSuggestion,
  translationTarget,
  uuidv7,
} from '@sampledge/contracts';
import { router, Stack, useIsFocused, useLocalSearchParams } from 'expo-router';
import { canForwardMessage } from '../../lib/forward';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useI18n } from '@sampledge/i18n/react';
import {
  Alert,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  View,
  useWindowDimensions,
} from 'react-native';
import { Composer, type ComposerMode } from '../../components/Composer';
import { TypingBubble, TypingLine } from '../../components/TypingBubble';
import { MaintenanceStrip } from '../../components/SystemNotices';
import { ConnectivityBanner } from '../../components/Connectivity';
import { ChatModeToggle } from '../../components/ChatModeToggle';
import { ScheduleSheet } from '../../components/ScheduleSheet';
import { formatRemindAt, useReminders } from '../../state/useChatSpaces';
import { reminderPresets } from '@sampledge/contracts';
import { NOTIFY_ICON, NotifyLevelSheet } from '../../components/NotifyLevelSheet';
import { netErrorText } from '../../components/NetworkBits';
import { BusinessChatBar } from '../../components/BusinessChat';
import { AccountStatusBar } from '../../components/safety/AccountStatus';
import { useAccountStatus } from '../../lib/accountStatus';
import { useMyBlockedIds, useMySafetyActions } from '../../lib/mySafety';
import { MessageActions, type MessageAction } from '../../components/MessageActions';
import { MessageBubble, type ReplyPreview } from '../../components/MessageBubble';
import { pollIsClosed } from '../../lib/polls';
import { GroupIconView } from '../../components/GroupIcon';
import { Screen } from '../../components/Screen';
import { StatusLine } from '../../components/StatusLine';
import { Text } from '../../components/Text';
import type { LocalConversation, LocalMessage } from '../../db/store';
import type { MentionCandidate } from '../../lib/mentions';
import { CallBanner } from '../../calls/CallBanner';
import { ChatBackdrop, ChatThemeScope } from '../../components/ChatBackdrop';
import { EmptyState } from '../../ui/EmptyState';
import { useChatTheme } from '../../state/useChatTheme';
import { useMessageEditing } from '../../state/useMessageEditing';
import {
  editBlockedReason,
  notificationLink,
  stripFormatting,
  temporaryOf,
} from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { Share } from 'react-native';
import { useInNetwork } from '../../state/useNetwork';
import { useChatImageSlot } from '../../lib/chatImageStore';
import { pickChatImage } from '../../lib/chatImage';
import { useSharedChatImage } from '../../lib/sharedChatImage';
import { customImagesAllowed, isSharedChatThemeChoice } from '@sampledge/contracts';
import { Button } from '../../components/Button';
import { useT } from '@sampledge/i18n/react';
import type { ChatSide } from '@sampledge/contracts';
import { SideBackdrop } from '../../components/ChatDock';
import { HiddenInBurst } from '../../components/SideBurst';
import { shortSideName, sideColors, sideName, sideTabs } from '../../lib/appChats';
import { usePartnerApps } from '../../state/usePartnerApps';
import { useOtherAccount } from '../../state/useOtherAccount';
import { canPostIn, isUnjoinedChannel } from '../../lib/access';
import { formatSendAt } from '../../lib/schedule';
import { useMessageTranslations, useTranslationPrefs } from '../../state/useTranslation';
import { guestSenderLabel } from '../../lib/guests';
import { useApp, useWorkspace } from '../../state/AppProvider';
import {
  ChatSearchBar,
  DisappearingChip,
  DisappearingSheet,
  OptionSheet,
  UndoBar,
  type UndoToast,
} from '../../components/MessageLifecycle';
import { deleteForEveryoneBlockedReason, disappearingLabel } from '@sampledge/contracts';
import {
  conversationTitle,
  knownConversation,
  useCalls,
  useMessages,
  usePeople,
  usePinned,
  useScheduled,
  useTenantRole,
  useProfile,
  useSavedIds,
} from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { useCallChoices } from '../../lib/features';

/** Moving to another side of the chat (docs/app-chats.md) stays on this screen with a fresh chat in it. */
export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Conversation key={id} />;
}

function Conversation() {
  const { id, focus } = useLocalSearchParams<{ id: string; focus?: string }>();
  const { theme } = useTheme();
  const editRules = useMessageEditing();
  const deviceChatImage = useChatImageSlot(id);
  const deviceAllImage = useChatImageSlot(null);
  const { store, engine, selfId } = useWorkspace();
  const [conv, setConv] = useState<LocalConversation | undefined>(() =>
    knownConversation(store, id),
  );
  const chat = useChatTheme(id, conv?.sharedTheme);
  // Which app this chat is in: its colours, unless you picked a theme for this one chat (docs/app-chats.md).
  const { space: appSpace, sessions: appSessions } = useApp();
  const { other: otherAccount, colleagues } = useOtherAccount(appSessions, appSpace);
  usePartnerApps();
  const side = useMemo<ChatSide | null>(() => {
    if (conv?.kind !== 'dm') return null;
    if (appSpace === 'work')
      return conv.group?.app ?? (conv.group?.sharedApps?.length ? 'sc' : null);
    const peerId = colleagues.get(conv.memberIds.find((m) => m !== selfId) ?? '');
    const tabs =
      peerId && otherAccount?.space === 'work'
        ? sideTabs(
            otherAccount.conversations.map((v) => ({
              ...v,
              lastMessageAt: v.lastMessageAt ?? null,
              unread: 0,
            })),
            peerId,
          )
        : [];
    return tabs.length ? 'social' : null;
  }, [conv, appSpace, colleagues, otherAccount, selfId]);
  const sideBubble =
    side && !chat.state?.perChat?.[id] && !isSharedChatThemeChoice(chat.look?.id)
      ? sideColors(side)[0]
      : null;
  const signedUrl = useCallback((a: string) => engine.attachmentUrl(a), [engine]);
  // The chat's shared picture (everyone in it sees it) wins over pictures kept on this phone.
  const sharedImage = useSharedChatImage(conv, signedUrl);
  // The organization can turn own pictures off; they stay saved but aren't shown.
  // Your own theme for this chat wins (personal), then the shared picture, then a picture kept
  // on this phone for this chat, then your synced all-chats theme, then an older phone picture.
  // A theme someone shared with this chat counts like your own here: its look is what shows.
  const ownForChat =
    (!!chat.state?.perChat?.[id] && chat.look?.id === chat.state.perChat[id]) ||
    isSharedChatThemeChoice(chat.look?.id);
  const storedImage =
    deviceChatImage ?? (chat.state?.themeId ? null : pickChatImage(deviceAllImage, null));
  const chatImage =
    ownForChat || (chat.state && !customImagesAllowed(chat.state.policy))
      ? null
      : (sharedImage ?? storedImage);
  const nameOf = usePeople();
  const { preview } = useProfilePreview();
  const { messages } = useMessages(id);
  const [typers, setTypers] = useState<
    Record<string, { until: number; activity?: TypingActivity }>
  >({});
  const firstRender = useRef(true);
  const list = useRef<FlatList<LocalMessage>>(null);
  const [sheetFor, setSheetFor] = useState<LocalMessage | null>(null);
  const [remindFor, setRemindFor] = useState<LocalMessage | null>(null);
  const reminders = useReminders();
  const [mode, setMode] = useState<ComposerMode>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // A short confirmation (Copied…) that clears itself.
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2000);
    return () => clearTimeout(t);
  }, [notice]);
  const pins = usePinned(id);
  const savedIds = useSavedIds();
  const tenantRole = useTenantRole();
  const scheduled = useScheduled(id).items?.filter(
    (m) => m.status === 'scheduled' || m.status === 'failed',
  );
  const [notifyOpen, setNotifyOpen] = useState(false);
  // Delete for me / for everyone, Undo, chat menu, disappearing timer, search (docs/messaging.md).
  const [deleteFor, setDeleteFor] = useState<LocalMessage | null>(null);
  const [undo, setUndo] = useState<UndoToast | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const calls = useCalls();
  const { engineState, session } = useApp();
  const inNetwork = useInNetwork();
  const online =
    engineState?.connectivity === 'online' || engineState?.connectivity === 'connecting';
  const callsOn = !!calls.config?.enabled;
  const liveCall = calls.live[id] ?? null;
  const startCall = async (media: 'audio' | 'video') => {
    const cur = await engine.calls.start(id, media);
    if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
  };
  const joinCall = async (media: 'audio' | 'video') => {
    if (!liveCall) return;
    const cur = await engine.calls.join(liveCall.callId, media);
    if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
  };
  const atBottom = useRef(true);
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const join = async () => {
    setJoinBusy(true);
    setJoinError(null);
    try {
      await engine.joinChannel(id);
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : String(e));
    } finally {
      setJoinBusy(false);
    }
  };
  const openInfo = () => router.push({ pathname: '/conversation-info/[id]', params: { id } });

  useEffect(() => {
    const load = () => void store.getConversation(id).then(setConv);
    load();
    return store.events.on('conversations', load);
  }, [store, id]);

  // Opening a chat you marked unread clears the mark (once per visit, so marking it while
  // here keeps it).
  const unmarkedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!conv || unmarkedRef.current === id) return;
    unmarkedRef.current = id;
    if (conv.myView?.myMarkedUnreadAt || conv.myView?.myUnreadFrom)
      void engine.setChatView(id, { markedUnread: false });
  }, [conv, id, engine]);

  // The "N unread messages" line (docs/read-unread.md): where your unread part started, taken
  // once when the chat opens (before reading moves your receipt on). "Mark as unread" on a
  // message moves it there.
  const unreadLike = useMemo(
    () =>
      messages.map((m) => ({
        clientMessageId: m.clientId,
        senderId: m.senderId,
        serverSequence: m.serverSeq,
        deletedAt: m.deletedAt,
      })),
    [messages],
  );
  const [lineCursor, setLineCursor] = useState<number | null>(null);
  const lineTaken = useRef<string | null>(null);
  if (conv && conv.conversationId === id && lineTaken.current !== id) {
    lineTaken.current = id;
    setLineCursor(personalReadCursor(conv.myReadUpTo ?? 0, conv.myView?.myUnreadFrom));
  }
  const unreadLine = useMemo(
    () => (lineCursor == null ? null : unreadDivider(unreadLike, selfId, lineCursor)),
    [unreadLike, selfId, lineCursor],
  );
  const readActionOf = (
    m: {
      serverSeq: number | null;
      senderId: string;
      clientId: string;
      deletedAt?: string | null;
      messageType?: string;
      messageId?: string | null;
    } | null,
  ) =>
    !m || !conv || !m.messageId
      ? null
      : messageReadAction(
          {
            clientMessageId: m.clientId,
            senderId: m.senderId,
            serverSequence: m.serverSeq,
            deletedAt: m.deletedAt,
            messageType: m.messageType,
          },
          selfId,
          personalReadCursor(conv.myReadUpTo ?? 0, conv.myView?.myUnreadFrom),
        );

  // Mark as read up to the newest server message while the screen is showing (not while it
  // sits under another screen, such as a call with its chat opened on top).
  const focused = useIsFocused();
  const newestSeq = useMemo(
    () => messages.reduce((n, m) => Math.max(n, m.serverSeq ?? 0), 0),
    [messages],
  );
  useEffect(() => {
    if (focused && newestSeq > 0) void engine.markRead(id, newestSeq);
  }, [engine, id, newestSeq, focused]);

  // Opening a conversation clears its mentions and replies, here and on your other devices.
  useEffect(() => {
    if (!focused) return;
    const clear = () => void engine.markNotificationsRead({ conversationId: id });
    clear();
    return store.events.on('notifications', clear);
  }, [engine, store, id, focused]);

  useEffect(
    () =>
      engine.onTyping((e) => {
        if (e.conversationId !== id || e.userId === selfId) return;
        setTypers((t) => {
          const next = { ...t };
          if (e.typing)
            next[e.userId] = { until: Date.now() + TYPING_TTL_MS, activity: e.activity };
          else delete next[e.userId];
          return next;
        });
      }),
    [engine, id, selfId],
  );
  const anyoneTyping = Object.keys(typers).length > 0;
  // Their message arrived: they've stopped typing it (no wait for the "stopped" ping).
  const latest = messages[messages.length - 1];
  // A chat you have not written in yet, while it is still short: "Break the ice" opens by itself.
  const newChat =
    (conv?.kind === 'dm' || conv?.kind === 'group') &&
    (messages.length > 0 || !conv.lastMessageAt) &&
    messages.length < 30 &&
    !messages.some((m) => m.senderId === selfId && m.messageType !== 'system');
  useEffect(() => {
    const sender = latest?.senderId;
    if (!sender) return;
    setTypers((t) => {
      if (!(sender in t)) return t;
      const next = { ...t };
      delete next[sender];
      return next;
    });
  }, [latest?.clientId, latest?.senderId]);
  useEffect(() => {
    // Only while someone types: the whole chat is drawn again each time this changes.
    if (!anyoneTyping) return;
    const t = setInterval(
      () =>
        setTypers((cur) => {
          const still = Object.entries(cur).filter(([, x]) => x.until > Date.now());
          return still.length === Object.keys(cur).length ? cur : Object.fromEntries(still);
        }),
      1000,
    );
    return () => clearInterval(t);
  }, [anyoneTyping]);

  useEffect(() => {
    const t = setTimeout(() => (firstRender.current = false), 300);
    return () => clearTimeout(t);
  }, []);

  const title = conv ? conversationTitle(conv, nameOf, selfId) : '';
  const t = useT();
  // An app chat stays to read once one of you is not in that app.
  const leftApp =
    conv?.group?.app && conv.group.sharedApps && !conv.group.sharedApps.includes(conv.group.app)
      ? conv.group.app
      : null;
  // Room for the name in the header: the width minus the back arrow and the icons shown.
  const { width: screenWidth } = useWindowDimensions();
  const headerIcons =
    1 +
    (conv && conv.myRole !== null && conv.notifyLevel !== 'all' ? 1 : 0) +
    (callsOn && conv && conv.myRole !== null && !conv.archivedAt ? 2 : 0);
  const headerRoom = Math.max(110, screenWidth - 72 - headerIcons * 39);
  // A DM with someone you blocked: no composer, an Unblock instead (personal space).
  const blockedIds = useMyBlockedIds();
  const { setBlocked } = useMySafetyActions();
  /** Messages of blocked people you asked to see in a group you share. */
  const [shownBlocked, setShownBlocked] = useState<ReadonlySet<string>>(new Set());
  const [fill, setFill] = useState<{ text: string } | null>(null);
  const dmOther = conv?.kind === 'dm' ? conv.memberIds.find((m) => m !== selfId) : undefined;
  const blockedDm = !!dmOther && blockedIds.has(dmOther);
  const business = conv?.group?.business ?? null;
  const disabledDm = useAccountStatus(dmOther)?.status === 'disabled';
  const peer = useProfile(
    conv?.kind === 'dm' ? (conv.memberIds.find((m) => m !== selfId) ?? '') : '',
  );
  // Teams-style threads (docs/messaging.md → Threads): the chat shows thread replies only
  // when sent "also to chat"; an open thread shows its first message and every reply.
  const [threadRoot, setThreadRoot] = useState<string | null>(null);
  const [threadAlso, setThreadAlso] = useState(false);
  // Admin switch: with threads off, existing threads stay readable but take no new replies.
  const threadsOn = featureUsable(useMyEntitlements().e, 'messaging.threads');
  const callChoices = useCallChoices((conv?.memberIds.length ?? 0) > 2);
  const rootMessage = threadRoot ? messages.find((m) => m.messageId === threadRoot) : undefined;
  const shown = useMemo(
    () =>
      threadRoot
        ? rootMessage
          ? [rootMessage, ...threadReplies(messages, threadRoot, (m) => m.replyTo)]
          : []
        : messages.filter(inMainChat),
    [messages, threadRoot, rootMessage],
  );
  const summaries = useMemo(() => threadSummaries(messages, (m) => m.replyTo), [messages]);
  const openThread = useCallback((rootId: string) => {
    setThreadAlso(false);
    setThreadRoot(rootId);
  }, []);
  useEffect(() => {
    if (!threadRoot) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setThreadRoot(null);
      return true;
    });
    return () => sub.remove();
  }, [threadRoot]);
  const reversed = useMemo(() => [...shown].reverse(), [shown]);
  const typingNames = Object.keys(typers).map((u) => nameOf(u).split(' ')[0] ?? '');
  const byServerId = useMemo(
    () => new Map(messages.filter((m) => m.messageId).map((m) => [m.messageId!, m])),
    [messages],
  );
  const members: MentionCandidate[] = useMemo(
    () =>
      (conv?.memberIds ?? [])
        .filter((u) => u !== selfId)
        .map((userId) => ({ userId, name: nameOf(userId) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [conv?.memberIds, selfId, nameOf],
  );

  const replyPreview = (m: LocalMessage): ReplyPreview | null => {
    if (!m.replyTo) return null;
    const parent = byServerId.get(m.replyTo);
    return {
      messageId: m.replyTo,
      senderName: parent
        ? (guestSenderLabel(parent.metadata) ?? nameOf(parent.senderId))
        : 'Earlier message',
      text: parent ? parent.text : null,
      deleted: !!parent?.deletedAt,
    };
  };

  // Follow new messages while you are at the bottom, and always after you send one.
  const newest = messages[messages.length - 1];
  useEffect(() => {
    if (!newest) return;
    if (atBottom.current || newest.senderId === selfId)
      list.current?.scrollToOffset({ offset: 0, animated: !firstRender.current });
  }, [newest?.clientId, newest?.senderId, selfId]);

  // Inline translation (docs/translation.md): a view for you only, the message never changes.
  const appLanguage = useI18n().language;
  const { prefs: tPrefs, status: tStatus, save: saveTPrefs } = useTranslationPrefs();
  const target = translationTarget(tPrefs, appLanguage);
  const tr = useMessageTranslations(target);
  const canTranslate = !!tStatus?.available;
  const autoTried = useRef(new Set<string>());
  useEffect(() => {
    if (!canTranslate || tPrefs.show !== 'auto' || !messages) return;
    for (const m of messages.slice(-40)) {
      if (m.senderId === selfId || !m.messageId || m.deletedAt || temporaryOf(m) || !m.text)
        continue;
      const k = `${m.messageId}|${target}|${m.text.length}`;
      if (autoTried.current.has(k) || tr.views.has(m.messageId)) continue;
      if (!translationSuggestion(m.text, tPrefs, appLanguage)) continue;
      autoTried.current.add(k);
      void tr.translate(m.messageId, m.text);
    }
  }, [canTranslate, tPrefs, messages, selfId, target, appLanguage, tr]);
  const { translate: trTranslate, toggleOriginal: trToggle, hide: trHide } = tr;
  const translateOne = useCallback(
    (m: LocalMessage) => void trTranslate(m.messageId!, m.text),
    [trTranslate],
  );
  const toggleTranslation = useCallback((m: LocalMessage) => trToggle(m.messageId!), [trToggle]);
  const hideTranslation = useCallback((m: LocalMessage) => trHide(m.messageId!), [trHide]);
  const neverTranslate = useCallback(
    (lang: string) => {
      const b = baseTag(lang);
      saveTPrefs({ ...tPrefs, never: [...new Set([...tPrefs.never, b])] });
      for (const [mid, v] of tr.views)
        if (v.state === 'done' && v.result.sourceLanguage && baseTag(v.result.sourceLanguage) === b)
          tr.hide(mid);
    },
    [saveTPrefs, tPrefs, tr],
  );
  // Looked up when tapped, so a new message doesn't give every bubble a new handler.
  const shownNow = useRef(reversed);
  shownNow.current = reversed;
  const jumpTo = useCallback((messageId: string) => {
    const index = shownNow.current.findIndex((m) => m.messageId === messageId);
    if (index < 0) return;
    list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
    setHighlight(messageId);
    setTimeout(() => setHighlight((h) => (h === messageId ? null : h)), 1600);
  }, []);

  // Opened from the pinned list, Saved or a notification: scroll to that message once it is
  // loaded (after a cold start it may arrive with the sync, a while after the chat opens).
  const focusedOn = useRef<string | null>(null);
  useEffect(() => {
    if (!focus || focusedOn.current === focus) return;
    if (!reversed.some((m) => m.messageId === focus)) {
      // A reply kept inside a thread: open that thread, then this runs again.
      const target = messages.find((m) => m.messageId === focus);
      const t = target ? threadReplyOf(target) : null;
      if (t && t.rootId !== threadRoot) openThread(t.rootId);
      return;
    }
    focusedOn.current = focus;
    // Let the list lay out first, so scrollToIndex can reach it.
    setTimeout(() => jumpTo(focus), 150);
  }, [focus, reversed, jumpTo, messages, threadRoot, openThread]);

  const serverStep = (work: Promise<void>) => {
    setActionError(null);
    work.catch((e: unknown) => setActionError(e instanceof Error ? e.message : String(e)));
  };

  const react = useCallback(
    (m: LocalMessage, emoji: string) => void engine.toggleReaction(m.clientId, emoji),
    [engine],
  );

  const messageLink = (m: LocalMessage) =>
    `${(session?.serverUrl ?? '').replace(/\/+$/, '')}${notificationLink({
      space: inNetwork ? 'network' : 'work',
      conversationId: id,
      messageId: m.messageId!,
    })}`;
  const onAction = (action: MessageAction, m: LocalMessage) => {
    switch (action) {
      case 'thread':
        if (m.messageId) openThread(threadReplyOf(m)?.rootId ?? m.messageId);
        return;
      case 'reply':
        return setMode({
          kind: 'reply',
          message: m,
          senderName: guestSenderLabel(m.metadata) ?? nameOf(m.senderId),
        });
      case 'forward':
        return router.push({ pathname: '/forward', params: { clientId: m.clientId } });
      case 'edit':
        return setMode({ kind: 'edit', message: m });
      case 'history':
        return router.push({ pathname: '/message-history/[id]', params: { id: m.messageId! } });
      case 'info':
        return router.push({ pathname: '/message-info/[id]', params: { id: m.messageId! } });
      case 'retry':
        return void engine.retry(m.clientId);
      case 'rewrite':
        // Blocked by the safety check: the words go back in the box, the blocked copy goes.
        setFill({ text: m.text });
        return void engine.discard(m.clientId);
      case 'discard':
        return void engine.discard(m.clientId);
      case 'pin':
      case 'unpin':
        return serverStep(engine.pinMessage(m.messageId!, action === 'pin'));
      case 'closePoll':
        return serverStep(engine.closePoll(m.messageId!));
      case 'editPoll':
        return router.push({
          pathname: '/poll/new',
          params: { conversationId: id, edit: m.messageId! },
        });
      case 'createTask':
      case 'requestApproval':
        return router.push({
          pathname: action === 'createTask' ? '/task/new' : '/approval/new',
          params: { conversationId: id, messageId: m.messageId! },
        });
      case 'translate':
        return void tr.translate(m.messageId!, m.text);
      // Copy / Copy link / Share (docs/messaging.md). The link opens only for chat members.
      case 'copy':
        return void Clipboard.setStringAsync(stripFormatting(m.text)).then(() =>
          setNotice('Message copied'),
        );
      // Read / unread for you only: the sender's ticks never change (docs/read-unread.md).
      case 'markUnread':
        setLineCursor(m.serverSeq! - 1);
        void engine.setChatView(id, { unreadFrom: m.serverSeq! });
        return setNotice('Marked as unread. Only you see this.');
      case 'markRead': {
        const next = unreadFromAfterRead(unreadLike, selfId, m.serverSeq!);
        setLineCursor(next ? next - 1 : m.serverSeq!);
        return void engine.setChatView(id, { unreadFrom: next });
      }
      case 'copyLink':
        return void Clipboard.setStringAsync(messageLink(m)).then(() => setNotice('Link copied'));
      case 'share':
        return void Share.share({
          message: [stripFormatting(m.text).slice(0, 500), messageLink(m)]
            .filter(Boolean)
            .join('\n'),
          url: messageLink(m),
        }).catch(() => undefined);
      case 'remind':
        return setRemindFor(m);
      case 'save':
      case 'unsave':
        return serverStep(engine.setBookmark(m.messageId!, action === 'save'));
      case 'reportThreat':
        // A file or link that got through but looks dangerous (docs/security.md).
        return void (async () => {
          for (const body of reportableOf(m))
            await engine.security('POST', '/v1/security/reports', {
              ...body,
              ...(m.messageId ? { messageId: m.messageId } : {}),
            });
        })().then(
          () =>
            Alert.alert(
              'Reported. Thank you.',
              'A security admin will check it. Don’t open it until then.',
            ),
          () => Alert.alert('Couldn’t send the report', 'Try again when you’re online.'),
        );
      case 'report': {
        // Goes to the SampConnect team, and to the community's moderators in a community group.
        const send = (reason: 'spam' | 'harassment' | 'inappropriate' | 'other') =>
          inNetwork
            ? void engine.netAct({
                method: 'POST',
                path: '/v1/network/reports',
                body: {
                  clientActionId: uuidv7(),
                  targetType: 'message',
                  targetId: m.messageId!,
                  reason,
                },
                label: 'Report message',
                scopes: [],
              })
            : // Work chats: straight to the Console's Platform safety queue (docs/safety.md).
              void engine
                .safety<{ caseNo: string }>('POST', '/v1/safety/reports', {
                  targetType: 'message',
                  targetId: m.messageId!,
                  reason: reason === 'inappropriate' ? 'other' : reason,
                  clientActionId: uuidv7(),
                })
                .then(
                  (r) => Alert.alert('Thanks, we’ve got your report', `Case ${r.caseNo}.`),
                  () => Alert.alert('Couldn’t send the report', 'Try again when you’re online.'),
                );
        if (Platform.OS === 'web') return send('inappropriate');
        return Alert.alert('Report this message?', 'No one is told who reported it.', [
          { text: 'Spam', onPress: () => send('spam') },
          { text: 'Harassment', onPress: () => send('harassment') },
          { text: 'Something else', onPress: () => send('inappropriate') },
          { text: 'Cancel', style: 'cancel' },
        ]);
      }
      case 'delete': {
        return setDeleteFor(m);
      }
    }
  };

  const canModerate =
    conv?.myRole === 'owner' ||
    conv?.myRole === 'moderator' ||
    tenantRole === 'owner' ||
    tenantRole === 'admin';
  const everyoneBlocked = (m: LocalMessage): string | null => {
    if (m.deletedAt) return 'Already deleted for everyone.';
    if (m.messageType === 'system') return 'Notices can only be deleted for you.';
    const own = m.senderId === selfId;
    if (!own && !canModerate) return 'Only the sender can delete this for everyone.';
    if (own && !canModerate) return deleteForEveryoneBlockedReason(m.createdAt, editRules.policy);
    return null;
  };
  const doDelete = (m: LocalMessage, scope: 'me' | 'everyone') => {
    setDeleteFor(null);
    void engine.remove(m.clientId, scope).then(() =>
      setUndo({
        id: Date.now(),
        title: scope === 'me' ? 'Deleted for you' : 'Deleted for everyone',
        detail:
          scope === 'me'
            ? `In Recently Deleted for ${editRules.policy.recentlyDeletedDays} days.`
            : undefined,
        seconds: editRules.policy.undoSeconds,
        onUndo: () => engine.undoDelete({ clientId: m.clientId, messageId: m.messageId }),
      }),
    );
  };

  const setTimer = (seconds: number | null) =>
    void engine
      .setDisappearing(id, seconds)
      .catch((e: unknown) => setActionError(e instanceof Error ? e.message : String(e)));

  return (
    <ChatThemeScope
      look={chat.look}
      own={sideBubble}
      halo={
        chatImage
          ? (chat.look?.base ?? theme.colors.background)
          : chat.look?.rich
            ? chat.look.halo
            : null
      }
    >
      <Screen edges={['bottom']}>
        <Stack.Screen
          options={{
            title,
            // The name starts beside the back arrow and ends before the icons, however long it is.
            headerTitleAlign: 'left',
            headerTitle: () => (
              <Pressable
                disabled={!!business}
                onPress={dmOther ? () => preview(dmOther) : openInfo}
                accessibilityRole="button"
                accessibilityLabel={dmOther ? `${title}, open profile` : `${title}, details`}
                style={{ alignItems: 'flex-start', maxWidth: headerRoom }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.sm,
                    maxWidth: '100%',
                  }}
                >
                  {conv && conv.kind !== 'dm' ? (
                    <GroupIconView
                      icon={conv.group?.icon}
                      name={title}
                      kind={conv.kind}
                      size={28}
                    />
                  ) : null}
                  {dmOther && !business ? (
                    <Pressable
                      onPress={() => preview(dmOther)}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={`${title}, open profile`}
                      testID="header-avatar"
                    >
                      <HeaderAvatar userId={dmOther} name={title} />
                    </Pressable>
                  ) : null}
                  <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {title}
                  </Text>
                  <DisappearingChip
                    seconds={conv?.disappearingSeconds}
                    onPress={() => setTimerOpen(true)}
                  />
                </View>
                {business ? (
                  <Text variant="meta" tone="muted">
                    Business account
                  </Text>
                ) : typingNames.length ? (
                  <TypingLine
                    names={typingNames}
                    direct={conv?.kind === 'dm'}
                    activity={Object.values(typers)[0]?.activity}
                  />
                ) : conv?.kind === 'dm' && peer ? (
                  <StatusLine
                    oneLine
                    userId={peer.userId}
                    status={peer.userStatus}
                    schedule={peer.dndSchedule}
                  />
                ) : conv?.kind === 'group' ? (
                  <Text variant="meta" tone="muted" numberOfLines={1}>
                    {[
                      'You',
                      ...conv.memberIds.filter((m) => m !== selfId).map((m) => nameOf(m)),
                    ].join(', ')}
                  </Text>
                ) : conv?.topic || conv?.memberIds ? (
                  <Text variant="meta" tone="muted" numberOfLines={1}>
                    {conv.topic ?? `${conv.memberIds.length} members`}
                  </Text>
                ) : null}
              </Pressable>
            ),
            headerRight: () =>
              conv ? (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {callsOn &&
                  !business &&
                  conv.myRole !== null &&
                  !conv.archivedAt &&
                  !blockedDm &&
                  !disabledDm
                    ? (['audio', 'video'] as const)
                        .filter((m) => (m === 'video' ? callChoices.video : callChoices.voice))
                        .map((m) => (
                          <Pressable
                            key={m}
                            onPress={() => void startCall(m)}
                            disabled={!online}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={
                              m === 'video' ? 'Start video call' : 'Start voice call'
                            }
                            accessibilityState={{ disabled: !online }}
                            style={{ paddingHorizontal: space.sm, opacity: online ? 1 : 0.4 }}
                          >
                            <Ionicons
                              name={m === 'video' ? 'videocam-outline' : 'call-outline'}
                              size={22}
                              color={theme.colors.accent}
                            />
                          </Pressable>
                        ))
                    : null}
                  {conv.myRole !== null && conv.notifyLevel !== 'all' ? (
                    <Pressable
                      onPress={() => setNotifyOpen(true)}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel={`Notifications: ${
                        conv.notifyLevel === 'mentions' ? 'mentions only' : 'off'
                      }`}
                      style={{ paddingHorizontal: space.sm }}
                    >
                      <Ionicons
                        name={NOTIFY_ICON[conv.notifyLevel]}
                        size={22}
                        color={theme.colors.warning}
                      />
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => setMoreOpen(true)}
                    hitSlop={10}
                    testID="chat-more"
                    accessibilityRole="button"
                    accessibilityLabel="More for this chat"
                    style={{ paddingLeft: space.xs, paddingRight: space.sm }}
                  >
                    <Ionicons name="ellipsis-vertical" size={20} color={theme.colors.accent} />
                  </Pressable>
                </View>
              ) : null,
          }}
        />
        <NotifyLevelSheet
          visible={notifyOpen}
          level={conv?.notifyLevel ?? 'all'}
          pending={!!conv?.notifyLevelPending}
          onPick={(level) => void engine.setNotifyLevel(id, level)}
          onClose={() => setNotifyOpen(false)}
        />
        <OptionSheet
          visible={moreOpen}
          title={title}
          onClose={() => setMoreOpen(false)}
          options={[
            {
              key: 'details',
              label: 'Chat details',
              icon: 'information-circle-outline',
              testID: 'menu-details',
              onPress: () => {
                setMoreOpen(false);
                openInfo();
              },
            },
            ...(conv?.myRole == null
              ? []
              : [
                  {
                    key: 'notify',
                    label: 'Notifications',
                    icon: NOTIFY_ICON[conv.notifyLevel],
                    testID: 'menu-notifications',
                    onPress: () => {
                      setMoreOpen(false);
                      setNotifyOpen(true);
                    },
                  },
                ]),
            {
              key: 'search',
              label: 'Search in this chat',
              icon: 'search',
              testID: 'menu-search',
              onPress: () => {
                setMoreOpen(false);
                setSearching(true);
              },
            },
            ...(conv?.myRole == null
              ? []
              : [
                  {
                    key: 'timer',
                    label: 'Disappearing messages',
                    detail: disappearingLabel(conv?.disappearingSeconds),
                    icon: 'timer-outline' as const,
                    testID: 'menu-disappearing',
                    onPress: () => {
                      setMoreOpen(false);
                      setTimerOpen(true);
                    },
                  },
                ]),
          ]}
        />
        <DisappearingSheet
          visible={timerOpen}
          current={conv?.disappearingSeconds ?? null}
          isDm={conv?.kind === 'dm'}
          onPick={setTimer}
          onClose={() => setTimerOpen(false)}
        />
        <OptionSheet
          visible={!!deleteFor}
          title="Delete message?"
          detail={`You can undo for ${editRules.policy.undoSeconds} seconds.`}
          onClose={() => setDeleteFor(null)}
          options={
            deleteFor
              ? [
                  {
                    key: 'me',
                    label: 'Delete for me',
                    detail: `Gone from your devices only. Others still see it. Restore it from Recently Deleted for ${editRules.policy.recentlyDeletedDays} days.`,
                    icon: 'trash-outline',
                    testID: 'delete-for-me',
                    onPress: () => doDelete(deleteFor, 'me'),
                  },
                  {
                    key: 'everyone',
                    label: 'Delete for everyone',
                    detail:
                      everyoneBlocked(deleteFor) ??
                      'Everyone sees “This message was deleted”. After the Undo seconds it can’t be brought back.',
                    icon: 'trash',
                    danger: true,
                    disabled: !!everyoneBlocked(deleteFor),
                    testID: 'delete-for-everyone',
                    onPress: () => doDelete(deleteFor, 'everyone'),
                  },
                ]
              : []
          }
        />
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
        >
          <View style={{ paddingTop: space.sm }}>
            <MaintenanceStrip />
            <ConnectivityBanner />
            {conv ? <ChatModeToggle key={conv.conversationId} conv={conv} selfId={selfId} /> : null}
            <CallBanner
              call={liveCall && liveCall.callId !== calls.current?.call.callId ? liveCall : null}
              error={calls.error}
              nameOf={nameOf}
              onJoin={(media) => void joinCall(media)}
              onDismissError={() => engine.calls.dismissError()}
            />
            {business ? (
              <BusinessChatBar key={business.businessId} business={business} />
            ) : dmOther ? (
              <AccountStatusBar userId={dmOther} />
            ) : null}
            {pins.length ? (
              <PinnedBar
                latest={pins[0]!}
                count={pins.length}
                senderName={guestSenderLabel(pins[0]!.metadata) ?? nameOf(pins[0]!.senderId)}
                onPress={() => router.push({ pathname: '/pinned/[id]', params: { id, title } })}
              />
            ) : null}
            {scheduled?.length ? (
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/scheduled', params: { conversationId: id, title } })
                }
                accessibilityRole="button"
                accessibilityLabel={`${scheduled.length} scheduled ${scheduled.length === 1 ? 'message' : 'messages'}. Show`}
                style={({ pressed }) => [
                  styles.pinned,
                  {
                    backgroundColor: alpha(theme.colors.accent, pressed ? 0.14 : 0.08),
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <Ionicons name="time-outline" size={16} color={theme.colors.accent} />
                <Text variant="label" tone="accent" style={{ flex: 1 }}>
                  {scheduled.length} scheduled · next{' '}
                  {formatSendAt(scheduled[0]!.sendAt, new Date())}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textSubtle} />
              </Pressable>
            ) : null}
            {notice ? (
              <View
                accessibilityLiveRegion="polite"
                style={[styles.error, { backgroundColor: alpha(theme.colors.accent, 0.12) }]}
              >
                <Ionicons name="checkmark-circle" size={16} color={theme.colors.accent} />
                <Text variant="meta" tone="accent" style={{ flex: 1 }}>
                  {notice}
                </Text>
              </View>
            ) : null}
            {actionError ? (
              <Pressable
                onPress={() => setActionError(null)}
                accessibilityRole="button"
                accessibilityLabel={`${actionError}. Dismiss`}
                style={[styles.error, { backgroundColor: alpha(theme.colors.danger, 0.12) }]}
              >
                <Text variant="meta" style={{ color: theme.colors.danger, flex: 1 }}>
                  {actionError}
                </Text>
                <Ionicons name="close" size={16} color={theme.colors.danger} />
              </Pressable>
            ) : null}
          </View>
          {threadRoot ? (
            <View
              testID="thread-bar"
              style={[styles.threadBar, { borderColor: theme.colors.border }]}
            >
              <Ionicons name="chatbubbles-outline" size={18} color={theme.colors.accent} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">Thread</Text>
                <Text variant="meta" tone="muted">
                  {(summaries.get(threadRoot)?.count ?? 0) === 1
                    ? '1 reply'
                    : `${summaries.get(threadRoot)?.count ?? 0} replies`}
                </Text>
              </View>
              <Pressable
                onPress={() => setThreadRoot(null)}
                accessibilityRole="button"
                accessibilityLabel="Close thread"
                hitSlop={10}
                testID="thread-close"
              >
                <Ionicons name="close" size={22} color={theme.colors.textMuted} />
              </Pressable>
            </View>
          ) : null}
          {searching ? (
            <ChatSearchBar
              messages={messages ?? []}
              nameOf={(uid) => nameOf(uid)}
              onJump={jumpTo}
              onClose={() => setSearching(false)}
            />
          ) : null}
          <View style={{ flex: 1 }}>
            <ChatBackdrop look={chat.look} image={chatImage} />
            {side ? <SideBackdrop side={side} soft={!sideBubble} /> : null}
            <HiddenInBurst style={{ flex: 1 }}>
              <FlatList
                ref={list}
                inverted
                onScroll={(e) => (atBottom.current = e.nativeEvent.contentOffset.y < 80)}
                scrollEventThrottle={64}
                onScrollToIndexFailed={(e) =>
                  list.current?.scrollToOffset({
                    offset: e.averageItemLength * e.index,
                    animated: true,
                  })
                }
                data={reversed}
                keyExtractor={(m) => m.clientId}
                contentContainerStyle={{ paddingVertical: space.md }}
                initialNumToRender={14}
                maxToRenderPerBatch={8}
                windowSize={9}
                renderItem={({ item, index }) => {
                  const older = reversed[index + 1];
                  const summary =
                    !threadRoot && item.messageId ? summaries.get(item.messageId) : undefined;
                  const bubble =
                    item.messageType !== 'system' &&
                    conv?.kind !== 'dm' &&
                    blockedIds.has(item.senderId) &&
                    !shownBlocked.has(item.clientId) ? (
                      // Someone you blocked, in a group you share: only when you ask for it.
                      <Text
                        variant="meta"
                        tone="muted"
                        testID="message-from-blocked"
                        style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}
                      >
                        {t('Message from someone you blocked')}
                        {'  '}
                        <Text
                          variant="meta"
                          tone="accent"
                          accessibilityRole="button"
                          onPress={() => setShownBlocked((s) => new Set(s).add(item.clientId))}
                        >
                          {t('Show')}
                        </Text>
                      </Text>
                    ) : (
                      <MessageBubble
                        message={item}
                        own={item.senderId === selfId}
                        senderName={guestSenderLabel(item.metadata) ?? nameOf(item.senderId)}
                        selfId={selfId}
                        showSender={
                          !older ||
                          older.senderId !== item.senderId ||
                          older.messageType === 'system' ||
                          !!item.replyTo
                        }
                        animate={!firstRender.current}
                        mentioned={item.mentions.map((userId) => ({
                          userId,
                          name: nameOf(userId, { asWritten: true }),
                        }))}
                        reply={replyPreview(item)}
                        highlighted={!!item.messageId && item.messageId === highlight}
                        onOpenActions={setSheetFor}
                        onPressReply={jumpTo}
                        onToggleReaction={react}
                        nameOf={nameOf}
                        onPressSender={business ? undefined : preview}
                        myLanguage={appLanguage}
                        translation={
                          item.messageId && tr.views.get(item.messageId)?.text === item.text
                            ? tr.views.get(item.messageId)
                            : undefined
                        }
                        translationPrefs={tPrefs}
                        translationTarget={target}
                        canTranslate={canTranslate}
                        onTranslate={translateOne}
                        onToggleTranslation={toggleTranslation}
                        onHideTranslation={hideTranslation}
                        onNeverTranslate={neverTranslate}
                      />
                    );
                  const line =
                    unreadLine && unreadLine.beforeId === item.clientId ? (
                      <UnreadLine count={unreadLine.count} />
                    ) : null;
                  if (!summary)
                    return line ? (
                      <View>
                        {line}
                        {bubble}
                      </View>
                    ) : (
                      bubble
                    );
                  const own = item.senderId === selfId;
                  return (
                    <View>
                      {line}
                      {bubble}
                      <Pressable
                        onPress={() => openThread(item.messageId!)}
                        accessibilityRole="button"
                        testID="thread-summary"
                        style={[styles.threadSummary, own ? { alignSelf: 'flex-end' } : null]}
                      >
                        <Ionicons
                          name="chatbubbles-outline"
                          size={14}
                          color={theme.colors.accent}
                        />
                        <Text
                          variant="meta"
                          style={{ color: theme.colors.accent, fontWeight: '600' }}
                        >
                          {summary.count === 1 ? '1 reply' : `${summary.count} replies`}
                        </Text>
                        <Text
                          variant="meta"
                          tone="subtle"
                          numberOfLines={1}
                          style={{ flexShrink: 1 }}
                        >
                          {summary.people
                            .slice(0, 2)
                            .map((u) => nameOf(u).split(' ')[0])
                            .join(', ')}
                          {summary.people.length > 2 ? ` +${summary.people.length - 2}` : ''}
                        </Text>
                      </Pressable>
                    </View>
                  );
                }}
                ListEmptyComponent={
                  <View style={{ transform: [{ scaleY: -1 }] }}>
                    <EmptyState
                      icon="chatbubbles"
                      title={
                        conv && isUnjoinedChannel(conv)
                          ? 'No messages in this channel yet.'
                          : 'Say the first hello'
                      }
                      body={
                        conv && isUnjoinedChannel(conv)
                          ? undefined
                          : 'No messages saved on this device yet. Say hello.'
                      }
                    />
                  </View>
                }
              />
            </HiddenInBurst>
          </View>
          <TypingBubble
            people={Object.entries(typers).map(([userId, t]) => ({
              userId,
              name: nameOf(userId),
              activity: t.activity,
            }))}
            direct={conv?.kind === 'dm'}
          />
          <UndoBar toast={undo} onDone={() => setUndo(null)} />
          {conv && isUnjoinedChannel(conv) ? (
            <View style={[styles.bar, { borderTopColor: theme.colors.border }]}>
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                {joinError ?? 'You are reading this channel. Join to post and get notified.'}
              </Text>
              <Button
                title="Join channel"
                icon="enter-outline"
                onPress={() => void join()}
                busy={joinBusy}
                disabled={!!engine.serverActionBlocker()}
              />
            </View>
          ) : blockedDm ? (
            <View
              style={[styles.bar, { borderTopColor: theme.colors.border, gap: space.sm }]}
              testID="blocked-bar"
            >
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                You blocked {title}. They can’t message or call you.
              </Text>
              <Button
                title={`Unblock ${title.split(' ')[0]}`}
                kind="quiet"
                icon="lock-open-outline"
                onPress={() =>
                  dmOther &&
                  void setBlocked(dmOther, false).catch((e) => setActionError(netErrorText(e)))
                }
              />
            </View>
          ) : disabledDm ? (
            <View
              style={[styles.bar, { borderTopColor: theme.colors.border }]}
              testID="disabled-bar"
            >
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                {t('SampConnect has permanently disabled this account.')}
              </Text>
            </View>
          ) : conv?.archivedAt ? (
            <View style={[styles.bar, { borderTopColor: theme.colors.border }]}>
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                This conversation is archived and read-only.
              </Text>
            </View>
          ) : conv?.myReadOnly ? (
            <View style={[styles.bar, { borderTopColor: theme.colors.border }]}>
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                You’re a guest in this project: you can read but not post.
              </Text>
            </View>
          ) : leftApp ? (
            <View style={[styles.bar, { borderTopColor: theme.colors.border }]}>
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                {t(
                  'You and {name} are not both in {app}, so nobody can write here. You can read this chat, and write in SampConnect.',
                  { name: title.split(' ')[0] ?? title, app: sideName(leftApp) },
                )}
              </Text>
            </View>
          ) : conv && !canPostIn(conv, tenantRole) ? (
            <View style={[styles.bar, { borderTopColor: theme.colors.border }]}>
              <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'center' }}>
                <Ionicons name="megaphone-outline" size={16} color={theme.colors.textMuted} />
                <Text variant="meta" tone="muted" style={{ textAlign: 'center', flexShrink: 1 }}>
                  Announcement channel. Only owners and moderators post here. You can read and
                  react.
                </Text>
              </View>
            </View>
          ) : threadRoot && !threadsOn ? (
            <View style={[styles.bar, { borderTopColor: theme.colors.border }]}>
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                Thread replies are turned off for you. You can still read this thread.
              </Text>
            </View>
          ) : (
            <>
              {threadRoot ? (
                <View style={styles.threadAlso}>
                  <Switch
                    value={threadAlso}
                    onValueChange={setThreadAlso}
                    testID="thread-also-in-chat"
                    accessibilityLabel="Also send to chat"
                  />
                  <Text variant="meta" tone="muted">
                    Also send to chat
                  </Text>
                </View>
              ) : null}
              <Composer
                thread={threadRoot ? { rootId: threadRoot, alsoInChat: threadAlso } : undefined}
                conversationId={id}
                side={side}
                placeholder={
                  threadRoot
                    ? 'Reply in thread'
                    : side
                      ? t('Message in {app}', { app: shortSideName(side) })
                      : conv?.kind === 'dm'
                        ? `Message ${title.split(' ')[0]}`
                        : 'Message'
                }
                // @mentions only where there is a group to mention in (not one-to-one chats).
                members={conv?.kind === 'dm' ? [] : members}
                starters={
                  conv && conv.kind !== 'personal' && !business
                    ? {
                        place: conv.kind === 'dm' ? 'chat' : 'group',
                        first: conv.kind === 'dm' && !inNetwork ? 'professional' : undefined,
                        fresh: newChat && !threadRoot,
                      }
                    : undefined
                }
                fill={fill}
                mode={mode}
                onCancelMode={() => setMode(null)}
              />
            </>
          )}
        </KeyboardAvoidingView>
        <MessageActions
          message={sheetFor}
          own={sheetFor?.senderId === selfId}
          readAction={readActionOf(sheetFor)}
          saved={!!sheetFor?.messageId && savedIds.has(sheetFor.messageId)}
          canPin={!!conv && conv.myRole !== null && !conv.archivedAt}
          canMakeWork={!!conv && conv.myRole !== null && sheetFor?.messageType !== 'system'}
          canCopy={
            !!sheetFor?.messageId &&
            (!temporaryOf(sheetFor) ||
              sheetFor.senderId === selfId ||
              temporaryOf(sheetFor)!.allowForward)
          }
          canForward={
            !!sheetFor &&
            canForwardMessage(sheetFor) &&
            (!temporaryOf(sheetFor) ||
              sheetFor.senderId === selfId ||
              temporaryOf(sheetFor)!.allowForward)
          }
          canReport={sheetFor?.messageType !== 'system'}
          canTranslate={canTranslate && !!sheetFor && !temporaryOf(sheetFor) && !sheetFor.deletedAt}
          canEditPoll={
            !!sheetFor?.poll &&
            !!sheetFor.messageId &&
            sheetFor.senderId === selfId &&
            !pollIsClosed(sheetFor.poll) &&
            sheetFor.poll.totalVoters === 0 &&
            !editBlockedReason(sheetFor.createdAt, editRules)
          }
          canEdit={
            !!sheetFor &&
            !sheetFor.poll &&
            !temporaryOf(sheetFor) &&
            !sheetFor.metadata.creative &&
            sheetFor.messageType !== 'system' &&
            !editBlockedReason(sheetFor.createdAt, editRules)
          }
          canSeeHistory={
            !!sheetFor?.messageId &&
            (editRules.policy.historyVisibleTo === 'everyone' ||
              sheetFor.senderId === selfId ||
              conv?.myRole === 'owner' ||
              conv?.myRole === 'moderator' ||
              tenantRole === 'owner' ||
              tenantRole === 'admin')
          }
          reminderSet={!!sheetFor?.messageId && reminders.byMessage.has(sheetFor.messageId)}
          canThread={!threadRoot && threadsOn}
          canClosePoll={
            !!sheetFor?.poll &&
            !pollIsClosed(sheetFor.poll) &&
            (sheetFor.senderId === selfId ||
              conv?.myRole === 'owner' ||
              conv?.myRole === 'moderator')
          }
          onAction={onAction}
          onReact={react}
          onClose={() => setSheetFor(null)}
        />
        <ScheduleSheet
          visible={!!remindFor}
          title="Remind me"
          subtitle={(() => {
            const r = remindFor?.messageId ? reminders.byMessage.get(remindFor.messageId) : null;
            return r
              ? `Reminder set for ${formatRemindAt(r.remindAt)}. Pick a new time to move it.`
              : 'You get a notification that opens the message, on all your devices.';
          })()}
          quickPicks={reminderPresets}
          pickVerb="Remind me"
          onPick={(at) => {
            const m = remindFor!;
            const existing = m.messageId ? reminders.byMessage.get(m.messageId) : null;
            setRemindFor(null);
            serverStep(
              existing
                ? engine.moveReminder(existing.reminderId, at)
                : engine.createReminder({ message: m, remindAt: at }),
            );
          }}
          onClose={() => setRemindFor(null)}
          footer={(() => {
            const r = remindFor?.messageId ? reminders.byMessage.get(remindFor.messageId) : null;
            return r ? (
              <Button
                title="Cancel reminder"
                kind="danger"
                icon="alarm-outline"
                onPress={() => {
                  setRemindFor(null);
                  serverStep(engine.cancelReminder(r.reminderId));
                }}
              />
            ) : null;
          })()}
        />
      </Screen>
    </ChatThemeScope>
  );
}

/** The newest pin under the header; opens the full list. */
function PinnedBar({
  latest,
  count,
  senderName,
  onPress,
}: {
  latest: LocalMessage;
  count: number;
  senderName: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${count} pinned. Latest from ${senderName}: ${latest.text}. Show all pinned messages`}
      style={({ pressed }) => [
        styles.pinned,
        { backgroundColor: alpha(c.accent, pressed ? 0.14 : 0.08), borderColor: c.border },
      ]}
    >
      <Ionicons name="pin" size={16} color={c.accent} />
      <View style={{ flex: 1 }}>
        <Text variant="label" tone="accent">
          {count === 1 ? 'Pinned' : `${count} pinned`}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {senderName}: {latest.text || 'Attachment'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  threadBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  threadSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    marginHorizontal: space.lg,
    marginTop: -2,
    marginBottom: space.xs,
    paddingVertical: 2,
  },
  threadAlso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingTop: space.xs,
  },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.md,
    marginBottom: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.md,
    marginBottom: space.xs,
    padding: space.sm,
    borderRadius: radius.md,
  },
  bar: {
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

/** "3 unread messages": where your unread part of the chat starts (docs/read-unread.md). */
function UnreadLine({ count }: { count: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Animated.View
      entering={FadeIn.duration(220)}
      testID="unread-divider"
      accessibilityRole="text"
      accessibilityLabel={unreadDividerLabel(count)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        marginVertical: space.md,
        paddingHorizontal: space.md,
      }}
    >
      <View style={{ flex: 1, height: 1, backgroundColor: c.accent, opacity: 0.5 }} />
      <View
        style={{
          backgroundColor: c.accent,
          borderRadius: 999,
          paddingHorizontal: space.md,
          paddingVertical: 2,
        }}
      >
        <Text variant="meta" style={{ color: c.onAccent, fontWeight: '700' }}>
          {unreadDividerLabel(count)}
        </Text>
      </View>
      <View style={{ flex: 1, height: 1, backgroundColor: c.accent, opacity: 0.5 }} />
    </Animated.View>
  );
}
