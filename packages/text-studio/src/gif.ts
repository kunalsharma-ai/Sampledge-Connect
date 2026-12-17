/**
 * A small animated GIF encoder (GIF89a, one global 256-colour palette made by median cut over
 * sampled frames, LZW compression). No dependencies; runs in the browser.
 */

type Box = {
  pixels: number[];
  rMin: number;
  rMax: number;
  gMin: number;
  gMax: number;
  bMin: number;
  bMax: number;
};

function boxOf(pixels: number[]): Box {
  let rMin = 255,
    rMax = 0,
    gMin = 255,
    gMax = 0,
    bMin = 255,
    bMax = 0;
  for (const p of pixels) {
    const r = (p >> 16) & 255,
      g = (p >> 8) & 255,
      b = p & 255;
    if (r < rMin) rMin = r;
    if (r > rMax) rMax = r;
    if (g < gMin) gMin = g;
    if (g > gMax) gMax = g;
    if (b < bMin) bMin = b;
    if (b > bMax) bMax = b;
  }
  return { pixels, rMin, rMax, gMin, gMax, bMin, bMax };
}

/** Median-cut palette from packed 0xRRGGBB samples. */
export function medianCut(samples: number[], size = 256): number[] {
  if (samples.length === 0) return [0];
  let boxes = [boxOf(samples)];
  while (boxes.length < size) {
    let best = -1,
      bestRange = 0;
    boxes.forEach((b, i) => {
      const range = Math.max(b.rMax - b.rMin, b.gMax - b.gMin, b.bMax - b.bMin);
      if (b.pixels.length > 1 && range > bestRange) {
        bestRange = range;
        best = i;
      }
    });
    if (best < 0) break;
    const b = boxes[best]!;
    const rr = b.rMax - b.rMin,
      gr = b.gMax - b.gMin,
      br = b.bMax - b.bMin;
    const shift = rr >= gr && rr >= br ? 16 : gr >= br ? 8 : 0;
    const sorted = b.pixels.slice().sort((p, q) => ((p >> shift) & 255) - ((q >> shift) & 255));
    const mid = sorted.length >> 1;
    boxes = [
      ...boxes.slice(0, best),
      boxOf(sorted.slice(0, mid)),
      boxOf(sorted.slice(mid)),
      ...boxes.slice(best + 1),
    ];
  }
  return boxes.map((b) => {
    let r = 0,
      g = 0,
      bl = 0;
    for (const p of b.pixels) {
      r += (p >> 16) & 255;
      g += (p >> 8) & 255;
      bl += p & 255;
    }
    const n = b.pixels.length || 1;
    return (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(bl / n);
  });
}

class ByteOut {
  private chunks: Uint8Array[] = [];
  private buf = new Uint8Array(65536);
  private n = 0;
  byte(b: number) {
    if (this.n === this.buf.length) this.flush();
    this.buf[this.n++] = b & 255;
  }
  bytes(a: ArrayLike<number>) {
    for (let i = 0; i < a.length; i++) this.byte(a[i]!);
  }
  short(v: number) {
    this.byte(v & 255);
    this.byte((v >> 8) & 255);
  }
  str(s: string) {
    for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i));
  }
  private flush() {
    this.chunks.push(this.buf.slice(0, this.n));
    this.n = 0;
  }
  blob(type: string): Blob {
    this.flush();
    return new Blob(this.chunks as BlobPart[], { type });
  }
}

function lzw(out: ByteOut, indices: Uint8Array, minCode: number) {
  out.byte(minCode);
  const clear = 1 << minCode;
  const eoi = clear + 1;
  let codeSize = minCode + 1;
  let next = eoi + 1;
  let dict = new Map<number, number>();
  let cur = 0,
    bits = 0;
  const block: number[] = [];
  const emit = (code: number) => {
    cur |= code << bits;
    bits += codeSize;
    while (bits >= 8) {
      block.push(cur & 255);
      cur >>>= 8;
      bits -= 8;
      if (block.length === 255) {
        out.byte(255);
        out.bytes(block);
        block.length = 0;
      }
    }
  };
  emit(clear);
  let prefix = indices[0]!;
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]!;
    const key = (prefix << 8) | k;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
      continue;
    }
    emit(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > 1 << codeSize && codeSize < 12) codeSize++;
    } else {
      emit(clear);
      dict = new Map();
      codeSize = minCode + 1;
      next = eoi + 1;
    }
    prefix = k;
  }
  emit(prefix);
  emit(eoi);
  if (bits > 0) block.push(cur & 255);
  if (block.length) {
    out.byte(block.length);
    out.bytes(block);
  }
  out.byte(0);
}

export class GifWriter {
  private out = new ByteOut();
  private lookup = new Int16Array(32768).fill(-1);
  constructor(
    private readonly w: number,
    private readonly h: number,
    private readonly palette: number[],
  ) {
    const o = this.out;
    o.str('GIF89a');
    o.short(w);
    o.short(h);
    o.byte(0xf7); // global table, 8 bits, 256 entries
    o.byte(0);
    o.byte(0);
    for (let i = 0; i < 256; i++) {
      const c = palette[i] ?? 0;
      o.byte((c >> 16) & 255);
      o.byte((c >> 8) & 255);
      o.byte(c & 255);
    }
    // Loop forever (NETSCAPE2.0)
    o.bytes([0x21, 0xff, 0x0b]);
    o.str('NETSCAPE2.0');
    o.bytes([0x03, 0x01, 0x00, 0x00, 0x00]);
  }

  private nearest(r: number, g: number, b: number): number {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const hit = this.lookup[key]!;
    if (hit >= 0) return hit;
    let best = 0,
      bestD = Infinity;
    for (let i = 0; i < this.palette.length; i++) {
      const c = this.palette[i]!;
      const dr = ((c >> 16) & 255) - r,
        dg = ((c >> 8) & 255) - g,
        db = (c & 255) - b;
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    this.lookup[key] = best;
    return best;
  }

  /** Add an RGBA frame shown for `delayMs`. */
  frame(rgba: Uint8ClampedArray, delayMs: number) {
    const o = this.out;
    const n = this.w * this.h;
    const idx = new Uint8Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4)
      idx[i] = this.nearest(rgba[p]!, rgba[p + 1]!, rgba[p + 2]!);
    o.bytes([0x21, 0xf9, 0x04, 0x04]);
    o.short(Math.max(2, Math.round(delayMs / 10)));
    o.bytes([0, 0]);
    o.byte(0x2c);
    o.short(0);
    o.short(0);
    o.short(this.w);
    o.short(this.h);
    o.byte(0);
    lzw(o, idx, 8);
  }

  finish(): Blob {
    this.out.byte(0x3b);
    return this.out.blob('image/gif');
  }
}

/** Packed colour samples from an RGBA buffer (every `step`th pixel). */
export function samplePixels(rgba: Uint8ClampedArray, step: number, into: number[]) {
  for (let p = 0; p < rgba.length; p += 4 * step)
    into.push((rgba[p]! << 16) | (rgba[p + 1]! << 8) | rgba[p + 2]!);
}
