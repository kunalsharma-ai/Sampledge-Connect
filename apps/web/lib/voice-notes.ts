'use client';
import { khVoiceBase, KH_VOICE_AUTO } from '@sampledge/contracts';
import { desktopApp } from './desktop';

/**
 * Listening for Knowledge Hub voice notes (docs/knowledge-hub.md → Voice notes). Two ways, one
 * shape: the browser's own speech recognition (free, nothing to set up), or the organization's
 * own speech server when an admin has added one. Sound is never kept: the browser hands over text
 * only, and clips for the organization's server live in memory until their text is back.
 */

export interface Heard {
  text: string;
  /** Silence before it. */
  gapMs: number;
  /** Cut in the middle of speech. */
  joined?: boolean;
}
export type VoiceProblemCode =
  | 'insecure'
  | 'unsupported'
  | 'blocked'
  | 'no-mic'
  | 'mic-busy'
  | 'service'
  | 'offline'
  | 'language'
  | 'server'
  | 'unknown';
export interface VoiceProblem {
  code: VoiceProblemCode;
  title: string;
  help: string;
}
export interface ListenerEvents {
  heard(h: Heard): void;
  /** What is being said right now; it may still change. */
  interim(text: string): void;
  /** Stretches of speech still being turned into text. */
  waiting(n: number): void;
  /** Loudness 0 to 1, when known. */
  level?(v: number): void;
  /** Listening stopped by itself. */
  failed(p: VoiceProblem): void;
}
export interface Listener {
  start(): Promise<void>;
  /** Stops the microphone; done when the last words are in. */
  stop(): Promise<void>;
  /** Drops everything at once. */
  cancel(): void;
  /** Sends what could not be turned into text again. */
  retry?(): void;
}

const PROBLEMS: Record<VoiceProblemCode, Omit<VoiceProblem, 'code'>> = {
  insecure: {
    title: 'The microphone needs a secure address',
    help: 'Open SampConnect with https:// in the address and try again.',
  },
  unsupported: {
    title: 'This browser can’t turn speech into text',
    help: 'Open SampConnect in Chrome, Edge or Safari to speak your notes. You can still type here.',
  },
  blocked: {
    title: 'The microphone is blocked',
    help: 'Select the icon beside the web address, set Microphone to Allow, then try again. If it is allowed there, check the microphone setting of your computer or phone.',
  },
  'no-mic': {
    title: 'No microphone found',
    help: 'Plug one in or turn it on, then try again.',
  },
  'mic-busy': {
    title: 'The microphone is in use',
    help: 'Another app or call may be using it. Close that and try again.',
  },
  service: {
    title: 'The browser’s speech service didn’t answer',
    help: 'Check your connection. Some browsers, such as Brave, turn this service off: try Chrome, Edge or Safari.',
  },
  offline: {
    title: 'You’re offline',
    help: 'Turning speech into text needs a connection. What you have so far is kept.',
  },
  language: {
    title: 'This browser doesn’t know that language',
    help: 'Choose another language, or try another browser.',
  },
  server: {
    title: 'The speech server didn’t answer',
    help: 'Your last words are still here. Try again in a moment.',
  },
  unknown: { title: 'Listening stopped', help: 'Try again.' },
};
export const voiceProblem = (code: VoiceProblemCode, help?: string): VoiceProblem => ({
  code,
  ...PROBLEMS[code],
  ...(help ? { help } : {}),
});

// ── The browser's own speech recognition ──

interface Alternative {
  transcript: string;
}
interface RecognitionResult {
  isFinal: boolean;
  [i: number]: Alternative;
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [i: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type LocalAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable';
interface RecognitionCtor {
  new (): Recognition;
  available?(o: { langs: string[]; processLocally: boolean }): Promise<LocalAvailability>;
  install?(o: { langs: string[]; processLocally?: boolean }): Promise<boolean>;
}

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as Window & {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
/** The desktop app has the programming interface but no speech service behind it. */
export const browserListens = () => !!recognitionCtor() && !desktopApp();
/** Recording clips for the organization's server. */
export const canRecord = () =>
  typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && !!clipType();
export const secure = () => typeof window === 'undefined' || window.isSecureContext;

/** Google's recogniser names Punjabi by its script. */
const browserTag = (tag: string) => (tag === 'pa-IN' ? 'pa-Guru-IN' : tag);

/** Whether this browser can listen without sending sound anywhere (newer Chrome and Edge). */
export async function localSpeech(tag: string): Promise<LocalAvailability> {
  try {
    const r = await recognitionCtor()?.available?.({
      langs: [browserTag(tag)],
      processLocally: true,
    });
    return r ?? 'unavailable';
  } catch {
    return 'unavailable';
  }
}
export async function installLocalSpeech(tag: string): Promise<boolean> {
  try {
    return !!(await recognitionCtor()?.install?.({
      langs: [browserTag(tag)],
      processLocally: true,
    }));
  } catch {
    return false;
  }
}

const isAndroid = () => /Android/i.test(navigator.userAgent);

export class BrowserListener implements Listener {
  private rec: Recognition | null = null;
  private wanted = false;
  private interimText = '';
  /** When the last words were finished. */
  private lastAt = 0;
  /** Silence before the words being said now. */
  private gap: number | null = null;
  private quickEnds = 0;
  private done: (() => void) | null = null;
  private restart: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly tag: string,
    private readonly on: ListenerEvents,
    /** Keep the sound on this device (its language pack is installed). */
    private readonly local = false,
  ) {}

  async start(): Promise<void> {
    if (!recognitionCtor()) return this.fail('unsupported');
    this.wanted = true;
    this.lastAt = Date.now();
    this.quickEnds = 0;
    this.open();
  }

  private open() {
    const rec = new (recognitionCtor()!)();
    this.rec = rec;
    rec.lang = browserTag(this.tag);
    // Chrome on Android repeats earlier words in continuous mode: there it listens one sentence
    // at a time and starts again by itself.
    rec.continuous = !isAndroid();
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    if (this.local) rec.processLocally = true;
    const opened = Date.now();
    /** Results are numbered per session: each finished one counts once. */
    let finished = 0;
    rec.onspeechstart = () => this.speaking();
    rec.onresult = (e) => {
      this.speaking();
      let now = '';
      for (let i = Math.max(e.resultIndex, finished); i < e.results.length; i++) {
        const r = e.results[i]!;
        const text = r[0]?.transcript ?? '';
        if (r.isFinal) {
          finished = i + 1;
          this.finish(text);
        } else now += text;
      }
      this.interimText = now;
      this.on.interim(now.trim());
    };
    rec.onerror = (e) => {
      switch (e.error) {
        case 'no-speech':
        case 'aborted':
          return;
        case 'not-allowed':
          return this.fail('blocked');
        case 'service-not-allowed':
          return this.fail('service');
        case 'audio-capture':
          return this.fail('no-mic');
        case 'language-not-supported':
          return this.fail('language');
        case 'network':
          return this.fail(navigator.onLine ? 'service' : 'offline');
        default:
          return this.fail('unknown');
      }
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null;
      // Some browsers end without confirming the last words.
      if (this.interimText.trim()) this.finish(this.interimText);
      this.interimText = '';
      this.on.interim('');
      if (!this.wanted) {
        this.done?.();
        return;
      }
      // Browsers stop by themselves after a silence or a minute: go on until told otherwise.
      this.quickEnds = Date.now() - opened < 1000 ? this.quickEnds + 1 : 0;
      if (this.quickEnds > 5) return this.fail('service');
      this.restart = setTimeout(() => this.wanted && this.open(), this.quickEnds ? 400 : 50);
    };
    try {
      rec.start();
    } catch {
      this.fail('mic-busy');
    }
  }

  private speaking() {
    this.gap ??= Date.now() - this.lastAt;
  }
  private finish(text: string) {
    this.interimText = '';
    if (text.trim()) this.on.heard({ text, gapMs: this.gap ?? 1000 });
    this.lastAt = Date.now();
    this.gap = null;
  }
  private fail(code: VoiceProblemCode) {
    if (!this.wanted && code !== 'unsupported') return;
    this.wanted = false;
    this.on.failed(voiceProblem(code));
  }

  stop(): Promise<void> {
    this.wanted = false;
    if (this.restart) clearTimeout(this.restart);
    const rec = this.rec;
    if (!rec) return Promise.resolve();
    return new Promise((resolve) => {
      const end = () => {
        clearTimeout(late);
        this.done = null;
        resolve();
      };
      const late = setTimeout(() => {
        this.rec = null;
        rec.abort();
        if (this.interimText.trim()) this.finish(this.interimText);
        this.on.interim('');
        end();
      }, 3000);
      this.done = end;
      rec.stop();
    });
  }

  cancel() {
    this.wanted = false;
    if (this.restart) clearTimeout(this.restart);
    const rec = this.rec;
    this.rec = null;
    rec?.abort();
    this.done?.();
  }
}

// ── The organization's own speech server ──

const VOICE_RMS = 0.015;
const TICK_MS = 80;
/** A pause this long ends a clip, so words are never cut. */
const PAUSE_MS = 800;
const MAX_CLIP_MS = 24_000;
const MIN_VOICED_MS = 240;

function clipType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'])
    if (MediaRecorder.isTypeSupported(t)) return t;
  return null;
}

interface Clip {
  sound: Blob | null;
  gapMs: number;
  joined: boolean;
  /** The text, once it is back. Clips are handed over in the order they were spoken. */
  text: string | null;
  tries: number;
}

export class ServerListener implements Listener {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private rec: MediaRecorder | null = null;
  private clips: Clip[] = [];
  private cancelled = false;
  private idle: (() => void)[] = [];

  constructor(
    /** Turns one clip into text on the organization's server. */
    private readonly send: (clip: Blob) => Promise<string>,
    private readonly on: ListenerEvents,
  ) {}

  async start(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (e) {
      const name = (e as Error).name;
      this.on.failed(
        voiceProblem(
          name === 'NotAllowedError' || name === 'SecurityError'
            ? 'blocked'
            : name === 'NotFoundError' || name === 'OverconstrainedError'
              ? 'no-mic'
              : 'mic-busy',
        ),
      );
      return;
    }
    if (this.cancelled) return this.closeMic();
    const track = this.stream.getAudioTracks()[0]!;
    track.onended = () => {
      void this.stop();
      this.on.failed(voiceProblem('no-mic'));
    };
    this.ctx = new AudioContext();
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = 1024;
    this.ctx.createMediaStreamSource(this.stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let clip = this.record();
    let quietSince = Date.now();
    let voiced = 0;
    let began = Date.now();
    let gap = 0;
    let joined = false;
    const cut = (keep: boolean, more: boolean) => {
      clip(keep ? { gapMs: gap, joined } : null);
      joined = more;
      voiced = 0;
      began = Date.now();
    };
    this.finishClip = () => cut(voiced >= MIN_VOICED_MS, false);
    this.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const rms = Math.sqrt(sum / buf.length);
      this.on.level?.(Math.min(1, rms * 8));
      const now = Date.now();
      if (rms > VOICE_RMS) {
        if (!voiced) gap = now - quietSince;
        voiced += TICK_MS;
        quietSince = now;
      }
      if (voiced >= MIN_VOICED_MS && now - quietSince > PAUSE_MS) {
        cut(true, false);
        clip = this.record();
      } else if (now - began > MAX_CLIP_MS) {
        // Long speech without a pause, or a long silence (which is thrown away).
        const speaking = voiced >= MIN_VOICED_MS;
        cut(speaking, speaking);
        clip = this.record();
      }
    }, TICK_MS);
  }
  private finishClip: (() => void) | null = null;

  /** Starts a clip; the returned function ends it and sends it (or drops it, with null). */
  private record() {
    const mime = clipType()!;
    const parts: Blob[] = [];
    const rec = new MediaRecorder(this.stream!, { mimeType: mime, audioBitsPerSecond: 32_000 });
    this.rec = rec;
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    rec.start();
    return (meta: { gapMs: number; joined: boolean } | null) => {
      if (!meta || this.cancelled) {
        rec.ondataavailable = null;
        if (rec.state !== 'inactive') rec.stop();
        return;
      }
      const c: Clip = { sound: null, ...meta, text: null, tries: 0 };
      this.clips.push(c);
      this.tell();
      rec.onstop = () => {
        c.sound = new Blob(parts, { type: mime.split(';')[0] });
        void this.post(c);
      };
      if (rec.state !== 'inactive') rec.stop();
    };
  }

  private async post(c: Clip): Promise<void> {
    c.tries += 1;
    try {
      c.text = await this.send(c.sound!);
      c.sound = null;
    } catch {
      if (this.cancelled) return;
      if (c.tries % 3) {
        await new Promise((r) => setTimeout(r, 1500 * c.tries));
        return this.cancelled ? undefined : this.post(c);
      }
      this.on.failed(voiceProblem(navigator.onLine ? 'server' : 'offline'));
      this.closeMic();
      this.release();
      return;
    }
    if (this.cancelled) return;
    while (this.clips[0] && this.clips[0].text !== null) {
      const d = this.clips.shift()!;
      if (d.text) this.on.heard({ text: d.text, gapMs: d.gapMs, joined: d.joined });
    }
    this.tell();
    if (!this.clips.length) this.release();
  }
  private tell() {
    this.on.waiting(this.clips.length);
  }
  private release() {
    for (const f of this.idle.splice(0)) f();
  }

  retry() {
    for (const c of this.clips) if (c.sound && c.tries && !(c.tries % 3)) void this.post(c);
  }

  private closeMic() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.finishClip?.();
    this.finishClip = null;
    for (const t of this.stream?.getTracks() ?? []) {
      t.onended = null;
      // The last clip still has to be written out.
      setTimeout(() => t.stop(), 150);
    }
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
    this.on.level?.(0);
  }

  stop(): Promise<void> {
    this.closeMic();
    if (!this.clips.length) return Promise.resolve();
    return new Promise((r) => this.idle.push(r));
  }
  cancel() {
    this.cancelled = true;
    this.closeMic();
    this.clips = [];
    this.release();
  }
}

// ── English notes ──

interface BrowserTranslator {
  translate(text: string): Promise<string>;
  destroy?(): void;
}
interface TranslatorCtor {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<LocalAvailability>;
  create(o: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?(m: EventTarget): void;
  }): Promise<BrowserTranslator>;
}
const translatorCtor = () =>
  typeof window === 'undefined'
    ? undefined
    : (window as Window & { Translator?: TranslatorCtor }).Translator;

/** Whether this browser can translate into English by itself, on this device (desktop Chrome). */
export async function browserTranslates(tag: string): Promise<boolean> {
  if (tag === KH_VOICE_AUTO) return false;
  try {
    const a = await translatorCtor()?.availability({
      sourceLanguage: khVoiceBase(tag),
      targetLanguage: 'en',
    });
    return !!a && a !== 'unavailable';
  } catch {
    return false;
  }
}
/** Call it from a click: the first time, the browser downloads the language. */
export function openTranslator(
  tag: string,
  onProgress: (f: number) => void,
): Promise<BrowserTranslator> {
  return translatorCtor()!.create({
    sourceLanguage: khVoiceBase(tag),
    targetLanguage: 'en',
    monitor(m) {
      m.addEventListener('downloadprogress', (e) =>
        onProgress((e as Event & { loaded: number }).loaded),
      );
    },
  });
}
