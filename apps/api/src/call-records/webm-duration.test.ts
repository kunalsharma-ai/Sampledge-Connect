import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { fixWebmDuration, patchWebmHeader } from './webm-duration.js';

// A WebM laid out the way browsers write it: EBML header, a Segment of unknown size, Info
// (TimecodeScale 1 ms, no Duration), then a Cluster that must come through untouched.
const ebml = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x82, 0x81, 0x77]);
const segment = Buffer.from([
  0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
]);
const scale = Buffer.from([0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40]);
const info = Buffer.concat([Buffer.from([0x15, 0x49, 0xa9, 0x66, 0x80 | scale.length]), scale]);
const cluster = Buffer.from([0x1f, 0x43, 0xb6, 0x75, 0x83, 0xe7, 0x81, 0x00]);
const webm = Buffer.concat([ebml, segment, info, cluster]);

/** Reads the Duration float back out of a header. */
function durationOf(b: Buffer): number | null {
  const at = b.indexOf(Buffer.from([0x44, 0x89]));
  if (at < 0) return null;
  const len = b[at + 2]! & 0x7f;
  return len === 8 ? b.readDoubleBE(at + 3) : b.readFloatBE(at + 3);
}

describe('WebM duration', () => {
  const dir = mkdtemp(join(tmpdir(), 'webm-'));
  afterAll(async () => rm(await dir, { recursive: true, force: true }));

  it('adds a Duration to Info and grows Info by the same amount', () => {
    const patch = patchWebmHeader(webm, 13_673)!;
    expect(patch).not.toBeNull();
    expect(patch.replaces).toBe(ebml.length + segment.length + info.length);
    expect(durationOf(patch.header)).toBeCloseTo(13_673);
    const infoSizeAt = ebml.length + segment.length + 4;
    expect(patch.header[infoSizeAt]! & 0x7f).toBe(scale.length + 11);
  });

  it('overwrites a Duration that is already there', () => {
    const once = patchWebmHeader(webm, 1_000)!;
    const fixed = Buffer.concat([once.header, cluster]);
    const twice = patchWebmHeader(fixed, 2_500)!;
    expect(twice.header.length).toBe(once.header.length);
    expect(durationOf(twice.header)).toBeCloseTo(2_500);
  });

  it('leaves files it cannot safely change alone', () => {
    expect(patchWebmHeader(Buffer.from('not a webm file'), 1000)).toBeNull();
    const seekFirst = Buffer.concat([
      ebml,
      segment,
      Buffer.from([0x11, 0x4d, 0x9b, 0x74, 0x80]),
      info,
      cluster,
    ]);
    expect(patchWebmHeader(seekFirst, 1000)).toBeNull();
  });

  it('rewrites the file with the cluster data unchanged', async () => {
    const path = join(await dir, 'rec.webm');
    await writeFile(path, webm);
    expect(await fixWebmDuration(path, 4_200)).toBe(true);
    const out = await readFile(path);
    expect(durationOf(out)).toBeCloseTo(4_200);
    expect(out.subarray(out.length - cluster.length).equals(cluster)).toBe(true);
    expect(await fixWebmDuration(path, 0)).toBe(false);
  });
});
