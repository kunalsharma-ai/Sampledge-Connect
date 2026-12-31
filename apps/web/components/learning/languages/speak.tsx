'use client';
import * as React from 'react';
import { Mic, MicOff, Play, Square } from 'lucide-react';
import { useT } from '@sampledge/i18n/react';
import { luPlain, type LuSentenceView } from '@sampledge/contracts';
import { isConnect } from '@/lib/connect-mode';
import { BrowserListener, browserListens, canRecord } from '@/lib/voice-notes';
import { Hear, VoiceTag, hush, useLang } from './voice';

const MOST_MS = 15_000;
/** Inside a panel and in the phone app's page there is no microphone (docs/language-universe.md → Speaking). */
export const mayRecord = () =>
  !isConnect() && !('ReactNativeWebView' in window) && window.isSecureContext && canRecord();

/**
 * Say it aloud: listen, record, hear both one after the other. The recording never leaves this
 * page. No score is shown, because nothing here can judge how somebody pronounces.
 */
export function SpeakStep({ sentence, check }: { sentence: LuSentenceView; check: boolean }) {
  const t = useT();
  const lang = useLang();
  const [mic, setMic] = React.useState(false);
  React.useEffect(() => setMic(mayRecord()), []);
  const [state, setState] = React.useState<'idle' | 'on' | 'done'>('idle');
  const [problem, setProblem] = React.useState('');
  const [url, setUrl] = React.useState('');
  const rec = React.useRef<{ r: MediaRecorder; stream: MediaStream; late: number } | null>(null);
  const mine = React.useRef<HTMLAudioElement>(null);
  const gone = React.useRef(false);
  const release = () => {
    const now = rec.current;
    rec.current = null;
    if (!now) return;
    clearTimeout(now.late);
    if (now.r.state !== 'inactive') now.r.stop();
    now.stream.getTracks().forEach((x) => x.stop());
  };
  React.useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      release();
    };
  }, []);
  React.useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const start = async () => {
    hush();
    setProblem('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (gone.current) return stream.getTracks().forEach((x) => x.stop());
      const parts: Blob[] = [];
      const r = new MediaRecorder(stream);
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => {
        if (gone.current) return;
        setUrl(URL.createObjectURL(new Blob(parts, { type: r.mimeType })));
        setState('done');
      };
      rec.current = { r, stream, late: window.setTimeout(release, MOST_MS) };
      r.start();
      setState('on');
    } catch (e) {
      const no = (e as DOMException).name;
      setProblem(
        no === 'NotAllowedError' ? t('The microphone is not allowed for this page. You can allow it in the address bar of your browser.')
        : no === 'NotFoundError' ? t('No microphone was found.')
        : t('The microphone could not be opened. Another app may be using it.'),
      ); // prettier-ignore
    }
  };

  return (
    <>
      <h2 tabIndex={-1}>{t('Say it aloud')}</h2>
      <div className="lu-card lu-mic">
        <p className="lu-strong" lang={lang.code} dir="auto">{sentence.text}</p>
        <p className="text-text-muted">{sentence.mean}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Hear text={sentence.text} hear={sentence.hear} />
          <Hear text={sentence.text} hear={sentence.hear} slow />
          <VoiceTag hear={sentence.hear} />
        </div>
        {mic ? (
          <>
            <button type="button" className="lu-rec" data-on={state === 'on' ? 'yes' : 'no'} onClick={state === 'on' ? release : () => void start()} aria-label={state === 'on' ? t('Stop recording') : t('Record yourself')}>
              {state === 'on' ? <Square aria-hidden /> : <Mic aria-hidden />}
            </button>
            <p role="status">{state === 'on' ? t('Recording. Press again to stop.') : state === 'done' ? t('Listen to the voice and to yourself.') : t('Press and say the sentence.')}</p>
            {url ? (
              <>
                <audio ref={mine} src={url} />
                <button type="button" className="lu-btn" onClick={() => { hush(); void mine.current?.play(); }}><Play aria-hidden /> {t('Play my recording')}</button>
              </>
            ) : null}
            <p className="text-label font-normal text-text-muted">{t('Your recording stays on this device and is gone when you go on.')}</p>
          </>
        ) : (
          <>
            <span className="lu-dot"><MicOff aria-hidden className="size-7" /></span>
            <p>{t('Recording is not open here. Listen, then say it after the voice.')}</p>
          </>
        )}
        {problem ? <p role="alert" className="lu-said" data-is="wrong">{problem}</p> : null}
      </div>
      {mic && check && browserListens() ? <SpeechCheck text={sentence.text} /> : null}
    </>
  );
} // prettier-ignore

/** What the browser's own speech recognition heard; off until MADP switches it on. */
function SpeechCheck({ text }: { text: string }) {
  const t = useT();
  const { voice, code } = useLang();
  const [heard, setHeard] = React.useState('');
  const [on, setOn] = React.useState(false);
  const [problem, setProblem] = React.useState('');
  const ear = React.useRef<BrowserListener | null>(null);
  React.useEffect(() => () => ear.current?.cancel(), []);
  const listen = () => {
    hush();
    setHeard('');
    setProblem('');
    setOn(true);
    ear.current = new BrowserListener(voice, {
      interim: () => undefined,
      heard: (h: { text: string }) => {
        setHeard(h.text);
        void ear.current?.stop();
        setOn(false);
      },
      failed: (p: { title: string }) => {
        setProblem(p.title);
        setOn(false);
      },
    } as never);
    void ear.current.start();
  };
  const said = new Set(luPlain(heard).split(' '));
  return (
    <div className="lu-card grid gap-3">
      <p className="lu-strong">{t('Speech check')}</p>
      <p className="text-text-muted">{t('Your browser turns what you say into words. Some browsers, such as Chrome, send the sound to their maker for that. It compares words only and gives no score.')}</p>
      <button type="button" className="lu-btn justify-self-start" disabled={on} onClick={listen}><Mic aria-hidden /> {on ? t('Listening…') : t('What does the computer hear?')}</button>
      {heard ? (
        <div role="status" className="grid gap-1">
          <p>{t('It heard:')} <b lang={code}>{heard}</b></p>
          <p lang={code} dir="auto">
            {text.split(' ').map((w, i) => (
              <span key={i} style={luPlain(w).split(' ').every((x) => said.has(x)) ? undefined : { color: 'var(--lu-bad)', fontWeight: 700, textDecoration: 'underline' }}>{w} </span>
            ))}
          </p>
          <p className="text-label font-normal text-text-muted">{t('Words that are underlined were not heard. Listen to them once more.')}</p>
        </div>
      ) : null}
      {problem ? <p role="alert">{problem}</p> : null}
    </div>
  );
} // prettier-ignore
