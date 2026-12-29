import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { Reader, type Response } from 'mmdb-lib';

type Row = Response & { country_code?: string };
let reader: Promise<Reader<Row> | null> | null = null;

async function load(): Promise<Reader<Row> | null> {
  // src/panel-network or dist/panel-network: the assets are two steps up from both.
  const file = join(
    dirname(fileURLToPath(import.meta.url)),
    '../../assets/geo/user-country.mmdb.gz',
  );
  return existsSync(file) ? new Reader<Row>(gunzipSync(await readFile(file))) : null;
}

/** The two-letter country of an internet address, or null (a local address, or not known). */
export async function countryOfIp(ip: string | null | undefined): Promise<string | null> {
  if (!ip) return null;
  try {
    const db = await (reader ??= load());
    const code = db?.get(ip.replace(/^::ffff:/i, ''))?.country_code;
    return code && /^[A-Z]{2}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}
