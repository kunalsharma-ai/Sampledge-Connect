import { AVATAR_3D_VERSION } from '@sampledge/contracts';

/** Files are kept by the browser for a year; the version in the address brings new ones. */
export const assetUrl = (path: string) => `${path}?v=${AVATAR_3D_VERSION}`;

/** Reads the packs made by scripts/avatar3d: gzip of [header length][JSON header][arrays]. */
type Arr = Float32Array | Int16Array | Uint16Array | Uint32Array | Uint8Array;
const TYPES = { Float32Array, Int16Array, Uint16Array, Uint32Array, Uint8Array };

export interface Pack<M> {
  meta: M;
  a: Record<string, Arr>;
}

export function readPack<M>(buf: ArrayBuffer): Pack<M> {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as {
    meta: M;
    arrays: [string, keyof typeof TYPES, number, number][];
  };
  const a: Record<string, Arr> = {};
  for (const [name, type, off, len] of head.arrays)
    a[name] = new TYPES[type](buf, 4 + n + off, len);
  return { meta: head.meta, a };
}

async function gunzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(data, 0, 2);
  // A server may already have undone the gzip (Content-Encoding).
  if (b[0] !== 0x1f || b[1] !== 0x8b) return data;
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

/** Loads each file once; a failed load is forgotten so the next try asks again. */
export class PackLoader {
  private cache = new Map<string, Promise<Pack<unknown>>>();
  constructor(readonly base: string) {}

  get<M>(file: string): Promise<Pack<M>> {
    let p = this.cache.get(file);
    if (!p) {
      p = fetch(assetUrl(`${this.base}/${file}`)).then(async (r) => {
        if (!r.ok) throw new Error(`Could not load ${file} (${r.status})`);
        return readPack(await gunzip(await r.arrayBuffer()));
      });
      p.catch(() => this.cache.delete(file));
      this.cache.set(file, p);
    }
    return p as Promise<Pack<M>>;
  }
}
