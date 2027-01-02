import {
  RADAR_GLOW_COLORS,
  RADAR_ME_SIZE,
  RADAR_REL_COLORS,
  RADAR_REL_LABELS,
  RADAR_RINGS,
  RADAR_SWEEP_S,
  compactCount,
  radarPing,
  radarPlacement,
  radarPrimaryRel,
  type RadarBlip,
  type RadarPerson,
  type RadarRelation,
} from '@sampledge/contracts';
import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { PersonAvatar } from '../Avatar';
import { Text } from '../Text';
import { ago, CardEmpty, CardError, CardLoading, Emoji, MyCard, Row } from './parts';
import type { MySpaceEnv } from './widgets';

const WHAT: Record<RadarBlip['what'], string> = {
  status: 'shared a status',
  post: 'posted',
  follow: 'followed you',
  connect: 'connected with you',
};
const RELATIONS = ['friend', 'colleague', 'following', 'follower'] as const;
const openPerson = (id: string) =>
  router.push({ pathname: '/network/person/[id]', params: { id } });
const open = (p: { person: { userId: string } }, what?: RadarBlip['what']) =>
  what === 'status'
    ? router.push(`/network/status/${p.person.userId}`)
    : openPerson(p.person.userId);
const openRadar = (filter?: RadarRelation) =>
  router.push({ pathname: '/myspace/radar', params: filter ? { filter } : {} });

/** True while the pictures may move: switched on, no reduced motion, and this screen is in front. */
function useMoving(wanted: boolean) {
  const focused = useIsFocused();
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return wanted && focused && !reduce;
}

/** 0 to 1 again and again, on the phone's own animation thread; `delay` before the first round. */
function useLoop(seconds: number, moving: boolean, easing = Easing.linear, delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!moving) return v.setValue(0);
    const run = Animated.loop(
      Animated.timing(v, { toValue: 1, duration: seconds * 1000, easing, useNativeDriver: true }),
    );
    const t = setTimeout(() => run.start(), delay * 1000);
    return () => {
      clearTimeout(t);
      run.stop();
      v.setValue(0);
    };
  }, [v, seconds, moving, easing, delay]);
  return v;
}
const SOFT = Easing.out(Easing.quad);
const turn = (v: Animated.Value, back = false) => ({
  transform: [
    {
      rotate: v.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', back ? '-360deg' : '360deg'],
      }),
    },
  ],
});

/** The light: a fan of thin slices, each a little brighter, ending in a bright edge at the top. */
const SLICES = 16;
function fan(size: number, i: number) {
  const c = size / 2;
  const at = (k: number) => {
    const a = -Math.PI / 2 - (Math.PI / 2) * (1 - k / SLICES);
    return `${c + c * Math.cos(a)} ${c + c * Math.sin(a)}`;
  };
  return `M${c} ${c}L${at(i)}A${c} ${c} 0 0 1 ${at(i + 1)}Z`;
}
function Light({ size, moving }: { size: number; moving: boolean }) {
  const v = useLoop(RADAR_SWEEP_S, moving);
  if (!moving) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, turn(v)]}>
      <Svg width={size} height={size}>
        {Array.from({ length: SLICES }, (_, i) => (
          <Path
            key={i}
            d={fan(size, i)}
            fill="#7DFFD9"
            fillOpacity={0.5 * ((i + 1) / SLICES) ** 2}
          />
        ))}
        <Path d={`M${size / 2} ${size / 2}V0`} stroke="#EAFFF7" strokeWidth={1.5} />
      </Svg>
    </Animated.View>
  );
}

function Wave({ size, moving }: { size: number; moving: boolean }) {
  const v = useLoop(4.8, moving, SOFT);
  if (!moving) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: '#8DFFDC',
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.18, 1] }) }],
        },
      ]}
    />
  );
}

/** A turning ring; its faces turn back at the same speed, so they stay upright. */
function Ring({
  ring,
  moving,
  children,
}: {
  ring: 1 | 2 | 3;
  moving: boolean;
  children: (upright: ReturnType<typeof turn>) => ReactNode;
}) {
  const { orbit } = RADAR_RINGS[ring];
  const v = useLoop(Math.abs(orbit), moving);
  return (
    <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, turn(v, orbit < 0)]}>
      {children(turn(v, orbit > 0))}
    </Animated.View>
  );
}

/** The glow and ripple when the light passes somebody who is active. */
function Ping({
  ring,
  angle,
  color,
  size,
  moving,
  started,
  children,
}: {
  ring: 1 | 2 | 3;
  angle: number;
  color: string;
  size: number;
  moving: boolean;
  /** When the light started its round (ms). */
  started: number;
  children: ReactNode;
}) {
  const { every, first } = radarPing(ring, angle);
  // Somebody who came later joins in at the light's next pass.
  const [delay] = useState(() => {
    const past = started ? (Date.now() - started) / 1000 : 0;
    return (((first - past) % every) + every) % every;
  });
  const v = useLoop(every, moving, Easing.linear, delay);
  return (
    <Animated.View
      style={{
        transform: [
          { scale: v.interpolate({ inputRange: [0, 0.03, 0.16, 1], outputRange: [1, 1.2, 1, 1] }) },
        ],
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: color,
          opacity: v.interpolate({ inputRange: [0, 0.01, 0.24, 1], outputRange: [0, 1, 0, 0] }),
          transform: [
            { scale: v.interpolate({ inputRange: [0, 0.24, 1], outputRange: [1, 1.6, 1.6] }) },
          ],
        }}
      />
      {children}
    </Animated.View>
  );
}

/**
 * Social Activity Radar (docs/home.md → MySpace), the same picture as on the web: you in the middle,
 * everyone around you on three turning rings, and a light that makes active people glow as it passes.
 */
export function RadarWidget({ env }: { env: MySpaceEnv }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const moving = useMoving(env.animate !== false);
  const started = useRef(0);
  useEffect(() => {
    started.current = moving ? Date.now() : 0;
  }, [moving]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  if (!env.linked) return null;
  const radar = env.extras?.radar;
  const blips = radar?.blips ?? [];
  const people = radar?.people ?? [];
  const totals = radar?.totals;
  const size = Math.min(width, 360);
  const { placed, more } = radarPlacement(people);
  const focus: RadarPerson | undefined =
    people.find((p) => p.person.userId === chosen) ?? people[0];
  const colorOf = (b: RadarBlip) =>
    RADAR_REL_COLORS[
      radarPrimaryRel(
        people.find((p) => p.person.userId === b.person.userId)?.rels ?? [
          b.ring === 1 ? 'friend' : b.ring === 2 ? 'following' : 'follower',
        ],
      )
    ];
  const me = size * RADAR_ME_SIZE;
  return (
    <MyCard
      tone="radar"
      icon="radio"
      title="Social Activity Radar"
      subtitle={
        totals?.all
          ? `${totals.all} ${totals.all === 1 ? 'person' : 'people'} · ${totals.active} active today`
          : 'Everyone around you, and who’s active'
      }
      action={people.length ? { label: 'See everyone', run: () => openRadar() } : undefined}
      testID="myspace-radar"
    >
      {env.extrasFailed && !env.extras ? (
        <CardError text="Radar didn’t load." retry={env.reloadExtras} />
      ) : !env.extras ? (
        <CardLoading />
      ) : !people.length && !blips.length ? (
        <CardEmpty
          emoji="📡"
          text="No one here yet. Connect with friends, follow people or invite colleagues."
        />
      ) : (
        <>
          {people.length ? (
            <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
              {size ? (
                <View style={{ alignSelf: 'center', width: size, height: size }}>
                  <View style={[StyleSheet.absoluteFill, styles.disc, { borderRadius: size / 2 }]}>
                    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
                      <Defs>
                        <RadialGradient id="radar-night" cx="50%" cy="50%" r="50%">
                          <Stop offset="0" stopColor="#1FA37E" />
                          <Stop offset="0.34" stopColor="#05784E" />
                          <Stop offset="0.68" stopColor="#035033" />
                          <Stop offset="1" stopColor="#21392F" />
                        </RadialGradient>
                      </Defs>
                      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#radar-night)" />
                      {([1, 2, 3] as const).map((r) => (
                        <Circle
                          key={r}
                          cx={size / 2}
                          cy={size / 2}
                          r={size * RADAR_RINGS[r].radius}
                          fill="none"
                          stroke="#B7FFE5"
                          strokeOpacity={0.2}
                        />
                      ))}
                    </Svg>
                    <Wave size={size} moving={moving} />
                    <Light size={size} moving={moving} />
                  </View>
                  {([3, 2, 1] as const).map((ring) => (
                    <Ring key={ring} ring={ring} moving={moving}>
                      {(upright) =>
                        placed
                          .filter((x) => x.p.ring === ring)
                          .map(({ p, angle }) => {
                            const dot = size * RADAR_RINGS[ring].size;
                            const far = size * RADAR_RINGS[ring].radius;
                            const color = RADAR_GLOW_COLORS[radarPrimaryRel(p.rels)];
                            const picked = focus?.person.userId === p.person.userId;
                            const face = (
                              <View
                                style={[
                                  styles.face,
                                  {
                                    width: dot,
                                    height: dot,
                                    borderRadius: dot / 2,
                                    borderColor: picked
                                      ? '#FFC94D'
                                      : p.active
                                        ? color
                                        : 'transparent',
                                    opacity: p.active || picked ? 1 : 0.55,
                                  },
                                ]}
                              >
                                <PersonAvatar
                                  userId={p.person.userId}
                                  name={p.person.displayName}
                                  uri={p.person.avatarUrl}
                                  size={dot - 4}
                                  presence={false}
                                />
                              </View>
                            );
                            return (
                              <Animated.View
                                key={p.person.userId}
                                style={[
                                  {
                                    position: 'absolute',
                                    width: dot,
                                    height: dot,
                                    left: size / 2 + far * Math.cos(angle) - dot / 2,
                                    top: size / 2 + far * Math.sin(angle) - dot / 2,
                                  },
                                  upright,
                                ]}
                              >
                                <PressableScale
                                  onPress={() => setChosen(p.person.userId)}
                                  hitSlop={6}
                                  accessibilityLabel={
                                    p.active
                                      ? `${p.person.displayName} ${WHAT[p.active.what]}`
                                      : p.person.displayName
                                  }
                                >
                                  {p.active ? (
                                    <Ping
                                      key={`${moving}:${angle}`}
                                      ring={ring}
                                      angle={angle}
                                      color={color}
                                      size={dot}
                                      moving={moving}
                                      started={started.current}
                                    >
                                      {face}
                                    </Ping>
                                  ) : (
                                    face
                                  )}
                                </PressableScale>
                              </Animated.View>
                            );
                          })
                      }
                    </Ring>
                  ))}
                  <View
                    pointerEvents="none"
                    style={[
                      styles.me,
                      {
                        left: (size - me) / 2,
                        top: (size - me) / 2,
                        width: me,
                        height: me,
                        borderRadius: me / 2,
                      },
                    ]}
                  >
                    <PersonAvatar
                      userId={env.me?.userId ?? ''}
                      name={env.me?.displayName ?? 'You'}
                      uri={env.me?.avatarUrl ?? null}
                      size={me - 6}
                      presence={false}
                    />
                  </View>
                  {more > 0 ? (
                    <PressableScale
                      onPress={() => openRadar()}
                      accessibilityLabel={`See ${more} more people`}
                      style={[styles.more, { backgroundColor: c.surface, borderColor: c.border }]}
                    >
                      <Text variant="meta" style={{ fontWeight: '700' }}>
                        +{compactCount(more)}
                      </Text>
                    </PressableScale>
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}
          {focus ? (
            <View style={[styles.focus, { backgroundColor: c.surfaceRaised }]}>
              <PersonAvatar
                userId={focus.person.userId}
                name={focus.person.displayName}
                uri={focus.person.avatarUrl}
                size={40}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="label" style={{ fontWeight: '700' }}>
                  {focus.person.displayName}
                </Text>
                <Text variant="meta" tone="subtle">
                  {focus.active
                    ? `${WHAT[focus.active.what]} · ${ago(focus.active.at)}`
                    : 'Quiet today'}
                </Text>
              </View>
              <PressableScale
                onPress={() => open(focus, focus.active?.what)}
                style={[styles.go, { backgroundColor: c.accent }]}
              >
                <Text variant="meta" style={{ color: c.onAccent, fontWeight: '700' }}>
                  {focus.active?.what === 'status' ? 'See status' : 'View profile'}
                </Text>
              </PressableScale>
            </View>
          ) : null}
          {blips.slice(0, env.compact ? 3 : 5).map((b) => (
            <Row
              key={b.person.userId}
              lead={
                <PersonAvatar
                  userId={b.person.userId}
                  name={b.person.displayName}
                  uri={b.person.avatarUrl}
                  size={32}
                />
              }
              title={b.person.displayName}
              detail={`${WHAT[b.what]} · ${ago(b.at)}`}
              onPress={() => open(b, b.what)}
              right={<View style={[styles.dot, { backgroundColor: colorOf(b) }]} />}
            />
          ))}
          {env.extras.radar.communities.slice(0, 2).map((cm) => (
            <Row
              key={cm.communityId}
              lead={<Emoji tint={cm.avatarColor}>💬</Emoji>}
              title={cm.name}
              detail={`${cm.activeGroups} busy group${cm.activeGroups === 1 ? '' : 's'} · ${ago(cm.lastAt)}`}
              onPress={() =>
                router.push({
                  pathname: '/network/communities/[id]',
                  params: { id: cm.communityId },
                })
              }
            />
          ))}
          {totals ? (
            <View style={styles.legend}>
              {RELATIONS.map((rel) => (
                <PressableScale
                  key={rel}
                  onPress={() => openRadar(rel)}
                  disabled={!totals[rel]}
                  accessibilityLabel={`${RADAR_REL_LABELS[rel]} ${totals[rel]}`}
                  style={[styles.chip, { borderColor: c.border }]}
                >
                  <View style={[styles.dot, { backgroundColor: RADAR_REL_COLORS[rel] }]} />
                  <Text variant="meta" tone="subtle">
                    {RADAR_REL_LABELS[rel]} {compactCount(totals[rel])}
                  </Text>
                </PressableScale>
              ))}
            </View>
          ) : null}
        </>
      )}
    </MyCard>
  );
}

const styles = StyleSheet.create({
  disc: { overflow: 'hidden', backgroundColor: '#035033' },
  face: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  me: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  more: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
  },
  focus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: 18,
    padding: space.sm,
    marginTop: space.md,
  },
  go: { minHeight: 40, justifyContent: 'center', borderRadius: 20, paddingHorizontal: 14 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
