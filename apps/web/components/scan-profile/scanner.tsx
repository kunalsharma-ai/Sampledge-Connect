'use client';
import * as React from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  FlashlightOff,
  Flashlight,
  ImageUp,
  RefreshCw,
  ScanLine,
} from 'lucide-react';
import { parseScannedText, type ScannedTarget } from '@sampledge/contracts';
import { Button, Input, cn } from '@sampledge/ui';

type Detector = { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (o: { formats: string[] }) => Detector;
  }
}

function nativeDetector(): Detector | null {
  try {
    return window.BarcodeDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  } catch {
    return null;
  }
}

/** Read a QR code from a picture (gallery upload). */
export async function decodeImageFile(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  const det = nativeDetector();
  if (det) {
    const r = await det.detect(bitmap).catch(() => []);
    if (r[0]?.rawValue) return r[0].rawValue;
  }
  // jsQR: try the picture at a few sizes (phone photos are big, screenshots small).
  for (const max of [1000, 600, 1600]) {
    const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bitmap.width * k);
    c.height = Math.round(bitmap.height * k);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height);
    const r = jsQR(d.data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
    if (r?.data) return r.data;
  }
  return null;
}

/**
 * Camera QR scanner: rear camera first, switch cameras, torch where the camera has one, read
 * from a picture, or paste a link. Uses the browser's BarcodeDetector when it has one and jsQR
 * otherwise. Calls `onResult` once per code.
 */
export function QrScanner({
  onResult,
  className,
}: {
  onResult: (t: ScannedTarget, raw: string) => void;
  className?: string;
}) {
  const video = React.useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = React.useState<'environment' | 'user'>('environment');
  const [state, setState] = React.useState<'idle' | 'starting' | 'live' | 'denied' | 'none'>(
    'idle',
  );
  const [torch, setTorch] = React.useState(false);
  const [torchOk, setTorchOk] = React.useState(false);
  const [cameras, setCameras] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [paste, setPaste] = React.useState('');
  const stream = React.useRef<MediaStream | null>(null);
  const done = React.useRef(false);
  const file = React.useRef<HTMLInputElement>(null);

  const finish = React.useCallback(
    (raw: string) => {
      if (done.current) return;
      const t = parseScannedText(raw);
      if (t.kind === 'text') {
        setError("That QR code isn't a SampConnect profile or a link.");
        return;
      }
      done.current = true;
      if ('vibrate' in navigator) navigator.vibrate?.(40);
      onResult(t, raw);
      setTimeout(() => (done.current = false), 1500);
    },
    [onResult],
  );

  const stop = React.useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const start = React.useCallback(async () => {
    stop();
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) return setState('none');
    setState('starting');
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      stream.current = s;
      const track = s.getVideoTracks()[0]!;
      const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorchOk(!!caps.torch);
      setTorch(false);
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      setCameras(devices.filter((d) => d.kind === 'videoinput').length);
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => undefined);
      }
      setState('live');
    } catch (e) {
      setState((e as Error).name === 'NotAllowedError' ? 'denied' : 'none');
    }
  }, [facing, stop]);

  React.useEffect(() => () => stop(), [stop]);
  React.useEffect(() => {
    if (state === 'live' || state === 'starting') void start();
  }, [facing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Detection loop (~8 fps).
  React.useEffect(() => {
    if (state !== 'live') return;
    const det = nativeDetector();
    const canvas = document.createElement('canvas');
    let live = true;
    const tick = async () => {
      const v = video.current;
      if (!live || !v || v.readyState < 2) return;
      try {
        if (det) {
          const r = await det.detect(v);
          if (r[0]?.rawValue) return finish(r[0].rawValue);
        } else {
          const w = 640;
          const h = Math.round((v.videoHeight / v.videoWidth) * w) || 480;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(v, 0, 0, w, h);
          const d = ctx.getImageData(0, 0, w, h);
          const r = jsQR(d.data, w, h, { inversionAttempts: 'attemptBoth' });
          if (r?.data) return finish(r.data);
        }
      } catch {
        /* frame not ready */
      }
    };
    const t = setInterval(() => void tick(), 125);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [state, finish]);

  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorchOk(false);
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    const raw = await decodeImageFile(f).catch(() => null);
    if (raw) finish(raw);
    else setError('No QR code found in that picture. Try a sharper or closer one.');
  };

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="relative aspect-square w-full overflow-hidden rounded-[28px] bg-[#0b1220] shadow-xl sm:aspect-[4/3]">
        <video
          ref={video}
          muted
          playsInline
          className={cn(
            'absolute inset-0 h-full w-full object-cover transition-opacity',
            state === 'live' ? 'opacity-100' : 'opacity-0',
            facing === 'user' && '-scale-x-100',
          )}
          aria-label="Camera preview"
        />
        {/* Viewfinder */}
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="relative size-[62%] max-w-[340px] rounded-3xl shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]">
            {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
              <span
                key={c}
                className={cn(
                  'absolute size-10 border-white/90',
                  c === 'tl' && 'left-0 top-0 rounded-tl-3xl border-l-4 border-t-4',
                  c === 'tr' && 'right-0 top-0 rounded-tr-3xl border-r-4 border-t-4',
                  c === 'bl' && 'bottom-0 left-0 rounded-bl-3xl border-b-4 border-l-4',
                  c === 'br' && 'bottom-0 right-0 rounded-br-3xl border-b-4 border-r-4',
                )}
              />
            ))}
            {state === 'live' ? (
              <span className="absolute inset-x-4 h-0.5 animate-[scanline_2.2s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-transparent via-[#22d3ee] to-transparent shadow-[0_0_16px_#22d3ee]" />
            ) : null}
          </div>
        </div>
        {state !== 'live' ? (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div className="flex max-w-xs flex-col items-center gap-3 text-white">
              {state === 'denied' ? (
                <>
                  <CameraOff className="size-9 opacity-80" aria-hidden />
                  <p className="text-label">
                    Camera access is blocked. Allow the camera for this site in your browser, or
                    upload a picture of the code.
                  </p>
                </>
              ) : state === 'none' ? (
                <>
                  <CameraOff className="size-9 opacity-80" aria-hidden />
                  <p className="text-label">
                    No camera here. Upload a picture of the code instead.
                  </p>
                </>
              ) : (
                <>
                  <ScanLine className="size-10 opacity-90" aria-hidden />
                  <p className="text-label opacity-90">
                    Point your camera at a SampConnect QR code
                  </p>
                </>
              )}
              {state !== 'none' ? (
                <Button onClick={() => void start()} loading={state === 'starting'}>
                  <Camera /> {state === 'denied' ? 'Try again' : 'Start camera'}
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="absolute inset-x-0 bottom-0 flex justify-center gap-3 p-4">
            {torchOk ? (
              <Button
                size="icon"
                variant="secondary"
                onClick={() => void toggleTorch()}
                aria-pressed={torch}
                aria-label={torch ? 'Turn the flashlight off' : 'Turn the flashlight on'}
              >
                {torch ? <FlashlightOff /> : <Flashlight />}
              </Button>
            ) : null}
            {cameras > 1 ? (
              <Button
                size="icon"
                variant="secondary"
                onClick={() => setFacing(facing === 'environment' ? 'user' : 'environment')}
                aria-label={
                  facing === 'environment' ? 'Use the front camera' : 'Use the back camera'
                }
              >
                <RefreshCw />
              </Button>
            ) : null}
            <Button
              size="icon"
              variant="secondary"
              onClick={() => {
                stop();
                setState('idle');
              }}
              aria-label="Stop the camera"
            >
              <CameraOff />
            </Button>
          </div>
        )}
      </div>
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-label font-normal text-danger"
        >
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => file.current?.click()}>
          <ImageUp /> Upload from gallery
        </Button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="Upload a picture of a QR code"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <form
          className="flex min-w-[220px] flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (paste.trim()) finish(paste.trim());
          }}
        >
          <Input
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder="Or paste a profile link"
            aria-label="Profile link"
          />
          <Button type="submit" variant="outline" disabled={!paste.trim()}>
            Open
          </Button>
        </form>
      </div>
    </div>
  );
}
