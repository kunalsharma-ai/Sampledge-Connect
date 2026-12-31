'use client';
import * as React from 'react';
import { Turtle, Volume2 } from 'lucide-react';
import { useT } from '@sampledge/i18n/react';
import { LU_VOICES, type LuHear, type LuLanguage } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

/**
 * Voices of Language Universe (docs/language-universe.md → Voices): a recording somebody approved,
 * or the device's own voice. Which of them it is always stands beside it.
 */
export const LuLang = React.createContext<LuLanguage | null>(null);
export const useLang = () => React.useContext(LuLang)!;

const two = (tag: string) => tag.toLowerCase().split(/[-_]/)[0];
function deviceVoice(tag: string) {
  const all = typeof window === 'undefined' ? [] : (window.speechSynthesis?.getVoices() ?? []);
  return (
    all.find((v) => v.lang.replace('_', '-').toLowerCase() === tag.toLowerCase()) ??
    all.find((v) => two(v.lang) === two(tag))
  );
}
/** Browsers bring their voices a moment after the page. */
export function useDeviceVoice(tag: string) {
  const [has, setHas] = React.useState(() => !!deviceVoice(tag));
  React.useEffect(() => {
    const s = window.speechSynthesis;
    const read = () => setHas(!!deviceVoice(tag));
    read();
    s?.addEventListener?.('voiceschanged', read);
    return () => s?.removeEventListener?.('voiceschanged', read);
  }, [tag]);
  return has;
}

let playing: HTMLAudioElement | null = null;
export function hush() {
  playing?.pause();
  playing = null;
  if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
}
const urlOf = (h: LuHear) => `/api/v1/learning/universe/audio/${h.id}`;
/** Answers false when there is nothing to play it with. */
export function say(
  text: string,
  hear: LuHear | null,
  tag: string,
  slow: boolean,
  end: () => void,
) {
  hush();
  if (hear) {
    const a = new Audio(urlOf(hear));
    a.playbackRate = slow ? 0.7 : 1;
    a.onended = a.onerror = a.onpause = end;
    playing = a;
    void a.play().catch(end);
    return true;
  }
  const voice = deviceVoice(tag);
  if (!voice) return false;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = slow ? 0.55 : 0.9;
  u.onend = u.onerror = end;
  window.speechSynthesis.speak(u);
  return true;
}

export function Hear({ text, hear, small, slow, secret }: { text: string; hear: LuHear | null; small?: boolean; slow?: boolean; secret?: boolean }) {
  const t = useT();
  const { voice } = useLang();
  const device = useDeviceVoice(voice);
  const [on, setOn] = React.useState(false);
  const alive = React.useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const can = !!hear || device;
  // A listening question must not read its answer aloud to a screen reader.
  const name = slow ? t('Listen slowly') : t('Listen');
  return (
    <button
      type="button"
      className={cn('lu-hear', (small || slow) && 'lu-small')}
      data-on={on ? 'yes' : 'no'}
      disabled={!can}
      style={can ? undefined : { opacity: 0.4 }}
      aria-label={secret ? name : `${name}: ${text}`}
      title={can ? undefined : t('This device has no voice for this language')}
      onClick={() => setOn(say(text, hear, voice, !!slow, () => alive.current && setOn(false)))}
    >
      {slow ? <Turtle aria-hidden className="size-5" /> : <Volume2 aria-hidden className="size-5" />}
    </button>
  );
} // prettier-ignore

/** Who speaks. */
export function VoiceTag({ hear }: { hear: LuHear | null }) {
  const t = useT();
  const device = useDeviceVoice(useLang().voice);
  return (
    <span className="lu-chip" data-testid="voice-tag">
      {hear ? `${t(LU_VOICES[hear.kind])}: ${hear.speaker}` : device ? t(LU_VOICES.device) : t('No voice on this device')}
    </span>
  );
} // prettier-ignore
