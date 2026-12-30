import {
  WHEEL_BULBS,
  partArt,
  wheelStop,
  wheelSvg,
  wheelTurn,
  type BenefitGame,
} from '@sampledge/contracts';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, SvgXml } from 'react-native-svg';
import { useBenefitPicture } from '../../lib/benefits';
import { useStill } from '../streaks/Flame';
import { useArtId } from './Parts';

/**
 * The prize wheel on the phone (docs/rewards-benefits.md → The wheel): the same drawing as on the
 * web, out of the contracts. It only shows where the server says it stops.
 */
export type Part = BenefitGame['parts'][number];
const SPIN_MS = 5400;
const ROUNDS = 7;
/** How far the pointer stands over the top of the drawing. */
const OVER = 24;

/** The moments at which a part goes past the pointer, no closer than the ear can tell apart. */
function tickTimes(from: number, end: number, of: number): number[] {
  const out: number[] = [];
  let last = Math.floor((from * of) / 360);
  for (let ms = 0; ms <= SPIN_MS; ms += 10) {
    const at = Math.floor(((from + (end - from) * wheelTurn(ms / SPIN_MS)) * of) / 360);
    if (at !== last && ms - (out.at(-1) ?? -100) >= 70) out.push(ms);
    last = at;
  }
  return out;
}

export function Wheel({
  parts,
  to = null,
  spinning = false,
  won = false,
  onTick,
  onStop,
  width,
}: {
  parts: Part[];
  /** The part the server drew. */
  to?: string | null;
  spinning?: boolean;
  /** Standing still on it: the part lights up. */
  won?: boolean;
  onTick?: () => void;
  onStop?: () => void;
  width: number;
}) {
  const id = useArtId();
  const picture = useBenefitPicture();
  const still = useStill();
  const n = Math.max(1, parts.length);
  const height = (width * 452) / 400;
  const svg = useMemo(
    () =>
      wheelSvg(
        parts.map((p) => ({
          label: p.label,
          color: p.color,
          art: partArt(p),
          picture: picture(p.pictureId),
        })),
        id,
      ),
    [parts, id, picture],
  );
  const turn = useRef(new Animated.Value(0)).current;
  const angle = useRef(0);
  const blink = useRef(new Animated.Value(0)).current;
  const calls = useRef({ onTick, onStop });
  calls.current = { onTick, onStop };
  const i = parts.findIndex((p) => p.id === to);
  useEffect(() => {
    if (!spinning || i < 0) return;
    const from = angle.current;
    const stand = wheelStop(i, n);
    const end = 360 * ROUNDS + stand;
    let told = false;
    const stop = () => {
      if (told) return;
      told = true;
      angle.current = stand;
      turn.setValue(stand);
      calls.current.onStop?.();
    };
    if (still) {
      const t = setTimeout(stop, 300);
      return () => clearTimeout(t);
    }
    turn.setValue(from);
    const a = Animated.timing(turn, {
      toValue: end,
      duration: SPIN_MS,
      easing: wheelTurn,
      useNativeDriver: true,
    });
    a.start(({ finished }) => finished && stop());
    // The end may never be told (the app in the background): the clock says it.
    const timers = [
      setTimeout(stop, SPIN_MS + 400),
      ...tickTimes(from, end, n).map((ms) => setTimeout(() => calls.current.onTick?.(), ms)),
    ];
    return () => {
      timers.forEach(clearTimeout);
      a.stop();
    };
  }, [spinning, i, n, still, turn]);
  useEffect(() => {
    if (still) return;
    const ms = spinning ? 150 : 500;
    const loop = Animated.loop(
      Animated.sequence(
        [1, 0].map((toValue) =>
          Animated.timing(blink, { toValue, duration: ms, useNativeDriver: true }),
        ),
      ),
    );
    loop.start();
    return () => loop.stop();
  }, [spinning, still, blink]);
  const half = Math.PI / n;
  const bulbs = (odd: number, fill: string) =>
    WHEEL_BULBS.map((b, k) =>
      k % 2 === odd ? <Circle key={k} cx={b.x} cy={b.y} r={5.5} fill={fill} /> : null,
    );
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Wheel with ${n} results`}
      style={{ width, height }}
    >
      <SvgXml xml={svg.back} width={width} height={height} style={StyleSheet.absoluteFill} />
      {/* A square around the middle of the disc, so that it turns around its own centre. */}
      <Animated.View
        style={{
          position: 'absolute',
          width,
          height: width,
          overflow: 'hidden',
          borderRadius: width / 2,
          transform: [
            { rotate: turn.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }) },
          ],
        }}
      >
        <SvgXml
          xml={svg.disc}
          width={width}
          height={height}
          style={{ position: 'absolute', top: 0, left: 0 }}
        />
      </Animated.View>
      <Svg viewBox="0 0 400 452" width={width} height={height} style={StyleSheet.absoluteFill}>
        {bulbs(0, '#FFD84A')}
        {bulbs(1, '#FFFFFF')}
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: blink }]}>
        <Svg viewBox="0 0 400 452" width={width} height={height}>
          {bulbs(0, '#FFFFFF')}
          {bulbs(1, '#FFD84A')}
          {won && n > 1 ? (
            <Path
              fill="#fff"
              fillOpacity={0.5}
              d={`M200 200L${200 - 158 * Math.sin(half)} ${200 - 158 * Math.cos(half)}A158 158 0 0 1 ${200 + 158 * Math.sin(half)} ${200 - 158 * Math.cos(half)}Z`}
            />
          ) : null}
        </Svg>
      </Animated.View>
      {/* The pointer looks over the edge: a phone cuts a drawing off there, so this one is taller. */}
      <SvgXml
        xml={svg.front.replace('0 0 400 452', `0 -${OVER} 400 ${452 + OVER}`)}
        width={width}
        height={(width * (452 + OVER)) / 400}
        style={{ position: 'absolute', left: 0, top: (-width * OVER) / 400 }}
      />
    </View>
  );
}

const KEY = 'sc.rewards.sound';
/* eslint-disable @typescript-eslint/no-require-imports */
const SOUNDS = {
  tick: require('../../../assets/sounds/reward_tick.wav') as number,
  win: require('../../../assets/sounds/reward_win.wav') as number,
};
/* eslint-enable @typescript-eslint/no-require-imports */
/** Sound and a light tap while it turns; off with one press, and it stays off. */
export function useWheelSound() {
  const [on, setOn] = useState(true);
  const players = useRef<Partial<Record<keyof typeof SOUNDS, AudioPlayer>>>({});
  useEffect(() => {
    void Storage.getItem(KEY).then(
      (v) => setOn(v !== 'off'),
      () => undefined,
    );
    const made = players.current;
    return () => Object.values(made).forEach((p) => p.remove());
  }, []);
  const play = (what: keyof typeof SOUNDS, volume: number) => {
    if (!on) return;
    try {
      const p = (players.current[what] ??= createAudioPlayer(SOUNDS[what]));
      p.volume = volume;
      void p.seekTo(0).catch(() => undefined);
      p.play();
    } catch {
      // No sound here: the wheel turns all the same.
    }
  };
  return {
    on,
    set: (v: boolean) => {
      setOn(v);
      void Storage.setItem(KEY, v ? 'on' : 'off').catch(() => undefined);
    },
    tick: () => {
      play('tick', 0.4);
      if (on) void Haptics.selectionAsync().catch(() => undefined);
    },
    win: () => {
      play('win', 0.8);
      if (on)
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => undefined,
        );
    },
  };
}
