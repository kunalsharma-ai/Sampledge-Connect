import { spawn } from 'node:child_process';

/**
 * The programs that open pictures, videos and PDF files (docs/safety.md → Pictures and videos).
 * They run on this server as short separate processes with a time limit, one thread and no
 * network, so a broken or hostile file can't take the API down with it.
 */
export interface MediaTools {
  /** Tesseract with these languages; empty = it is not installed. */
  languages: string[];
  video: boolean;
  pdf: boolean;
}

const MAX_OUT = 8 * 1024 * 1024;

/** Runs a program; rejects when it is missing, fails or takes too long. */
export function run(
  cmd: string,
  args: string[],
  timeoutMs = 30_000,
  { mayFail = false }: { mayFail?: boolean } = {},
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH ?? '/usr/bin:/bin',
        OMP_THREAD_LIMIT: '1',
        ...(process.env.TESSDATA_PREFIX ? { TESSDATA_PREFIX: process.env.TESSDATA_PREFIX } : {}),
      },
    });
    const out: Buffer[] = [];
    let size = 0;
    let err = '';
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      p.kill('SIGKILL');
    }, timeoutMs);
    p.stdout.on('data', (b: Buffer) => {
      size += b.length;
      if (size <= MAX_OUT) out.push(b);
    });
    p.stderr.on('data', (b: Buffer) => {
      if (err.length < 2000) err += b.toString();
    });
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (late) reject(new Error(`${cmd} took longer than ${Math.round(timeoutMs / 1000)} s`));
      else if (code === 0 || mayFail) resolve(Buffer.concat(out));
      else reject(new Error(`${cmd} failed: ${err.trim().slice(0, 300) || `exit ${code}`}`));
    });
  });
}

let found: Promise<MediaTools> | null = null;
/** What this server has. Looked up once per start. */
export function mediaTools(): Promise<MediaTools> {
  const has = (cmd: string, arg: string) =>
    run(cmd, [arg], 5000, { mayFail: true }).then(
      () => true,
      () => false,
    );
  return (found ??= Promise.all([
    run('tesseract', ['--list-langs'], 5000).then(
      (b) =>
        b
          .toString()
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => /^[A-Za-z_]{3,12}$/.test(l) && l !== 'osd'),
      () => [],
    ),
    has('ffmpeg', '-version'),
    has('ffprobe', '-version'),
    has('pdftotext', '-v'),
  ]).then(([languages, ffmpeg, ffprobe, pdf]) => ({ languages, video: ffmpeg && ffprobe, pdf })));
}

/** Runs at most `max` jobs at once; the others wait their turn. */
export function limiter(max: number) {
  let busy = 0;
  const waiting: (() => void)[] = [];
  return async <T>(job: () => Promise<T>): Promise<T> => {
    if (busy >= max) await new Promise<void>((go) => waiting.push(go));
    else busy++;
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else busy--;
    }
  };
}
