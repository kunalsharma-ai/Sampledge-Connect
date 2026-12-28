import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import type { SafetyMedia } from '@sampledge/contracts';
import { run, type MediaTools } from './tools.js';

/** Words found in a file, and where. */
export interface MediaPart {
  from: 'picture' | 'frame' | 'subtitles' | 'details' | 'speech' | 'document';
  text: string;
  /** Seconds into a video. */
  at?: number;
}
export interface MediaFindings {
  parts: MediaPart[];
  /** Rough share (0–100) of skin-like colours in the most covered picture or frame. */
  skin: number;
  /** Look-alike fingerprints of the picture, or of a few frames. */
  prints: string[];
  /** Why part of the file could not be checked. */
  unchecked: string[];
}

export type MediaKind = 'picture' | 'video' | 'audio' | 'document' | 'other';

/** Pages of a scanned PDF that are read. */
const SCAN_PAGES = 10;
const OFFICE = /\.(docx|pptx|xlsx|odt|odp|ods)$/i;
/** Word, Excel and PowerPoint before 2007: said to be unread, never guessed. */
const OLD_OFFICE = /\.(doc|xls|ppt)$/i;
const TEXT = /\.(txt|csv|md|srt|vtt|json|html?|xml|svg|log|rtf)$/i;

export function mediaKind(fileName: string, mimeType: string): MediaKind {
  if (mimeType === 'image/svg+xml' || TEXT.test(fileName) || mimeType.startsWith('text/'))
    return 'document';
  if (mimeType === 'application/pdf' || /\.pdf$/i.test(fileName) || OFFICE.test(fileName))
    return 'document';
  if (OLD_OFFICE.test(fileName)) return 'document';
  // An animated picture is a short film.
  if (mimeType === 'image/gif' || mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('image/')) return 'picture';
  if (mimeType.startsWith('audio/')) return 'audio';
  return 'other';
}

// Only real media containers: a playlist could make the reader open other files or addresses.
export const SAFE_INPUT = [
  '-protocol_whitelist',
  'file,pipe',
  '-format_whitelist',
  [
    'mov,mp4,m4a,3gp,3g2,mj2',
    'matroska,webm',
    'avi,mpeg,mpegts,mpegvideo,flv,ogg,wav,mp3,aac,flac,amr,asf,h264,hevc,m4v',
    'gif,image2,png_pipe,jpeg_pipe,webp_pipe,bmp_pipe,tiff_pipe,gif_pipe,jpegxl_pipe',
  ].join(','),
];
const ffmpeg = (args: string[], timeoutMs?: number) =>
  run(
    'ffmpeg',
    ['-nostdin', '-hide_banner', '-loglevel', 'error', '-threads', '1', ...args],
    timeoutMs,
  );

/** Grey, big enough to read, never huge. */
const FOR_READING = "scale='if(lt(iw,1000),iw*2,min(iw,2000))':-2:flags=lanczos,format=gray";

/** Words Tesseract is sure about: a wrong guess must not become a warning. */
async function readWords(png: string, langs: string[]): Promise<string> {
  const read = async (psm: string) => {
    const tsv = await run('tesseract', [png, 'stdout', '-l', langs.join('+'), '--psm', psm, 'tsv']);
    let line = '';
    const lines: string[] = [];
    let current: string[] = [];
    for (const row of tsv.toString('utf8').split('\n').slice(1)) {
      const c = row.split('\t');
      if (c.length < 12 || Number(c[10]) < 55 || !c[11]!.trim()) continue;
      const key = c.slice(1, 5).join('.');
      if (key !== line) {
        if (current.length) lines.push(current.join(' '));
        current = [];
        line = key;
      }
      current.push(c[11]!.trim());
    }
    if (current.length) lines.push(current.join(' '));
    return lines.join('\n');
  };
  // Most pictures read well as a page; a few words on a photo need the scattered mode.
  return (await read('3')) || (await read('11'));
}

/** 64 × 64 colours → share of skin-like ones; 9 × 8 greys → a fingerprint that survives resizing. */
async function look(file: string, at?: number): Promise<{ skin: number; print: string | null }> {
  const seek = at ? ['-ss', String(at)] : [];
  const [rgb, grey] = await Promise.all([
    ffmpeg([
      ...seek,
      ...SAFE_INPUT,
      '-i',
      file,
      '-frames:v',
      '1',
      '-vf',
      'scale=64:64',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      'pipe:1',
    ]),
    ffmpeg([
      ...seek,
      ...SAFE_INPUT,
      '-i',
      file,
      '-frames:v',
      '1',
      '-vf',
      'scale=9:8,format=gray',
      '-f',
      'rawvideo',
      'pipe:1',
    ]),
  ]);
  return { skin: skinShare(rgb), print: fingerprint(grey) };
}

export function skinShare(rgb: Buffer): number {
  let n = 0;
  const total = Math.floor(rgb.length / 3);
  if (!total) return 0;
  for (let i = 0; i < total * 3; i += 3) {
    const [r, g, b] = [rgb[i]!, rgb[i + 1]!, rgb[i + 2]!];
    const cb = 128 - 0.169 * r - 0.331 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.419 * g - 0.081 * b;
    if (cb >= 77 && cb <= 127 && cr >= 136 && cr <= 173 && r > 40) n++;
  }
  return Math.round((n / total) * 100);
}

export function fingerprint(grey: Buffer): string | null {
  if (grey.length < 72) return null;
  let bits = 0n;
  let ones = 0;
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const on = grey[y * 9 + x]! > grey[y * 9 + x + 1]!;
      bits = (bits << 1n) | (on ? 1n : 0n);
      if (on) ones++;
    }
  // Plain areas and simple gradients look like everything else.
  return ones < 12 || ones > 52 ? null : bits.toString(16).padStart(16, '0');
}

export function printDistance(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  for (; x; x &= x - 1n) n++;
  return n;
}

export interface ReadOptions {
  media: SafetyMedia;
  tools: MediaTools;
  /** The workspace's own speech-to-text server, when it has one. */
  transcribe: ((wav: Buffer) => Promise<string>) | null;
  /** Something here needs a closer look: more frames around it are read. */
  suspicious: (text: string) => boolean;
}

/** Everything that can be read out of one file. `dir` is an empty folder for its frames. */
export async function readMedia(
  file: string,
  dir: string,
  meta: { fileName: string; mimeType: string },
  o: ReadOptions,
): Promise<MediaFindings> {
  const out: MediaFindings = { parts: [], skin: 0, prints: [], unchecked: [] };
  const langs = o.media.languages.filter((l) => o.tools.languages.includes(l));
  const attempt = async (what: string, job: () => Promise<void>) => {
    try {
      await job();
    } catch (e) {
      out.unchecked.push(`${what}: ${(e as Error).message}`.slice(0, 200));
    }
  };
  const kind = mediaKind(meta.fileName, meta.mimeType);
  if (kind === 'document') {
    if (o.media.documents)
      await attempt('Document', async () => {
        let text = await documentText(file, meta, o.tools);
        // A scanned PDF is only pictures: its first pages are read like pictures.
        if (!text.trim() && /pdf/i.test(meta.mimeType + meta.fileName)) {
          if (!langs.length) throw new Error('a scan, and tesseract is not installed');
          await run(
            'pdftoppm',
            ['-r', '150', '-gray', '-png', '-l', String(SCAN_PAGES), file, join(dir, 'scan')],
            60_000,
          );
          const pages = (await readdir(dir)).filter((f) => f.startsWith('scan')).sort();
          for (const p of pages) text += `${await readWords(join(dir, p), langs)}\n`;
        }
        if (text.trim()) out.parts.push({ from: 'document', text });
      });
    return out;
  }
  if (kind === 'other') return out;
  if (!o.tools.video) {
    out.unchecked.push('ffmpeg is not installed on the server');
    return out;
  }
  if (kind === 'picture') {
    await attempt('Picture', async () => {
      const seen = await look(file);
      out.skin = seen.skin;
      if (seen.print) out.prints.push(seen.print);
    });
    if (o.media.readText && !langs.length)
      out.unchecked.push('tesseract is not installed on the server');
    if (o.media.readText && langs.length && !out.unchecked.length)
      await attempt('Text in the picture', async () => {
        const png = join(dir, 'page.png');
        await ffmpeg([...SAFE_INPUT, '-i', file, '-frames:v', '1', '-vf', FOR_READING, png]);
        const text = await readWords(png, langs);
        if (text) out.parts.push({ from: 'picture', text });
      });
    return out;
  }

  // Video and audio: title and comment fields, subtitles, frames, speech.
  let seconds = 0;
  let subtitles = false;
  await attempt('File details', async () => {
    const info = JSON.parse(
      (
        await run('ffprobe', [
          '-v',
          'error',
          ...SAFE_INPUT,
          '-of',
          'json',
          '-show_entries',
          'format=duration:format_tags:stream=codec_type',
          file,
        ])
      ).toString(),
    ) as {
      format?: { duration?: string; tags?: Record<string, string> };
      streams?: { codec_type?: string }[];
    };
    seconds = Number(info.format?.duration) || 0;
    subtitles = !!info.streams?.some((s) => s.codec_type === 'subtitle');
    const said = Object.entries(info.format?.tags ?? {})
      .filter(([k]) => /title|comment|description|synopsis|artist|album|lyrics/i.test(k))
      .map(([, v]) => v);
    if (said.length) out.parts.push({ from: 'details', text: said.join('\n') });
  });
  if (subtitles)
    await attempt('Subtitles', async () => {
      const srt = (
        await ffmpeg([...SAFE_INPUT, '-i', file, '-map', '0:s:0', '-f', 'srt', 'pipe:1'])
      ).toString();
      const text = srt
        .replace(/^\d+$|^[\d:,]+ --> [\d:,]+$/gm, '')
        .replace(/<[^>]+>/g, '')
        .replace(/\n{2,}/g, '\n')
        .trim();
      if (text) out.parts.push({ from: 'subtitles', text });
    });
  if (kind === 'video' && !out.unchecked.length) {
    // Long films: the frames spread out, so the end is looked at as well.
    const every = Math.max(o.media.frameSeconds, seconds / o.media.maxFrames);
    const times = Array.from(
      { length: Math.max(1, Math.min(o.media.maxFrames, Math.ceil(seconds / every))) },
      (_, i) => Math.min(i * every + Math.min(every, seconds) / 4, Math.max(0, seconds - 0.1)),
    );
    let said = '';
    const frame = async (at: number, name: string) => {
      const png = join(dir, `${name}.png`);
      await ffmpeg([
        '-ss',
        at.toFixed(2),
        ...SAFE_INPUT,
        '-i',
        file,
        '-frames:v',
        '1',
        '-vf',
        FOR_READING,
        png,
      ]);
      if (!(await stat(png).catch(() => null))) return '';
      const text = await readWords(png, langs);
      // The same caption on screen for a minute is one piece of text.
      if (!text || text === said) return '';
      said = text;
      out.parts.push({ from: 'frame', text, at: Math.round(at) });
      return text;
    };
    const reads = o.media.readText && langs.length > 0;
    if (o.media.readText && !langs.length)
      out.unchecked.push('tesseract is not installed on the server');
    let closer = 0;
    for (const [i, at] of times.entries())
      await attempt(`Frame at ${Math.round(at)} s`, async () => {
        const seen = await look(file, at);
        out.skin = Math.max(out.skin, seen.skin);
        if (seen.print && out.prints.length < 40) out.prints.push(seen.print);
        if (!reads) return;
        const text = await frame(at, `f${i}`);
        // Something there: read around it too, at most three times per film.
        if (text && closer < 3 && o.suspicious(text)) {
          closer++;
          for (const [j, d] of [-0.4, -0.2, 0.2, 0.4].entries()) {
            const t = at + d * every;
            if (t > 0 && t < seconds) await frame(t, `f${i}c${j}`);
          }
        }
      });
  }
  if (o.media.speech && o.transcribe)
    await attempt('Speech', async () => {
      const wav = join(dir, 'speech.wav');
      await ffmpeg(
        [...SAFE_INPUT, '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-t', '900', wav],
        60_000,
      ).catch(
        () => undefined, // no sound in it
      );
      const sound = await readFile(wav).catch(() => null);
      if (!sound || sound.length < 2000) return;
      const text = await o.transcribe!(sound);
      if (text.trim()) out.parts.push({ from: 'speech', text });
    });
  return out;
}

const MAX_TEXT = 200_000;
const plain = (xml: string) =>
  xml
    .replace(/<\/(w:p|a:p|text:p|si|row|p|div|li|tr|h\d)>|<br\s*\/?>/g, '\n')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&(apos|#39);/g, "'")
    .replace(/&amp;/g, '&')
    .slice(0, MAX_TEXT);

async function documentText(
  file: string,
  meta: { fileName: string; mimeType: string },
  tools: MediaTools,
): Promise<string> {
  if (meta.mimeType === 'application/pdf' || /\.pdf$/i.test(meta.fileName)) {
    if (!tools.pdf) throw new Error('pdftotext is not installed on the server');
    return (await run('pdftotext', ['-l', '200', '-q', file, '-']))
      .toString('utf8')
      .slice(0, MAX_TEXT);
  }
  if ((await stat(file)).size > 50 * 1024 * 1024) throw new Error('too big to read');
  if (OLD_OFFICE.test(meta.fileName)) throw new Error('an old Office format that can’t be read');
  const data = await readFile(file);
  // A modern Office file is a ZIP; one with a password is not.
  if (OFFICE.test(meta.fileName) && data.subarray(0, 2).toString() !== 'PK')
    throw new Error('it has a password or is damaged');
  if (!OFFICE.test(meta.fileName)) {
    const text = data.subarray(0, 2 * MAX_TEXT).toString('utf8');
    return /\.(html?|xml|svg)$/i.test(meta.fileName) || meta.mimeType.includes('svg')
      ? plain(text)
      : text.slice(0, MAX_TEXT);
  }
  let left = 40 * 1024 * 1024;
  const files = unzipSync(new Uint8Array(data), {
    // Only the parts with text, and never more than 40 MB unpacked.
    filter: (f) =>
      /^(word\/(document|comments|header\d*|footer\d*)|ppt\/(slides|notesSlides)\/[^/]+|xl\/sharedStrings|content)\.xml$/.test(
        f.name,
      ) && (left -= f.originalSize) > 0,
  });
  return Object.values(files)
    .map((b) => plain(strFromU8(b)))
    .join('\n')
    .slice(0, MAX_TEXT);
}
