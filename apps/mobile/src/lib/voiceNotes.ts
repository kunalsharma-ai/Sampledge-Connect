import { khVoiceBase } from '@sampledge/contracts';
import type { ExpoSpeechRecognitionErrorCode } from 'expo-speech-recognition';

type SpeechModule = (typeof import('expo-speech-recognition'))['ExpoSpeechRecognitionModule'];

/**
 * Listening for Knowledge Hub voice notes on the phone (docs/knowledge-hub.md → Voice notes): the
 * phone's own speech recognition (Apple on iPhone, Google or the maker's on Android). No sound is
 * recorded to a file. Where the phone has the language installed, it stays on the phone.
 */
let mod: SpeechModule | null | undefined;
/** Null in an app that was built before voice notes: it can't listen until it is updated. */
function speech(): SpeechModule | null {
  if (mod === undefined)
    try {
      // Loading it throws when the native part is missing, so it can't be a plain import.
      mod = (require('expo-speech-recognition') as typeof import('expo-speech-recognition'))
        .ExpoSpeechRecognitionModule;
    } catch {
      mod = null;
    }
  return mod;
}

export interface VoiceProblem {
  title: string;
  help: string;
  /** Opening the phone's settings helps. */
  settings?: true;
}
const BLOCKED: VoiceProblem = {
  title: 'The microphone is blocked',
  help: 'Allow Microphone and Speech Recognition for SampConnect in your phone’s settings.',
  settings: true,
};
export const NO_VOICE: VoiceProblem = {
  title: 'This phone can’t turn speech into text',
  help: 'Update SampConnect. On Android, also check that the Google app is installed and turned on. You can still type, or use the microphone on your keyboard.',
};

export const voiceAvailable = (): boolean => {
  try {
    return !!speech()?.isRecognitionAvailable();
  } catch {
    return false;
  }
};

const norm = (t: string) => t.replace(/_/g, '-').toLowerCase();
/** What the phone knows; empty when it doesn't say. */
export async function phoneLanguages(): Promise<{ known: string[]; installed: string[] }> {
  try {
    const r = await speech()!.getSupportedLocales({});
    return { known: r.locales.map(norm), installed: r.installedLocales.map(norm) };
  } catch {
    return { known: [], installed: [] };
  }
}
/** A phone that lists its languages without this one can't listen to it. */
export const phoneKnows = (known: string[], tag: string): boolean =>
  !known.length || known.some((k) => k === norm(tag) || khVoiceBase(k) === khVoiceBase(tag));

const problemOf = (code: ExpoSpeechRecognitionErrorCode): VoiceProblem | null => {
  switch (code) {
    case 'aborted':
    case 'no-speech':
    case 'speech-timeout':
      return null;
    case 'not-allowed':
      return BLOCKED;
    case 'audio-capture':
    case 'busy':
      return {
        title: 'The microphone is in use',
        help: 'A call or another app may be using it. Close that and try again.',
      };
    case 'interrupted':
      return {
        title: 'Something else needed the microphone',
        help: 'Your words are kept. Press the microphone to go on.',
      };
    case 'language-not-supported':
      return {
        title: 'This phone doesn’t know that language',
        help: 'Choose another language, or add it in your phone’s voice input settings.',
      };
    case 'network':
      return {
        title: 'No connection to the speech service',
        help: 'Check your connection. Your words are kept.',
      };
    case 'service-not-allowed':
      return NO_VOICE;
    default:
      return { title: 'Listening stopped', help: 'Your words are kept. Try again.' };
  }
};

export interface PhoneListener {
  /** Stops the microphone; done when the last words are in. */
  stop(): Promise<void>;
  cancel(): void;
}

/** Starts listening. Asks for the microphone the first time. */
export async function listen(
  tag: string,
  onDevice: boolean,
  on: {
    heard(text: string, gapMs: number): void;
    interim(text: string): void;
    failed(p: VoiceProblem): void;
  },
): Promise<PhoneListener | null> {
  const m = speech();
  if (!m || !voiceAvailable()) {
    on.failed(NO_VOICE);
    return null;
  }
  const perm = await m.requestPermissionsAsync().catch(() => null);
  if (!perm?.granted) {
    on.failed(BLOCKED);
    return null;
  }
  let wanted = true;
  let interim = '';
  let lastAt = Date.now();
  let gap: number | null = null;
  let quickEnds = 0;
  let opened = 0;
  let running = false;
  let done: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const finish = (text: string) => {
    interim = '';
    if (text.trim()) on.heard(text, gap ?? 1000);
    lastAt = Date.now();
    gap = null;
  };
  const open = () => {
    opened = Date.now();
    running = true;
    m.start({
      lang: tag,
      interimResults: true,
      continuous: true,
      maxAlternatives: 1,
      addsPunctuation: true,
      requiresOnDeviceRecognition: onDevice,
      iosTaskHint: 'dictation',
      recordingOptions: { persist: false },
    });
  };
  const subs = [
    m.addListener('result', (e) => {
      const text = e.results[0]?.transcript ?? '';
      if (text) gap ??= Date.now() - lastAt;
      if (e.isFinal) finish(text);
      else interim = text;
      on.interim(e.isFinal ? '' : text.trim());
    }),
    m.addListener('error', (e) => {
      const p = problemOf(e.error);
      if (!p || !wanted) return;
      wanted = false;
      // Permission was given, so on the phone itself this means: not in this language.
      on.failed(e.error === 'not-allowed' && onDevice ? problemOf('language-not-supported')! : p);
    }),
    m.addListener('end', () => {
      running = false;
      // Some phones end without confirming the last words.
      if (interim.trim()) finish(interim);
      on.interim('');
      if (wanted) {
        // Phones stop by themselves after a silence: go on until told otherwise.
        quickEnds = Date.now() - opened < 1000 ? quickEnds + 1 : 0;
        if (quickEnds <= 5) {
          timer = setTimeout(() => wanted && open(), 250);
          return;
        }
        wanted = false;
        on.failed(problemOf('unknown')!);
      }
      close();
      done?.();
    }),
  ];
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    wanted = false;
    if (timer) clearTimeout(timer);
    for (const s of subs) s.remove();
  };
  open();
  return {
    stop: () => {
      if (closed) return Promise.resolve();
      wanted = false;
      // Between two sessions nothing is running that could end.
      if (!running) {
        close();
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        const late = setTimeout(() => {
          if (interim.trim()) finish(interim);
          on.interim('');
          close();
          m.abort();
          resolve();
        }, 3000);
        done = () => {
          clearTimeout(late);
          resolve();
        };
        m.stop();
      });
    },
    cancel: () => {
      if (closed) return;
      close();
      m.abort();
    },
  };
}
