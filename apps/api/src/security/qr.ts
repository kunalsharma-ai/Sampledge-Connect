import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import jsqr from 'jsqr';
import { SAFE_INPUT } from '../safety/media/read.js';
import { run } from '../safety/media/tools.js';

// The package is CommonJS: its function sits on `default`.
const readCode = ((jsqr as unknown as { default?: unknown }).default ??
  jsqr) as typeof import('jsqr').default;
const SIDE = 1000;

/** The address in a picture's QR code. A picture ffmpeg can't open has no code people can scan. */
export async function qrLinks(open: () => Readable): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), 'sc-qr-'));
  try {
    const file = join(dir, 'picture');
    await pipeline(open(), createWriteStream(file, { mode: 0o600 }));
    // The picture on a white square, so its size is known without asking.
    const px = await run(
      'ffmpeg',
      [
        ...['-nostdin', '-hide_banner', '-loglevel', 'error', '-threads', '1', ...SAFE_INPUT],
        ...['-i', file, '-frames:v', '1', '-vf'],
        `scale=${SIDE}:${SIDE}:force_original_aspect_ratio=decrease,pad=${SIDE}:${SIDE}:-1:-1:white`,
        ...['-pix_fmt', 'rgba', '-f', 'rawvideo', 'pipe:1'],
      ],
      15_000,
    );
    if (px.length !== SIDE * SIDE * 4) return [];
    const text = readCode(new Uint8ClampedArray(px), SIDE, SIDE)?.data.trim() ?? '';
    return /^[a-z][a-z0-9+.-]*:\S+$/i.test(text) ? [text] : [];
  } catch {
    return [];
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
