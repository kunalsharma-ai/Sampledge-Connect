import { sideName } from '../lib/appChats';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  LinearGradient as SvgGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { CALL_QUICK_REPLIES, ringtoneFor, type CallRingingEvent } from '@sampledge/contracts';
import { PersonAvatar } from '../components/Avatar';
import { Text } from '../components/Text';
import { playOnce, startLoop, stopLoop } from '../lib/ringtone';
import { useWorkspace } from '../state/AppProvider';
import { conversationTitle, useCalls, usePeople } from '../state/hooks';
import { useCallSounds } from '../state/useCallSounds';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';

const PALETTES = {
  audio: { top: '#065F46', mid: '#223A30', a: '#12B981', ring: 'rgba(18,185,129,0.55)' },
  video: { top: '#1D4737', mid: '#002D1E', a: '#BD6236', ring: 'rgba(139,92,246,0.55)' },
};

/**
 * Full-screen ringing screen for a call someone started with you: the caller's photo with
 * pulsing rings, name and headline, an animated SampConnect mark, and Accept / Decline.
 * Plays the ringtone chosen for this kind of call (voice, video, group, business) at the
 * chosen volume and vibrates, until answered, declined, cancelled or timed out.
 * Do Not Disturb, "mute incoming calls" and the phone's silent mode keep it quiet.
 */
export function IncomingCall() {
  const { motion } = useTheme();
  const { engine, store, selfId } = useWorkspace();
  const nameOf = usePeople();
  const { incoming, missed } = useCalls();
  const [prefs] = useCallSounds();
  const [where, setWhere] = useState('');
  const [isGroup, setIsGroup] = useState(false);
  const [silenced, setSilenced] = useState<string | null>(null);
  const callId = incoming?.call.callId ?? null;

  useEffect(() => {
    if (!incoming) return;
    void store.getConversation(incoming.conversationId).then((conv) => {
      setWhere(
        !conv
          ? ''
          : conv.kind !== 'dm'
            ? conversationTitle(conv, nameOf, selfId)
            : conv.group?.app
              ? sideName(conv.group.app)
              : '',
      );
      setIsGroup(incoming.group ?? (!!conv && conv.kind !== 'dm'));
    });
  }, [incoming, store, nameOf, selfId]);

  // Call waiting: a second call while I'm on a call plays the soft waiting tone instead.
  const waiting = !!incoming && !!engine.calls.state.current;
  // The ringtone and vibration follow the call: stop the moment it's answered or gone.
  const tone =
    incoming && !incoming.quiet && silenced !== callId
      ? waiting
        ? prefs.waitingTone === 'none'
          ? null
          : prefs.waitingTone
        : ringtoneFor(prefs, {
            media: incoming.media,
            group: incoming.group ?? isGroup,
            kind: incoming.kind ?? 'business',
          })
      : null;
  const vibrate = !!incoming && !incoming.quiet && prefs.vibrate && silenced !== callId && !waiting;
  const volume = waiting ? Math.round(prefs.volume * 0.5) : prefs.volume;
  useEffect(() => {
    if (!callId) return;
    startLoop(tone, volume, vibrate);
    return () => stopLoop();
  }, [callId, tone, volume, vibrate]);

  // A ring that ran out: the missed-call sound once.
  const missedId = missed?.call.callId;
  useEffect(() => {
    if (!missedId || prefs.missed === 'none' || prefs.muteIncoming || missed?.quiet) return;
    return playOnce(prefs.missed, prefs.volume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missedId]);

  if (!incoming) return missed ? <MissedNotice event={missed} /> : null;
  const video = incoming.media === 'video';
  const pal = PALETTES[incoming.media];
  const caller = nameOf(incoming.callerId) || incoming.caller?.name || 'Someone';
  const headline = incoming.caller?.headline;
  const answer = async (media: 'audio' | 'video') => {
    stopLoop();
    // Call waiting: accepting hangs up the call I'm in, like a phone's "End & accept".
    const cur = await engine.calls.accept(media, incoming.call.callId);
    if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
  };
  const decline = () => {
    stopLoop();
    void engine.calls.decline(incoming.call.callId);
  };
  const label = `${waiting ? 'waiting ' : ''}${isGroup ? 'group ' : ''}${video ? 'video' : 'voice'} call`;

  return (
    <Modal visible transparent animationType="none" onRequestClose={decline} statusBarTranslucent>
      <Animated.View
        entering={motion.base ? FadeIn.duration(motion.base) : undefined}
        style={styles.fill}
        accessibilityViewIsModal
        accessibilityLiveRegion="assertive"
        accessibilityLabel={`Incoming ${label} from ${caller}`}
        testID="incoming-call"
      >
        <LinearGradient colors={[pal.top, pal.mid, '#070F0B']} style={StyleSheet.absoluteFill} />
        <Glow color={pal.a} animate={!!motion.base} />

        <View style={styles.top}>
          <View style={styles.brand}>
            <Bob animate={!!motion.base}>
              <LogoMark />
            </Bob>
            <Text variant="label" style={{ color: '#FFFFFF', fontWeight: '700' }}>
              SampConnect
            </Text>
          </View>
          <View
            style={[
              styles.chip,
              incoming.kind === 'personal'
                ? { borderColor: 'rgba(255,255,255,0.3)' }
                : { borderColor: 'rgba(245,184,61,0.6)', backgroundColor: 'rgba(245,184,61,0.15)' },
            ]}
          >
            <Text
              variant="meta"
              style={{ color: incoming.kind === 'personal' ? '#FFFFFF' : '#FCD58A' }}
            >
              {incoming.kind === 'personal' ? 'Personal' : 'Work'}
            </Text>
          </View>
        </View>

        <View style={styles.who}>
          <View style={styles.avatarWrap}>
            {motion.base
              ? [0, 1, 2].map((i) => <Pulse key={i} delay={i * 800} color={pal.ring} />)
              : null}
            <View style={[styles.avatarRing, { borderColor: pal.a }]}>
              <PersonAvatar userId={incoming.callerId} name={caller} size={132} />
            </View>
            <View style={[styles.mediaBadge, { backgroundColor: video ? pal.a : '#12B981' }]}>
              <Ionicons name={video ? 'videocam' : 'call'} size={20} color="#FFFFFF" />
            </View>
          </View>
          <Text variant="meta" style={styles.kicker}>
            INCOMING {label.toUpperCase()}
          </Text>
          <Text variant="display" style={styles.name} numberOfLines={1}>
            {caller}
          </Text>
          {headline ? <Text style={styles.sub}>{headline}</Text> : null}
          {where ? <Text style={styles.sub}>in {where}</Text> : null}
          {incoming.quiet ? (
            <Text variant="meta" style={[styles.sub, { marginTop: space.sm }]}>
              Do Not Disturb is on, so this call is silent
            </Text>
          ) : null}
        </View>

        <View style={{ gap: space.lg }}>
          <View style={styles.actions}>
            <Action icon="close" label="Decline" color="#EF4444" onPress={decline} />
            {video ? (
              <Action
                icon="call"
                label="Voice only"
                color="rgba(255,255,255,0.18)"
                small
                onPress={() => void answer('audio')}
              />
            ) : null}
            <Action
              icon={video ? 'videocam' : 'call'}
              label="Accept"
              color="#12B981"
              wiggle={!!motion.base}
              onPress={() => void answer(incoming.media)}
            />
          </View>
          {!incoming.quiet ? (
            <Pressable
              onPress={() => setSilenced(silenced === callId ? null : callId)}
              accessibilityRole="button"
              style={styles.silence}
            >
              <Ionicons
                name={silenced === callId ? 'notifications' : 'notifications-off'}
                size={16}
                color="rgba(255,255,255,0.8)"
              />
              <Text variant="meta" style={{ color: 'rgba(255,255,255,0.8)' }}>
                {silenced === callId ? 'Ring again' : 'Silence'}
              </Text>
            </Pressable>
          ) : null}
          <QuickReplies
            key={callId}
            onSend={(text) => {
              decline();
              void engine.send(incoming.call.conversationId, text);
            }}
          />
        </View>
      </Animated.View>
    </Modal>
  );
}

function Action({
  icon,
  label,
  color,
  onPress,
  small,
  wiggle,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  onPress: () => void;
  small?: boolean;
  wiggle?: boolean;
}) {
  const rot = useSharedValue(0);
  useEffect(() => {
    if (!wiggle) return;
    rot.value = withRepeat(
      withSequence(
        withTiming(-12, { duration: 120 }),
        withTiming(12, { duration: 120 }),
        withTiming(-8, { duration: 120 }),
        withTiming(8, { duration: 120 }),
        withTiming(0, { duration: 120 }),
        withDelay(900, withTiming(0, { duration: 1 })),
      ),
      -1,
    );
  }, [wiggle, rot]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  const size = small ? 60 : 76;
  return (
    <View style={{ alignItems: 'center', gap: space.sm }}>
      <Animated.View style={style}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={({ pressed }) => [
            styles.btn,
            {
              width: size,
              height: size,
              backgroundColor: color,
              transform: [{ scale: pressed ? 0.92 : 1 }],
            },
          ]}
        >
          <Ionicons name={icon} size={small ? 24 : 32} color="#FFFFFF" />
        </Pressable>
      </Animated.View>
      <Text variant="label" style={{ color: 'rgba(255,255,255,0.85)' }}>
        {label}
      </Text>
    </View>
  );
}

function Pulse({ delay, color }: { delay: number; color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }), -1),
    );
  }, [delay, t]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.7 * (1 - t.value),
    transform: [{ scale: 1 + t.value * 1.1 }],
  }));
  return <Animated.View style={[styles.pulse, { borderColor: color }, style]} />;
}

function Bob({ children, animate }: { children: React.ReactNode; animate: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (animate)
      t.value = withRepeat(
        withSequence(withTiming(1, { duration: 700 }), withTiming(0, { duration: 700 })),
        -1,
      );
  }, [animate, t]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -3 * t.value }, { rotate: `${(t.value - 0.5) * 10}deg` }],
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

function Glow({ color, animate }: { color: string; animate: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (animate)
      t.value = withRepeat(
        withTiming(1, { duration: 6000, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
  }, [animate, t]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.25 + 0.25 * t.value,
    transform: [{ translateX: -60 + 120 * t.value }, { translateY: 40 - 80 * t.value }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.glow, { backgroundColor: color, shadowColor: color }, style]}
    />
  );
}

function LogoMark() {
  return (
    <Svg width={30} height={30} viewBox="0 0 64 64">
      <Defs>
        <SvgGradient id="ic-logo" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#12B981" />
          <Stop offset="1" stopColor="#F5B83D" />
        </SvgGradient>
      </Defs>
      <Rect width="64" height="64" rx="16" fill="rgba(255,255,255,0.12)" />
      <Path
        d="M20 22.5c0-3.6 2.9-6.5 6.5-6.5h11c3.6 0 6.5 2.9 6.5 6.5v7c0 3.6-2.9 6.5-6.5 6.5H30l-6.5 5.5c-.7.6-1.7.1-1.7-.8V35.3C20.7 34.2 20 32.4 20 30.5z"
        fill="url(#ic-logo)"
      />
      <Circle cx="42" cy="42" r="8" fill="none" stroke="url(#ic-logo)" strokeWidth="3.5" />
    </Svg>
  );
}

/** "Missed call from …" with Call back, after a ring ran out on this phone. */
function MissedNotice({ event }: { event: CallRingingEvent }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const nameOf = usePeople();
  useEffect(() => {
    const t = setTimeout(() => engine.calls.dismissMissed(), 30_000);
    return () => clearTimeout(t);
  }, [engine, event]);
  const who = nameOf(event.callerId) || event.caller?.name || 'Someone';
  return (
    <View
      style={[styles.missed, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
      testID="missed-call"
    >
      <Ionicons name="call" size={18} color={c.danger} />
      <View style={{ flex: 1 }}>
        <Text variant="label">Missed {event.media === 'video' ? 'video' : 'voice'} call</Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {who}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={async () => {
          engine.calls.dismissMissed();
          const cur = await engine.calls.start(event.conversationId, event.media);
          if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
        }}
        style={[styles.callBack, { backgroundColor: c.success }]}
      >
        <Text variant="label" style={{ color: '#FFFFFF' }}>
          Call back
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        onPress={() => engine.calls.dismissMissed()}
      >
        <Ionicons name="close" size={18} color={c.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    justifyContent: 'space-between',
    padding: space.xl,
    paddingTop: 64,
    paddingBottom: 56,
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  who: { alignItems: 'center', gap: 6 },
  avatarWrap: {
    width: 170,
    height: 170,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.lg,
  },
  avatarRing: { padding: 6, borderRadius: 999, borderWidth: 4 },
  pulse: { position: 'absolute', width: 160, height: 160, borderRadius: 80, borderWidth: 2 },
  mediaBadge: {
    position: 'absolute',
    bottom: 6,
    right: 14,
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#071610',
  },
  kicker: { color: 'rgba(255,255,255,0.7)', letterSpacing: 2 },
  name: { color: '#FFFFFF', textAlign: 'center' },
  sub: { color: 'rgba(255,255,255,0.75)', textAlign: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end' },
  btn: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  silence: { flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 6, padding: 8 },
  replies: {
    marginHorizontal: space.lg,
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.xl,
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  reply: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  ownRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  ownInput: {
    flex: 1,
    height: 40,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    color: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  ownSend: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#12B981',
  },
  glow: {
    position: 'absolute',
    top: '25%',
    left: '10%',
    width: 320,
    height: 320,
    borderRadius: 160,
    shadowOpacity: 0.9,
    shadowRadius: 120,
  },
  missed: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: 96,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  callBack: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill },
});

/**
 * Decline with a message (docs/call-status.md): a few ready replies or your own words, sent
 * into the chat as you decline, like a phone's "Reply with message".
 */
function QuickReplies({ onSend }: { onSend: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState('');
  if (!open)
    return (
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        style={styles.silence}
        testID="quick-replies-open"
      >
        <Ionicons name="chatbubble-ellipses-outline" size={16} color="rgba(255,255,255,0.8)" />
        <Text variant="meta" style={{ color: 'rgba(255,255,255,0.8)' }}>
          Reply with a message
        </Text>
      </Pressable>
    );
  return (
    <View style={styles.replies} testID="quick-replies">
      {CALL_QUICK_REPLIES.map((r) => (
        <Pressable
          key={r}
          accessibilityRole="button"
          onPress={() => onSend(r)}
          style={styles.reply}
        >
          <Text variant="label" style={{ color: '#FFFFFF' }}>
            {r}
          </Text>
        </Pressable>
      ))}
      <View style={styles.ownRow}>
        <TextInput
          value={own}
          onChangeText={setOwn}
          maxLength={500}
          placeholder="Write your own…"
          placeholderTextColor="rgba(255,255,255,0.5)"
          accessibilityLabel="Your own reply"
          style={styles.ownInput}
          returnKeyType="send"
          onSubmitEditing={() => own.trim() && onSend(own.trim())}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          disabled={!own.trim()}
          onPress={() => own.trim() && onSend(own.trim())}
          style={[styles.ownSend, { opacity: own.trim() ? 1 : 0.4 }]}
        >
          <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  );
}
