import { Ionicons } from '@expo/vector-icons';
import {
  JIGDI_ART,
  jigdiPercent,
  jigdiPiecePath,
  seededRandom,
  type JigdiState,
  type SceneStat,
} from '@sampledge/contracts';
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ImageSourcePropType,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { ClipPath, Defs, G, Image as SvgImage, Path, Rect } from 'react-native-svg';
import { JIGDI_IMAGES } from '../../../assets/games/jigdi';
import { Text } from '../Text';
import { useDeep } from '../../lib/gameLook';
import { useTheme } from '../../theme/ThemeProvider';
import type { Exhibit } from './canvasBoardTypes';
import { ExhibitBox } from './ExhibitBox';
import { LookSwitch } from './LookSwitch';

/** The picture of a Jigdi game: a pack picture, or your own photo kept on this phone. */
export function jigdiSource(art: number, photo?: string | null): ImageSourcePropType | null {
  if (art < 0) return photo ? { uri: photo } : null;
  const id = JIGDI_ART[art]?.id ?? JIGDI_ART[0]!.id;
  return JIGDI_IMAGES[id] ?? null;
}

const photoFile = (sessionId: string) => {
  const dir = new Directory(Paths.document, 'jigdi');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return new File(dir, `${sessionId}.jpg`);
};
/** The picture as a data URL for the 3D board: its page can't read files of the app. */
function usePictureData(src: ImageSourcePropType | null, on: boolean): string | null {
  const [got, setGot] = useState<{ src: ImageSourcePropType; data: string } | null>(null);
  useEffect(() => {
    if (!src || !on) return;
    let live = true;
    void (async () => {
      let uri = (src as { uri?: string }).uri;
      if (!uri) {
        const a = await Asset.fromModule(src as number).downloadAsync();
        uri = a.localUri ?? a.uri;
      }
      // In a browser the address itself will do.
      const type = /\.webp/i.test(uri) ? 'webp' : /\.png/i.test(uri) ? 'png' : 'jpeg';
      const data =
        Platform.OS === 'web' ? uri : `data:image/${type};base64,${await new File(uri).base64()}`;
      if (live) setGot({ src, data });
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [src, on]);
  return got && got.src === src ? got.data : null;
}

/** Keep your photo for a Custom game on this phone (for Resume). Nothing is uploaded. */
export function keepJigdiPhoto(sessionId: string, uri: string): string {
  try {
    const f = photoFile(sessionId);
    if (!f.exists) new File(uri).copy(f);
    return f.uri;
  } catch {
    return uri;
  }
}
export function readJigdiPhoto(sessionId: string): string | null {
  try {
    const f = photoFile(sessionId);
    return f.exists ? f.uri : null;
  } catch {
    return null;
  }
}
export function forgetJigdiPhoto(sessionId: string) {
  try {
    const f = photoFile(sessionId);
    if (f.exists) f.delete();
  } catch {
    // nothing to do
  }
}

type Drag = { i: number; x: number; y: number; moved: number };

/**
 * Jigdi on the phone (docs/games-hub.md → Jigdi): drag pieces from the tray onto the board;
 * close enough snaps it in. With turning pieces, tap a piece to turn it first.
 */
export function JigdiBoard({
  state: s,
  onAction,
  disabled,
  photo,
  stats,
  onDragging,
}: {
  state: JigdiState;
  onAction: (a: unknown) => void;
  disabled?: boolean;
  photo?: string | null;
  stats?: SceneStat[];
  /** Tell the page to stop scrolling while a piece is held. */
  onDragging?: (on: boolean) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [W, setW] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [peek, setPeek] = useState(false);
  const [moved, setMoved] = useState<Record<number, { x: number; y: number; s: number }>>({});
  const count = s.cols * s.rows;
  const H = W * 0.75;
  const cw = W / Math.max(1, s.cols);
  const ch = H / Math.max(1, s.rows);
  const src = useMemo(() => jigdiSource(s.art, photo), [s.art, photo]);
  const { deep } = useDeep();
  const data = usePictureData(src, deep);

  // Tray under the board: a shuffled grid of smaller pieces.
  const tray = useMemo(() => {
    const rand = seededRandom((s.seed + s.level * 7919) >>> 0);
    const ids = Array.from({ length: count }, (_, i) => i);
    for (let k = ids.length - 1; k > 0; k--) {
      const j = Math.floor(rand() * (k + 1));
      [ids[k], ids[j]] = [ids[j]!, ids[k]!];
    }
    const perRow = Math.min(6, Math.max(4, s.cols));
    const slot = W / perRow;
    const sc = Math.min(1, slot / (Math.max(cw, ch) * 1.45));
    const spots = new Map<number, { x: number; y: number; s: number }>();
    let k = 0;
    for (const i of ids) {
      spots.set(i, {
        x: (k % perRow) * slot + (slot - cw * sc) / 2,
        y: H + 16 + Math.floor(k / perRow) * slot + (slot - ch * sc) / 2,
        s: sc,
      });
      k++;
    }
    return { spots, height: Math.ceil(count / perRow) * slot };
  }, [s.seed, s.level, s.cols, count, W, H, cw, ch]);

  const home = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: (i % s.cols) * cw,
        y: Math.floor(i / s.cols) * ch,
        s: 1,
      })),
    [count, s.cols, cw, ch],
  );
  const spotOf = (i: number) => {
    if (s.placed[i]) return home[i]!;
    if (drag?.i === i) return { x: drag.x, y: drag.y, s: 1 };
    return moved[i] ?? tray.spots.get(i)!;
  };

  const grab = useRef<{ i: number; ox: number; oy: number; fx0: number; fy0: number } | null>(null);
  // Handlers are made once per piece (so pieces don't redraw while one moves) and read the
  // latest position through this ref.
  /** A piece was let go: turned, put in place, or left where it lies. */
  const drop = (i: number, x: number, y: number, travel: number) => {
    if (disabled || s.placed[i]) return;
    if (travel < 6) {
      if (s.rotating && s.rot[i]) onAction({ rotate: i });
      return;
    }
    const tx = (i % s.cols) * cw;
    const ty = Math.floor(i / s.cols) * ch;
    const near = Math.abs(x - tx) < cw * 0.3 && Math.abs(y - ty) < ch * 0.3;
    if (near) {
      onAction({ place: i });
      if (!s.rot[i]) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setMoved(({ [i]: _, ...rest }) => rest);
        return;
      }
    }
    const onBoard = y + ch / 2 < H && y + ch / 2 > 0;
    if (onBoard && !near) onAction({ miss: true });
    setMoved((m) => ({ ...m, [i]: { x, y, s: onBoard ? 1 : (tray.spots.get(i)?.s ?? 1) } }));
  };
  const live = useRef({ disabled, s, cw, ch, spotOf, onDragging, drop });
  live.current = { disabled, s, cw, ch, spotOf, onDragging, drop };
  const responders = useRef(new Map<string, ReturnType<typeof PanResponder.create>>());
  const responderFor = (i: number) => {
    const key = `${s.level}-${i}`;
    let r = responders.current.get(key);
    if (!r) {
      r = makeResponder(i);
      responders.current.set(key, r);
    }
    return r;
  };
  const makeResponder = (i: number) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => !live.current.disabled && !live.current.s.placed[i],
      onMoveShouldSetPanResponder: () => !live.current.disabled && !live.current.s.placed[i],
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { spotOf, cw, ch } = live.current;
        const at = spotOf(i);
        // The finger in board coordinates (no window measuring: the page may scroll).
        const m = Math.min(cw, ch) * 0.3 * at.s;
        const fx0 = at.x - m + e.nativeEvent.locationX;
        const fy0 = at.y - m + e.nativeEvent.locationY;
        // Grow to full size around the finger.
        const ox = (fx0 - at.x) / at.s;
        const oy = (fy0 - at.y) / at.s;
        grab.current = { i, ox, oy, fx0, fy0 };
        setDrag({ i, x: fx0 - ox, y: fy0 - oy, moved: 0 });
        live.current.onDragging?.(true);
      },
      onPanResponderMove: (_e, g) => {
        const gr = grab.current;
        if (!gr) return;
        setDrag({
          i,
          x: gr.fx0 + g.dx - gr.ox,
          y: gr.fy0 + g.dy - gr.oy,
          moved: Math.abs(g.dx) + Math.abs(g.dy),
        });
      },
      onPanResponderRelease: (_e, g) => {
        live.current.onDragging?.(false);
        const gr = grab.current;
        grab.current = null;
        setDrag(null);
        if (!gr) return;
        live.current.drop(i, gr.fx0 + g.dx - gr.ox, gr.fy0 + g.dy - gr.oy, Math.abs(g.dx) + Math.abs(g.dy)); // prettier-ignore
      },
      onPanResponderTerminate: () => {
        live.current.onDragging?.(false);
        grab.current = null;
        setDrag(null);
      },
    });

  const pct = jigdiPercent(s);
  const order = Array.from({ length: count }, (_, i) => i).sort(
    (a, b) => (s.placed[a] ? 0 : drag?.i === a ? 2 : 1) - (s.placed[b] ? 0 : drag?.i === b ? 2 : 1),
  );
  // The 3D board: the same places, in the units of a 1200 wide picture.
  const k = W ? 1200 / W : 1;
  const paths = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => jigdiPiecePath(s, i, 1200 / s.cols, 900 / s.rows)),
    // The cut only changes with a new picture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.h, s.v, count],
  );
  const ghost = s.preview ? (peek ? 0.55 : 0.12) : 0;
  const show = useMemo<Exhibit | undefined>(
    () =>
      W
        ? {
            kind: 'jigsaw',
            w: 1200,
            h: 900,
            cols: s.cols,
            rows: s.rows,
            paths,
            img: data,
            ghost,
            placed: s.placed,
            rot: s.rot,
            spots: Array.from({ length: count }, (_, i) => {
              const at = moved[i] ?? tray.spots.get(i)!;
              return { x: at.x * k, y: at.y * k, s: at.s };
            }),
            tray: { x: 0, y: (H + 8) * k, w: 1200, h: (tray.height + 16) * k },
            hint: s.hint,
            open: !disabled,
          }
        : undefined,
    [
      W,
      H,
      k,
      s.cols,
      s.rows,
      s.placed,
      s.rot,
      s.hint,
      paths,
      data,
      ghost,
      count,
      moved,
      tray,
      disabled,
    ],
  );
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);

  return (
    <View style={{ gap: 10, alignSelf: 'stretch' }} testID="jigdi-board">
      <View style={styles.row}>
        <View style={[styles.bar, { backgroundColor: c.surfaceRaised }]}>
          <View style={[styles.fill, { width: `${pct}%` }]} />
        </View>
        <Text variant="label">{pct}%</Text>
        {stats
          ?.filter((x) => x.label !== 'Placed')
          .map((x) => (
            <Text key={x.label} variant="meta" tone="muted">
              {x.label} {x.value}
            </Text>
          ))}
      </View>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        {s.preview ? (
          <Tool
            icon={peek ? 'eye-off' : 'eye'}
            label={peek ? 'Hide' : 'Picture'}
            onPress={() => setPeek((v) => !v)}
          />
        ) : (
          <Text variant="meta" style={{ color: '#FCA5A5' }}>
            💀 No picture to look at
          </Text>
        )}
        <Tool
          icon="bulb"
          label={`Hint${s.hintLeft < 99 ? ` (${s.hintLeft})` : ''}`}
          disabled={disabled || s.hintLeft <= 0}
          onPress={() => onAction({ hint: true })}
        />
        <Tool
          icon="arrow-undo"
          label="Undo"
          disabled={disabled || !s.order.length}
          onPress={() => onAction({ undo: true })}
        />
        <Tool icon="grid" label="Tidy" onPress={() => setMoved({})} />
      </View>
      {s.rotating ? (
        <Text variant="meta" tone="muted">
          🔄 Tap a piece to turn it, then drag it into place.
        </Text>
      ) : null}
      {!src ? (
        <Text variant="meta" tone="muted">
          Your photo stays on the phone you picked it on. Open this game there to see it.
        </Text>
      ) : null}
      <LookSwitch />
      <View onLayout={onLayout} />
      <ExhibitBox
        show={show}
        label={`Jigsaw, ${pct}% done`}
        ratio={W ? Math.round(((H + tray.height + 30) / W) * 100) / 100 : 1.4}
        maxHeight={900}
        onHold={onDragging}
        onDrop={(i, x, y, travel) => drop(i, x / k, y / k, travel / k)}
        flat={
          <View style={{ height: W ? H + 16 + tray.height + 8 : 200 }}>
            {W ? (
              <>
                <View
                  testID="jigdi-area"
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      height: H,
                      borderRadius: 8,
                      borderWidth: 3,
                      borderColor: '#F97316',
                      backgroundColor: '#FFF7ED',
                      overflow: 'hidden',
                    },
                  ]}
                >
                  {src && s.preview ? (
                    <Svg width={W} height={H}>
                      <SvgImage
                        href={src}
                        width={W}
                        height={H}
                        preserveAspectRatio="xMidYMid slice"
                        opacity={peek ? 0.55 : 0.12}
                      />
                    </Svg>
                  ) : null}
                </View>
                <View
                  style={[
                    styles.tray,
                    { top: H + 8, height: tray.height + 16, backgroundColor: c.surfaceRaised },
                  ]}
                />
                {s.hint !== null ? (
                  <Svg
                    width={cw * 1.6}
                    height={ch * 1.6}
                    viewBox={`${-cw * 0.3} ${-ch * 0.3} ${cw * 1.6} ${ch * 1.6}`}
                    style={{
                      position: 'absolute',
                      left: (s.hint % s.cols) * cw - cw * 0.3,
                      top: Math.floor(s.hint / s.cols) * ch - ch * 0.3,
                    }}
                    pointerEvents="none"
                  >
                    <Path
                      d={jigdiPiecePath(s, s.hint, cw, ch)}
                      fill="#FACC15"
                      fillOpacity={0.3}
                      stroke="#EAB308"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                    />
                  </Svg>
                ) : null}
                {order.map((i) => (
                  <PieceView
                    key={`${s.level}-${i}`}
                    i={i}
                    s={s}
                    W={W}
                    H={H}
                    at={spotOf(i)}
                    src={src}
                    lifted={drag?.i === i}
                    hint={s.hint === i}
                    handlers={s.placed[i] ? undefined : responderFor(i).panHandlers}
                  />
                ))}
              </>
            ) : null}
          </View>
        }
      />
    </View>
  );
}

const PieceView = memo(function PieceView({
  i,
  s,
  W,
  H,
  at,
  src,
  lifted,
  hint,
  handlers,
}: {
  i: number;
  s: JigdiState;
  W: number;
  H: number;
  at: { x: number; y: number; s: number };
  src: ImageSourcePropType | null;
  lifted: boolean;
  hint: boolean;
  handlers?: object;
}) {
  const cw = W / s.cols;
  const ch = H / s.rows;
  const m = Math.min(cw, ch) * 0.3;
  const px = (i % s.cols) * cw;
  const py = Math.floor(i / s.cols) * ch;
  const d = jigdiPiecePath(s, i, cw, ch);
  const clip = `p${s.level}-${i}`;
  const size = { w: (cw + 2 * m) * at.s, h: (ch + 2 * m) * at.s };
  return (
    <View
      {...handlers}
      style={{
        position: 'absolute',
        left: at.x - m * at.s,
        top: at.y - m * at.s,
        width: size.w,
        height: size.h,
        zIndex: lifted ? 10 : s.placed[i] ? 0 : 1,
        transform: [{ rotate: `${(s.rot[i] ?? 0) * 90}deg` }],
        shadowColor: '#000',
        shadowOpacity: lifted ? 0.4 : hint ? 0.6 : 0,
        shadowRadius: lifted ? 8 : 6,
        elevation: lifted ? 8 : 0,
      }}
      testID={`piece-${i}`}
    >
      <Svg
        width={size.w}
        height={size.h}
        viewBox={`${px - m} ${py - m} ${cw + 2 * m} ${ch + 2 * m}`}
      >
        <Defs>
          <ClipPath id={clip}>
            <Path d={d} translateX={px} translateY={py} />
          </ClipPath>
        </Defs>
        {src ? (
          <SvgImage
            href={src}
            width={W}
            height={H}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${clip})`}
          />
        ) : (
          <Rect
            width={W}
            height={H}
            fill={`hsl(${(i * 37) % 360}, 70%, 60%)`}
            clipPath={`url(#${clip})`}
          />
        )}
        <G translateX={px} translateY={py}>
          <Path
            d={d}
            fill="none"
            stroke={hint ? '#FACC15' : s.placed[i] ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.85)'}
            strokeWidth={hint ? 3 : s.placed[i] ? 0.6 : 1.5}
          />
        </G>
      </Svg>
    </View>
  );
});

function Tool({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.tool,
        { backgroundColor: c.surfaceRaised, borderColor: c.border, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      <Ionicons name={icon} size={14} color={c.text} />
      <Text variant="meta">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bar: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: '#F97316' },
  tray: { position: 'absolute', left: -6, right: -6, borderRadius: 14 },
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
});
