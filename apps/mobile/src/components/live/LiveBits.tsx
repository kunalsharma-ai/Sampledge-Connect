import { Ionicons } from '@expo/vector-icons';
import {
  liveCount,
  liveReactionEmoji,
  liveReactionLabel,
  liveTopReactions,
  type LiveAudience,
  type LiveCategory,
  type LiveReaction,
  type LiveReactionCounts,
  type LiveSummary,
  liveDuration,
} from '@sampledge/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  useLeft,
  useLivePicture,
  useLiveQueued,
  useSince,
  type LiveRoom,
} from '../../state/useLive';
import { useOnline } from '../../state/useWorld';
import { weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmojiArt } from '../creative/EmojiArt';
import { Text } from '../Text';

export type IconName = keyof typeof Ionicons.glyphMap;

/** The same looks as the web (components/live/live-ui.tsx). White reads on every stop. */
export const CATEGORY_LOOK: Record<LiveCategory, [string, string]> = {
  social: ['#893601', '#E0245E'],
  entertainment: ['#C2185B', '#FF8A5C'],
  educational: ['#07794F', '#38A775'],
  business: ['#1C4334', '#058356'],
  gaming: ['#075235', '#FDC943'],
  events: ['#B23A00', '#F9A825'],
  discussion: ['#2E5E3E', '#7CB342'],
  interview: ['#8E3B46', '#E07A5F'],
  webinar: ['#123D2D', '#008858'],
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

/** A button over the video, or in "More" when there is no room for it. */
export interface StageTool {
  icon: IconName;
  /** Read out: what pressing it does. */
  label: string;
  /** Its name, under the button. */
  caption?: string;
  /** How many wait for you behind it. */
  count?: number;
  onPress: () => void;
  off?: boolean;
  danger?: boolean;
}
/** A round button over the video. */
export function StageButton({ icon, label, caption, count, onPress, off, danger }: StageTool) {
  const button = (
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
      <Ionicons name={icon} size={21} color={off ? '#0a1711' : '#fff'} />
      {count ? (
        <View style={styles.count}>
          <Text style={styles.countText}>{count > 99 ? '99+' : count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
  return caption ? (
    <View style={{ alignItems: 'center', gap: 3, width: 56 }}>
      {button}
      <Text
        numberOfLines={1}
        accessible={false}
        importantForAccessibility="no"
        style={styles.caption}
      >
        {caption}
      </Text>
    </View>
  ) : (
    button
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
      {icon ? <Ionicons name={icon} size={15} color={main ? '#0a1711' : '#fff'} /> : null}
      {title ? (
        <Text variant="label" style={{ color: main ? '#0a1711' : '#fff' }}>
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

/** Said over the video without covering it, with what can be done about it. */
export function StageHint({
  children,
  action,
}: {
  children: string;
  action?: { title: string; onPress: () => void };
}) {
  return (
    <View style={styles.hint} accessibilityLiveRegion="polite" testID="live-hint">
      <Text variant="label" style={{ color: '#1b1200', flexShrink: 1 }}>
        {children}
      </Text>
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" style={styles.hintButton}>
          <Text variant="label" style={{ color: '#fff' }}>
            {action.title}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** What a host needs to know while the connection is gone: how long the viewers wait. */
export function Dropped({ lostAt, graceSeconds }: { lostAt: string | null; graceSeconds: number }) {
  const left = useLeft(
    lostAt ? new Date(Date.parse(lostAt) + graceSeconds * 1000).toISOString() : null,
  );
  return (
    <StageNote icon="cloud-offline-outline">
      {left
        ? `Your connection dropped. Reconnecting. Your viewers are waiting; the broadcast stays open for ${left} more seconds.`
        : 'Your connection dropped. Reconnecting. If the broadcast has ended by now, you see its numbers when you are back.'}
    </StageNote>
  );
}

/** Told before viewers complain, with the one thing that helps. */
export function WeakHost({ camOn, camOff }: { camOn: boolean; camOff: () => void }) {
  return camOn ? (
    <StageHint action={{ title: 'Send sound only', onPress: camOff }}>
      Your connection is weak. Viewers get a smaller picture.
    </StageHint>
  ) : (
    <StageHint>Your connection is weak. Only your sound is sent.</StageHint>
  );
}

/** What still works without a connection, and what was changed here and waits for one. */
export function LiveOffline() {
  const c = useTheme().theme.colors;
  const online = useOnline();
  const waiting = useLiveQueued();
  if (online) return null;
  return (
    <View
      style={[styles.offline, { backgroundColor: c.surface, borderColor: c.border }]}
      testID="live-offline"
    >
      <Text variant="bodyStrong">You’re offline</Text>
      <Text variant="meta" tone="muted">
        Plans, rooms and your own numbers are as you last saw them. You can plan, register and
        write; it is sent when you are connected again.
      </Text>
      {waiting.map((a, i) => (
        <Text key={i} variant="label">
          {a.label}, waiting for a connection
        </Text>
      ))}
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

/** A reaction as its 3D picture; the plain emoji when that can't load. */
export function ReactionArt({ kind, size }: { kind: LiveReaction; size: number }) {
  return <EmojiArt emoji={liveReactionEmoji(kind)} style="3d" size={size} />;
}
/** What people sent, most used first. */
export function ReactionChips({ counts }: { counts: LiveReactionCounts }) {
  const { theme } = useTheme();
  const top = liveTopReactions(counts, 10);
  if (!top.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {top.map(([k, n]) => (
        <View
          key={k}
          accessible
          accessibilityLabel={`${liveReactionLabel(k)}, ${n}`}
          style={[styles.chip, { backgroundColor: theme.colors.surfaceRaised }]}
        >
          <ReactionArt kind={k} size={18} />
          <Text variant="label">{liveCount(n)}</Text>
        </View>
      ))}
    </View>
  );
}
/** At most this many at once, however many people tap. */
const MAX_FLOATING = 24;

function Floating({
  kind,
  x,
  delay,
  size,
  onDone,
}: {
  kind: LiveReaction;
  x: number;
  delay: number;
  size: number;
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
    <Animated.View
      style={{
        position: 'absolute',
        bottom: 0,
        right: x,
        opacity: v.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -260] }) },
          { translateX: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 14, -10] }) },
        ],
      }}
    >
      <ReactionArt kind={kind} size={size} />
    </Animated.View>
  );
}

/** Reactions rising over the video; none move when the phone asks for less motion. */
export function FloatingReactions({ listen }: { listen: LiveRoom['onReactions'] }) {
  const { motion } = useTheme();
  const [items, setItems] = useState<
    { id: number; kind: LiveReaction; x: number; delay: number; size: number }[]
  >([]);
  const next = useRef(0);
  const still = !motion.base;
  useEffect(() => {
    if (still) return;
    return listen((counts: LiveReactionCounts) => {
      const add = (Object.entries(counts) as [LiveReaction, number][]).flatMap(([k, n]) =>
        Array.from({ length: Math.min(n, 6) }, () => ({
          id: next.current++,
          kind: k,
          size: 28 + Math.random() * 16,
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
      <ReactionChips counts={s.reactions} />
    </View>
  );
}

export const styles = StyleSheet.create({
  hint: {
    position: 'absolute',
    top: 190,
    alignSelf: 'center',
    zIndex: 5,
    maxWidth: '92%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    backgroundColor: '#F9A825',
  },
  hintButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#1b1200',
  },
  offline: { gap: 4, padding: space.md, borderRadius: radius.lg, borderWidth: 1 },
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
  pillText: { color: '#fff', fontWeight: weights.semibold, fontSize: 12, lineHeight: 15 },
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
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 14,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  caption: { color: '#fff', fontWeight: weights.medium, fontSize: 11, lineHeight: 14 },
  count: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#F9A825',
  },
  countText: { color: '#1b1200', fontWeight: weights.bold, fontSize: 11, lineHeight: 14 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '30%', borderRadius: radius.md, padding: space.md, gap: 2 },
});
