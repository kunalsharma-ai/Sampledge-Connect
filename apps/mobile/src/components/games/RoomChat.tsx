import { Ionicons } from '@expo/vector-icons';
import { GAME_QUICK_MESSAGES, type RoomChatInfo, type RoomView } from '@sampledge/contracts';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import type { LocalMessage } from '../../db/store';
import { useGamesApi } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { useConversation, useMessages, usePeople } from '../../state/hooks';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonLink } from '../PersonLink';
import { PersonAvatar } from '../Avatar';
import { Text } from '../Text';

const REACTIONS = ['👍', '😂', '🔥', '🎉', '😮', '👏'];
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\uFE0F|\u200D|\s){1,12}$/u;
const TYPING_TTL_MS = 6000;

/**
 * Chat inside a multiplayer game on the phone (docs/games-hub.md → Chat inside a game): a
 * floating button with an unread count opens a bottom sheet over the lower half, so the board
 * stays visible above it. Messages go through the phone's offline outbox like any chat.
 */
export function RoomChatButton({ room, place }: { room: RoomView; place?: ViewStyle | null }) {
  const api = useGamesApi();
  const { selfId } = useWorkspace();
  const nameOf = usePeople();
  const { theme } = useTheme();
  const c = theme.colors;
  const [info, setInfo] = useState<RoomChatInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [team, setTeam] = useState(false);
  const joined = room.members.some((m) => m.userId === selfId && m.status === 'joined');
  const roster = room.members
    .filter((m) => m.status === 'joined')
    .map((m) => `${m.userId}:${m.team ?? ''}:${m.away ? 1 : 0}`)
    .join(',');
  useEffect(() => {
    if (!joined) return;
    let live = true;
    api
      .openRoomChat(room.roomId)
      .then((x) => live && setInfo(x))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, room.roomId, roster, joined]);
  const all = useConversation(info?.conversationId ?? '');
  const mine = useConversation(info?.teamConversationId ?? '');
  if (!joined || !info) return null;
  const unread = (all?.unread ?? 0) + (mine?.unread ?? 0);
  const cid = team && info.teamConversationId ? info.teamConversationId : info.conversationId;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={unread ? `Open game chat, ${unread} unread` : 'Open game chat'}
        testID="room-chat-button"
        style={[styles.fab, { backgroundColor: c.accent, shadowColor: '#000' }, place]}
      >
        <Ionicons name="chatbubbles" size={26} color={c.onAccent} />
        {unread ? (
          <View style={[styles.badge, { backgroundColor: c.danger }]}>
            <Text variant="meta" style={styles.badgeText}>
              {unread > 99 ? '99+' : unread}
            </Text>
          </View>
        ) : null}
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <View style={styles.head}>
            <View style={[styles.grip, { backgroundColor: c.border }]} />
            <View style={styles.headRow}>
              <Text variant="heading" style={{ flex: 1 }}>
                Game chat
              </Text>
              <Pressable
                onPress={() => setOpen(false)}
                accessibilityLabel="Minimise chat"
                hitSlop={10}
              >
                <Ionicons name="chevron-down" size={24} color={c.textMuted} />
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ paddingTop: space.xs }}
            >
              {info.players.map((p) => (
                <Pressable
                  key={p.userId}
                  onPress={() => {
                    if (p.userId === selfId) return;
                    setOpen(false);
                    router.push(`/person/${p.userId}`);
                  }}
                  style={styles.player}
                >
                  <PersonAvatar
                    userId={p.userId}
                    name={nameOf(p.userId)}
                    size={36}
                    presence={false}
                  />
                  <View
                    style={[
                      styles.dot,
                      {
                        backgroundColor: p.away ? c.textSubtle : c.success,
                        borderColor: c.surface,
                      },
                    ]}
                  />
                  {p.host ? <Text style={styles.crown}>👑</Text> : null}
                </Pressable>
              ))}
            </ScrollView>
            {info.teamConversationId ? (
              <View style={styles.tabs}>
                {[false, true].map((t) => (
                  <Pressable
                    key={String(t)}
                    accessibilityRole="tab"
                    testID={t ? 'room-chat-team-tab' : 'room-chat-all-tab'}
                    onPress={() => setTeam(t)}
                    style={[
                      styles.tab,
                      { backgroundColor: team === t ? c.accent : c.surfaceSunken },
                    ]}
                  >
                    <Text variant="label" tone={team === t ? 'onAccent' : 'muted'}>
                      {t
                        ? ((info.team !== null ? info.teamNames[info.team] : null) ?? 'My team')
                        : 'Everyone'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
          <ChatBody
            key={cid}
            room={room}
            info={info}
            conversationId={cid}
            teamOnly={team && !!info.teamConversationId}
            onInfo={setInfo}
          />
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

function ChatBody({
  room,
  info,
  conversationId,
  teamOnly,
  onInfo,
}: {
  room: RoomView;
  info: RoomChatInfo;
  conversationId: string;
  teamOnly: boolean;
  onInfo: (i: RoomChatInfo) => void;
}) {
  const api = useGamesApi();
  const { engine, selfId } = useWorkspace();
  const nameOf = usePeople();
  const { theme } = useTheme();
  const c = theme.colors;
  const { messages: all } = useMessages(conversationId);
  const [text, setText] = useState('');
  const [picker, setPicker] = useState<string | null>(null);
  const [typers, setTypers] = useState<Record<string, number>>({});
  const scroll = useRef<ScrollViewInstance>(null);
  const typingSent = useRef(false);
  const muted = new Set(info.muted);
  const messages = all.filter(
    (m) => (m.messageType === 'text' || m.messageType === 'system') && !muted.has(m.senderId),
  );
  const newest = Math.max(0, ...all.map((m) => m.serverSeq ?? 0));
  useEffect(() => {
    if (newest > 0) void engine.markRead(conversationId, newest);
  }, [engine, conversationId, newest]);
  useEffect(
    () =>
      engine.onTyping((e) => {
        if (e.conversationId !== conversationId || e.userId === selfId) return;
        setTypers((t) => {
          const next = { ...t };
          if (e.typing) next[e.userId] = Date.now() + TYPING_TTL_MS;
          else delete next[e.userId];
          return next;
        });
      }),
    [engine, conversationId, selfId],
  );
  useEffect(() => {
    const t = setInterval(
      () =>
        setTypers((cur) =>
          Object.fromEntries(Object.entries(cur).filter(([, exp]) => exp > Date.now())),
        ),
      1000,
    );
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const typing = text.trim().length > 0;
    if (typing !== typingSent.current) {
      typingSent.current = typing;
      engine.setTyping(conversationId, typing);
    }
  }, [text, engine, conversationId]);

  const typing = Object.keys(typers)
    .filter((u) => !muted.has(u))
    .map((u) => nameOf(u).split(' ')[0]);
  const send = async (body: string) => {
    const t = body.trim();
    if (!t) return;
    const mentions = info.players
      .filter((p) => p.userId !== selfId && t.includes(`@${nameOf(p.userId)}`))
      .map((p) => p.userId);
    if (body === text) setText('');
    typingSent.current = false;
    engine.setTyping(conversationId, false);
    await engine.send(conversationId, t, { replyTo: null, mentions, files: [] });
  };
  const more = (m: LocalMessage) => {
    if (!m.messageId || m.senderId === selfId) return;
    const who = nameOf(m.senderId);
    Alert.alert(who, undefined, [
      { text: `Mention ${who.split(' ')[0]}`, onPress: () => setText((x) => `${x}@${who} `) },
      {
        text: 'Mute this player',
        onPress: () =>
          void api.muteInRoomChat(room.roomId, m.senderId, true).then(onInfo, () => undefined),
      },
      {
        text: 'Report message',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Report this message', 'Why are you reporting it?', [
            ...(['abuse', 'spam', 'cheating'] as const).map((reason) => ({
              text:
                reason === 'abuse'
                  ? 'Abusive or unkind'
                  : reason[0]!.toUpperCase() + reason.slice(1),
              onPress: () =>
                void api
                  .reportRoomChat(room.roomId, { messageId: m.messageId!, reason })
                  .then(() => Alert.alert('Thanks', 'Your workspace admins will review it.')),
            })),
            { text: 'Cancel', style: 'cancel' },
          ]),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.md, gap: space.sm }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        testID="room-chat-messages"
      >
        {!messages.length ? (
          <Text tone="muted" style={{ textAlign: 'center', marginTop: space.xl }}>
            {teamOnly
              ? 'Only your team sees this. Plan your next move here.'
              : 'Say hi! Everyone in this game sees messages here.'}
          </Text>
        ) : null}
        {messages.map((m) => {
          if (m.messageType === 'system')
            return (
              <Text key={m.clientId} variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
                {m.text}
              </Text>
            );
          const mine = m.senderId === selfId;
          const big = !m.deletedAt && EMOJI_ONLY.test(m.text.trim());
          return (
            <View key={m.clientId} style={[styles.msg, mine && { flexDirection: 'row-reverse' }]}>
              <PersonAvatar
                userId={m.senderId}
                name={nameOf(m.senderId)}
                size={26}
                openProfile={!mine}
              />
              <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
                <Text variant="meta" tone="muted">
                  {mine ? (
                    'You'
                  ) : (
                    <PersonLink userId={m.senderId} name={nameOf(m.senderId)}>
                      {nameOf(m.senderId).split(' ')[0]}
                    </PersonLink>
                  )}
                  {m.serverSeq == null && mine ? ' · sending' : ''}
                </Text>
                <Pressable
                  onLongPress={() => setPicker(picker === m.clientId ? null : m.clientId)}
                  onPress={() => more(m)}
                  style={
                    big
                      ? undefined
                      : [
                          styles.bubble,
                          {
                            backgroundColor: mine ? c.bubbleOwn : c.bubbleOther,
                            borderColor:
                              m.mentions.includes(selfId) && !mine ? c.warning : c.border,
                          },
                        ]
                  }
                >
                  {big ? (
                    <PopIn>
                      <Text style={{ fontSize: 36, lineHeight: 44 }}>{m.text}</Text>
                    </PopIn>
                  ) : (
                    <Text style={{ color: mine ? c.bubbleOwnText : c.text }}>
                      {m.deletedAt ? 'This message was deleted' : m.text}
                    </Text>
                  )}
                </Pressable>
                {m.reactions.length ? (
                  <View style={styles.reactRow}>
                    {m.reactions.map((r) => (
                      <Pressable
                        key={r.emoji}
                        onPress={() => void engine.toggleReaction(m.clientId, r.emoji)}
                        style={[
                          styles.reaction,
                          {
                            borderColor: r.mine ? c.accent : c.border,
                            backgroundColor: c.surfaceSunken,
                          },
                        ]}
                      >
                        <Text variant="meta">
                          {r.emoji} {r.count}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {picker === m.clientId ? (
                  <PopIn>
                    <View
                      style={[
                        styles.picker,
                        { backgroundColor: c.surfaceRaised, borderColor: c.border },
                      ]}
                    >
                      {REACTIONS.map((e) => (
                        <Pressable
                          key={e}
                          accessibilityLabel={`React ${e}`}
                          onPress={() => {
                            setPicker(null);
                            void engine.toggleReaction(m.clientId, e);
                          }}
                        >
                          <Text style={{ fontSize: 22 }}>{e}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </PopIn>
                ) : null}
              </View>
            </View>
          );
        })}
      </ScrollView>
      <View style={styles.typingRow}>
        {typing.length ? (
          <>
            <TypingDots color={c.textMuted} />
            <Text variant="meta" tone="muted">
              {typing.length === 1
                ? `${typing[0]} is typing…`
                : typing.length === 2
                  ? `${typing[0]} and ${typing[1]} are typing…`
                  : 'Several people are typing…'}
            </Text>
          </>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.xs, paddingHorizontal: space.md }}
        style={{ flexGrow: 0 }}
      >
        {GAME_QUICK_MESSAGES.map((q) => (
          <Pressable
            key={q}
            onPress={() => void send(q)}
            style={[styles.quick, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}
          >
            <Text variant="meta">{q}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={[styles.composer, { borderTopColor: c.border }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={teamOnly ? 'Message your team…' : 'Message players… (@ to mention)'}
          placeholderTextColor={c.textSubtle}
          maxLength={1000}
          multiline
          testID="room-chat-input"
          style={[
            styles.input,
            { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
          ]}
        />
        <Pressable
          onPress={() => void send(text)}
          disabled={!text.trim()}
          accessibilityLabel="Send"
          style={[styles.send, { backgroundColor: c.accent, opacity: text.trim() ? 1 : 0.4 }]}
        >
          <Ionicons name="send" size={18} color={c.onAccent} />
        </Pressable>
      </View>
    </View>
  );
}

/** Three bouncing dots (native driver: no JS work per frame). */
export function TypingDots({ color }: { color: string }) {
  const vals = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const loops = vals.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 160),
          Animated.timing(v, {
            toValue: 1,
            duration: 280,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(v, {
            toValue: 0,
            duration: 280,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.delay(320 - i * 160),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [vals]);
  return (
    <View style={{ flexDirection: 'row', gap: 3, alignItems: 'flex-end', height: 10 }}>
      {vals.map((v, i) => (
        <Animated.View
          key={i}
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: color,
            opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
            transform: [
              { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

function PopIn({ children }: { children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }).start();
  }, [v]);
  return <Animated.View style={{ transform: [{ scale: v }] }}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: space.lg,
    bottom: space.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    alignItems: 'center',
  },
  badgeText: { color: '#fff', fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: alpha('#000000', 0.2) },
  sheet: {
    height: '58%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  head: { paddingHorizontal: space.md, paddingTop: space.xs, gap: space.xs },
  grip: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  headRow: { flexDirection: 'row', alignItems: 'center' },
  player: { marginRight: space.sm, paddingTop: 6 },
  dot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
  },
  crown: { position: 'absolute', top: -4, left: 10, fontSize: 12 },
  tabs: { flexDirection: 'row', gap: space.xs, paddingBottom: space.xs },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: radius.pill },
  msg: { flexDirection: 'row', gap: space.xs, alignItems: 'flex-start' },
  bubble: {
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderWidth: 1,
  },
  reactRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  reaction: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 6 },
  picker: {
    flexDirection: 'row',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    marginTop: 4,
  },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 22,
    paddingHorizontal: space.md,
  },
  quick: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.xs,
    padding: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: space.xs,
  },
  input: {
    flex: 1,
    maxHeight: 96,
    minHeight: 38,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 8,
  },
  send: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
});
