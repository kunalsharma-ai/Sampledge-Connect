'use client';
import * as React from 'react';
import { Eye, EyeOff, ImagePlus, Lightbulb, RotateCcw, Shuffle, Undo2 } from 'lucide-react';
import {
  JIGDI_ART,
  JIGDI_PACKS,
  jigdiPercent,
  jigdiPiecePath,
  seededRandom,
  type JigdiState,
  type SceneStat,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { ExhibitBox, type Exhibit } from '../brain/exhibit-box';
import { LookSwitch } from './look-picker';
import './games.css';

const BW = 1200;
const BH = 900;
const PAD = 40;
/** Tray width beside the board on wide screens. */
const TW = 760;

export const jigdiImage = (art: number, photo?: string | null) =>
  art < 0 ? (photo ?? null) : `/games/jigdi/${JIGDI_ART[art]?.id ?? JIGDI_ART[0]!.id}.webp`;

/** Your own photo for the Custom variant stays on this device (kept per game for Resume). */
const photoKey = (sessionId: string) => `sc.jigdi.photo.${sessionId}`;
export function keepJigdiPhoto(sessionId: string, photo: string) {
  try {
    localStorage.setItem(photoKey(sessionId), photo);
  } catch {
    // Full storage: the photo is still used now, just not after a reload.
  }
}
export function readJigdiPhoto(sessionId: string): string | null {
  try {
    return localStorage.getItem(photoKey(sessionId));
  } catch {
    return null;
  }
}
export function forgetJigdiPhoto(sessionId: string) {
  try {
    localStorage.removeItem(photoKey(sessionId));
  } catch {
    // nothing to do
  }
}

type Spot = { x: number; y: number; s: number };

/**
 * Jigdi (docs/games-hub.md → Jigdi): real interlocking pieces cut from the picture. Drag a
 * piece from the tray onto the board; it snaps in when it is close to its place. With turning
 * pieces, tap a piece to turn it upright first. Every drop is a logged action the server
 * replays (place, miss, rotate, hint, undo, reset).
 */
export function JigdiBoard({
  state: s,
  onAction,
  disabled,
  photo,
  stats,
}: {
  state: JigdiState;
  onAction: (a: unknown) => void;
  disabled?: boolean;
  photo?: string | null;
  stats?: SceneStat[];
}) {
  const svgRef = React.useRef<SVGSVGElement>(null);
  const [peek, setPeek] = React.useState(false);
  const [edgesFirst, setEdgesFirst] = React.useState(false);
  const [moved, setMoved] = React.useState<Record<number, Spot>>({});
  const [drag, setDrag] = React.useState<{
    i: number;
    dx: number;
    dy: number;
    x: number;
    y: number;
    travel: number;
  } | null>(null);
  const [snapped, setSnapped] = React.useState<number | null>(null);
  const [shake, setShake] = React.useState<number | null>(null);
  const [shuffleSeed, setShuffleSeed] = React.useState(0);
  const count = s.cols * s.rows;
  const cw = BW / s.cols;
  const ch = BH / s.rows;
  const img = jigdiImage(s.art, photo);
  const uid = React.useId().replace(/:/g, '');
  // Wide screens: the tray sits beside the board; narrow ones: under it.
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const [wide, setWide] = React.useState(true);
  React.useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setWide((e?.contentRect.width ?? 0) >= 720));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A new picture (Ladder) starts with a fresh tray.
  React.useEffect(() => setMoved({}), [s.level, s.cols]);

  const isEdge = (i: number) => {
    const r = Math.floor(i / s.cols);
    const c = i % s.cols;
    return r === 0 || c === 0 || r === s.rows - 1 || c === s.cols - 1;
  };
  // Tray: unplaced pieces in a shuffled grid under the board, scaled to fit.
  const tray = React.useMemo(() => {
    const rand = seededRandom((s.seed + s.level * 7919 + shuffleSeed * 104_729) >>> 0);
    const ids = Array.from({ length: count }, (_, i) => i);
    for (let k = ids.length - 1; k > 0; k--) {
      const j = Math.floor(rand() * (k + 1));
      [ids[k], ids[j]] = [ids[j]!, ids[k]!];
    }
    if (edgesFirst) ids.sort((a, b) => Number(isEdge(b)) - Number(isEdge(a)));
    const areaW = wide ? TW : BW;
    const areaH = wide ? BH : BH * 0.75;
    let sc = 0.9;
    let perRow = 1;
    let rows = 1;
    for (; sc > 0.25; sc -= 0.025) {
      perRow = Math.max(1, Math.floor(areaW / (Math.max(cw, ch) * sc * 1.45)));
      rows = Math.ceil(count / perRow);
      if (rows * ch * sc * 1.45 <= areaH) break;
    }
    const slotW = areaW / perRow;
    const slotH = ch * sc * 1.45;
    const ox = wide ? BW + PAD : 0;
    const oy = wide ? 0 : BH + PAD;
    const spots = new Map<number, Spot>();
    ids.forEach((i, k) =>
      spots.set(i, {
        x: ox + (k % perRow) * slotW + (slotW - cw * sc) / 2,
        y: oy + Math.floor(k / perRow) * slotH + (slotH - ch * sc) / 2,
        s: sc,
      }),
    );
    return { spots, height: rows * slotH, ox, oy, w: areaW };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.seed, s.level, s.cols, s.rows, count, edgesFirst, shuffleSeed, wide]);
  const VW = wide ? BW + PAD + TW : BW;
  const H = wide ? Math.max(BH, tray.height) : BH + PAD + tray.height + 10;

  const toSvg = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM();
    return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 };
  };
  const spotOf = (i: number): Spot => {
    if (s.placed[i]) return { x: (i % s.cols) * cw, y: Math.floor(i / s.cols) * ch, s: 1 };
    if (drag?.i === i) return { x: drag.x, y: drag.y, s: 1 };
    return moved[i] ?? tray.spots.get(i)!;
  };

  const onDown = (i: number) => (e: React.PointerEvent) => {
    if (disabled || s.placed[i]) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = toSvg(e);
    const at = spotOf(i);
    // Lift to full size around the pointer.
    const dx = (p.x - at.x) / at.s;
    const dy = (p.y - at.y) / at.s;
    setDrag({ i, dx, dy, x: p.x - dx, y: p.y - dy, travel: 0 });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toSvg(e);
    const x = p.x - drag.dx;
    const y = p.y - drag.dy;
    setDrag({ ...drag, x, y, travel: drag.travel + Math.abs(x - drag.x) + Math.abs(y - drag.y) });
  };
  const onUp = () => {
    if (!drag) return;
    setDrag(null);
    drop(drag.i, drag.x, drag.y, drag.travel);
  };
  /** A piece was let go: turned, put in place, or left where it lies. */
  const drop = (i: number, x: number, y: number, travel: number) => {
    if (disabled || s.placed[i]) return;
    if (travel < 8) {
      // A tap: turn the piece (when pieces turn).
      if (s.rotating && s.rot[i]) onAction({ rotate: i });
      return;
    }
    const tx = (i % s.cols) * cw;
    const ty = Math.floor(i / s.cols) * ch;
    if (Math.abs(x - tx) < cw * 0.3 && Math.abs(y - ty) < ch * 0.3 && !s.rot[i]) {
      onAction({ place: i });
      setSnapped(i);
      setTimeout(() => setSnapped((v) => (v === i ? null : v)), 400);
      setMoved(({ [i]: _, ...rest }) => rest);
      return;
    }
    const onBoard = x + cw / 2 > 0 && x + cw / 2 < BW && y + ch / 2 > 0 && y + ch / 2 < BH;
    if (onBoard) {
      // Dropped in the wrong place: counts as a miss (or needs turning first).
      if (Math.abs(x - tx) < cw * 0.3 && Math.abs(y - ty) < ch * 0.3) onAction({ place: i });
      else onAction({ miss: true });
      setShake(i);
      setTimeout(() => setShake((v) => (v === i ? null : v)), 320);
    }
    setMoved((m) => ({ ...m, [i]: { x, y, s: onBoard ? 1 : (tray.spots.get(i)?.s ?? 1) } }));
  };

  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => {
    // Placed pieces under loose ones; the dragged piece on top.
    const ka = s.placed[a] ? 0 : drag?.i === a ? 2 : 1;
    const kb = s.placed[b] ? 0 : drag?.i === b ? 2 : 1;
    return ka - kb;
  });
  const pct = jigdiPercent(s);
  const hintAt =
    s.hint !== null ? { x: (s.hint % s.cols) * cw, y: Math.floor(s.hint / s.cols) * ch } : null;

  const paths = React.useMemo(
    () => Array.from({ length: count }, (_, i) => jigdiPiecePath(s, i, cw, ch)),
    // The cut only changes with a new picture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.h, s.v, count, cw, ch],
  );
  const show: Exhibit = {
    kind: 'jigsaw',
    w: BW,
    h: BH,
    cols: s.cols,
    rows: s.rows,
    paths,
    img,
    ghost: s.preview ? (peek ? 0.55 : 0.12) : 0,
    placed: s.placed,
    rot: s.rot,
    spots: Array.from({ length: count }, (_, i) => moved[i] ?? tray.spots.get(i)!),
    tray: {
      x: tray.ox - PAD / 2,
      y: tray.oy - PAD / 2,
      w: tray.w + PAD,
      h: (wide ? H : tray.height) + PAD,
    },
    hint: s.hint,
    open: !disabled,
  };

  return (
    <div ref={wrapRef} className="flex w-full flex-col gap-3" data-testid="jigdi-board">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-40 flex-1 items-center gap-2">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-raised">
            <div
              className="h-full rounded-full bg-gradient-to-r from-orange-400 to-pink-600 transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
          <span
            className="w-12 text-right text-label font-bold tabular-nums"
            data-testid="jigdi-percent"
          >
            {pct}%
          </span>
        </div>
        {stats?.map((x) => (
          <span key={x.label} className="rounded-full bg-surface-raised px-2.5 py-1 text-meta">
            <span className="text-text-muted">{x.label}</span>{' '}
            <b className="tabular-nums">{x.value}</b>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {s.preview ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPeek((v) => !v)}
            aria-pressed={peek}
          >
            {peek ? <EyeOff /> : <Eye />} {peek ? 'Hide picture' : 'Show picture'}
          </Button>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-red-950 to-slate-900 px-3 py-1 text-meta font-semibold text-red-100">
            💀 No picture to look at
          </span>
        )}
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onAction({ hint: true })}
          disabled={disabled || s.hintLeft <= 0}
          data-testid="jigdi-hint"
        >
          <Lightbulb /> Hint{s.hintLeft < 99 ? ` (${s.hintLeft})` : ''}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onAction({ undo: true })}
          disabled={disabled || !s.order.length}
        >
          <Undo2 /> Undo
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setEdgesFirst((v) => !v)}
          aria-pressed={edgesFirst}
        >
          ⬜ {edgesFirst ? 'All pieces' : 'Edges first'}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setMoved({});
            setShuffleSeed((v) => v + 1);
          }}
        >
          <Shuffle /> Tidy tray
        </Button>
        <LookSwitch className="order-last ml-auto" />
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setMoved({});
            onAction({ reset: true });
          }}
          disabled={disabled || !s.order.length}
        >
          <RotateCcw /> Start picture again
        </Button>
      </div>
      {s.rotating ? (
        <div className="text-meta text-text-muted">
          🔄 Pieces arrive turned. Tap a piece to turn it, then drag it into place.
        </div>
      ) : null}
      {!img ? (
        <div className="rounded-xl border border-border bg-surface-raised p-4 text-body text-text-muted">
          Your photo stays on the device you picked it on. Open this game there, or start a new
          Custom game to pick a photo again.
        </div>
      ) : null}
      <ExhibitBox
        show={show}
        label={`Jigsaw, ${pct}% done`}
        ratio={Math.round(((H + PAD) / (VW + PAD)) * 100) / 100}
        maxHeight={860}
        onDrop={drop}
        flat={
          <svg
            ref={svgRef}
            viewBox={`-${PAD / 2} -${PAD / 2} ${VW + PAD} ${H + PAD}`}
            className="w-full touch-none select-none"
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => setDrag(null)}
            role="img"
            aria-label={`Jigsaw, ${pct}% done`}
          >
            <defs>
              {Array.from({ length: count }, (_, i) => (
                <clipPath key={i} id={`${uid}-c${i}`}>
                  <path
                    d={jigdiPiecePath(s, i, cw, ch)}
                    transform={`translate(${(i % s.cols) * cw} ${Math.floor(i / s.cols) * ch})`}
                  />
                </clipPath>
              ))}
              <pattern id={`${uid}-grid`} width={cw} height={ch} patternUnits="userSpaceOnUse">
                <rect
                  width={cw}
                  height={ch}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.08"
                />
              </pattern>
            </defs>
            {/* The board */}
            <rect
              x={-6}
              y={-6}
              width={BW + 12}
              height={BH + 12}
              rx={14}
              fill="#F97316"
              opacity={0.9}
            />
            <rect width={BW} height={BH} rx={6} fill="#FFF7ED" />
            <rect width={BW} height={BH} fill={`url(#${uid}-grid)`} className="text-slate-900" />
            {img && s.preview ? (
              <image
                href={img}
                width={BW}
                height={BH}
                preserveAspectRatio="xMidYMid slice"
                opacity={peek ? 0.55 : 0.12}
                style={{ transition: 'opacity 300ms' }}
              />
            ) : null}
            {hintAt ? (
              <path
                d={jigdiPiecePath(s, s.hint!, cw, ch)}
                transform={`translate(${hintAt.x} ${hintAt.y})`}
                fill="#FACC15"
                fillOpacity={0.25}
                stroke="#EAB308"
                strokeWidth={4}
                strokeDasharray="10 8"
              />
            ) : null}
            <rect
              x={tray.ox - PAD / 2}
              y={tray.oy - PAD / 2}
              width={tray.w + PAD}
              height={(wide ? H : tray.height) + PAD}
              rx={18}
              fill="currentColor"
              className="text-surface-raised"
            />
            {order.map((i) => {
              const at = spotOf(i);
              const px = (i % s.cols) * cw;
              const py = Math.floor(i / s.cols) * ch;
              const angle = (s.rot[i] ?? 0) * 90;
              return (
                <g
                  key={i}
                  transform={`translate(${at.x} ${at.y}) scale(${at.s}) rotate(${angle} ${cw / 2} ${ch / 2}) translate(${-px} ${-py})`}
                  className={cn(
                    !s.placed[i] && 'sc-jigdi-piece',
                    drag?.i === i && 'is-dragging',
                    s.hint === i && 'is-hint',
                    snapped === i && 'sc-jigdi-snap',
                    shake === i && 'sc-jigdi-shake',
                  )}
                  onPointerDown={onDown(i)}
                  data-piece={i}
                  data-placed={s.placed[i] ? '1' : undefined}
                >
                  {img ? (
                    <image
                      href={img}
                      width={BW}
                      height={BH}
                      preserveAspectRatio="xMidYMid slice"
                      clipPath={`url(#${uid}-c${i})`}
                    />
                  ) : (
                    <rect
                      width={BW}
                      height={BH}
                      fill={`hsl(${(i * 37) % 360} 70% 60%)`}
                      clipPath={`url(#${uid}-c${i})`}
                    />
                  )}
                  <path
                    d={jigdiPiecePath(s, i, cw, ch)}
                    transform={`translate(${px} ${py})`}
                    fill="none"
                    stroke={s.placed[i] ? '#00000022' : '#FFFFFFCC'}
                    strokeWidth={s.placed[i] ? 1 : 2.5}
                  />
                </g>
              );
            })}
          </svg>
        }
      />
    </div>
  );
}

/** Pick the picture before you start: any from the packs, a surprise, or your own photo. */
export function JigdiPicturePicker({
  custom,
  art,
  onArt,
  photo,
  onPhoto,
}: {
  custom: boolean;
  art: number | null;
  onArt: (a: number | null) => void;
  photo: string | null;
  onPhoto: (p: string | null) => void;
}) {
  const [pack, setPack] = React.useState<string>(JIGDI_PACKS[0].id);
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  if (custom)
    return (
      <div>
        <div className="mb-1.5 text-label font-semibold">Your photo</div>
        <div className="flex items-center gap-3">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo}
              alt="Your photo"
              className="h-24 w-32 rounded-xl object-cover shadow"
            />
          ) : (
            <div className="grid h-24 w-32 place-items-center rounded-xl border-2 border-dashed border-border text-text-muted">
              <ImagePlus />
            </div>
          )}
          <div className="flex flex-col gap-1">
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              onClick={() => input.current?.click()}
              data-testid="jigdi-photo"
            >
              <ImagePlus /> {photo ? 'Pick another photo' : 'Pick a photo'}
            </Button>
            <span className="text-meta text-text-muted">
              It stays on this device. Nothing is uploaded.
            </span>
          </div>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setBusy(true);
              void cropPhoto(f)
                .then(onPhoto)
                .finally(() => setBusy(false));
              e.target.value = '';
            }}
          />
        </div>
      </div>
    );
  const list = JIGDI_PACKS.find((p) => p.id === pack)!;
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2 text-label font-semibold">
        Picture
        <span className="text-meta font-normal text-text-muted">
          {art === null ? 'A surprise picture' : JIGDI_ART[art]?.title}
        </span>
      </div>
      <div className="sc-scroll-fade-x mb-2 flex gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => onArt(null)}
          className={cn(
            'shrink-0 rounded-full border px-3 py-1 text-meta font-semibold',
            art === null ? 'border-accent bg-accent text-accent-fg' : 'border-border',
          )}
        >
          🎲 Surprise me
        </button>
        {JIGDI_PACKS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPack(p.id)}
            className={cn(
              'shrink-0 rounded-full border px-3 py-1 text-meta',
              pack === p.id ? 'border-accent font-semibold text-accent' : 'border-border',
            )}
          >
            {p.title}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {list.art.map((a) => {
          const idx = JIGDI_ART.findIndex((x) => x.id === a.id);
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onArt(idx)}
              aria-pressed={art === idx}
              className={cn(
                'overflow-hidden rounded-xl border-2 transition',
                art === idx ? 'border-accent shadow-md' : 'border-transparent hover:border-border',
              )}
              data-testid={`jigdi-art-${a.id}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/games/jigdi/thumbs/${a.id}.webp`}
                alt={a.title}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Crop a photo to 4:3 and shrink it to 1200 × 900 (on the device). */
async function cropPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const want = 4 / 3;
    let sw = im.naturalWidth;
    let sh = im.naturalHeight;
    if (sw / sh > want) sw = sh * want;
    else sh = sw / want;
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 900;
    c.getContext('2d')!.drawImage(
      im,
      (im.naturalWidth - sw) / 2,
      (im.naturalHeight - sh) / 2,
      sw,
      sh,
      0,
      0,
      1200,
      900,
    );
    return c.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
