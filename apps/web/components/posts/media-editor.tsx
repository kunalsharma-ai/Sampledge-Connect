'use client';
import * as React from 'react';
import {
  Crop,
  FlipHorizontal2,
  ImageIcon,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  durationLabel,
  MEDIA_FILTERS,
  MEDIA_FILTER_LABEL,
  MIN_TRIM_MS,
  NO_LOOK,
  mediaLookMatrix,
  type MediaLook,
  type MediaTrim,
  type PostFormat,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn } from '@sampledge/ui';
import { trimHandlers, useLook } from './media';

/** What the editor hands back to the studio. */
export interface MediaEdit {
  /** A new picture with crop, rotation and flip baked in (photos only, when they changed). */
  file?: File;
  look: MediaLook | null;
  trim: MediaTrim | null;
  /** "Use this frame as the cover" (videos and reels). */
  cover?: File;
}

export interface EditableMedia {
  url: string;
  mimeType: string;
  fileName: string;
  durationMs: number | null;
  look: MediaLook | null;
  trim: MediaTrim | null;
  /** False once uploaded files can't be replaced (published posts). */
  canReplace: boolean;
}

const ASPECTS = [
  { id: 'original', label: 'Original', ratio: null },
  { id: 'square', label: '1:1', ratio: 1 },
  { id: 'portrait', label: '4:5', ratio: 4 / 5 },
  { id: 'story', label: '9:16', ratio: 9 / 16 },
  { id: 'wide', label: '16:9', ratio: 16 / 9 },
] as const;
type AspectId = (typeof ASPECTS)[number]['id'];

const ADJUST = [
  { key: 'brightness', label: 'Brightness' },
  { key: 'contrast', label: 'Contrast' },
  { key: 'saturation', label: 'Saturation' },
  { key: 'warmth', label: 'Warmth' },
] as const;

/** Longest edge of an edited picture. */
const MAX_EDGE = 2560;

interface Geometry {
  rotate: 0 | 90 | 180 | 270;
  flip: boolean;
  aspect: AspectId;
  zoom: number;
  /** Crop centre, 0 to 1 across the rotated picture. */
  fx: number;
  fy: number;
}
const NO_GEOMETRY: Geometry = {
  rotate: 0,
  flip: false,
  aspect: 'original',
  zoom: 1,
  fx: 0.5,
  fy: 0.5,
};
const isIdentity = (g: Geometry) =>
  g.rotate === 0 && !g.flip && g.aspect === 'original' && g.zoom === 1;

/** Draws the picture rotated, flipped and cropped (the same maths for preview and export). */
function render(img: HTMLImageElement, g: Geometry, out: HTMLCanvasElement, maxEdge: number) {
  const sideways = g.rotate === 90 || g.rotate === 270;
  const rw = sideways ? img.naturalHeight : img.naturalWidth;
  const rh = sideways ? img.naturalWidth : img.naturalHeight;
  const ratio = ASPECTS.find((a) => a.id === g.aspect)?.ratio ?? rw / rh;
  // The biggest crop of that shape, then zoomed in.
  let cw = rw;
  let ch = rw / ratio;
  if (ch > rh) {
    ch = rh;
    cw = rh * ratio;
  }
  cw /= g.zoom;
  ch /= g.zoom;
  const cx = Math.min(rw - cw / 2, Math.max(cw / 2, g.fx * rw));
  const cy = Math.min(rh - ch / 2, Math.max(ch / 2, g.fy * rh));
  const scale = Math.min(1, maxEdge / Math.max(cw, ch));
  out.width = Math.max(1, Math.round(cw * scale));
  out.height = Math.max(1, Math.round(ch * scale));
  const ctx = out.getContext('2d')!;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-(cx - cw / 2), -(cy - ch / 2));
  // Into the rotated picture's space.
  ctx.translate(rw / 2, rh / 2);
  ctx.rotate((g.rotate * Math.PI) / 180);
  if (g.flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();
}

const fmtTime = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 100) / 10);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
};

/**
 * The Content Studio's media editor: crop (with ratio presets), rotate and flip for photos;
 * filters and adjustments for photos and video; trim and "use this frame as the cover" for
 * video. Colour edits and trims are kept with the post (the file stays original), crops are
 * baked into a new picture before upload.
 */
export function MediaEditor({
  media,
  format,
  maxSeconds = null,
  onClose,
  onApply,
}: {
  media: EditableMedia | null;
  format: PostFormat;
  /** Longest played length for this format (admin rules); null = no limit. */
  maxSeconds?: number | null;
  onClose: () => void;
  onApply: (e: MediaEdit) => void;
}) {
  return (
    <Dialog open={!!media} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={media?.mimeType.startsWith('video/') ? 'Edit video' : 'Edit photo'}
        description={
          media?.mimeType.startsWith('video/')
            ? 'Trim, pick a cover frame, add a filter or adjust the colours.'
            : 'Crop, rotate, add a filter or adjust the colours.'
        }
        className="w-[min(920px,calc(100vw-1.5rem))] p-5"
      >
        {media ? (
          <Editor
            key={media.url}
            media={media}
            format={format}
            maxSeconds={maxSeconds}
            onClose={onClose}
            onApply={onApply}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Editor({
  media,
  format,
  maxSeconds,
  onClose,
  onApply,
}: {
  media: EditableMedia;
  format: PostFormat;
  maxSeconds: number | null;
  onClose: () => void;
  onApply: (e: MediaEdit) => void;
}) {
  const video = media.mimeType.startsWith('video/');
  const [tab, setTab] = React.useState<'crop' | 'filters' | 'adjust' | 'trim'>(
    video ? 'trim' : media.canReplace ? 'crop' : 'filters',
  );
  const [look, setLook] = React.useState<MediaLook>(media.look ?? NO_LOOK);
  const [g, setG] = React.useState<Geometry>(NO_GEOMETRY);
  const [duration, setDuration] = React.useState<number>(media.durationMs ?? 0);
  const [trim, setTrim] = React.useState<MediaTrim | null>(media.trim);
  const [cover, setCover] = React.useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const img = React.useRef<HTMLImageElement | null>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const vid = React.useRef<HTMLVideoElement>(null);
  const [ready, setReady] = React.useState(false);
  const preview = useLook(look);

  React.useEffect(() => {
    if (video) return;
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => {
      img.current = i;
      setReady(true);
    };
    i.src = media.url;
  }, [media.url, video]);

  React.useEffect(() => {
    if (!ready || !img.current || !canvas.current) return;
    render(img.current, g, canvas.current, 900);
  }, [ready, g]);

  const start = trim?.startMs ?? 0;
  const end = trim?.endMs ?? duration;
  const setRange = (s: number, e: number) => {
    const d = duration || e;
    const s2 = Math.max(0, Math.min(s, d - MIN_TRIM_MS));
    const e2 = Math.min(d, Math.max(e, s2 + MIN_TRIM_MS));
    setTrim(s2 <= 0 && e2 >= d ? null : { startMs: Math.round(s2), endMs: Math.round(e2) });
  };
  const played = end - start;
  const reelTooLong = maxSeconds !== null && played > (maxSeconds + 1) * 1000;

  // Drag the picture to move the crop.
  const drag = React.useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);

  const grabFrame = async () => {
    const v = vid.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    const scale = Math.min(1, 1920 / Math.max(v.videoWidth, v.videoHeight));
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    const ctx = c.getContext('2d')!;
    const m = mediaLookMatrix(look);
    if (m) ctx.filter = preview.filter ?? 'none';
    ctx.drawImage(v, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9));
    if (!blob) return;
    const file = new File([blob], `${media.fileName.replace(/\.[^.]+$/, '')}-cover.jpg`, {
      type: 'image/jpeg',
    });
    setCover({ file, url: URL.createObjectURL(file) });
  };

  const apply = async () => {
    setBusy(true);
    try {
      const out: MediaEdit = {
        look: mediaLookMatrix(look) ? look : null,
        trim: video ? trim : null,
      };
      if (cover) out.cover = cover.file;
      if (!video && img.current && !isIdentity(g)) {
        const c = document.createElement('canvas');
        render(img.current, g, c, MAX_EDGE);
        const type = media.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
        const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, 0.92));
        if (blob)
          out.file = new File(
            [blob],
            `${media.fileName.replace(/\.[^.]+$/, '')}-edited.${type === 'image/png' ? 'png' : 'jpg'}`,
            { type },
          );
      }
      onApply(out);
    } finally {
      setBusy(false);
    }
  };

  type Tab = 'crop' | 'filters' | 'adjust' | 'trim';
  const tabs: { id: Tab; label: string; icon: typeof Crop }[] = [
    ...(!video && media.canReplace ? [{ id: 'crop' as const, label: 'Crop', icon: Crop }] : []),
    ...(video ? [{ id: 'trim' as const, label: 'Trim & cover', icon: Scissors }] : []),
    { id: 'filters', label: 'Filters', icon: Sparkles },
    { id: 'adjust', label: 'Adjust', icon: SlidersHorizontal },
  ];

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-h-[320px] items-center justify-center overflow-hidden rounded-xl bg-black/90 p-3">
        {preview.defs}
        {video ? (
          <video
            ref={vid}
            src={media.url}
            controls
            playsInline
            crossOrigin="anonymous"
            className="max-h-[60vh] max-w-full rounded-md"
            style={preview.filter ? { filter: preview.filter } : undefined}
            onLoadedMetadata={(e) => {
              const d = Math.round(e.currentTarget.duration * 1000);
              if (Number.isFinite(d) && d > 0) setDuration(d);
              if (trim) e.currentTarget.currentTime = trim.startMs / 1000;
            }}
            {...(trim ? { onTimeUpdate: trimHandlers({ trim }, true).onTimeUpdate } : {})}
          />
        ) : (
          <canvas
            ref={canvas}
            aria-label="Photo preview"
            className={cn(
              'max-h-[60vh] max-w-full rounded-md shadow-lg',
              tab === 'crop' && g.zoom > 1 ? 'cursor-grab active:cursor-grabbing' : '',
            )}
            style={preview.filter ? { filter: preview.filter } : undefined}
            onPointerDown={(e) => {
              if (tab !== 'crop') return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, fx: g.fx, fy: g.fy };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              const r = e.currentTarget.getBoundingClientRect();
              const k = 1 / g.zoom;
              setG({
                ...g,
                fx: Math.min(1, Math.max(0, d.fx - ((e.clientX - d.x) / r.width) * k)),
                fy: Math.min(1, Math.max(0, d.fy - ((e.clientY - d.y) / r.height) * k)),
              });
            }}
            onPointerUp={() => (drag.current = null)}
          />
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex rounded-md border border-border p-0.5" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'flex flex-1 items-center justify-center gap-1 rounded-sm px-2 py-1.5 text-meta',
                tab === t.id ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
              )}
            >
              <t.icon className="size-3.5" /> {t.label}
            </button>
          ))}
        </div>

        {tab === 'crop' ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-1.5">
              {ASPECTS.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setG({ ...g, aspect: a.id, fx: 0.5, fy: 0.5 })}
                  className={cn(
                    'rounded-full border px-3 py-1 text-meta',
                    g.aspect === a.id
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted hover:text-text',
                  )}
                >
                  {a.label}
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1 text-meta text-text-muted">
              Zoom
              <input
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={g.zoom}
                onChange={(e) => setG({ ...g, zoom: Number(e.target.value) })}
                className="accent-[var(--sc-color-accent)]"
              />
            </label>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                aria-label="Rotate left"
                onClick={() =>
                  setG({ ...g, rotate: ((g.rotate + 270) % 360) as Geometry['rotate'] })
                }
              >
                <RotateCcw className="size-4" />
              </Button>
              <Button
                size="sm"
                variant="secondary"
                aria-label="Rotate right"
                onClick={() =>
                  setG({ ...g, rotate: ((g.rotate + 90) % 360) as Geometry['rotate'] })
                }
              >
                <RotateCw className="size-4" />
              </Button>
              <Button
                size="sm"
                variant="secondary"
                aria-label="Flip"
                aria-pressed={g.flip}
                onClick={() => setG({ ...g, flip: !g.flip })}
              >
                <FlipHorizontal2 className="size-4" />
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setG(NO_GEOMETRY)}>
                Reset
              </Button>
            </div>
            <p className="text-meta text-text-subtle">
              Drag the picture to choose what stays in the frame.
            </p>
          </div>
        ) : null}

        {tab === 'trim' && video ? (
          <div className="flex flex-col gap-3">
            <RangeTrim
              duration={duration}
              start={start}
              end={end}
              onChange={(s, e) => {
                setRange(s, e);
                if (vid.current) vid.current.currentTime = s / 1000;
              }}
            />
            <p className={cn('text-meta', reelTooLong ? 'text-danger' : 'text-text-subtle')}>
              Plays {fmtTime(start)} to {fmtTime(end)} ({fmtTime(played)})
              {reelTooLong
                ? `. ${format === 'reel' ? 'Reels' : 'Videos'} are up to ${durationLabel(maxSeconds!)}.`
                : ''}
            </p>
            {format === 'video' || format === 'reel' ? (
              <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <span className="text-label text-text">Cover</span>
                <div className="flex items-center gap-3">
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover.url} alt="" className="h-16 rounded object-cover" />
                  ) : (
                    <span className="flex size-16 items-center justify-center rounded bg-surface-raised text-text-subtle">
                      <ImageIcon className="size-5" />
                    </span>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => void grabFrame()}>
                    Use this frame
                  </Button>
                </div>
                <span className="text-meta text-text-subtle">
                  Pause the video on the moment you want, then use it as the cover.
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

        {tab === 'filters' ? (
          <div className="grid grid-cols-3 gap-2">
            {MEDIA_FILTERS.map((f) => (
              <FilterChip
                key={f}
                filter={f}
                url={video ? null : media.url}
                active={look.filter === f}
                onPick={() => setLook({ ...look, filter: f })}
              />
            ))}
          </div>
        ) : null}

        {tab === 'adjust' ? (
          <div className="flex flex-col gap-3">
            {ADJUST.map((a) => (
              <label key={a.key} className="flex flex-col gap-1 text-meta text-text-muted">
                <span className="flex justify-between">
                  {a.label}
                  <span className="tabular-nums text-text-subtle">
                    {Math.round(look[a.key] * 100)}
                  </span>
                </span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={look[a.key]}
                  onChange={(e) => setLook({ ...look, [a.key]: Number(e.target.value) })}
                  onDoubleClick={() => setLook({ ...look, [a.key]: 0 })}
                  className="accent-[var(--sc-color-accent)]"
                />
              </label>
            ))}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setLook({ ...NO_LOOK, filter: look.filter })}
            >
              Reset adjustments
            </Button>
          </div>
        ) : null}

        <div className="mt-auto flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || reelTooLong} onClick={() => void apply()}>
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}

function FilterChip({
  filter,
  url,
  active,
  onPick,
}: {
  filter: MediaLook['filter'];
  url: string | null;
  active: boolean;
  onPick: () => void;
}) {
  const look = useLook({ ...NO_LOOK, filter });
  return (
    <button
      onClick={onPick}
      aria-pressed={active}
      className={cn(
        'flex flex-col items-center gap-1 rounded-lg border p-1 text-meta transition-colors',
        active ? 'border-accent bg-accent-soft text-text' : 'border-border text-text-muted',
      )}
    >
      {look.defs}
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          className="aspect-square w-full rounded object-cover"
          style={look.filter ? { filter: look.filter } : undefined}
        />
      ) : (
        <span
          className="aspect-square w-full rounded bg-[linear-gradient(135deg,#f97316,#ec4899_45%,#6366f1)]"
          style={look.filter ? { filter: look.filter } : undefined}
        />
      )}
      {MEDIA_FILTER_LABEL[filter]}
    </button>
  );
}

/** Two handles on one track: where the video starts and stops. */
function RangeTrim({
  duration,
  start,
  end,
  onChange,
}: {
  duration: number;
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
}) {
  const d = Math.max(duration, 1);
  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-10">
        <div className="absolute inset-x-0 top-1/2 h-8 -translate-y-1/2 rounded-md bg-surface-raised" />
        <div
          className="absolute top-1/2 h-8 -translate-y-1/2 rounded-md border-2 border-accent bg-accent/20"
          style={{ left: `${(start / d) * 100}%`, width: `${((end - start) / d) * 100}%` }}
        />
        <input
          type="range"
          aria-label="Start"
          min={0}
          max={d}
          step={100}
          value={start}
          onChange={(e) => onChange(Number(e.target.value), end)}
          className="sc-trim-thumb absolute inset-0 w-full"
        />
        <input
          type="range"
          aria-label="End"
          min={0}
          max={d}
          step={100}
          value={end}
          onChange={(e) => onChange(start, Number(e.target.value))}
          className="sc-trim-thumb absolute inset-0 w-full"
        />
      </div>
      <div className="flex justify-between text-meta tabular-nums text-text-subtle">
        <span>{fmtTime(start)}</span>
        <span>{fmtTime(d)}</span>
      </div>
    </div>
  );
}
