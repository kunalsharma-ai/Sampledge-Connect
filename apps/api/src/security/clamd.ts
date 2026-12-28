import { Socket } from 'node:net';
import type { Readable } from 'node:stream';

/**
 * ClamAV's clamd over TCP (docs/security.md → ClamAV). The file is streamed to the scanner on
 * your own network; nothing leaves it.
 */
export type ClamResult =
  { ok: true; clean: boolean; signature: string | null } | { ok: false; error: string };

/** "zINSTREAM\0", then <4-byte length><bytes> pieces, then a zero length. */
export function clamScan(
  host: string,
  port: number,
  body: Readable,
  timeoutMs = 60_000,
): Promise<ClamResult> {
  return new Promise((resolve) => {
    const sock = new Socket();
    let reply = '';
    let settled = false;
    const done = (r: ClamResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      body.destroy();
      sock.destroy();
      resolve(r);
    };
    // The whole scan, not only silence: a scanner that sends a byte now and then is stuck too.
    const timer = setTimeout(
      () => done({ ok: false, error: 'ClamAV did not answer in time' }),
      timeoutMs,
    );
    // A scanner that refuses a file early answers and hangs up while we still send: its reason counts.
    sock.on('error', (e) =>
      done({
        ok: false,
        error: /ERROR\0?\s*$/.test(reply)
          ? `ClamAV: ${reply.replace(/\0/g, '').trim()}`
          : `Can’t reach ClamAV: ${e.message}`,
      }),
    );
    sock.on('data', (d) => (reply += d.toString('utf8')));
    sock.on('close', () => {
      const r = reply.replace(/\0/g, '').trim();
      if (/:\s*OK$/.test(r)) done({ ok: true, clean: true, signature: null });
      else if (/FOUND$/.test(r))
        done({
          ok: true,
          clean: false,
          signature: r.replace(/^.*?:\s*/, '').replace(/\s*FOUND$/, ''),
        });
      else done({ ok: false, error: r ? `ClamAV: ${r}` : 'ClamAV closed the connection' });
    });
    body.on('error', (e) => done({ ok: false, error: `Couldn’t read the file: ${e.message}` }));
    sock.connect(port, host, () => {
      sock.write('zINSTREAM\0');
      body.on('data', (c: Buffer) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(c.length);
        if (!sock.write(Buffer.concat([len, c]))) {
          body.pause();
          sock.once('drain', () => body.resume());
        }
      });
      body.on('end', () => sock.write(Buffer.alloc(4)));
    });
  });
}

/** One short command: "PING" → "PONG", "VERSION" → "ClamAV 1.5.5/28210/Sun Dec 13 …". */
export function clamAsk(
  host: string,
  port: number,
  cmd: 'PING' | 'VERSION',
): Promise<string | null> {
  return new Promise((resolve) => {
    const sock = new Socket();
    let reply = '';
    const timer = setTimeout(() => sock.destroy(), 5000);
    sock.on('error', () => resolve(null));
    sock.on('data', (d) => (reply += d.toString('utf8')));
    sock.on('close', () => {
      clearTimeout(timer);
      resolve(reply.replace(/\0/g, '').trim() || null);
    });
    // Not half-closed: some clamd builds drop a client that stops sending.
    sock.connect(port, host, () => sock.write(`z${cmd}\0`));
  });
}

/**
 * What a signature means. Everything ClamAV names is malware, except its own guesses: limits it
 * ran into, encrypted files, unwanted-program and heuristic signatures.
 */
export function clamFinding(
  signature: string,
): 'malware' | 'scanner_suspicious' | 'password' | 'too_big' | 'macro' | 'script_file' | 'program' {
  if (/^Heuristics\.Encrypted/i.test(signature)) return 'password';
  if (/^Heuristics\.Limits/i.test(signature)) return 'too_big';
  if (/^Heuristics\.OLE2\.ContainsMacros/i.test(signature)) return 'macro';
  if (/SampConnect[._]Program/i.test(signature)) return 'program';
  if (/SampConnect[._]Script/i.test(signature)) return 'script_file';
  if (/^(Heuristics|PUA)\.|SampConnect[._]Suspicious/i.test(signature)) return 'scanner_suspicious';
  return 'malware';
}
