import { Ionicons } from '@expo/vector-icons';
import {
  colleagueKey,
  type AppChatSide,
  type ChatSide,
  type ChatMode,
  type Conversation,
  type SocialSideStatus,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { LocalConversation } from '../db/store';
import { appChatOf, rememberSide, sideTabs, type AppChat } from '../lib/appChats';
import { useConversations } from '../state/hooks';
import { router } from 'expo-router';
import { ChatDock } from './ChatDock';
import { openInAccount } from '../lib/accountSwitch';
import { useApp, useWorkspace } from '../state/AppProvider';
import {
  networkCall,
  refreshOtherAccount,
  useOtherAccount,
  workCall,
} from '../state/useOtherAccount';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './Text';

const SEGMENT = 92;
const SLIDE_MS = 200;
/** White text passes AA on both ends (same colours as the web). */
const SOCIAL = ['#a74f21', '#db2777'] as const;

const MODES = [
  { id: 'work', label: 'Work', icon: 'briefcase-outline' },
  { id: 'social', label: 'Social', icon: 'sparkles-outline' },
] as const;

/** Group answers, kept while the app runs; refreshed after a few minutes. */
const statuses = new Map<string, { at: number; value: SocialSideStatus }>();
const STATUS_TTL = 5 * 60_000;

/**
 * Work and Social mode of a chat (docs/messaging.md). Work is the chat in your organization;
 * Social is a separate chat with the same people in SampConnect Network, with its own history.
 * Shown only when the other person is in your network (or you already have a Social history).
 */
export function ChatModeToggle({ conv, selfId }: { conv: LocalConversation; selfId: string }) {
  const { theme, reducedMotion: reduced } = useTheme();
  const c = theme.colors;
  const { space: appSpace, sessions } = useApp();
  const { other, colleagues, connected } = useOtherAccount(sessions, appSpace);
  const [status, setStatus] = useState<SocialSideStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const id = conv.conversationId;
  const mode: ChatMode = appSpace === 'network' ? 'social' : 'work';
  const direct = conv.kind === 'dm';
  const group = conv.kind === 'group';
  const peer = direct ? conv.memberIds.find((x) => x !== selfId) : undefined;

  let work: string | null = null;
  let workUserId: string | null = null;
  let social: string | null = null;
  let canSwitch = false;
  const theirs = other?.conversations ?? [];
  if (mode === 'work') {
    const twin = direct
      ? theirs.find(
          (x) =>
            !!peer &&
            colleagueKey(
              {
                space: 'network',
                conversationId: x.conversationId,
                kind: x.kind,
                memberIds: x.memberIds,
                me: other!.me,
              },
              colleagues,
            ) === peer,
        )
      : theirs.find((x) => x.socialOf?.conversationId === id);
    social = twin?.conversationId ?? status?.conversationId ?? null;
    work = id;
    canSwitch =
      other?.space === 'network' &&
      (direct
        ? (!!peer && connected.has(peer)) || !!twin?.lastMessageAt
        : !!twin || !!status?.available);
  } else if (direct) {
    social = id;
    workUserId = peer ? (colleagues.get(peer) ?? null) : null;
    work =
      (workUserId &&
        theirs.find((x) => x.kind === 'dm' && x.memberIds.includes(workUserId!))?.conversationId) ||
      null;
    canSwitch = !!workUserId;
  } else {
    social = id;
    const of = conv.group?.socialOf?.conversationId;
    work = (of && theirs.find((x) => x.conversationId === of)?.conversationId) || null;
    canSwitch = !!work;
  }

  // Groups: whether someone of it is in your network is the server's answer.
  const ask = mode === 'work' && group && !social && other?.space === 'network';
  useEffect(() => {
    if (!ask) return;
    const known = statuses.get(id);
    if (known && Date.now() - known.at < STATUS_TTL) return setStatus(known.value);
    let live = true;
    void networkCall<SocialSideStatus>(sessions, 'GET', `/v1/network/social-side/${id}`)
      .then((value) => {
        statuses.set(id, { at: Date.now(), value });
        if (live) setStatus(value);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [ask, id, sessions]);

  // A separate chat in each Samp app you both have an account in (docs/app-chats.md): the switch then has every side.
  const { conversations } = useConversations();
  const { engine } = useWorkspace();
  const appPeer = mode === 'work' ? peer : workUserId;
  const tabs = direct && appPeer ? sideTabs(workChats(), appPeer) : [];
  function workChats(): AppChat[] {
    if (mode === 'work') return conversations.map(appChatOf);
    return other?.space === 'work'
      ? other.conversations.map((v) => ({
          ...v,
          lastMessageAt: v.lastMessageAt ?? null,
          unread: 0,
        }))
      : [];
  }
  const goSide = async (to: ChatSide): Promise<boolean> => {
    if (to === 'social') return go('social');
    setBusy(true);
    setError(null);
    try {
      const app = to === 'sc' ? null : to;
      let open = tabs.find((v) => v.id === to)?.conversationId ?? null;
      if (!open) {
        const body = { kind: 'dm' as const, memberIds: [appPeer!], app };
        if (mode === 'work') open = await engine.createConversation(body);
        else {
          open = (await workCall<Conversation>(sessions, 'POST', '/v1/conversations', body))
            .conversationId;
          void refreshOtherAccount(sessions);
        }
      }
      rememberSide(appPeer!, to as AppChatSide);
      // Let the tab open before the chat changes under it.
      await new Promise((r) => setTimeout(r, reduced ? 0 : 160));
      if (mode === 'work') router.setParams({ id: open, focus: undefined });
      else
        await openInAccount(sessions, 'work', {
          pathname: '/conversation/[id]',
          params: { id: open },
        });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t switch. Try again when online.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const x = useSharedValue(mode === 'social' ? SEGMENT : 0);
  const [shown, setShown] = useState<ChatMode>(mode);
  const slide = (to: ChatMode) => {
    setShown(to);
    x.value = withTiming(to === 'social' ? SEGMENT : 0, { duration: reduced ? 0 : SLIDE_MS });
  };
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  const go = async (to: ChatMode): Promise<boolean> => {
    if (busy || to === mode) return false;
    setBusy(true);
    setError(null);
    slide(to);
    try {
      await new Promise((r) => setTimeout(r, reduced ? 0 : SLIDE_MS));
      if (to === 'work') {
        await openInAccount(
          sessions,
          'work',
          work
            ? { pathname: '/conversation/[id]', params: { id: work } }
            : { pathname: '/person/[id]', params: { id: workUserId! } },
        );
        return true;
      }
      let open = social;
      if (!open) {
        const made = await networkCall<Conversation>(sessions, 'POST', '/v1/network/social-side', {
          workConversationId: id,
        });
        open = made.conversationId;
        void refreshOtherAccount(sessions);
      }
      await openInAccount(sessions, 'network', {
        pathname: '/conversation/[id]',
        params: { id: open },
      });
      return true;
    } catch (e) {
      slide(mode);
      setError(e instanceof Error ? e.message : 'Couldn’t switch. Try again when online.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!direct && !group) return null;
  if (tabs.length) {
    const current: ChatSide = mode === 'social' ? 'social' : (conv.group?.app ?? 'sc');
    return (
      <View style={{ gap: 2 }}>
        <ChatDock
          tabs={canSwitch ? [...tabs, { id: 'social', conversationId: social, unread: 0 }] : tabs}
          current={current}
          busy={busy}
          onGo={goSide}
        />
        {error ? (
          <Text
            variant="meta"
            tone="danger"
            accessibilityLiveRegion="polite"
            style={{ textAlign: 'center' }}
          >
            {error}
          </Text>
        ) : mode === 'social' ? (
          <Text
            variant="meta"
            tone="muted"
            testID="chat-mode-private"
            style={{ textAlign: 'center' }}
          >
            Your organization can’t see this side
          </Text>
        ) : null}
      </View>
    );
  }
  if (!canSwitch) {
    // Someone outside your organization: a Social chat with no Work side.
    if (mode !== 'social' || sessions.isPersonal) return null;
    return (
      <View style={{ alignItems: 'center', paddingBottom: space.xs }} testID="chat-mode-only">
        <LinearGradient
          colors={SOCIAL}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 12,
            height: 26,
            borderRadius: radius.pill,
          }}
        >
          <Ionicons name="sparkles-outline" size={13} color="#fff" />
          <Text variant="label" style={{ color: '#fff', fontWeight: '700' }}>
            Social
          </Text>
        </LinearGradient>
      </View>
    );
  }
  return (
    <View style={{ alignItems: 'center', paddingBottom: space.xs, gap: 4 }}>
      <View
        testID="chat-mode"
        accessibilityRole="radiogroup"
        accessibilityLabel="Chat mode"
        style={{
          flexDirection: 'row',
          padding: 3,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.surface,
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              top: 3,
              left: 3,
              width: SEGMENT,
              height: 32,
              borderRadius: radius.pill,
              overflow: 'hidden',
              backgroundColor: c.accent,
            },
            thumb,
          ]}
        >
          {shown === 'social' ? (
            <LinearGradient
              colors={SOCIAL}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ flex: 1 }}
            />
          ) : null}
        </Animated.View>
        {MODES.map((m) => {
          const on = shown === m.id;
          const color = on ? (m.id === 'social' ? '#fff' : c.onAccent) : c.textMuted;
          return (
            <Pressable
              key={m.id}
              testID={`chat-mode-${m.id}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: mode === m.id, busy }}
              accessibilityLabel={
                m.id === 'work' ? 'Work' : 'Social, private from your organization'
              }
              hitSlop={6}
              onPress={() => void go(m.id)}
              style={{
                width: SEGMENT,
                height: 32,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <Ionicons name={m.icon} size={14} color={color} />
              <Text variant="label" style={{ color, fontWeight: '700' }}>
                {m.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : mode === 'social' ? (
        <Text variant="meta" tone="muted" testID="chat-mode-private">
          Your organization can’t see this side
        </Text>
      ) : null}
    </View>
  );
}
