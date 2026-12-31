import { Ionicons } from '@expo/vector-icons';
import {
  GEO_BY_CODE,
  GEO_COUNTRIES,
  GEO_LANDMARK_ART,
  GEO_LEVELS,
  type GeoContinent,
  type GeoQuestion,
  type GeoState,
  type GeoTwist,
} from '@sampledge/contracts';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, type ReactNode, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Circle, G, Path, Rect, SvgUri, SvgXml } from 'react-native-svg';
import { useApp } from '../../../state/AppProvider';
import { useDeep } from '../../../lib/gameLook';
import type { Exhibit } from '../../games/canvasBoardTypes';
import { ExhibitBox } from '../../games/ExhibitBox';
import { LookSwitch } from '../../games/LookSwitch';
import { useTheme } from '../../../theme/ThemeProvider';
import { Text } from '../../Text';

/**
 * The Geography & Flags board on the phone (docs/brain-geography.md). Same rules and actions as
 * the web board; flags, the map and outlines come from the server's public files.
 */

type World = {
  w: number;
  h: number;
  sphere: string;
  others: string[];
  countries: Record<
    string,
    {
      d: string;
      box: [number, number, number, number];
      cap: [number, number];
      dot?: [number, number];
    }
  >;
};
const cache: { world?: Promise<World>; outlines?: Promise<Record<string, string>> } = {};

function useOrigin(): string {
  const { session } = useApp();
  return (session?.serverUrl ?? '').replace(/\/+$/, '');
}
function useJson<T>(key: 'world' | 'outlines', origin: string): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    if (!origin) return;
    let live = true;
    const p = (cache[key] ??= fetch(`${origin}/brain/geo/${key}.json`).then((r) => {
      if (!r.ok) throw new Error('map');
      return r.json();
    }) as never) as Promise<T>;
    p.then((d) => live && setV(d)).catch(() => {
      delete cache[key];
    });
    return () => {
      live = false;
    };
  }, [key, origin]);
  return v;
}

const flagText = new Map<string, Promise<string>>();
/** The flags' drawings for the 3D pictures: undefined while loading, null if one can't be had. */
function useFlagSvgs(codes: readonly string[]): string[] | null | undefined {
  const origin = useOrigin();
  const key = codes.join();
  const [got, setGot] = useState<{ key: string; svgs: string[] | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const one = (c: string) => {
      const kept = flagText.get(c);
      if (kept) return kept;
      const p = fetch(`${origin}/flags/${c.toUpperCase()}.svg`).then((r) => {
        if (!r.ok) throw new Error('flag');
        return r.text();
      });
      flagText.set(c, p);
      p.catch(() => flagText.delete(c));
      return p;
    };
    Promise.all(key.split(',').map(one))
      .then((svgs) => live && setGot({ key, svgs }))
      .catch(() => live && setGot({ key, svgs: null }));
    return () => {
      live = false;
    };
  }, [key, origin]);
  return got?.key === key ? got.svgs : undefined;
}

function FlagStage({ code, twist, flat }: { code: string; twist?: GeoTwist; flat: ReactNode }) {
  const svgs = useFlagSvgs(useMemo(() => [code], [code]));
  const { crop, gray } = twist ?? {};
  const show = useMemo<Exhibit | null | undefined>(
    () => svgs && { kind: 'flag', svg: svgs[0]!, crop, gray },
    [svgs, crop, gray],
  );
  return <ExhibitBox show={show} flat={flat} label="Flag" ratio={0.7} />;
}
function OutlineStage({ code, rotate, flat }: { code: string; rotate?: number; flat: ReactNode }) {
  const all = useJson<Record<string, string>>('outlines', useOrigin());
  const d = all?.[code];
  const show = useMemo<Exhibit | null | undefined>(
    () => (d ? { kind: 'outline', d, rotate } : all ? null : undefined),
    [d, all, rotate],
  );
  return <ExhibitBox show={show} flat={flat} label="Country outline" ratio={0.8} />;
}
function LandmarkStage({ svg, flat }: { svg: string; flat: ReactNode }) {
  const show = useMemo<Exhibit>(() => ({ kind: 'picture', svg }), [svg]);
  return <ExhibitBox show={show} flat={flat} label="Landmark" ratio={0.75} />;
}
/** The globe you turn and tap, or the flat map. */
function Globe({
  id,
  flat,
  onPick,
  highlight,
  pin,
  focus,
  noBorders,
  selected,
  right,
  wrong,
}: {
  id: string;
  flat: ReactNode;
  onPick?: (code: string) => void;
  highlight?: string;
  pin?: [number, number];
  focus?: string | null;
  noBorders?: boolean;
  selected?: readonly string[];
  right?: readonly string[];
  wrong?: string | null;
}) {
  const map = useJson<World>('world', useOrigin());
  const pickable = !!onPick;
  const show = useMemo<Exhibit | undefined>(
    () =>
      map
        ? {
            kind: 'globe',
            id,
            map,
            highlight,
            pin,
            focus,
            noBorders,
            pickable,
            selected,
            right,
            wrong,
          }
        : undefined,
    [map, id, highlight, pin, focus, noBorders, pickable, selected, right, wrong],
  );
  return <ExhibitBox show={show} flat={flat} label="Globe" ratio={1} onPick={onPick} zoom />;
}
function FlagRow({
  items,
  onPick,
  flat,
}: {
  items: { code: string; open: boolean; state?: 'on' | 'gone' }[];
  onPick: (code: string) => void;
  flat: ReactNode;
}) {
  const key = JSON.stringify(items);
  const codes = useMemo(() => (JSON.parse(key) as typeof items).map((i) => i.code), [key]);
  const svgs = useFlagSvgs(codes);
  const show = useMemo<Exhibit | null | undefined>(
    () =>
      svgs && {
        kind: 'flags',
        items: (JSON.parse(key) as typeof items).map((x, i) => ({
          id: x.code,
          svg: svgs[i]!,
          open: x.open,
          state: x.state,
        })),
      },
    [svgs, key],
  );
  return <ExhibitBox show={show} flat={flat} label="Flags to choose from" ratio={0.8} onPick={onPick} />; // prettier-ignore
}

export function GeoFlag({ code, twist, width }: { code: string; twist?: GeoTwist; width: number }) {
  const origin = useOrigin();
  const h = (width * 2) / 3;
  const crop = twist?.crop;
  return (
    <View
      style={{ width, height: h, borderRadius: 8, overflow: 'hidden', backgroundColor: '#0002' }}
      accessibilityLabel="Flag"
    >
      <View
        style={
          crop !== undefined
            ? {
                width: width * 2,
                height: h * 2,
                marginLeft: crop % 2 ? -width : 0,
                marginTop: crop >= 2 ? -h : 0,
              }
            : { width, height: h }
        }
      >
        <SvgUri
          uri={`${origin}/flags/${code.toUpperCase()}.svg`}
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid slice"
        />
      </View>
      {twist?.gray ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#64748B', opacity: 0.55 }]} />
      ) : null}
    </View>
  );
}

function GeoOutline({ code, twist, size }: { code: string; twist?: GeoTwist; size: number }) {
  const outlines = useJson<Record<string, string>>('outlines', useOrigin());
  if (!outlines?.[code]) return <View style={{ width: size, height: size }} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <G rotation={twist?.rotate ?? 0} origin="50, 50">
        <Path d={outlines[code]} fill="#34D399" stroke="#0F172A" strokeWidth={0.8} />
      </G>
    </Svg>
  );
}

const MapBase = memo(function MapBase({
  world,
  noBorders,
  onPick,
}: {
  world: World;
  noBorders: boolean;
  onPick?: (c: string) => void;
}) {
  return (
    <G>
      {world.others.map((d, i) => (
        <Path key={i} d={d} fill={noBorders ? '#A7C4A0' : '#94A3B8'} />
      ))}
      {Object.entries(world.countries).map(([code, c]) =>
        c.d ? (
          <Path
            key={code}
            d={c.d}
            fill="#A7C4A0"
            stroke={noBorders ? 'none' : '#F8FAFC'}
            strokeWidth={0.35}
            onPress={onPick ? () => onPick(code) : undefined}
          />
        ) : null,
      )}
    </G>
  );
});

type Box = { x: number; y: number; w: number; h: number };
function GeoMap({
  highlight,
  pin,
  focus,
  noBorders,
  selected,
  right,
  wrong,
  onPick,
}: {
  highlight?: string;
  pin?: [number, number];
  focus?: GeoContinent | null;
  noBorders?: boolean;
  selected: readonly string[];
  right?: readonly string[];
  wrong?: string | null;
  onPick?: (c: string) => void;
}) {
  const world = useJson<World>('world', useOrigin());
  const [W, setW] = useState(0);
  const home = useMemo<Box | null>(() => {
    if (!world) return null;
    if (!focus) return { x: 0, y: 0, w: world.w, h: world.h };
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9;
    for (const k of GEO_COUNTRIES) {
      const b = world.countries[k.code]?.box;
      if (
        k.continents[0] !== focus ||
        !b ||
        (focus === 'OC' && b[0] < world.w * 0.3) ||
        b[2] > world.w * 0.3
      )
        continue;
      x0 = Math.min(x0, b[0]);
      y0 = Math.min(y0, b[1]);
      x1 = Math.max(x1, b[0] + b[2]);
      y1 = Math.max(y1, b[1] + b[3]);
    }
    const w = Math.max(x1 - x0 + 40, ((y1 - y0 + 40) * world.w) / world.h);
    return clamp(world, {
      x: (x0 + x1) / 2 - w / 2,
      y: (y0 + y1) / 2 - (w * world.h) / world.w / 2,
      w,
      h: (w * world.h) / world.w,
    });
  }, [world, focus]);
  const [vb, setVb] = useState<Box | null>(null);
  useEffect(() => setVb(home), [home]);
  const vbRef = useRef(vb);
  vbRef.current = vb;
  const start = useRef<Box | null>(null);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) + Math.abs(g.dy) > 8,
        onPanResponderGrant: () => {
          start.current = vbRef.current;
        },
        onPanResponderMove: (_e, g) => {
          const b = start.current;
          if (!b || !world || !W) return;
          const k = b.w / W;
          setVb(clamp(world, { ...b, x: b.x - g.dx * k, y: b.y - g.dy * k }));
        },
      }),
    [world, W],
  );
  if (!world || !vb) return <View style={[styles.map, { aspectRatio: 1000 / 520 }]} />;
  const zoom = (f: number) =>
    setVb((b) => {
      if (!b) return b;
      const w = Math.min(world.w, Math.max(world.w / 40, b.w * f));
      const h = (w * world.h) / world.w;
      return clamp(world, { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h });
    });
  const unit = vb.w / world.w;
  const mark = (code: string, fill: string, key: string) => {
    const c = world.countries[code];
    if (!c) return null;
    const p = c.dot ?? c.cap;
    return (
      <G key={key}>
        {c.d ? <Path d={c.d} fill={fill} stroke="#fff" strokeWidth={0.8 * unit} /> : null}
        {c.dot || !c.d ? (
          <Circle cx={p[0]} cy={p[1]} r={5 * unit} fill={fill} stroke="#fff" strokeWidth={unit} />
        ) : null}
      </G>
    );
  };
  const pinAt = pin ? project(world, pin[0], pin[1]) : null;
  return (
    <View
      style={styles.map}
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
      {...pan.panHandlers}
    >
      <Svg
        width="100%"
        style={{ aspectRatio: 1000 / 520 }}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      >
        <Rect x={0} y={0} width={world.w} height={world.h} fill="#020617" />
        <Path d={world.sphere} fill="#0C4A6E" />
        <MapBase world={world} noBorders={!!noBorders} onPick={onPick} />
        {Object.entries(world.countries).map(([code, c]) =>
          c.dot || !c.d ? (
            <Circle
              key={code}
              cx={(c.dot ?? c.cap)[0]}
              cy={(c.dot ?? c.cap)[1]}
              r={Math.max(1.8, 4 * unit)}
              fill="#A7C4A0"
              stroke="#F8FAFC"
              strokeWidth={0.5 * unit}
              onPress={onPick ? () => onPick(code) : undefined}
            />
          ) : null,
        )}
        {highlight ? mark(highlight, '#F59E0B', 'hl') : null}
        {selected.map((c) => mark(c, '#818CF8', `s${c}`))}
        {(right ?? []).map((c) => mark(c, '#22C55E', `r${c}`))}
        {wrong ? mark(wrong, '#EF4444', 'w') : null}
        {pinAt ? (
          <Circle
            cx={pinAt[0]}
            cy={pinAt[1]}
            r={7 * unit}
            fill="#F43F5E"
            stroke="#fff"
            strokeWidth={2 * unit}
          />
        ) : null}
      </Svg>
      <View style={styles.zoom}>
        {[
          ['add', 1 / 1.6],
          ['remove', 1.6],
        ].map(([icon, f]) => (
          <Pressable
            key={icon as string}
            onPress={() => zoom(f as number)}
            style={styles.zoomBtn}
            accessibilityLabel={icon === 'add' ? 'Zoom in' : 'Zoom out'}
          >
            <Ionicons name={icon as 'add'} size={18} color="#0F172A" />
          </Pressable>
        ))}
        <Pressable
          onPress={() => setVb(home)}
          style={styles.zoomBtn}
          accessibilityLabel="Reset the map"
        >
          <Ionicons name="refresh" size={16} color="#0F172A" />
        </Pressable>
      </View>
    </View>
  );
}

function clamp(world: World, b: Box): Box {
  const w = Math.min(world.w, b.w);
  const h = (w * world.h) / world.w;
  return {
    x: Math.min(Math.max(b.x, 0), world.w - w),
    y: Math.min(Math.max(b.y, 0), world.h - h),
    w,
    h,
  };
}
/** Natural Earth projection, as the map was built (scripts/brain-geo/build-map.mjs). */
function project(world: World, lat: number, lon: number): [number, number] {
  const l = (lon * Math.PI) / 180;
  const p = (lat * Math.PI) / 180;
  const p2 = p * p;
  const p4 = p2 * p2;
  const x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
  const y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
  const k = Math.min((world.w - 8) / (2 * 2.7379), (world.h - 8) / (2 * 1.4224));
  return [world.w / 2 + x * k, world.h / 2 - y * k];
}

const codeOf = (name: string) => GEO_COUNTRIES.find((c) => c.name === name)?.code ?? null;

export function GeoBoard({
  state: s,
  onAction,
  now,
  disabled,
}: {
  state: GeoState;
  onAction: (a: Record<string, unknown>) => void;
  now: () => number;
  disabled?: boolean;
}) {
  const flags = s.game.startsWith('brain-flag');
  const L = GEO_LEVELS[s.d];
  const reviewing = s.review && !!s.last;
  const q = s.qs[reviewing ? s.last!.q : Math.min(s.i, s.qs.length - 1)];
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const timed = !s.over && !s.review && (L.limitMs !== null || s.endT !== null);
  useEffect(() => {
    if (!timed || disabled) return;
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [timed, disabled]);
  const { theme } = useTheme();
  const [W, setW] = useState(320);
  const act = (a: Record<string, unknown>) => {
    if (disabled) return;
    void Haptics.selectionAsync().catch(() => {});
    onAction(a);
  };
  if (!q) return null;
  const t = now();
  const left =
    s.endT !== null
      ? Math.max(0, s.endT - t)
      : L.limitMs
        ? Math.max(0, L.limitMs - (t - s.qStart))
        : null;
  const colors: [string, string] = flags ? ['#991B1B', '#1E3A8A'] : ['#064E3B', '#172554'];

  return (
    <LinearGradient
      colors={colors}
      style={styles.board}
      onLayout={(e) => setW(e.nativeEvent.layout.width - 24)}
    >
      <View style={styles.chips}>
        <Chip label="Score" value={String(s.score)} />
        <Chip
          label={s.endT !== null ? 'Flags' : 'Question'}
          value={
            s.endT !== null ? String(s.correct) : `${Math.min(s.i + 1, s.qs.length)}/${s.qs.length}`
          }
        />
        <Chip label="Streak" value={`🔥${s.streak}`} />
        {s.lives !== null ? <Chip label="Lives" value={'❤️'.repeat(s.lives) || '0'} /> : null}
        {left !== null && !s.over ? (
          <Chip label="Time" value={`${Math.ceil(left / 1000)}s`} />
        ) : null}
      </View>
      {s.over ? (
        <View style={{ gap: 8 }}>
          <Text variant="title" style={styles.white}>
            Your answers
          </Text>
          {s.hist.map((h, i) => (
            <View key={i} style={[styles.card, { backgroundColor: theme.colors.surfaceRaised }]}>
              <Text variant="label">{`${h.ok ? '✅' : '❌'} ${s.qs[i]?.ask ?? ''}`}</Text>
              <Text variant="meta" tone="muted">
                {h.ok ? s.qs[i]?.answerText : `You: ${h.given} · Answer: ${s.qs[i]?.answerText}`}
              </Text>
              <Text variant="meta" tone="subtle">
                {s.qs[i]?.explain}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <>
          <LookSwitch />
          <Stage q={q} s={s} width={W} reviewing={reviewing} act={act} />
          <Text variant="overline" style={[styles.white, { opacity: 0.7, textAlign: 'center' }]}>
            {q.label}
          </Text>
          <Text variant="heading" style={[styles.white, { textAlign: 'center' }]}>
            {q.ask}
          </Text>
          {reviewing ? (
            <Review s={s} q={q} act={act} />
          ) : (
            <Answer q={q} s={s} act={act} width={W} />
          )}
        </>
      )}
    </LinearGradient>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.chip}>
      <Text variant="overline" style={{ color: '#ffffffaa', fontSize: 9 }}>
        {label}
      </Text>
      <Text variant="label" style={styles.white}>
        {value}
      </Text>
    </View>
  );
}

function Stage({
  q,
  s,
  width,
  reviewing,
  act,
}: {
  q: GeoQuestion;
  s: GeoState;
  width: number;
  reviewing: boolean;
  act: (a: Record<string, unknown>) => void;
}) {
  const sh = q.show;
  const { deep } = useDeep();
  // Questions in words: the world turns, and flies to the country once you have answered.
  const spin =
    deep && GEO_BY_CODE[q.subject] && !s.game.startsWith('brain-flag') ? (
      <Globe id={String(s.i)} right={reviewing ? [q.subject] : undefined} flat={null} />
    ) : null;
  if (q.input === 'map' || q.input === 'multi' || sh.map) {
    const answer = Array.isArray(q.answer)
      ? (q.answer as string[])
      : typeof q.answer === 'string'
        ? [q.answer]
        : [];
    const look = {
      highlight: sh.map?.highlight,
      pin: sh.map?.pin,
      focus: sh.map?.focus ?? null,
      noBorders: sh.twist?.noBorders,
      selected: q.input === 'multi' && !reviewing ? s.picks : [],
      right: reviewing && (q.input === 'map' || q.input === 'multi') ? answer : undefined,
      wrong: reviewing && q.input === 'map' && !s.last!.ok ? codeOf(s.last!.given) : null,
      onPick: reviewing
        ? undefined
        : q.input === 'map'
          ? (c: string) => act({ map: c })
          : q.input === 'multi'
            ? (c: string) => c !== q.subject && act({ toggle: c })
            : undefined,
    };
    return <Globe id={String(s.i)} {...look} flat={<GeoMap {...look} />} />;
  }
  if (sh.clues) {
    const shown = reviewing ? sh.clues : sh.clues.slice(0, s.clues);
    return (
      <View style={{ gap: 6 }}>
        {spin}
        {shown.map((c, i) => (
          <View key={i} style={styles.clue}>
            <Text variant="label" style={styles.white}>{`${i + 1}.`}</Text>
            {c === '#outline' ? (
              <GeoOutline code={q.subject} size={80} />
            ) : c === '#flag' ? (
              <GeoFlag code={q.subject} width={80} />
            ) : (
              <Text variant="body" style={[styles.white, { flex: 1 }]}>
                {c}
              </Text>
            )}
          </View>
        ))}
        {!reviewing && s.clues < sh.clues.length ? (
          <Pressable
            onPress={() => act({ clue: true })}
            style={styles.more}
            accessibilityRole="button"
          >
            <Text variant="label" style={styles.white}>
              💡 Another clue (−12 points)
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  const big = Math.min(width, 300);
  if (sh.flag)
    return (
      <FlagStage
        code={sh.flag}
        twist={sh.twist}
        flat={
          <View style={{ alignItems: 'center' }}>
            <GeoFlag code={sh.flag} twist={sh.twist} width={big * 0.85} />
          </View>
        }
      />
    );
  if (sh.outline)
    return (
      <OutlineStage
        code={sh.outline}
        rotate={sh.twist?.rotate}
        flat={
          <View style={{ alignItems: 'center' }}>
            <GeoOutline code={sh.outline} twist={sh.twist} size={big * 0.8} />
          </View>
        }
      />
    );
  if (sh.landmark && GEO_LANDMARK_ART[sh.landmark])
    return (
      <LandmarkStage
        svg={GEO_LANDMARK_ART[sh.landmark]!}
        flat={
          <View style={{ alignItems: 'center', borderRadius: 16, overflow: 'hidden' }}>
            <SvgXml xml={GEO_LANDMARK_ART[sh.landmark]!} width={width} height={(width * 2) / 3} />
          </View>
        }
      />
    );
  return q.input === 'choice' || q.input === 'text' ? spin : null;
}

function Answer({
  q,
  s,
  act,
  width,
}: {
  q: GeoQuestion;
  s: GeoState;
  act: (a: Record<string, unknown>) => void;
  width: number;
}) {
  const [text, setText] = useState('');
  useEffect(() => setText(''), [s.i]);
  const [flag, setFlag] = useState<string | null>(null);
  if (q.input === 'choice') {
    const flagOpts = q.options!.some((o) => o.flag);
    const list = (
      <View
        style={[
          styles.choices,
          flagOpts && { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
        ]}
      >
        {q.options!.map((o, i) => (
          <Pressable
            key={`${s.i}-${i}`}
            onPress={() => act({ pick: i })}
            style={({ pressed }) => [
              styles.choice,
              flagOpts && { width: (width - 16) / 2 },
              pressed && { opacity: 0.7 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={o.flag ? `Choice ${i + 1}` : o.label}
          >
            {o.flag ? (
              <GeoFlag code={o.flag} width={(width - 40) / 2} />
            ) : (
              <Text variant="bodyStrong" style={{ color: '#0F172A' }}>
                {o.label}
              </Text>
            )}
          </Pressable>
        ))}
      </View>
    );
    if (!flagOpts) return list;
    return (
      <FlagRow
        items={q.options!.map((o) => ({ code: o.flag!, open: true }))}
        onPick={(c) => act({ pick: q.options!.findIndex((o) => o.flag === c) })}
        flat={list}
      />
    );
  }
  if (q.input === 'text')
    return (
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          autoFocus
          autoCorrect={false}
          autoCapitalize="words"
          maxLength={60}
          placeholder={q.textKind === 'capital' ? 'Type the capital city' : 'Type the country'}
          onSubmitEditing={() => text.trim() && act({ text: text.trim() })}
          style={styles.input}
          returnKeyType="done"
        />
        <Pressable
          onPress={() => text.trim() && act({ text: text.trim() })}
          style={styles.go}
          accessibilityRole="button"
        >
          <Text variant="label" style={styles.white}>
            Answer
          </Text>
        </Pressable>
      </View>
    );
  if (q.input === 'multi')
    return (
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Text variant="label" style={styles.white}>
          {s.picks.length
            ? s.picks.map((c) => GEO_BY_CODE[c]?.name).join(', ')
            : 'Tap the countries on the map.'}
        </Text>
        <Pressable
          onPress={() => s.picks.length && act({ done: true })}
          style={[styles.go, !s.picks.length && { opacity: 0.5 }]}
          accessibilityRole="button"
        >
          <Text variant="label" style={styles.white}>
            Done
          </Text>
        </Pressable>
      </View>
    );
  if (q.input === 'pairs') {
    const codes = q.answer as string[];
    const names = [...codes].sort((a, b) =>
      GEO_BY_CODE[a]!.name.localeCompare(GEO_BY_CODE[b]!.name),
    );
    return (
      <View style={{ gap: 10 }}>
        <FlagRow
          items={codes.map((c) => {
            const done = s.matched.includes(c);
            return { code: c, open: !done, state: done ? 'gone' : flag === c ? 'on' : undefined };
          })}
          onPick={setFlag}
          flat={
            <View style={styles.wrap}>
              {codes.map((c) => (
                <Pressable
                  key={c}
                  disabled={s.matched.includes(c)}
                  onPress={() => setFlag(c)}
                  style={[
                    styles.pairFlag,
                    flag === c && styles.sel,
                    s.matched.includes(c) && { opacity: 0.3 },
                  ]}
                  accessibilityLabel="Flag"
                >
                  <GeoFlag code={c} width={(width - 48) / 3} />
                </Pressable>
              ))}
            </View>
          }
        />
        <View style={styles.wrap}>
          {names.map((c) => (
            <Pressable
              key={c}
              disabled={!flag || s.matched.includes(c)}
              onPress={() => {
                act({ pair: [flag, c] });
                setFlag(null);
              }}
              style={[
                styles.choice,
                { width: (width - 16) / 2 },
                s.matched.includes(c) && { backgroundColor: '#BBF7D0' },
              ]}
            >
              <Text variant="label">{GEO_BY_CODE[c]!.name}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }
  return (
    <Text variant="meta" style={[styles.white, { textAlign: 'center', opacity: 0.8 }]}>
      Tap the country on the map. Drag to move; + and − zoom.
    </Text>
  );
}

function Review({
  s,
  q,
  act,
}: {
  s: GeoState;
  q: GeoQuestion;
  act: (a: Record<string, unknown>) => void;
}) {
  const { theme } = useTheme();
  const l = s.last!;
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surfaceRaised,
          borderColor: l.ok ? '#22C55E' : '#EF4444',
          borderWidth: 2,
        },
      ]}
    >
      <Text variant="heading">
        {l.ok
          ? `✅ Right! +${l.points}`
          : l.given === 'Timed out'
            ? '⏰ Out of time'
            : `❌ Not quite ${l.points < 0 ? l.points : ''}`}
      </Text>
      {!l.ok ? (
        <Text variant="body">{`${l.given !== 'Timed out' ? `You said ${l.given}. ` : ''}The answer is ${q.answerText}.`}</Text>
      ) : null}
      <Text variant="body" tone="muted">
        {q.explain}
      </Text>
      <Pressable
        onPress={() => act({ next: true })}
        style={[styles.go, { alignSelf: 'flex-end' }]}
        accessibilityRole="button"
      >
        <Text variant="label" style={styles.white}>
          Next →
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  board: { borderRadius: 24, padding: 12, gap: 12 },
  white: { color: '#fff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  chip: {
    backgroundColor: '#ffffff22',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: 'center',
    minWidth: 56,
  },
  map: { borderRadius: 16, overflow: 'hidden', backgroundColor: '#0C4A6E' },
  zoom: { position: 'absolute', right: 6, bottom: 6, gap: 4 },
  zoomBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#ffffffdd',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clue: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    backgroundColor: '#ffffff1f',
    borderRadius: 14,
    padding: 10,
  },
  more: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#ffffff55',
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
  },
  choices: { gap: 8 },
  choice: { backgroundColor: '#fff', borderRadius: 14, padding: 12, alignItems: 'center' },
  input: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    fontSize: 16,
  },
  go: {
    backgroundColor: '#F59E0B',
    borderRadius: 12,
    paddingHorizontal: 16,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { borderRadius: 16, padding: 12, gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  pairFlag: { padding: 4, borderRadius: 10, backgroundColor: '#ffffffcc' },
  sel: { borderWidth: 3, borderColor: '#FCD34D' },
});
