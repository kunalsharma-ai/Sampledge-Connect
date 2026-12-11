#!/usr/bin/env node
// Checks an unzipped SampConnect evidence pack (docs/compliance.md → Evidence exports):
// every file's SHA-256 against manifest.json, and manifest.sig against the Ed25519 public key.
// Usage: node scripts/verify-evidence.mjs <folder> [expected-key-fingerprint]
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) {
  console.error('Usage: node scripts/verify-evidence.mjs <unzipped pack folder> [key fingerprint]');
  process.exit(2);
}
const read = (f) => readFileSync(join(dir, f));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const manifestBytes = read('manifest.json');
const manifest = JSON.parse(manifestBytes.toString('utf8'));
let ok = true;
for (const f of manifest.files) {
  let actual;
  try {
    actual = sha(read(f.name));
  } catch {
    console.log(`MISSING  ${f.name}`);
    ok = false;
    continue;
  }
  const good = actual === f.sha256;
  ok &&= good;
  console.log(`${good ? 'OK      ' : 'ALTERED '} ${f.name}`);
}
const pem = read('signing-public-key.pem');
const key = createPublicKey(pem);
const fp = sha(key.export({ type: 'spki', format: 'der' }));
const sigOk = verify(
  null,
  manifestBytes,
  key,
  Buffer.from(read('manifest.sig').toString().trim(), 'base64'),
);
console.log(`${sigOk ? 'OK      ' : 'BAD     '} manifest signature (key ${fp.slice(0, 16)}…)`);
const expected = process.argv[3];
if (expected) {
  const same = fp.startsWith(expected.toLowerCase());
  console.log(
    `${same ? 'OK      ' : 'MISMATCH'} key fingerprint matches the one SampConnect published`,
  );
  ok &&= same;
}
ok &&= sigOk;
console.log(ok ? '\nPack is intact.' : '\nPack FAILED verification.');
process.exit(ok ? 0 : 1);
