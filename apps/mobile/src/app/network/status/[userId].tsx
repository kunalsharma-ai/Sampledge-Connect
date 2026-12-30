import { Ionicons } from '@expo/vector-icons';
import {
  STATUS_PHOTO_SECONDS,
  STATUS_QUICK_REACTIONS,
  uuidv7,
  type AvatarStickerMessage,
  type Connection,
  type NetworkStatus,
  type StatusComment,
  type StatusFeed,
  type StatusViewerEntry,
} from '@sampledge/contracts';
import { STATUS_RINGS } from '@sampledge/design-tokens';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AvatarStickerComment, AvatarStickerStrip } from '../../../components/AvatarStickerStrip';
import { Avatar } from '../../../components/Avatar';
import { Empty, QueuedTag } from '../../../components/NetworkBits';
import { RingChip, StatusRing, statusFontStyle as fontOf } from '../../../components/StatusRing';
import { StudioView } from '../../../components/studio/StudioView';
import { Text } from '../../../components/Text';
import { confirmThen } from '../../../lib/confirm';
import { trackStatusComplete } from '../../../lib/insights';
import { LOCAL_STATUS, STATUS_GRADIENT, audienceWords } from '../../../lib/network';
import { StatusTimer } from '../../../components/StatusTimer';
import { useWorkspace } from '../../../state/AppProvider';
import { useNet, useStatusFeed } from '../../../state/useNetwork';
import { weights, radius, space } from '../../../theme/themes';

type Sheet = 'comments' | 'activity' | 'share' | null;

const timedMs = (s: NetworkStatus) =>
  s.design
    ? s.design.duration
    : s.kind === 'text'
      ? Math.min(12_000, Math.max(5_000, s.text.length * 60))
      : STATUS_PHOTO_SECONDS * 1000;
/** Text status size: short words big, long ones smaller so they fit the card. */
export function statusTextSize(text: string): { fontSize: number; lineHeight: number } {
  const n = text.length;
  const fontSize = n <= 40 ? 32 : n <= 100 ? 26 : n <= 220 ? 22 : 18;
  return { fontSize, lineHeight: Math.round(fontSize * 1.3) };
}
/** How long a photo, video or voice may take to arrive before we offer Retry. */
const LOAD_TIMEOUT_MS = 30_000;
type LoadState = 'loading' | 'ready' | 'failed';
const fmt = (ms: number) => {
  const t = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/** People to play through, like WhatsApp: everyone new (or everyone seen) in rail order. */
function queueFor(feed: StatusFeed, start: string): string[] {
  if (start === 'me') return ['me'];
  const opened = feed.people.find((p) => p.person.userId === start);
  if (!opened) return [start];
  return feed.people.filter((p) => p.unseen > 0 === opened.unseen > 0).map((p) => p.person.userId);
}

/**
 * Status viewer, WhatsApp/Instagram style: tap right or left for next or previous, hold to
 * pause, swipe sideways for the next or previous person, swipe down to close. Seeing one is
 * recorded (queued offline). Others: react, like, comment, share, reply privately. Yours: who
 * viewed it (with their likes and reactions), comments, edit and delete.
 */
export default function StatusViewer() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const insets = useSafeAreaInsets();
  const { engine } = useWorkspace();
  const { feed, loading, refresh } = useStatusFeed();

  const [queue, setQueue] = useState<string[] | null>(null);
  const [who, setWho] = useState(userId);
  useEffect(() => {
    if (!queue && feed) setQueue(queueFor(feed, userId));
  }, [feed, queue, userId]);
  const listOf = useCallback(
    (id: string): NetworkStatus[] =>
      !feed
        ? []
        : id === 'me'
          ? feed.mine
          : (feed.people.find((g) => g.person.userId === id)?.statuses ?? []),
    [feed],
  );
  const statuses = listOf(who);
  const mine = who === 'me';
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => {
    if (index === null && statuses.length)
      setIndex(Math.max(0, mine ? 0 : statuses.findIndex((s) => !s.viewedByMe)));
  }, [index, statuses, mine]);
  const i = Math.min(index ?? 0, Math.max(0, statuses.length - 1));
  const s = statuses[i];

  const [held, setHeld] = useState(false);
  const [manual, setManual] = useState(false);
  const [typing, setTyping] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [edit, setEdit] = useState<{
    text: string;
    allowReplies: boolean;
    allowComments: boolean;
  } | null>(null);
  const [muted, setMuted] = useState(false);
  // The current bar moves on the UI thread: setting React state 20 times a second re-drew the
  // whole viewer (video included) and made it stutter and hang on slower phones.
  const progress = useSharedValue(0);
  // Loading state per status (missing = loading; text is always ready) and retry count.
  const [load, setLoad] = useState<Record<string, 'ready' | 'failed'>>({});
  const [attempt, setAttempt] = useState<Record<string, number>>({});
  // Keep the first link we got for each file: feed refreshes hand out links again, and a new
  // link made the video and voice players start over.
  const pinned = useRef(new Map<string, string>());
  const urlOf = useCallback((x: NetworkStatus | undefined) => {
    if (!x?.media) return null;
    const k = x.media.attachmentId;
    if (!pinned.current.has(k)) pinned.current.set(k, x.media.url);
    return pinned.current.get(k)!;
  }, []);
  const loadState: LoadState = !s
    ? 'loading'
    : s.kind === 'text' || !s.media
      ? 'ready'
      : (load[s.statusId] ?? 'loading');
  const markLoad = useCallback(
    (id: string, v: 'ready' | 'failed') => setLoad((l) => (l[id] === v ? l : { ...l, [id]: v })),
    [],
  );
  const [local, setLocal] = useState<Record<string, { liked?: boolean; reaction?: string | null }>>(
    {},
  );
  const [floating, setFloating] = useState<{ id: number; emoji: string }[]>([]);
  const [reply, setReply] = useState('');
  const [sent, setSent] = useState(false);
  const paused = held || manual || typing || sheet !== null || edit !== null;

  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), []);
  const goPerson = useCallback(
    (dir: 1 | -1) => {
      const q = queue ?? [who];
      const at = q.indexOf(who);
      for (let k = at + dir; k >= 0 && k < q.length; k += dir) {
        const l = listOf(q[k]!);
        if (l.length) {
          setWho(q[k]!);
          setIndex(
            dir === 1
              ? Math.max(
                  0,
                  l.findIndex((x) => !x.viewedByMe),
                )
              : l.length - 1,
          );
          return;
        }
      }
      if (dir === 1) close();
    },
    [queue, who, listOf, close],
  );
  const next = useCallback(
    () => (i < statuses.length - 1 ? setIndex(i + 1) : goPerson(1)),
    [i, statuses.length, goPerson],
  );
  // Watched to its end by itself (tapping on doesn't count): completion in Analytics & Insights.
  const finished = useCallback(() => {
    if (s && !mine) trackStatusComplete(s.statusId);
    next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.statusId, mine, next]);
  const prev = useCallback(() => (i > 0 ? setIndex(i - 1) : goPerson(-1)), [i, goPerson]);

  // Seen: recorded once per status (your own too: your ring stops showing as new).
  const marked = useRef(new Set<string>());
  useEffect(() => {
    progress.value = 0;
    if (!s || s.viewedByMe || marked.current.has(s.statusId)) return;
    marked.current.add(s.statusId);
    void engine.netAct({
      method: 'PUT',
      path: `/v1/network/statuses/${s.statusId}/view`,
      label: `Seeing ${s.author.displayName}’s status`,
      scopes: [],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.statusId]);

  // Photo and text: a timer. Video and voice: their own clock (reported by the players).
  const elapsed = useRef(0);
  useEffect(() => {
    elapsed.current = 0;
  }, [s?.statusId]);
  const failed = loadState === 'failed';
  const timed = !!s && (failed || (s.kind !== 'video' && s.kind !== 'audio'));
  const waiting = s?.kind === 'image' && loadState === 'loading';
  useEffect(() => {
    if (!s || !timed || paused || waiting) return;
    const t = setInterval(() => {
      elapsed.current += 50;
      const f = elapsed.current / timedMs(s);
      progress.value = Math.min(1, f);
      if (f >= 1) {
        // A file that never arrived is skipped, not watched.
        if (failed) next();
        else finished();
      }
    }, 50);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.statusId, timed, failed, paused, waiting, next, finished]);
  const onPos = useCallback(
    (p: { t: number; d: number }) => {
      if (p.d > 0) progress.value = Math.min(1, p.t / p.d);
    },
    [progress],
  );
  // Never hang on a file that doesn't arrive.
  useEffect(() => {
    if (!s || loadState !== 'loading') return;
    const id = s.statusId;
    const t = setTimeout(() => markLoad(id, 'failed'), LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [s, loadState, markLoad, attempt]);
  // Fetch the next photo while this status plays, so it opens at once.
  const upNext = useMemo(() => {
    if (i < statuses.length - 1) return statuses[i + 1];
    const q = queue ?? [];
    for (let k = q.indexOf(who) + 1; k >= 1 && k < q.length; k++) {
      const l = listOf(q[k]!);
      if (l.length)
        return l[
          Math.max(
            0,
            l.findIndex((x) => !x.viewedByMe),
          )
        ];
    }
    return undefined;
  }, [i, statuses, queue, who, listOf]);
  const nextUrl = urlOf(upNext);
  useEffect(() => {
    if (nextUrl && upNext?.kind === 'image' && /^https?:/.test(nextUrl))
      void Image.prefetch(nextUrl).catch(() => undefined);
  }, [nextUrl, upNext?.kind]);

  // Tap, hold, swipe.
  const width = useRef(1);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => setHeld(true),
        onPanResponderRelease: (e, g) => {
          setHeld(false);
          const dt =
            Date.now() -
            (e.nativeEvent.timestamp -
              (g as unknown as { _accountsForMovesUpTo?: number })._accountsForMovesUpTo! || 0);
          void dt;
          if (g.dy > 90 && Math.abs(g.dy) > Math.abs(g.dx)) return close();
          if (Math.abs(g.dx) > 70) return goPerson(g.dx < 0 ? 1 : -1);
          if (Math.abs(g.dx) < 10 && Math.abs(g.dy) < 10 && !holdLong.current) {
            if (e.nativeEvent.locationX < width.current / 3) prev();
            else next();
          }
        },
        onPanResponderTerminate: () => setHeld(false),
      }),
    [close, goPerson, next, prev],
  );
  // A press longer than 250 ms is a hold (pause), not a tap.
  const holdLong = useRef(false);
  useEffect(() => {
    if (!held) return;
    holdLong.current = false;
    const t = setTimeout(() => (holdLong.current = true), 250);
    return () => clearTimeout(t);
  }, [held]);

  if (!s)
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        {loading ? (
          <ActivityIndicator color="#fff" style={{ marginTop: 80 }} />
        ) : (
          <Empty
            icon="radio-outline"
            title="No status right now"
            body="Status updates disappear after a while."
          />
        )}
        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={[styles.close, { top: insets.top + space.md }]}
        >
          <Ionicons name="close" size={26} color="#fff" />
        </Pressable>
      </View>
    );

  const tone = s.private ? 'private' : s.kind;
  const localStatus = s.statusId.startsWith(LOCAL_STATUS);
  const me = { liked: s.likedByMe, reaction: s.myReaction, ...local[s.statusId] };
  const burst = (emoji: string) => {
    const id = Date.now() + Math.random();
    setFloating((f) => [...f, { id, emoji }]);
    setTimeout(() => setFloating((f) => f.filter((x) => x.id !== id)), 1400);
  };
  const like = () => {
    const liked = !me.liked;
    setLocal((l) => ({ ...l, [s.statusId]: { ...l[s.statusId], liked } }));
    if (liked) burst('❤️');
    void engine.netAct({
      method: liked ? 'PUT' : 'DELETE',
      path: `/v1/network/statuses/${s.statusId}/like`,
      label: liked ? 'Like status' : 'Unlike status',
      scopes: ['statuses'],
    });
  };
  const react = (emoji: string) => {
    const reaction = me.reaction === emoji ? null : emoji;
    setLocal((l) => ({ ...l, [s.statusId]: { ...l[s.statusId], reaction } }));
    if (reaction) burst(reaction);
    void engine.netAct({
      method: reaction ? 'PUT' : 'DELETE',
      path: `/v1/network/statuses/${s.statusId}/reaction`,
      ...(reaction ? { body: { emoji: reaction } } : {}),
      label: 'React to status',
      scopes: ['statuses'],
    });
  };
  const sendReply = () => {
    const text = reply.trim();
    if (!text) return;
    void engine.netAct({
      method: 'POST',
      path: `/v1/network/statuses/${s.statusId}/reply`,
      body: { clientMessageId: uuidv7(), text },
      label: `Reply to ${s.author.displayName}`,
      scopes: [],
    });
    setReply('');
    setSent(true);
  };
  const reactionsTotal = (s.reactions ?? []).reduce((n, r) => n + r.count, 0);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.bars}>
        {statuses.map((x, n) => (
          <View key={x.statusId} style={styles.barTrack}>
            <LinearGradient
              colors={
                STATUS_RINGS[x.private ? 'private' : x.kind].stops as unknown as [
                  string,
                  string,
                  ...string[],
                ]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ height: '100%', width: `${n < i ? 100 : 0}%` }}
            />
            {n === i ? (
              <CurrentBar progress={progress} colors={x.private ? 'private' : x.kind} />
            ) : null}
          </View>
        ))}
      </View>
      <View style={styles.head}>
        <Pressable
          onPress={() =>
            router.replace({
              pathname: mine ? '/person/[id]' : '/network/person/[id]',
              params: { id: s.author.userId },
            })
          }
          accessibilityRole="button"
          accessibilityLabel={`Open ${s.author.displayName}’s profile`}
          testID="status-author"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
        >
          <StatusRing statuses={[s]} size={34} badge={false}>
            <Avatar name={s.author.displayName} uri={s.author.avatarUrl} size={34} />
          </StatusRing>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" style={styles.white} numberOfLines={1}>
              {mine ? 'My status' : s.author.displayName}
            </Text>
            <Text variant="meta" style={styles.dim} numberOfLines={1}>
              {s.private ? '🔒 ' : ''}
              {audienceWords(s)}
              {s.editedAt ? ' · edited' : ''}
            </Text>
          </View>
        </Pressable>
        {/* Time left, in the corner: never over the photo, video or words. */}
        <StatusTimer status={s} />
        {localStatus ? <QueuedTag /> : <RingChip tone={tone} />}
        <Pressable
          onPress={() => setManual(!manual)}
          accessibilityRole="button"
          accessibilityLabel={manual ? 'Play' : 'Pause'}
          hitSlop={8}
        >
          <Ionicons name={manual ? 'play' : 'pause'} size={20} color="#fff" />
        </Pressable>
        {s.kind === 'video' || s.kind === 'audio' ? (
          <Pressable
            onPress={() => setMuted(!muted)}
            accessibilityRole="button"
            accessibilityLabel={muted ? 'Unmute' : 'Mute'}
            hitSlop={8}
          >
            <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={20} color="#fff" />
          </Pressable>
        ) : null}
        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={10}
        >
          <Ionicons name="close" size={26} color="#fff" />
        </Pressable>
      </View>

      <View
        style={styles.stage}
        onLayout={(e) => (width.current = e.nativeEvent.layout.width)}
        {...pan.panHandlers}
        accessibilityLabel="Tap right for next, left for previous, hold to pause"
      >
        <Animated.View
          key={s.statusId}
          entering={FadeIn.duration(200)}
          exiting={FadeOut.duration(120)}
          style={StyleSheet.absoluteFill}
        >
          <StatusBody
            key={attempt[s.statusId] ?? 0}
            s={s}
            uri={urlOf(s)}
            loadState={loadState}
            paused={paused}
            muted={muted}
            onPos={onPos}
            onEnd={finished}
            onReady={() => markLoad(s.statusId, 'ready')}
            onError={() => markLoad(s.statusId, 'failed')}
          />
        </Animated.View>
        {loadState === 'loading' && s.kind !== 'audio' ? (
          <View style={styles.loading} pointerEvents="none">
            <ActivityIndicator color="#fff" size="large" accessibilityLabel="Loading status" />
          </View>
        ) : null}
        {loadState === 'failed' || (s.kind !== 'text' && !s.media) ? (
          <View style={styles.failCard}>
            <Text variant="bodyStrong" style={[styles.white, { textAlign: 'center' }]}>
              {s.media ? 'This status didn’t load' : 'This status isn’t available'}
            </Text>
            <Text variant="meta" style={[styles.dim, { textAlign: 'center' }]}>
              {s.media ? 'Check your connection and try again.' : 'It may have been removed.'}
            </Text>
            <View style={{ flexDirection: 'row', gap: space.md }}>
              {s.media ? (
                <Pressable
                  onPress={() => {
                    if (s.media) pinned.current.delete(s.media.attachmentId);
                    setLoad((l) => {
                      const { [s.statusId]: _gone, ...rest } = l;
                      return rest;
                    });
                    setAttempt((a) => ({ ...a, [s.statusId]: (a[s.statusId] ?? 0) + 1 }));
                    elapsed.current = 0;
                    progress.value = 0;
                    void refresh();
                  }}
                  accessibilityRole="button"
                  style={styles.failBtn}
                >
                  <Ionicons name="refresh" size={16} color="#000" />
                  <Text variant="label" style={{ color: '#000' }}>
                    Retry
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={next}
                accessibilityRole="button"
                style={[styles.failBtn, { backgroundColor: 'rgba(255,255,255,0.15)' }]}
              >
                <Text variant="label" style={styles.white}>
                  Next
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {floating.map((f, n) => (
          <Animated.Text
            key={f.id}
            entering={SlideInDown.duration(500)}
            exiting={FadeOut.duration(400)}
            style={[styles.float, { left: `${30 + ((n * 17) % 40)}%` }]}
          >
            {f.emoji}
          </Animated.Text>
        ))}
        {held ? (
          <View style={styles.pauseBadge} pointerEvents="none">
            <Ionicons name="pause" size={26} color="#fff" />
          </View>
        ) : null}
      </View>
      {/* Desktop-free accessible controls (screen readers can't swipe). */}
      <View style={styles.a11yRow} accessibilityElementsHidden={false}>
        <Pressable
          onPress={prev}
          accessibilityRole="button"
          accessibilityLabel="Previous status"
          style={styles.a11yBtn}
        />
        <Pressable
          onPress={next}
          accessibilityRole="button"
          accessibilityLabel="Next status"
          style={styles.a11yBtn}
        />
      </View>

      {mine && edit ? (
        <View style={[styles.reply, { flexDirection: 'column', alignItems: 'stretch' }]}>
          <TextInput
            value={edit.text}
            onChangeText={(text) => setEdit({ ...edit, text })}
            maxLength={700}
            multiline
            autoFocus
            placeholder={s.kind === 'text' ? 'Your status' : 'Caption'}
            placeholderTextColor="rgba(255,255,255,0.6)"
            accessibilityLabel={s.kind === 'text' ? 'Status text' : 'Caption'}
            style={[styles.replyInput, { minHeight: 64 }]}
          />
          {(
            [
              ['Let people reply', 'allowReplies'],
              ['Allow comments', 'allowComments'],
            ] as const
          ).map(([label, k]) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Text variant="label" style={[styles.white, { flex: 1 }]}>
                {label}
              </Text>
              <Switch
                value={edit[k]}
                onValueChange={(v) => setEdit({ ...edit, [k]: v })}
                accessibilityLabel={label}
              />
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Pressable
              onPress={() => setEdit(null)}
              accessibilityRole="button"
              style={styles.footBtn}
            >
              <Text variant="label" style={styles.white}>
                Cancel
              </Text>
            </Pressable>
            <Pressable
              disabled={s.kind === 'text' && !edit.text.trim()}
              onPress={() => {
                const body: Record<string, unknown> = {};
                if (edit.text.trim() !== s.text) body.text = edit.text.trim();
                if (edit.allowReplies !== s.allowReplies) body.allowReplies = edit.allowReplies;
                if (edit.allowComments !== s.allowComments) body.allowComments = edit.allowComments;
                if (Object.keys(body).length)
                  void engine.netAct({
                    method: 'PATCH',
                    path: `/v1/network/statuses/${s.statusId}`,
                    body,
                    label: 'Editing your status',
                    scopes: ['statuses'],
                  });
                setEdit(null);
              }}
              accessibilityRole="button"
              style={styles.footBtn}
            >
              <Ionicons name="checkmark" size={18} color="#fff" />
              <Text variant="label" style={styles.white}>
                Save
              </Text>
            </Pressable>
          </View>
        </View>
      ) : mine ? (
        <View style={styles.foot}>
          <Pressable
            onPress={() => setSheet('activity')}
            disabled={localStatus}
            accessibilityRole="button"
            accessibilityLabel={`Seen by ${s.viewCount ?? 0}`}
            style={styles.footBtn}
          >
            <Ionicons name="eye-outline" size={18} color="#fff" />
            <Text variant="label" style={styles.white}>
              {localStatus ? 'Not posted yet' : `${s.viewCount ?? 0}`}
              {s.likeCount ? `  ❤️ ${s.likeCount}` : ''}
              {reactionsTotal
                ? `  ${(s.reactions ?? [])
                    .slice(0, 3)
                    .map((r) => r.emoji)
                    .join('')} ${reactionsTotal}`
                : ''}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSheet('comments')}
            disabled={localStatus}
            accessibilityRole="button"
            accessibilityLabel={`Comments ${s.commentCount}`}
            style={styles.footBtn}
          >
            <Ionicons name="chatbubble-outline" size={18} color="#fff" />
            <Text variant="label" style={styles.white}>
              {s.commentCount}
            </Text>
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/network/status/mine', params: { manage: s.statusId } })
            }
            disabled={localStatus}
            accessibilityRole="button"
            accessibilityLabel="Manage duration"
            style={styles.footBtn}
          >
            <Ionicons name="time-outline" size={18} color="#fff" />
          </Pressable>
          <Pressable
            onPress={() =>
              setEdit({
                text: s.text,
                allowReplies: s.allowReplies,
                allowComments: s.allowComments,
              })
            }
            disabled={localStatus}
            accessibilityRole="button"
            accessibilityLabel="Edit status"
            style={styles.footBtn}
          >
            <Ionicons name="create-outline" size={18} color="#fff" />
          </Pressable>
          <Pressable
            onPress={() =>
              confirmThen(
                'Delete this status?',
                'It disappears for everyone now.',
                'Delete',
                () => {
                  void engine.netAct({
                    method: 'DELETE',
                    path: `/v1/network/statuses/${s.statusId}`,
                    label: 'Deleting your status',
                    scopes: ['statuses'],
                  });
                  if (statuses.length <= 1) close();
                },
              )
            }
            disabled={localStatus}
            accessibilityRole="button"
            accessibilityLabel="Delete status"
            style={styles.footBtn}
          >
            <Ionicons name="trash-outline" size={18} color="#fca5a5" />
          </Pressable>
        </View>
      ) : (
        <View style={{ paddingHorizontal: space.md, paddingTop: space.sm, gap: space.sm }}>
          <View style={styles.reactRow} accessibilityRole="toolbar" accessibilityLabel="React">
            {STATUS_QUICK_REACTIONS.map((e) => (
              <Pressable
                key={e}
                onPress={() => react(e)}
                accessibilityRole="button"
                accessibilityLabel={`React ${e}`}
                accessibilityState={{ selected: me.reaction === e }}
                style={[styles.reactBtn, me.reaction === e && styles.reactOn]}
              >
                <Text style={{ fontSize: 24 }}>{e}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.reply}>
            {s.allowReplies ? (
              <TextInput
                value={reply}
                onFocus={() => setTyping(true)}
                onBlur={() => setTyping(false)}
                onChangeText={(t) => {
                  setReply(t);
                  setSent(false);
                }}
                placeholder={
                  sent
                    ? 'Reply sent to your chat'
                    : `Reply to ${s.author.displayName.split(' ')[0]}`
                }
                placeholderTextColor="rgba(255,255,255,0.6)"
                accessibilityLabel="Reply privately"
                onSubmitEditing={sendReply}
                style={styles.replyInput}
              />
            ) : (
              <Text variant="meta" style={[styles.dim, { flex: 1 }]}>
                Replies are off
              </Text>
            )}
            {reply.trim() ? (
              <Pressable
                onPress={sendReply}
                accessibilityRole="button"
                accessibilityLabel="Send reply"
                style={styles.send}
              >
                <Ionicons name="send" size={18} color="#fff" />
              </Pressable>
            ) : null}
            <Pressable
              onPress={like}
              accessibilityRole="button"
              accessibilityLabel={me.liked ? 'Unlike' : 'Like'}
              accessibilityState={{ selected: !!me.liked }}
              style={styles.iconBtn}
            >
              <Ionicons
                name={me.liked ? 'heart' : 'heart-outline'}
                size={26}
                color={me.liked ? '#FF3B5C' : '#fff'}
              />
            </Pressable>
            <Pressable
              onPress={() => setSheet('comments')}
              accessibilityRole="button"
              accessibilityLabel={`Comments (${s.commentCount})`}
              style={styles.iconBtn}
            >
              <Ionicons name="chatbubble-outline" size={24} color="#fff" />
              {s.commentCount ? (
                <View style={styles.count}>
                  <Text style={styles.countText}>{s.commentCount}</Text>
                </View>
              ) : null}
            </Pressable>
            {s.allowSharing ? (
              <Pressable
                onPress={() => setSheet('share')}
                accessibilityRole="button"
                accessibilityLabel="Share"
                style={styles.iconBtn}
              >
                <Ionicons name="paper-plane-outline" size={23} color="#fff" />
              </Pressable>
            ) : null}
          </View>
        </View>
      )}

      {sheet ? (
        <Animated.View
          entering={SlideInDown.duration(220)}
          exiting={SlideOutDown.duration(160)}
          style={[styles.sheet, { paddingBottom: insets.bottom + space.md }]}
        >
          <View style={styles.sheetHead}>
            {mine ? (
              <View style={styles.tabs}>
                {(['activity', 'comments'] as const).map((t) => (
                  <Pressable
                    key={t}
                    onPress={() => setSheet(t)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: sheet === t }}
                    style={[styles.tab, sheet === t && styles.tabOn]}
                  >
                    <Text variant="label" style={styles.white}>
                      {t === 'activity'
                        ? `Viewed by ${s.viewCount ?? 0}`
                        : `Comments ${s.commentCount}`}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text variant="heading" style={[styles.white, { flex: 1 }]}>
                {sheet === 'share' ? 'Share status' : 'Comments'}
              </Text>
            )}
            <Pressable
              onPress={() => setSheet(null)}
              accessibilityRole="button"
              accessibilityLabel="Close panel"
              hitSlop={8}
            >
              <Ionicons name="close" size={22} color="#fff" />
            </Pressable>
          </View>
          {sheet === 'activity' ? (
            <ViewersList status={s} />
          ) : sheet === 'share' ? (
            <SharePanel statusId={s.statusId} onDone={() => setSheet(null)} />
          ) : (
            <CommentsList status={s} onTyping={setTyping} />
          )}
        </Animated.View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** The bar of the status on screen, driven on the UI thread. */
function CurrentBar({
  progress,
  colors,
}: {
  progress: SharedValue<number>;
  colors: keyof typeof STATUS_RINGS;
}) {
  const style = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { right: undefined }, style]}>
      <LinearGradient
        colors={STATUS_RINGS[colors].stops as unknown as [string, string, ...string[]]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

function StatusBody({
  s,
  uri,
  loadState,
  paused,
  muted,
  onPos,
  onEnd,
  onReady,
  onError,
}: {
  s: NetworkStatus;
  uri: string | null;
  loadState: LoadState;
  paused: boolean;
  muted: boolean;
  onPos: (p: { t: number; d: number }) => void;
  onEnd: () => void;
  onReady: () => void;
  onError: () => void;
}) {
  if (s.kind === 'text' && s.design)
    return (
      <View style={styles.designCard} accessibilityLabel={s.text}>
        <StudioView
          key={s.statusId}
          design={s.design}
          playing={!paused}
          loop={false}
          imageUrls={
            s.design.background.imageId && uri ? { [s.design.background.imageId]: uri } : undefined
          }
          style={{ width: '100%', maxHeight: '100%' }}
        />
      </View>
    );
  if (s.kind === 'text')
    return (
      <LinearGradient
        colors={STATUS_GRADIENT[s.background] ?? STATUS_GRADIENT.ocean}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.textCard}
      >
        <ScrollView
          style={{ alignSelf: 'stretch' }}
          contentContainerStyle={styles.textScroll}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.bigText, fontOf(s.font), statusTextSize(s.text)]}>{s.text}</Text>
        </ScrollView>
      </LinearGradient>
    );
  if (s.kind === 'audio')
    return (
      <LinearGradient
        colors={STATUS_GRADIENT[s.background] ?? STATUS_GRADIENT.aurora}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.textCard}
      >
        {uri ? (
          <VoicePlayer
            key={s.statusId}
            s={s}
            uri={uri}
            onReady={onReady}
            paused={paused}
            muted={muted}
            onPos={onPos}
            onEnd={onEnd}
          />
        ) : null}
        {s.text ? (
          <Text style={[styles.white, styles.shadow, { marginTop: space.lg, textAlign: 'center' }]}>
            {s.text}
          </Text>
        ) : null}
      </LinearGradient>
    );
  return (
    <View style={StyleSheet.absoluteFill}>
      {uri && loadState !== 'failed' ? (
        s.kind === 'image' ? (
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
            // Android: decode at full size, not a blurry downscaled preview.
            resizeMethod="scale"
            fadeDuration={0}
            onLoad={onReady}
            onError={onError}
          />
        ) : (
          <StatusVideo
            key={s.statusId}
            uri={uri}
            paused={paused}
            muted={muted}
            onPos={onPos}
            onEnd={onEnd}
            onReady={onReady}
            onError={onError}
          />
        )
      ) : null}
      {s.text ? (
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.75)']} style={styles.caption}>
          <Text style={[styles.white, styles.shadow, { textAlign: 'center' }]} numberOfLines={6}>
            {s.text}
          </Text>
        </LinearGradient>
      ) : null}
    </View>
  );
}

function StatusVideo({
  uri,
  paused,
  muted,
  onPos,
  onEnd,
  onReady,
  onError,
}: {
  uri: string;
  paused: boolean;
  muted: boolean;
  onPos: (p: { t: number; d: number }) => void;
  onEnd: () => void;
  onReady: () => void;
  onError: () => void;
}) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.1;
    p.play();
  });
  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);
  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);
  useEffect(() => {
    const a = player.addListener('timeUpdate', (e) =>
      onPos({ t: e.currentTime * 1000, d: player.duration * 1000 }),
    );
    const b = player.addListener('playToEnd', onEnd);
    const c = player.addListener('statusChange', (e) => {
      if (e.status === 'readyToPlay') onReady();
      else if (e.status === 'error') onError();
    });
    if (player.status === 'readyToPlay') onReady();
    return () => {
      a.remove();
      b.remove();
      c.remove();
    };
  }, [player, onPos, onEnd, onReady, onError]);
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="contain"
      nativeControls={false}
    />
  );
}

function VoicePlayer({
  s,
  uri,
  onReady,
  paused,
  muted,
  onPos,
  onEnd,
}: {
  s: NetworkStatus;
  uri: string;
  onReady: () => void;
  paused: boolean;
  muted: boolean;
  onPos: (p: { t: number; d: number }) => void;
  onEnd: () => void;
}) {
  const player = useAudioPlayer({ uri }, { updateInterval: 100 });
  const st = useAudioPlayerStatus(player);
  useEffect(() => {
    if (st.isLoaded) onReady();
  }, [st.isLoaded, onReady]);
  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);
  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);
  const d = (st.duration || 0) * 1000 || s.media?.durationMs || 0;
  useEffect(() => {
    onPos({ t: st.currentTime * 1000, d });
    if (st.didJustFinish) onEnd();
  }, [st.currentTime, st.didJustFinish, d, onPos, onEnd]);
  return (
    <View style={{ alignItems: 'center', gap: space.lg }}>
      <StatusRing statuses={[{ kind: 'audio', private: false, viewedByMe: false }]} size={110}>
        <Avatar name={s.author.displayName} uri={s.author.avatarUrl} size={110} />
      </StatusRing>
      <View style={styles.wave} accessibilityElementsHidden>
        {Array.from({ length: 26 }, (_, k) => (
          <View
            key={k}
            style={[
              styles.waveBar,
              {
                height: st.playing
                  ? 10 + (((k * 37 + Math.floor(st.currentTime * 8)) % 30) | 0)
                  : 8,
              },
            ]}
          />
        ))}
      </View>
      <Text style={[styles.white, { fontWeight: weights.medium }]}>
        {fmt(st.currentTime * 1000)} / {fmt(d)}
      </Text>
    </View>
  );
}

function CommentsList({
  status,
  onTyping,
}: {
  status: NetworkStatus;
  onTyping: (t: boolean) => void;
}) {
  const { engine } = useWorkspace();
  const { data, loading } = useNet<StatusComment[]>(
    `/v1/network/statuses/${status.statusId}/comments`,
  );
  const [text, setText] = useState('');
  const [stickers, setStickers] = useState(false);
  const send = (sticker?: AvatarStickerMessage, stickerText?: string) => {
    const t = stickerText ?? text.trim();
    if (!t) return;
    if (!sticker) setText('');
    setStickers(false);
    void engine.netAct({
      method: 'POST',
      path: `/v1/network/statuses/${status.statusId}/comments`,
      body: { clientCommentId: uuidv7(), text: t, ...(sticker ? { avatarSticker: sticker } : {}) },
      label: 'Comment on status',
      scopes: ['statuses'],
    });
  };
  return (
    <View style={{ flexShrink: 1, gap: space.sm }}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space.sm }}>
        {loading && !data ? <ActivityIndicator color="#fff" /> : null}
        {data && !data.length ? (
          <Text style={[styles.dim, { textAlign: 'center', padding: space.lg }]}>
            No comments yet. Say something nice.
          </Text>
        ) : null}
        {data?.map((c) => (
          <View
            key={c.commentId}
            style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}
          >
            <Avatar name={c.author.displayName} uri={c.author.avatarUrl} size={30} />
            <View style={styles.bubble}>
              <Text variant="meta" style={[styles.white, { fontWeight: weights.semibold }]}>
                {c.author.displayName}
              </Text>
              {c.avatarSticker ? (
                <AvatarStickerComment sticker={c.avatarSticker} size={84} />
              ) : (
                <Text style={styles.white}>{c.text}</Text>
              )}
            </View>
            {c.canDelete ? (
              <Pressable
                onPress={() =>
                  void engine.netAct({
                    method: 'DELETE',
                    path: `/v1/network/statuses/${status.statusId}/comments/${c.commentId}`,
                    label: 'Delete comment',
                    scopes: ['statuses'],
                  })
                }
                accessibilityRole="button"
                accessibilityLabel="Delete comment"
                hitSlop={8}
              >
                <Ionicons name="trash-outline" size={16} color="rgba(255,255,255,0.5)" />
              </Pressable>
            ) : null}
          </View>
        ))}
      </ScrollView>
      {status.allowComments && stickers ? (
        <AvatarStickerStrip dark onPick={(t, s) => send(s, t)} />
      ) : null}
      {status.allowComments ? (
        <View style={styles.reply}>
          <Pressable
            onPress={() => setStickers(!stickers)}
            accessibilityRole="button"
            accessibilityLabel="Avatar stickers"
            testID="avatar-sticker-button"
            hitSlop={6}
          >
            <Ionicons name="happy-outline" size={22} color="#fff" />
          </Pressable>
          <TextInput
            value={text}
            onChangeText={setText}
            onFocus={() => onTyping(true)}
            onBlur={() => onTyping(false)}
            maxLength={500}
            placeholder="Add a comment…"
            placeholderTextColor="rgba(255,255,255,0.6)"
            accessibilityLabel="Add a comment"
            onSubmitEditing={() => send()}
            style={styles.replyInput}
          />
          <Pressable
            onPress={() => send()}
            disabled={!text.trim()}
            accessibilityRole="button"
            accessibilityLabel="Post comment"
            style={[styles.send, { opacity: text.trim() ? 1 : 0.5 }]}
          >
            <Ionicons name="send" size={18} color="#fff" />
          </Pressable>
        </View>
      ) : (
        <Text variant="meta" style={[styles.dim, { textAlign: 'center' }]}>
          Comments are off for this status
        </Text>
      )}
    </View>
  );
}

function ViewersList({ status }: { status: NetworkStatus }) {
  const { data, loading } = useNet<StatusViewerEntry[]>(
    `/v1/network/statuses/${status.statusId}/viewers`,
  );
  return (
    <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space.sm }}>
      {status.likeCount || (status.reactions ?? []).length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {status.likeCount ? <Text style={styles.pill}>❤️ {status.likeCount}</Text> : null}
          {(status.reactions ?? []).map((r) => (
            <Text key={r.emoji} style={styles.pill}>
              {r.emoji} {r.count}
            </Text>
          ))}
        </View>
      ) : null}
      {loading && !data ? <ActivityIndicator color="#fff" /> : null}
      {data && !data.length ? (
        <Text style={[styles.dim, { textAlign: 'center', padding: space.lg }]}>No views yet</Text>
      ) : null}
      {data?.map((v) => (
        <View
          key={v.person.userId}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
        >
          <Avatar name={v.person.displayName} uri={v.person.avatarUrl} size={34} />
          <View style={{ flex: 1 }}>
            <Text style={styles.white}>{v.person.displayName}</Text>
            <Text variant="meta" style={styles.dim}>
              {new Date(v.viewedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </Text>
          </View>
          {v.reaction ? <Text style={{ fontSize: 20 }}>{v.reaction}</Text> : null}
          {v.liked ? <Text style={{ fontSize: 18 }}>❤️</Text> : null}
        </View>
      ))}
    </ScrollView>
  );
}

function SharePanel({ statusId, onDone }: { statusId: string; onDone: () => void }) {
  const { engine } = useWorkspace();
  const { data } = useNet<Connection[]>('/v1/network/connections');
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <View style={{ flexShrink: 1, gap: space.md }}>
      <Text variant="meta" style={styles.dim}>
        Sent to their direct messages. People who can’t see this status won’t get it.
      </Text>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: space.sm }}>
        {(data ?? []).map((c) => {
          const on = picked.includes(c.person.userId);
          return (
            <Pressable
              key={c.person.userId}
              onPress={() =>
                setPicked(
                  on ? picked.filter((x) => x !== c.person.userId) : [...picked, c.person.userId],
                )
              }
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
            >
              <Avatar name={c.person.displayName} uri={c.person.avatarUrl} size={34} />
              <Text style={[styles.white, { flex: 1 }]}>{c.person.displayName}</Text>
              <Ionicons
                name={on ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={on ? '#22C55E' : 'rgba(255,255,255,0.5)'}
              />
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        disabled={!picked.length}
        onPress={() => {
          void engine.netAct({
            method: 'POST',
            path: `/v1/network/statuses/${statusId}/share`,
            body: { clientActionId: uuidv7(), userIds: picked, note: '' },
            label: 'Share status',
            scopes: [],
          });
          onDone();
        }}
        accessibilityRole="button"
        style={[styles.shareBtn, { opacity: picked.length ? 1 : 0.5 }]}
      >
        <Ionicons name="paper-plane" size={18} color="#fff" />
        <Text variant="label" style={styles.white}>
          Send{picked.length ? ` to ${picked.length}` : ''}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  designCard: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  screen: { flex: 1, backgroundColor: '#05070d' },
  bars: { flexDirection: 'row', gap: 4, paddingHorizontal: space.md, paddingTop: space.sm },
  barTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  white: { color: '#fff' },
  dim: { color: 'rgba(255,255,255,0.7)' },
  stage: {
    flex: 1,
    marginHorizontal: space.sm,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  textCard: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  bigText: {
    color: '#fff',
    fontSize: 28,
    lineHeight: 38,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.4)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  textScroll: { flexGrow: 1, justifyContent: 'center', paddingVertical: space.xl },
  shadow: {
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  failCard: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    top: '35%',
    alignItems: 'center',
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  failBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: 999,
    backgroundColor: '#fff',
  },
  caption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: space.lg,
    paddingTop: space.xl * 2,
  },
  float: { position: 'absolute', bottom: 40, fontSize: 44 },
  pauseBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: '45%',
    padding: 12,
    borderRadius: 30,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  a11yRow: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  a11yBtn: { width: 1, height: 1 },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 44 },
  waveBar: { width: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.9)' },
  foot: { flexDirection: 'row', justifyContent: 'space-around', padding: space.md },
  footBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: space.sm },
  reactRow: { flexDirection: 'row', justifyContent: 'space-between' },
  reactBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactOn: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.6)',
  },
  reply: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingBottom: space.sm },
  replyInput: {
    flex: 1,
    color: '#fff',
    fontWeight: weights.regular,
    fontSize: 16,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  send: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  count: {
    position: 'absolute',
    top: 2,
    right: 0,
    minWidth: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  countText: { color: '#000', fontSize: 10, fontWeight: weights.bold, textAlign: 'center' },
  close: { position: 'absolute', right: space.md },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '62%',
    gap: space.md,
    padding: space.lg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    backgroundColor: 'rgba(12,14,20,0.97)',
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  tabs: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    padding: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  tab: { paddingHorizontal: space.md, paddingVertical: 5, borderRadius: 999 },
  tabOn: { backgroundColor: 'rgba(255,255,255,0.2)' },
  bubble: {
    flex: 1,
    borderRadius: 16,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  pill: {
    color: '#fff',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: radius.pill,
    backgroundColor: '#3A7BFF',
  },
});
