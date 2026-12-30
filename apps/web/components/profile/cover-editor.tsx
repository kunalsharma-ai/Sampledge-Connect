'use client';
import * as React from 'react';
import { Expand, ImagePlus, Maximize, Minus, Move, Plus, RotateCcw, Shrink } from 'lucide-react';
import {
  COVER_FIT_LABELS,
  DEFAULT_COVER_FRAMING,
  MAX_COVER_ZOOM,
  MIN_COVER_ZOOM,
  panCover,
  type CoverFit,
  type CoverFraming,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';
import { prepareCover } from '@/lib/profile';
import { FramedImage } from './profile-cover';

/**
 * Frame a cover photo: drag to choose what stays in view, zoom in, and choose between filling
 * the width and showing the whole picture. The preview is the exact 3:1 shape every app uses.
 */
export function CoverEditor({
  open,
  src,
  size,
  initial,
  busy,
  onCancel,
  onSave,
  onPickAnother,
  saveLabel = 'Save cover',
}: {
  open: boolean;
  src: string | null;
  size: { width: number; height: number } | null;
  initial?: CoverFraming | null;
  busy?: boolean;
  onCancel: () => void;
  onSave: (f: CoverFraming) => void;
  onPickAnother?: () => void;
  saveLabel?: string;
}) {
  const [f, setF] = React.useState<CoverFraming>(initial ?? DEFAULT_COVER_FRAMING);
  const box = React.useRef<HTMLDivElement>(null);
  const drag = React.useRef<{ x: number; y: number; f: CoverFraming } | null>(null);
  React.useEffect(() => {
    if (open) setF(initial ?? DEFAULT_COVER_FRAMING);
  }, [open, initial]);
  if (!src || !size) return null;

  const onDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, f };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = box.current;
    if (!d || !el) return;
    const w = el.clientWidth;
    setF(panCover(d.f, size, (e.clientX - d.x) / w, (e.clientY - d.y) / w));
  };
  const onUp = () => (drag.current = null);
  const zoomBy = (dz: number) =>
    setF((v) => ({
      ...v,
      zoom: Math.min(MAX_COVER_ZOOM, Math.max(MIN_COVER_ZOOM, +(v.zoom + dz).toFixed(2))),
    }));
  const nudge = (dx: number, dy: number) => setF((v) => panCover(v, size, dx, dy));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent
        title="Frame your cover photo"
        description="Drag the picture to choose what shows. Everyone sees exactly this, on computers and phones."
        className="w-[min(860px,calc(100vw-2rem))]"
      >
        <div className="flex flex-col gap-4" data-testid="cover-editor">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="How the cover fits">
            {(['cover', 'contain'] as CoverFit[]).map((fit) => (
              <button
                key={fit}
                type="button"
                role="radio"
                aria-checked={f.fit === fit}
                onClick={() => setF((v) => ({ ...v, fit, zoom: 1 }))}
                className={cn(
                  'flex items-start gap-3 rounded-2xl border p-3 text-left transition',
                  f.fit === fit
                    ? 'border-accent bg-accent-soft shadow-sm'
                    : 'border-border hover:bg-surface-raised',
                )}
              >
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-surface text-accent [&>svg]:size-4">
                  {fit === 'cover' ? <Expand /> : <Shrink />}
                </span>
                <span>
                  <span className="block text-label text-text">{COVER_FIT_LABELS[fit].label}</span>
                  <span className="block text-meta text-text-muted">
                    {COVER_FIT_LABELS[fit].hint}
                  </span>
                </span>
              </button>
            ))}
          </div>

          <div
            ref={box}
            className="relative aspect-[3/1] w-full cursor-grab touch-none overflow-hidden rounded-2xl bg-black ring-1 ring-border active:cursor-grabbing"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onWheel={(e) => zoomBy(e.deltaY < 0 ? 0.1 : -0.1)}
            onKeyDown={(e) => {
              const k: Record<string, [number, number]> = {
                ArrowLeft: [0.02, 0],
                ArrowRight: [-0.02, 0],
                ArrowUp: [0, 0.02],
                ArrowDown: [0, -0.02],
              };
              const m = k[e.key];
              if (m) {
                e.preventDefault();
                nudge(m[0], m[1]);
              }
              if (e.key === '+' || e.key === '=') zoomBy(0.1);
              if (e.key === '-') zoomBy(-0.1);
            }}
            tabIndex={0}
            role="application"
            aria-label="Cover preview. Drag or use the arrow keys to move, plus and minus to zoom."
            data-testid="cover-editor-stage"
          >
            <FramedImage src={src} framing={f} size={size} />
            {/* Where the profile photo will sit, so nothing important hides behind it. */}
            <div className="pointer-events-none absolute -bottom-[38%] left-[4%] aspect-square w-[15%] rounded-full border-2 border-dashed border-white/80 bg-black/20" />
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} className="border border-white/10" />
              ))}
            </div>
            <span className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-meta text-white backdrop-blur">
              <Move className="size-3.5" aria-hidden /> Drag to reposition
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="icon"
              variant="secondary"
              aria-label="Zoom out"
              onClick={() => zoomBy(-0.1)}
              disabled={f.zoom <= MIN_COVER_ZOOM}
            >
              <Minus />
            </Button>
            <input
              type="range"
              min={MIN_COVER_ZOOM}
              max={MAX_COVER_ZOOM}
              step={0.01}
              value={f.zoom}
              onChange={(e) => setF((v) => ({ ...v, zoom: Number(e.target.value) }))}
              aria-label="Zoom"
              aria-valuetext={`${Math.round(f.zoom * 100)}%`}
              className="h-2 min-w-40 flex-1 cursor-pointer accent-[var(--sc-color-accent,#2952e3)]"
            />
            <Button
              size="icon"
              variant="secondary"
              aria-label="Zoom in"
              onClick={() => zoomBy(0.1)}
              disabled={f.zoom >= MAX_COVER_ZOOM}
            >
              <Plus />
            </Button>
            <span className="w-12 text-right text-meta tabular-nums text-text-muted">
              {Math.round(f.zoom * 100)}%
            </span>
            <Button variant="ghost" size="sm" onClick={() => setF(DEFAULT_COVER_FRAMING)}>
              <RotateCcw /> Reset
            </Button>
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-surface-sunken p-3">
            <div className="relative aspect-[3/1] w-40 shrink-0 overflow-hidden rounded-lg ring-1 ring-border">
              <FramedImage src={src} framing={f} size={size} />
            </div>
            <p className="text-meta text-text-muted">
              <Maximize className="mr-1 inline size-3.5" aria-hidden />
              Phones show the same view. People can always tap your cover to see the whole picture.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            {onPickAnother ? (
              <Button variant="ghost" className="mr-auto" onClick={onPickAnother}>
                <ImagePlus /> Choose another picture
              </Button>
            ) : null}
            <Button variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
            <Button onClick={() => onSave(f)} loading={busy} data-testid="cover-save">
              {saveLabel}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Change or reframe your cover from anywhere: `start()` offers the current picture to reframe
 * (or picks a new one), `pick()` opens the file chooser. Render `element` once.
 */
export function useCoverFlow(me: {
  data: import('@sampledge/contracts').MyRichProfile | null;
  uploadBanner: (b: Blob, f: CoverFraming) => Promise<unknown>;
  frameBanner: (f: CoverFraming) => Promise<unknown>;
  removeBanner: () => Promise<unknown>;
}) {
  const { toast } = useToast();
  const input = React.useRef<HTMLInputElement>(null);
  const [state, setState] = React.useState<{
    src: string;
    size: { width: number; height: number };
    blob: Blob | null;
    initial: CoverFraming | null;
  } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const pick = () => input.current?.click();
  const reframe = () => {
    const p = me.data;
    if (!p?.bannerUrl || !p.bannerFraming) return pick();
    const f = p.bannerFraming;
    setState({
      src: avatarUrl(p.bannerUrl)!,
      size: { width: f.width, height: f.height },
      blob: null,
      initial: { x: f.x, y: f.y, zoom: f.zoom, fit: f.fit },
    });
  };
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/'))
      return toast({ title: 'Choose a photo (PNG, JPEG or WebP)', tone: 'danger' });
    try {
      const r = await prepareCover(f);
      setState({ src: URL.createObjectURL(r.blob), size: r, blob: r.blob, initial: null });
    } catch (err) {
      toast({
        title: 'That picture can’t be used',
        description: (err as Error).message,
        tone: 'danger',
      });
    }
  };
  const close = () => {
    if (state?.blob) URL.revokeObjectURL(state.src);
    setState(null);
  };
  const save = async (f: CoverFraming) => {
    if (!state) return;
    setBusy(true);
    try {
      if (state.blob) await me.uploadBanner(state.blob, f);
      else await me.frameBanner(f);
      toast({ title: 'Cover photo saved', tone: 'success' });
      close();
    } catch (err) {
      toast({ title: 'Not saved', description: (err as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const element = (
    <>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        aria-label="Choose a cover photo"
        tabIndex={-1}
        onChange={(e) => void onFile(e)}
        data-testid="cover-file"
      />
      <CoverEditor
        open={!!state}
        src={state?.src ?? null}
        size={state?.size ?? null}
        initial={state?.initial}
        busy={busy}
        onCancel={close}
        onSave={(f) => void save(f)}
        onPickAnother={pick}
      />
    </>
  );
  return { pick, reframe, element };
}
