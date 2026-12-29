import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { isPrivateAddress } from '../link-previews/safe-fetch.js';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

/**
 * The country an address most likely belongs to, from a file that comes with the app
 * (scripts/learning/build-ip-country.mjs). The address is used for this one look-up and is not
 * written down anywhere; nothing is asked of another service.
 */
interface Table {
  codes: string[];
  v4: { from: Uint32Array; c: Uint8Array };
  v6: { from: BigUint64Array; c: Uint8Array };
}
let table: Table | null = null;
function load(): Table {
  // src/learning or dist/learning → apps/api/assets/learning
  const b = gunzipSync(
    readFileSync(
      fileURLToPath(new URL('../../assets/learning/ip-country.bin.gz', import.meta.url)),
    ),
  );
  const line = b.indexOf(10);
  let at = line + 1;
  const n4 = b.readUInt32BE(at);
  at += 4;
  const from4 = Uint32Array.from({ length: n4 }, (_, i) => b.readUInt32BE(at + i * 4));
  at += n4 * 4;
  const c4 = Uint8Array.from(b.subarray(at, (at += n4)));
  const n6 = b.readUInt32BE(at);
  at += 4;
  const from6 = BigUint64Array.from({ length: n6 }, (_, i) => b.readBigUInt64BE(at + i * 8));
  at += n6 * 8;
  const c6 = Uint8Array.from(b.subarray(at, at + n6));
  return {
    codes: b.toString('latin1', 0, line).split(','),
    v4: { from: from4, c: c4 },
    v6: { from: from6, c: c6 },
  };
}
function find<T extends number | bigint>(from: ArrayLike<T>, c: Uint8Array, v: T): number {
  let lo = 0;
  let hi = from.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (from[mid]! <= v) lo = mid;
    else hi = mid - 1;
  }
  return c[lo] ?? 0;
}
/** The first 64 bits of an IPv6 address. */
function high(ip: string): bigint {
  const [left = '', right] = ip.split('%')[0]!.split('::');
  const l = left ? left.split(':') : [];
  const r = right ? right.split(':') : [];
  const all = right === undefined ? l : [...l, ...Array<string>(8 - l.length - r.length).fill('0'), ...r]; // prettier-ignore
  return all.slice(0, 4).reduce((n, x) => (n << 16n) | BigInt(parseInt(x || '0', 16)), 0n);
}

export function ipCountry(address: string | null | undefined): string | null {
  if (!address) return null;
  const ip = address.replace(/^::ffff:(?=\d+\.)/i, '');
  const kind = isIP(ip);
  // A server's own network is nowhere, whatever a list says.
  if (!kind || isPrivateAddress(ip)) return null;
  try {
    table ??= load();
    const n =
      kind === 4
        ? find(
            table.v4.from,
            table.v4.c,
            ip.split('.').reduce((a, x) => a * 256 + Number(x), 0),
          )
        : find(table.v6.from, table.v6.c, high(ip.includes('.') ? '::' : ip));
    return n ? (table.codes[n - 1] ?? null) : null;
  } catch {
    // Without the file nothing is suggested by country; the hub works the same.
    return null;
  }
}
