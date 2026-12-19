import { createReadStream, createWriteStream } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

/**
 * Browsers' MediaRecorder writes WebM as a live stream: the file has no Duration, so players
 * show no length ("0:00 / --") and the timeline can't be dragged. Once the recording is complete
 * this writes the Duration into the file's Info header (the rest of the file is copied as is).
 *
 * Only the layout MediaRecorder writes is changed: EBML header, then a Segment whose Info comes
 * before any SeekHead/Cues (nothing in the file points at byte positions after Info). Anything
 * else is left alone and the function says so (returns false).
 */

const ID_EBML = 0x1a45dfa3;
const ID_SEGMENT = 0x18538067;
const ID_SEEKHEAD = 0x114d9b74;
const ID_INFO = 0x1549a966;
const ID_DURATION = 0x4489;
const ID_TIMECODE_SCALE = 0x2ad7b1;
const UNKNOWN_SIZE = -1;

interface Vint {
  value: number;
  length: number;
}

function readId(b: Buffer, at: number): Vint | null {
  if (at >= b.length) return null;
  const first = b[at]!;
  let length = 1;
  for (let mask = 0x80; length <= 4 && !(first & mask); mask >>= 1) length++;
  if (length > 4 || at + length > b.length) return null;
  let value = 0;
  for (let i = 0; i < length; i++) value = value * 256 + b[at + i]!;
  return { value, length };
}

function readSize(b: Buffer, at: number): Vint | null {
  if (at >= b.length) return null;
  const first = b[at]!;
  let length = 1;
  for (let mask = 0x80; length <= 8 && !(first & mask); mask >>= 1) length++;
  if (length > 8 || at + length > b.length) return null;
  let value = first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let i = 1; i < length; i++) {
    const byte = b[at + i]!;
    if (byte !== 0xff) allOnes = false;
    value = value * 256 + byte;
  }
  return { value: allOnes ? UNKNOWN_SIZE : value, length };
}

/** An EBML size in exactly `length` bytes, or null when it doesn't fit. */
function writeSize(value: number, length: number): Buffer | null {
  if (value >= 2 ** (7 * length) - 1) return null;
  const out = Buffer.alloc(length);
  let v = value;
  for (let i = length - 1; i >= 0; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  out[0]! |= 0x80 >> (length - 1);
  return out;
}

/**
 * The patched header (everything up to the end of Info) for `head`, the first bytes of a WebM
 * file, or null when the file isn't laid out the way this can safely change.
 */
export function patchWebmHeader(
  head: Buffer,
  durationMs: number,
): { header: Buffer; replaces: number } | null {
  let at = 0;
  const ebml = readId(head, at);
  if (!ebml || ebml.value !== ID_EBML) return null;
  at += ebml.length;
  const ebmlSize = readSize(head, at);
  if (!ebmlSize || ebmlSize.value === UNKNOWN_SIZE) return null;
  at += ebmlSize.length + ebmlSize.value;
  const seg = readId(head, at);
  if (!seg || seg.value !== ID_SEGMENT) return null;
  const segSizeAt = at + seg.length;
  const segSize = readSize(head, segSizeAt);
  if (!segSize) return null;
  at = segSizeAt + segSize.length;
  // Walk the Segment's first children until Info.
  for (;;) {
    const id = readId(head, at);
    if (!id) return null;
    const size = readSize(head, at + id.length);
    if (!size || size.value === UNKNOWN_SIZE) return null;
    if (id.value === ID_SEEKHEAD) return null; // positions after Info would move
    if (id.value !== ID_INFO) {
      at += id.length + size.length + size.value;
      continue;
    }
    const infoStart = at;
    const bodyStart = at + id.length + size.length;
    const bodyEnd = bodyStart + size.value;
    if (bodyEnd > head.length) return null;
    // Look through Info's children: an existing Duration is overwritten in place.
    let scale = 1_000_000;
    let c = bodyStart;
    let durationAt = -1;
    let durationLen = 0;
    while (c < bodyEnd) {
      const cid = readId(head, c);
      if (!cid) return null;
      const csize = readSize(head, c + cid.length);
      if (!csize || csize.value === UNKNOWN_SIZE) return null;
      const dataAt = c + cid.length + csize.length;
      if (cid.value === ID_TIMECODE_SCALE && csize.value <= 6)
        scale = head.readUIntBE(dataAt, csize.value) || scale;
      if (cid.value === ID_DURATION) {
        durationAt = dataAt;
        durationLen = csize.value;
      }
      c = dataAt + csize.value;
    }
    const units = (durationMs * 1_000_000) / scale;
    if (durationAt >= 0 && (durationLen === 4 || durationLen === 8)) {
      const header = Buffer.from(head.subarray(0, bodyEnd));
      if (durationLen === 8) header.writeDoubleBE(units, durationAt);
      else header.writeFloatBE(units, durationAt);
      return { header, replaces: bodyEnd };
    }
    // Add Duration (8-byte float) at the end of Info, and grow Info (and a sized Segment).
    const element = Buffer.concat([
      Buffer.from([0x44, 0x89, 0x88]),
      (() => {
        const f = Buffer.alloc(8);
        f.writeDoubleBE(units);
        return f;
      })(),
    ]);
    const infoSize = writeSize(size.value + element.length, size.length);
    if (!infoSize) return null;
    let segSizeBytes = head.subarray(segSizeAt, segSizeAt + segSize.length);
    if (segSize.value !== UNKNOWN_SIZE) {
      const grown = writeSize(segSize.value + element.length, segSize.length);
      if (!grown) return null;
      segSizeBytes = grown;
    }
    const header = Buffer.concat([
      head.subarray(0, segSizeAt),
      segSizeBytes,
      head.subarray(segSizeAt + segSize.length, infoStart + id.length),
      infoSize,
      head.subarray(bodyStart, bodyEnd),
      element,
    ]);
    return { header, replaces: bodyEnd };
  }
}

/** Writes the duration into a finished WebM file in place. False when it was left as it was. */
export async function fixWebmDuration(path: string, durationMs: number): Promise<boolean> {
  if (!(durationMs > 0)) return false;
  const fh = await open(path, 'r');
  let head: Buffer;
  try {
    const buf = Buffer.alloc(64 * 1024);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    head = buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
  const patch = patchWebmHeader(head, durationMs);
  if (!patch) return false;
  const tmp = `${path}.duration`;
  try {
    const out = createWriteStream(tmp);
    await new Promise<void>((res, rej) => out.write(patch.header, (e) => (e ? rej(e) : res())));
    await pipeline(createReadStream(path, { start: patch.replaces }), out);
    await rename(tmp, path);
    return true;
  } catch {
    await rm(tmp, { force: true }).catch(() => undefined);
    return false;
  }
}
