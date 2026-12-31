'use client';
import * as React from 'react';
import {
  Camera,
  Clapperboard,
  Footprints,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  PersonStanding,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  ScanFace,
  Share2,
} from 'lucide-react';
import { describeAvatar, type AvatarSpec } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { cn, useToast } from '@sampledge/ui';
import type { Act, Focus, LiveAvatar } from '@/lib/avatar3d/live';
import { downloadFile } from '@/lib/avatar';
import { useReducedMotion } from '@/lib/use-reduced-motion';

const CLIP_MS = 5000;
/** The best video this browser can record: MP4 opens everywhere, WebM is the fallback. */
const clipType = () =>
  typeof MediaRecorder === 'undefined'
    ? null
    : (['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(
        (t) => MediaRecorder.isTypeSupported(t),
      ) ?? null);

/**
 * The avatar, live: drag to turn it round, pinch or scroll to zoom, watch it breathe and move.
 * `onFail` runs when this device cannot draw it (docs/avatar-studio.md → 3D avatars).
 */
export function Stage3d({
  spec,
  act,
  focus,
  moving,
  paused = false,
  onFail,
  className,
  children,
  own,
  blur,
  clear,
  effect,
  frame,
  onLive,
}: {
  spec: AvatarSpec;
  act: Act;
  focus: Focus;
  /**
   * The person's "play animations" choice. Settings → Appearance → Animations and the device
   * count too; the Play button on the stage goes before all of them.
   */
  moving: boolean;
  /** Held still from outside, for a photo. */
  paused?: boolean;
  onFail: () => void;
  className?: string;
  children?: React.ReactNode;
  /** For photos: an own picture behind the person, a soft background, a colour effect. */
  own?: HTMLImageElement | null;
  blur?: boolean;
  /** No background: a chequered card shows what will be see-through. */
  clear?: boolean;
  effect?: string;
  /** The shape of the photo; the rest of the stage goes dark. */
  frame?: { aspect: number; round: boolean };
  onLive?: (l: LiveAvatar | null) => void;
}) {
  const t = useT();
  const { toast } = useToast();
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const live = React.useRef<LiveAvatar | null>(null);
  const [ready, setReady] = React.useState(false);
  const [busy, setBusy] = React.useState(true);
  const [first, setFirst] = React.useState(true);
  const [recording, setRecording] = React.useState(false);
  const [full, setFull] = React.useState(false);
  const calm = useReducedMotion();
  /** What the button on the stage was last set to; null = not touched. */
  const [play, setPlay] = React.useState<boolean | null>(null);
  const plays = play ?? (moving && !calm);
  const still = paused || !plays;
  const fail = React.useRef(onFail);
  fail.current = onFail;

  React.useEffect(() => {
    let on = true;
    void import('@/lib/avatar3d/live').then(
      ({ LiveAvatar }) => {
        if (!on || !canvas.current) return;
        try {
          live.current = new LiveAvatar(
            canvas.current,
            {
              busy: (b) => {
                setBusy(b);
                if (!b) setFirst(false);
              },
              error: () => fail.current(),
            },
            still,
          );
          setReady(true);
          onLive?.(live.current);
        } catch {
          fail.current();
        }
      },
      () => fail.current(),
    );
    return () => {
      on = false;
      live.current?.dispose();
      live.current = null;
      onLive?.(null);
    };
    // One stage for as long as the screen is open; changes go in below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const b = spec.body3d!;
  // The place and light are not part of the person: changing only them must not rebuild anyone.
  const who = JSON.stringify([b.body, b.skin, b.face, b.hair, b.outfit, b.light, b.gear]);
  React.useEffect(() => {
    if (!ready) return;
    // Sliders and colour pickers send many changes a second; build the last one.
    const w = setTimeout(() => live.current?.setPerson(b), 60);
    return () => clearTimeout(w);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, who]);
  React.useEffect(() => {
    live.current?.setScene({ stage: b.stage, background: [spec.bg1, spec.bg2], own, blur });
  }, [ready, b.stage, spec.bg1, spec.bg2, own, blur]);
  React.useEffect(() => {
    const { pose, expression, motion, move } = act;
    live.current?.setAct({ pose, expression, motion, move });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, act.pose, act.expression, act.motion, act.move]);
  React.useEffect(() => live.current?.focus(focus), [ready, focus]);
  React.useEffect(() => live.current?.setStill(still), [ready, still]);
  React.useEffect(() => {
    const f = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);

  const keys = (e: React.KeyboardEvent) => {
    const l = live.current;
    if (!l) return;
    if (e.key === 'ArrowLeft') l.turnBy(-20);
    else if (e.key === 'ArrowRight') l.turnBy(20);
    else if (e.key === '+' || e.key === '=') l.zoomBy(1.2);
    else if (e.key === '-') l.zoomBy(1 / 1.2);
    else return;
    e.preventDefault();
  };
  const photo = () => {
    if (live.current) downloadFile('my-avatar.jpg', live.current.picture());
  };
  /** Five seconds of the avatar moving, as a video to post or send anywhere. */
  const clip = async () => {
    const type = clipType();
    if (!type || !canvas.current || recording) return;
    setRecording(true);
    live.current?.setStill(false);
    try {
      const stream = canvas.current.captureStream(30);
      const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 4_000_000 });
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
      const done = new Promise<void>((ok) => (rec.onstop = () => ok()));
      rec.start();
      await new Promise((r) => setTimeout(r, CLIP_MS));
      rec.stop();
      await done;
      stream.getTracks().forEach((x) => x.stop());
      const mp4 = type.includes('mp4');
      const kind = mp4 ? 'video/mp4' : 'video/webm';
      const file = new File(parts, `my-avatar.${mp4 ? 'mp4' : 'webm'}`, { type: kind });
      if (navigator.canShare?.({ files: [file] }))
        // Closing the share sheet is not a failure.
        await navigator.share({ files: [file] }).catch(() => {});
      else {
        const url = URL.createObjectURL(file);
        downloadFile(file.name, url);
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
    } catch {
      toast({ title: t('The clip could not be recorded'), tone: 'danger' });
    } finally {
      live.current?.setStill(still);
      setRecording(false);
    }
  };
  const canClip = typeof window !== 'undefined' && !!clipType();
  const views: [Focus, string, typeof ScanFace][] = [
    ['face', t('Face'), ScanFace],
    ['body', t('Whole body'), PersonStanding],
    ['feet', t('Shoes'), Footprints],
  ];
  const tool =
    'flex size-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50';

  return (
    <div
      ref={box}
      className={cn('relative overflow-hidden rounded-3xl bg-surface-raised shadow-lg', className)}
      style={{ background: `linear-gradient(${spec.bg2}, ${spec.bg1})` }}
      data-testid="avatar-stage"
      data-ready={ready && !first ? 'true' : 'false'}
      data-moving={!still}
    >
      <div
        className={cn(
          'absolute inset-0 flex items-center justify-center [container-type:size]',
          frame && 'bg-[#14181f]',
        )}
      >
        <div
          className="relative size-full"
          style={
            frame && {
              width: `min(100cqw, calc(100cqh * ${frame.aspect}))`,
              height: 'auto',
              aspectRatio: frame.aspect,
              background: clear
                ? 'repeating-conic-gradient(#d5dbe4 0 25%, #fff 0 50%) 0 0/24px 24px'
                : undefined,
            }
          }
        >
          <canvas
            ref={canvas}
            role="img"
            aria-label={describeAvatar(spec)}
            tabIndex={0}
            onKeyDown={keys}
            style={{ filter: effect }}
            className="block size-full cursor-grab touch-pan-y select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent active:cursor-grabbing"
          />
          {/* A profile photo is shown in a circle: keep the face inside it. */}
          {frame?.round ? (
            <span
              className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_100vmax_rgba(20,24,31,.45)] [clip-path:inset(0)]"
              aria-hidden
            />
          ) : null}
        </div>
      </div>
      {first ? (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[#1b2a26]"
          role="status"
        >
          <PersonStanding className="size-20 animate-pulse opacity-60" aria-hidden />
          <span className="rounded-full bg-white/80 px-3 py-1 text-small font-semibold">
            {t('Getting your avatar ready…')}
          </span>
        </div>
      ) : busy ? (
        <span
          className="absolute left-1/2 top-3 h-1 w-24 -translate-x-1/2 animate-pulse rounded-full bg-white/80 shadow"
          role="status"
          aria-label={t('Updating')}
        />
      ) : null}
      {recording ? (
        <span className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-meta font-semibold text-white">
          <span className="size-2.5 animate-pulse rounded-full bg-red-500" aria-hidden />
          {t('Recording a clip…')}
        </span>
      ) : null}
      {ready && !first && !paused && !plays && play === null ? (
        // Never a frozen avatar without a word: say why, and let one tap start it.
        <div className="pointer-events-none absolute inset-x-14 bottom-16 flex flex-col items-center gap-2 text-center">
          <button
            type="button"
            onClick={() => setPlay(true)}
            data-testid="avatar-play"
            className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-5 text-label font-semibold text-accent-fg shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Play className="size-5 fill-current" aria-hidden /> {t('Play the animation')}
          </button>
          <span className="rounded-xl bg-black/60 px-3 py-1 text-meta text-white">
            {moving
              ? t('Animations are off in your settings or on this device.')
              : t('Animated avatars are off in your avatar privacy settings.')}
          </span>
        </div>
      ) : null}
      <div className="absolute end-3 top-3 flex flex-col gap-2">
        {views.map(([f, label, Icon]) => (
          <button
            key={f}
            type="button"
            className={tool}
            aria-label={label}
            title={label}
            onClick={() => live.current?.focus(f)}
          >
            <Icon className="size-4" aria-hidden />
          </button>
        ))}
        <button
          type="button"
          className={tool}
          aria-label={t('Zoom in')}
          title={t('Zoom in')}
          onClick={() => live.current?.zoomBy(1.25)}
        >
          <Plus className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          className={tool}
          aria-label={t('Zoom out')}
          title={t('Zoom out')}
          onClick={() => live.current?.zoomBy(0.8)}
        >
          <Minus className="size-4" aria-hidden />
        </button>
      </div>
      <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            className={tool}
            aria-label={t('Turn left')}
            title={t('Turn left')}
            onClick={() => live.current?.turnBy(-45)}
          >
            <RotateCw className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            className={tool}
            aria-label={t('Turn right')}
            title={t('Turn right')}
            onClick={() => live.current?.turnBy(45)}
          >
            <RotateCcw className="size-4" aria-hidden />
          </button>
          {paused ? null : (
            <button
              type="button"
              className={tool}
              aria-label={plays ? t('Stop the animation') : t('Play the animation')}
              title={plays ? t('Stop the animation') : t('Play the animation')}
              onClick={() => setPlay(!plays)}
              data-testid="avatar-play-toggle"
            >
              {plays ? (
                <Pause className="size-4" aria-hidden />
              ) : (
                <Play className="size-4" aria-hidden />
              )}
            </button>
          )}
        </div>
        {children}
        <div className="flex gap-2">
          <button
            type="button"
            className={tool}
            aria-label={t('Save a photo')}
            title={t('Save a photo')}
            onClick={photo}
          >
            <Camera className="size-4" aria-hidden />
          </button>
          {canClip ? (
            <button
              type="button"
              className={tool}
              disabled={recording}
              aria-label={t('Record a 5 second clip to share')}
              title={t('Record a 5 second clip to share')}
              onClick={() => void clip()}
            >
              {typeof navigator !== 'undefined' && 'canShare' in navigator ? (
                <Share2 className="size-4" aria-hidden />
              ) : (
                <Clapperboard className="size-4" aria-hidden />
              )}
            </button>
          ) : null}
          {typeof document !== 'undefined' && document.fullscreenEnabled ? (
            <button
              type="button"
              className={tool}
              aria-label={full ? t('Leave full screen') : t('Full screen')}
              title={full ? t('Leave full screen') : t('Full screen')}
              onClick={() =>
                void (full ? document.exitFullscreen() : box.current?.requestFullscreen())
              }
            >
              {full ? (
                <Minimize2 className="size-4" aria-hidden />
              ) : (
                <Maximize2 className="size-4" aria-hidden />
              )}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
