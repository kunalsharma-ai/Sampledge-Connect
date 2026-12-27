import { Ionicons } from '@expo/vector-icons';
import {
  LIVE_COMMENT_MAX,
  LIVE_REACTIONS,
  liveCount,
  type LiveAudience,
  type LiveCategory,
  type LiveComment,
  type LiveReaction,
  type LiveReactionCounts,
  type LiveSummary,
  liveDuration,
} from '@sampledge/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useLivePicture, useSince, type LiveRoom } from '../../state/useLive';
import { fonts, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { netErrorText } from '../NetworkBits';
import { Text } from '../Text';

export type IconName = keyof typeof Ionicons.glyphMap;

/** The same looks as the web (components/live/live-ui.tsx). White reads on every stop. */
export const CATEGORY_LOOK: Record<LiveCategory, [string, string]> = {
  social: ['#7A1FA2', '#E0245E'],
  entertainment: ['#C2185B', '#FF8A5C'],
  educational: ['#1565C0', '#26A69A'],
  business: ['#0F3D5E', '#3F72AF'],
  gaming: ['#4527A0', '#00ACC1'],
  events: ['#B23A00', '#F9A825'],
  discussion: ['#2E5E3E', '#7CB342'],
  interview: ['#8E3B46', '#E07A5F'],
  webinar: ['#1A237E', '#5C6BC0'],
};
export const AUDIENCE_ICON: Record<LiveAudience, IconName> = {
  public: 'globe-outline',
  followers: 'people-outline',
  connections: 'person-outline',
  colleagues: 'business-outline',
  group: 'people-circle-outline',
  private: 'lock-closed-outline',
};
const RED = '#D81B4A';

export function LiveBadge() {
  return (
    <View style={[styles.pill, { backgroundColor: RED }]}>
      <View style={styles.dot} />
      <Text style={styles.pillText}>LIVE</Text>
    </View>
  );
}
export function Viewers({ n }: { n: number }) {
  return (
    <View style={styles.pill} accessible accessibilityLabel={`${n} watching`}>
      <Ionicons name="eye" size={13} color="#fff" />
      <Text style={styles.pillText}>{liveCount(n)}</Text>
    </View>
  );
}
export function Since({ at }: { at: string | null }) {
  const s = useSince(at);
  return at ? (
    <View style={styles.pill}>
      <Text style={styles.pillText}>{liveDuration(s)}</Text>
    </View>
  ) : null;
}

/** The broadcast's last picture, its cover, or the colours of its category. */
export function LiveCover({
  live,
  dim,
}: {
  live: {
    category: LiveCategory;
    liveId?: string;
    path?: string;
    thumbAt?: string | null;
    hasCover: boolean;
  };
  dim?: boolean;
}) {
  const source = useLivePicture(live);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <LinearGradient colors={CATEGORY_LOOK[live.category]} style={StyleSheet.absoluteFill}>
      {source && failed !== source.uri ? (
        <Image
          source={source}
          onError={() => setFailed(source.uri)}
          style={[StyleSheet.absoluteFill, dim && { opacity: 0.6 }]}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
    </LinearGradient>
  );
}

/** A round button over the video. */
export function StageButton({
  icon,
  label,
  onPress,
  off,
  danger,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  off?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [
        styles.round,
        off && { backgroundColor: '#fff' },
        danger && { backgroundColor: RED },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Ionicons name={icon} size={21} color={off ? '#0b1220' : '#fff'} />
    </Pressable>
  );
}

/** Something going on, over the video. */
export function StageCard({ children, gold }: { children: ReactNode; gold?: boolean }) {
  return (
    <View
      style={[styles.card, gold && { borderColor: '#F9A825' }]}
      accessibilityLiveRegion="polite"
    >
      {children}
    </View>
  );
}
/** A small button on such a card. */
export function StagePill({
  title,
  icon,
  onPress,
  main,
  disabled,
  label,
}: {
  title?: string;
  icon?: IconName;
  onPress: () => void;
  /** The one most people want. */
  main?: boolean;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={6}
      style={({ pressed }) => [
        styles.stagePill,
        main && { backgroundColor: '#fff' },
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={15} color={main ? '#0b1220' : '#fff'} /> : null}
      {title ? (
        <Text variant="label" style={{ color: main ? '#0b1220' : '#fff' }}>
          {title}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** A short message in the middle of the video. */
export function StageNote({ icon, children }: { icon?: IconName; children: ReactNode }) {
  return (
    <View style={styles.noteWrap} pointerEvents="box-none">
      <View style={styles.note} accessibilityLiveRegion="polite">
        {icon ? <Ionicons name={icon} size={24} color="#fff" /> : null}
        {typeof children === 'string' ? (
          <Text style={{ color: '#fff', textAlign: 'center' }}>{children}</Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

/** A list of choices from the bottom (phones and the web preview alike). */
export function LiveSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close"
      />
      <View style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        <ScrollView
          contentContainerStyle={{ gap: space.md }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}
export function SheetRow({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const { theme } = useTheme();
  const color = danger ? theme.colors.danger : theme.colors.text;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.sheetRow}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={{ color, flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

const EMOJI = Object.fromEntries(LIVE_REACTIONS.map((r) => [r.id, r.emoji])) as Record<
  LiveReaction,
  string
>;
/** At most this many at once, however many people tap. */
const MAX_FLOATING = 18;

function Floating({
  emoji,
  x,
  delay,
  onDone,
}: {
  emoji: string;
  x: number;
  delay: number;
  onDone: () => void;
}) {
  const v = useRef(new Animated.Value(0)).current;
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 2_400,
      delay,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(() => done.current());
  }, [v, delay]);
  return (
    <Animated.Text
      style={{
        position: 'absolute',
        bottom: 0,
        right: x,
        fontSize: 28,
        opacity: v.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -260] }) },
          { translateX: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 14, -10] }) },
        ],
      }}
    >
      {emoji}
    </Animated.Text>
  );
}

/** Reactions rising over the video; none move when the phone asks for less motion. */
export function FloatingReactions({ listen }: { listen: LiveRoom['onReactions'] }) {
  const { motion } = useTheme();
  const [items, setItems] = useState<{ id: number; emoji: string; x: number; delay: number }[]>([]);
  const next = useRef(0);
  const still = !motion.base;
  useEffect(() => {
    if (still) return;
    return listen((counts: LiveReactionCounts) => {
      const add = (Object.entries(counts) as [LiveReaction, number][]).flatMap(([k, n]) =>
        Array.from({ length: Math.min(n, 6) }, () => ({
          id: next.current++,
          emoji: EMOJI[k],
          x: Math.random() * 56,
          delay: n > 1 ? Math.random() * 900 : 0,
        })),
      );
      if (add.length) setItems((have) => [...have, ...add].slice(-MAX_FLOATING));
    });
  }, [listen, still]);
  return (
    <View
      pointerEvents="none"
      style={styles.floating}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {items.map((i) => (
        <Floating
          key={i.id}
          {...i}
          onDone={() => setItems((have) => have.filter((x) => x.id !== i.id))}
        />
      ))}
    </View>
  );
}

/** Newest at the bottom; it stays where you are while you read older ones. */
export function LiveComments({
  room,
  onPick,
  height,
}: {
  room: LiveRoom;
  onPick: (c: LiveComment) => void;
  height: number;
}) {
  const mods = room.live?.moderatorIds ?? [];
  const list = [...room.comments].reverse();
  return (
    <FlatList
      inverted
      data={list}
      keyExtractor={(c) => c.commentId}
      style={{ maxHeight: height }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 60 }}
      onEndReached={() => void room.loadMore().catch(() => undefined)}
      renderItem={({ item: c }) => (
        <Pressable
          onPress={() => onPick(c)}
          accessibilityRole="button"
          accessibilityLabel={`${c.author.displayName}: ${c.text}`}
          accessibilityHint="Reply and more"
          style={styles.comment}
        >
          <Avatar name={c.author.displayName} uri={c.author.avatarUrl} size={28} />
          <View style={styles.bubble}>
            {c.replyTo ? (
              <Text variant="meta" numberOfLines={1} style={{ color: '#d7dbe4' }}>
                ↩ {c.replyTo.name}: {c.replyTo.text}
              </Text>
            ) : null}
            <Text variant="meta" style={{ color: '#fff', fontFamily: fonts.semibold }}>
              {c.author.displayName}
              {c.isHost ? '  HOST' : mods.includes(c.author.userId) ? '  MODERATOR' : ''}
              <Text variant="meta" style={{ color: '#d7dbe4' }}>
                {'  '}
                {new Date(c.createdAt).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </Text>
            </Text>
            <Text style={{ color: '#fff' }}>{c.text}</Text>
          </View>
        </Pressable>
      )}
    />
  );
}

export function LiveComposer({
  room,
  replyTo,
  onReplyDone,
}: {
  room: LiveRoom;
  replyTo: LiveComment | null;
  onReplyDone: () => void;
}) {
  const live = room.live!;
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const off = !live.isHost && !live.allow.comments;
  const muted = !live.isHost && !!live.mutedUntil;
  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setError(null);
    try {
      await room.say(t, replyTo);
      setText('');
      onReplyDone();
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 6 }}>
      {replyTo ? (
        <Pressable
          onPress={onReplyDone}
          accessibilityRole="button"
          accessibilityLabel="Don’t reply"
          style={[styles.pill, { alignSelf: 'flex-start' }]}
        >
          <Text style={styles.pillText}>Reply to {replyTo.author.displayName}</Text>
          <Ionicons name="close" size={14} color="#fff" />
        </Pressable>
      ) : null}
      {error ? (
        <Text variant="label" style={styles.error} accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      {more ? (
        <View style={styles.reactions}>
          {LIVE_REACTIONS.map((r) => (
            <Pressable
              key={r.id}
              onPress={() => room.react(r.id)}
              accessibilityRole="button"
              accessibilityLabel={r.label}
              style={styles.reaction}
            >
              <Text style={{ fontSize: 24, lineHeight: 30 }}>{r.emoji}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.row}>
        <View style={styles.inputWrap}>
          <TextInput
            value={text}
            onChangeText={setText}
            editable={!off && !muted}
            maxLength={LIVE_COMMENT_MAX}
            placeholder={
              off
                ? 'Comments are off'
                : muted
                  ? 'The host stopped your comments'
                  : live.slowModeSeconds && !live.isHost
                    ? `One comment every ${live.slowModeSeconds} s`
                    : 'Say something nice'
            }
            placeholderTextColor="#c3c9d6"
            accessibilityLabel="Write a comment"
            returnKeyType="send"
            onSubmitEditing={() => void send()}
            submitBehavior="submit"
            style={styles.input}
          />
          {text.trim() ? (
            <Pressable
              onPress={() => void send()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Send comment"
              hitSlop={8}
            >
              <Ionicons name="send" size={20} color="#fff" />
            </Pressable>
          ) : null}
        </View>
        {live.allow.reactions && !live.isHost ? (
          <>
            <Pressable
              onPress={() => room.react('heart')}
              accessibilityRole="button"
              accessibilityLabel="Send a heart"
              style={styles.round}
            >
              <Text style={{ fontSize: 21, lineHeight: 27 }}>❤️</Text>
            </Pressable>
            <StageButton
              icon={more ? 'close' : 'happy-outline'}
              label={more ? 'Fewer reactions' : 'More reactions'}
              onPress={() => setMore(!more)}
            />
          </>
        ) : null}
      </View>
    </View>
  );
}

export function SummaryCard({ s }: { s: LiveSummary }) {
  const tiles: [string, string][] = [
    ['People watched', liveCount(s.uniqueViewers)],
    ['Most at once', liveCount(s.peakViewers)],
    ['Length', liveDuration(s.durationSeconds)],
    ['Average watch time', liveDuration(s.averageWatchSeconds)],
    ['Comments', liveCount(s.comments)],
    ['Reactions', liveCount(s.reactionTotal)],
    ['New followers', liveCount(s.newFollowers)],
    ['Questions', liveCount(s.questions)],
    ['Guests on screen', liveCount(s.guests)],
    ['Voted in polls', liveCount(s.pollVoters)],
    ...(s.replayId
      ? ([['Watched the replay', liveCount(s.replayViews)]] as [string, string][])
      : []),
  ];
  const { theme } = useTheme();
  return (
    <View style={styles.tiles}>
      {tiles.map(([label, value]) => (
        <View
          key={label}
          accessible
          style={[styles.tile, { backgroundColor: theme.colors.surfaceRaised }]}
        >
          <Text variant="heading">{value}</Text>
          <Text variant="meta" tone="muted">
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export const styles = StyleSheet.create({
  card: {
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(20,26,42,0.95)',
    padding: 12,
  },
  stagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    borderRadius: 17,
    paddingHorizontal: 13,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pillText: { color: '#fff', fontFamily: fonts.semibold, fontSize: 12, lineHeight: 15 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(20,24,34,0.72)',
  },
  noteWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  note: {
    maxWidth: 300,
    gap: space.sm,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.72)',
    borderRadius: radius.lg,
    padding: space.lg,
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    paddingBottom: 36,
    gap: space.md,
    maxHeight: '75%',
  },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
  floating: { position: 'absolute', right: 16, bottom: 130, width: 90, height: 300 },
  comment: { flexDirection: 'row', gap: 8, paddingVertical: 4, paddingRight: 40 },
  bubble: {
    flexShrink: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  error: {
    color: '#fff',
    backgroundColor: 'rgba(160,20,50,0.92)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  reactions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(20,24,34,0.85)',
    borderRadius: 24,
    padding: 4,
  },
  reaction: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 14,
  },
  input: { flex: 1, color: '#fff', fontFamily: fonts.regular, fontSize: 15, paddingVertical: 8 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '30%', borderRadius: radius.md, padding: space.md, gap: 2 },
});
