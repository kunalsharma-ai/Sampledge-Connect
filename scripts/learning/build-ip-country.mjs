/**
 * Which country an address belongs to, for the news language suggestion (docs/learning-hub.md →
 * News). Built from @ip-location-db/geo-whois-asn-country (CC0), so nobody's address is ever sent
 * to another service.
 *
 *   npm pack @ip-location-db/geo-whois-asn-country && tar xzf *.tgz
 *   node scripts/learning/build-ip-country.mjs <folder>/package
 *
 * The file, gzipped: country codes as text, a line end, then for IPv4 and for the first half of
 * IPv6 a count and, per range, its start (4 or 8 bytes) and the country's place in the list + 1.
 * A gap is a range with 0.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dir = process.argv[2];
if (!dir) throw new Error('Give the folder with the CSV files');
const codes = [];
const at = new Map();
const place = (c) => {
  if (!at.has(c)) at.set(c, codes.push(c));
  return at.get(c);
};
function ranges(file, bits) {
  const out = [];
  let next = 0n;
  const add = (from, c) => {
    if (out.at(-1)?.[1] === c) return;
    // Ranges smaller than what is kept of an IPv6 address: the first one stands.
    if (out.at(-1)?.[0] === from) return;
    out.push([from, c]);
  };
  for (const line of readFileSync(join(dir, file), 'utf8').split('\n')) {
    const [a, b, c] = line.trim().split(',');
    if (!c || !/^[A-Z]{2}$/.test(c)) continue;
    const from = BigInt(a) >> bits;
    const to = BigInt(b) >> bits;
    if (from > next) add(next, 0);
    add(from, place(c));
    next = to + 1n;
  }
  add(next, 0);
  return out;
}
const v4 = ranges('geo-whois-asn-country-ipv4-num.csv', 0n);
const v6 = ranges('geo-whois-asn-country-ipv6-num.csv', 64n);
const write = (list, size) => {
  const b = Buffer.alloc(4 + list.length * (size + 1));
  b.writeUInt32BE(list.length, 0);
  list.forEach(([from, c], i) => {
    if (size === 4) b.writeUInt32BE(Number(from > 0xffffffffn ? 0xffffffffn : from), 4 + i * 4);
    else b.writeBigUInt64BE(from, 4 + i * 8);
    b[4 + list.length * size + i] = c;
  });
  return b;
};
const file = gzipSync(
  Buffer.concat([Buffer.from(`${codes.join(',')}\n`), write(v4, 4), write(v6, 8)]),
  { level: 9 },
);
writeFileSync(new URL('../../apps/api/assets/learning/ip-country.bin.gz', import.meta.url), file);
console.log(`${codes.length} countries, ${v4.length} + ${v6.length} ranges, ${file.length} bytes`);
