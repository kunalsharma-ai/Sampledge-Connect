import { studioSize, type StudioDesign } from '@sampledge/contracts';
import { drawDesign, invalidateLayouts } from './draw.js';
import { loadDesignFonts } from './fonts.js';
import { GifWriter, medianCut, samplePixels } from './gif.js';
import { loadImage } from './player.js';

export interface ExportOptions {
  /** Output width in px (height follows the aspect). Default: the design's own width. */
  width?: number;
  /** Background pictures: imageId/imageUrl → URL. */
  imageUrls?: Record<string, string>;
  onProgress?: (done: number) => void;
  signal?: AbortSignal;
}

async function prepare(d: StudioDesign, o: ExportOptions) {
  await loadDesignFonts(d);
  invalidateLayouts();
  const images = new Map<string, CanvasImageSource>();
  const urls = { ...(o.imageUrls ?? {}) };
  if (d.background.imageUrl) urls[d.background.imageUrl] = d.background.imageUrl;
  for (const [k, u] of Object.entries(urls)) {
    const img = await loadImage(u);
    if (img) images.set(k, img);
  }
  const { w, h } = studioSize(d);
  const outW = Math.round(o.width ?? w);
  const outH = Math.round((outW * h) / w);
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const scale = outW / w;
  const draw = (t: number, still = false) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, outW, outH);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawDesign(ctx, d, { t, still, px: scale, images });
  };
  return { canvas, ctx, draw, outW, outH };
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error('Export failed'))), type, q),
  );

/** A still picture of the settled design (everything has entered, nothing moving). */
export async function exportImage(
  d: StudioDesign,
  type: 'png' | 'jpg',
  o: ExportOptions = {},
): Promise<Blob> {
  const { canvas, draw } = await prepare(d, o);
  draw(0, true);
  return toBlob(canvas, type === 'png' ? 'image/png' : 'image/jpeg', 0.92);
}

/** Animated GIF of the whole timeline (default 540px wide, 15 fps). */
export async function exportGif(
  d: StudioDesign,
  o: ExportOptions & { fps?: number } = {},
): Promise<Blob> {
  const fps = o.fps ?? 15;
  const { ctx, draw, outW, outH } = await prepare(d, { ...o, width: o.width ?? 540 });
  const frames = Math.max(2, Math.round((d.duration / 1000) * fps));
  // Palette from a few frames across the timeline.
  const samples: number[] = [];
  const step = Math.max(1, Math.floor((outW * outH) / 6000));
  for (const k of [0.15, 0.35, 0.55, 0.75, 0.95]) {
    draw(d.duration * k);
    samplePixels(ctx.getImageData(0, 0, outW, outH).data, step, samples);
  }
  const gif = new GifWriter(outW, outH, medianCut(samples, 256));
  for (let i = 0; i < frames; i++) {
    if (o.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    draw((i * 1000) / fps);
    gif.frame(ctx.getImageData(0, 0, outW, outH).data, 1000 / fps);
    o.onProgress?.((i + 1) / frames);
    if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
  }
  return gif.finish();
}

/** The video type this browser can record: MP4 where supported, otherwise WebM. */
export function videoType(): { mime: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const mime of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'])
    if (MediaRecorder.isTypeSupported(mime))
      return { mime, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
  return null;
}

/**
 * Record the timeline as a video in real time (default 1080px wide, 30 fps). Returns MP4 where
 * the browser can make it, otherwise WebM (the caller says which).
 */
export async function exportVideo(
  d: StudioDesign,
  o: ExportOptions & { fps?: number } = {},
): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const type = videoType();
  if (!type) throw new Error('This browser can’t record video. Try GIF instead.');
  const fps = o.fps ?? 30;
  const { canvas, draw } = await prepare(d, { ...o, width: o.width ?? 1080 });
  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((res) => (rec.onstop = () => res()));
  draw(0);
  rec.start(250);
  const t0 = performance.now();
  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (o.signal?.aborted) {
        rec.stop();
        return reject(new DOMException('Cancelled', 'AbortError'));
      }
      const t = performance.now() - t0;
      draw(Math.min(t, d.duration));
      o.onProgress?.(Math.min(1, t / d.duration));
      if (t >= d.duration + 120) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  rec.stop();
  await done;
  for (const tr of stream.getTracks()) tr.stop();
  return { blob: new Blob(chunks, { type: type.mime.split(';')[0] }), ext: type.ext };
}

/** A small still for drafts and template cards. */
export async function thumbnail(d: StudioDesign, width = 270): Promise<string> {
  const { canvas, draw } = await prepare(d, { width });
  draw(0, true);
  return canvas.toDataURL('image/jpeg', 0.8);
}
