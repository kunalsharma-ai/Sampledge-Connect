import type { EffectsOptions } from './camera-effects';
import { CameraEffectsTransformer, makeCanvas, setVisionPath } from './camera-effects';

/**
 * The camera effects of our own calls (camera-effects.ts) inside the Jitsi page. Built into one
 * module by scripts/build-jitsi-camera.mjs and put in the jitsi-web image; the script
 * deploy/jitsi/sampconnect-camera.js loads it there when the first effect is put on.
 */
const FPS = 30;
const FRAME_MS = 1000 / FPS;

export { NO_EFFECTS } from './camera-effects';

/** Jitsi's interface for something between the camera and the call (JitsiLocalTrack.setEffect). */
export class JitsiCameraEffect {
  private transformer: CameraEffectsTransformer | null = null;
  private stop: (() => void) | null = null;

  constructor(
    private options: EffectsOptions,
    assets: string,
  ) {
    setVisionPath(assets);
  }

  isEnabled(track: { isVideoTrack(): boolean; videoType?: string }) {
    return track.isVideoTrack() && track.videoType !== 'desktop';
  }

  get status() {
    const t = this.transformer;
    return { face: t?.faceStatus ?? 'off', level: t?.level.id ?? 'full' };
  }

  async update(options: EffectsOptions) {
    this.options = options;
    await this.transformer?.update(options);
  }

  /** Jitsi wants the new stream at once; it stays empty until the effects are ready. */
  startEffect(stream: MediaStream): MediaStream {
    this.stopEffect();
    const { width = 1280, height = 720 } = stream.getVideoTracks()[0]!.getSettings();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d')!;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;

    const transformer = new CameraEffectsTransformer(this.options);
    this.transformer = transformer;
    let ready = false;
    let stopped = false;
    const draw = async () => {
      if (!ready || stopped || video.readyState < 2) return;
      const frame = new VideoFrame(video, { timestamp: performance.now() * 1000 });
      await transformer.transform(frame, {
        enqueue: (f: VideoFrame) => {
          if (canvas.width !== f.displayWidth || canvas.height !== f.displayHeight) {
            canvas.width = f.displayWidth;
            canvas.height = f.displayHeight;
          }
          g.drawImage(f, 0, 0);
          f.close();
        },
      } as unknown as TransformStreamDefaultController<VideoFrame>);
    };
    // A worker keeps the time: pages in the background get their own timers slowed down. It
    // waits for each picture, and longer after a slow one, so the call's own page keeps moving.
    const url = URL.createObjectURL(
      new Blob(['onmessage = (e) => setTimeout(() => postMessage(0), e.data)'], {
        type: 'text/javascript',
      }),
    );
    const clock = new Worker(url);
    clock.onmessage = async () => {
      const began = performance.now();
      await draw().catch(() => undefined);
      const took = performance.now() - began;
      if (!stopped) clock.postMessage(Math.max(FRAME_MS - took, took / 3));
    };
    clock.postMessage(0);
    this.stop = () => {
      stopped = true;
      clock.terminate();
      URL.revokeObjectURL(url);
      video.srcObject = null;
      void transformer.destroy();
    };
    void video
      .play()
      .then(() =>
        transformer.init({ outputCanvas: makeCanvas(width, height), inputElement: video }),
      )
      .then(() => {
        ready = true;
      })
      .catch((e: unknown) => console.warn('Camera effects could not start', e));
    return canvas.captureStream(FPS);
  }

  stopEffect() {
    this.stop?.();
    this.stop = null;
    this.transformer = null;
  }
}
