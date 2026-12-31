'use client';
import * as React from 'react';
import { ArrowLeft, Check, Flag, Star, X } from 'lucide-react';
import { useT } from '@sampledge/i18n/react';
import {
  LU_BADGES,
  LU_RATES,
  luTidy,
  type LuAnswered,
  type LuBadgeId,
  type LuCard,
  type LuFinished,
  type LuMark,
  type LuPolicy,
  type LuRate,
  type LuRound,
  type LuStart,
  type LuStep,
  type LuTalkView,
  type LuWordView,
} from '@sampledge/contracts';
import { localDay } from '@/lib/games-hub';
import { query } from '../ask';
import { Art } from '../cover';
import { Cheer } from '../kit';
import { useMine } from '../me';
import { SpeakStep } from './speak';
import { useDeviceVoice, Hear, VoiceTag, hush, useLang } from './voice';

const AT = '/v1/learning/universe';
type Q = Extract<LuStep, { q: number }>;
const LADDER = 10;

/** The frame every lesson, practice and card round stands in. */
function Frame({ name, at, of, onClose, children, foot }: { name: string; at: number; of: number; onClose: () => void; children: React.ReactNode; foot?: React.ReactNode }) {
  const t = useT();
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!box.current) return;
    box.current.scrollTop = 0;
    box.current.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [at]);
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <section className="lu-play" role="dialog" aria-modal="true" aria-label={name} data-testid="lu-player">
      <div className="flex shrink-0 items-center gap-3 px-3 py-2">
        <button type="button" onClick={onClose} aria-label={t('Close')} className="grid size-11 shrink-0 place-items-center rounded-full"><X aria-hidden /></button>
        <div className="lu-meter flex-1" role="progressbar" aria-label={t('Progress')} aria-valuemin={0} aria-valuemax={of} aria-valuenow={at}><i style={{ transform: `scaleX(${of ? at / of : 0})` }} /></div>
        <span className="text-label tabular-nums text-text-muted">{Math.min(at + 1, of)}/{of}</span>
      </div>
      <div ref={box} className="min-h-0 flex-1 overflow-y-auto overflow-x-clip"><div key={at} className="lu-step">{children}</div></div>
      {foot ? <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-surface px-4 py-3">{foot}</div> : null}
    </section>
  );
} // prettier-ignore

export function Player({ ask, policy, onClose, onCards, onLesson }: { ask: LuStart; policy: LuPolicy; onClose: (changed: boolean) => void; onCards: () => void; onLesson: (key: string) => void }) {
  const t = useT();
  const { call } = useMine();
  const [round, setRound] = React.useState<LuRound | null>(null);
  const [error, setError] = React.useState('');
  const [at, setAt] = React.useState(0);
  const [free, setFree] = React.useState<Record<number, boolean>>({});
  const [end, setEnd] = React.useState<LuFinished | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [n, again] = React.useReducer((x: number) => x + 1, 0);
  // Effects run twice in development; a second lesson must not be started for it.
  const asked = React.useRef(-1);
  React.useEffect(() => {
    if (!call || asked.current === n) return;
    asked.current = n;
    setError('');
    call<LuRound>('POST', `${AT}/rounds`, ask).then(
      (r) => {
        setRound(r);
        // Left in the middle: on to the first question without an answer.
        const open = r.steps.findIndex((s) => 'q' in s && (!r.marks[s.q] || r.marks[s.q]!.again));
        if (Object.keys(r.marks).length && open > 0) setAt(open);
      },
      (e: Error) => setError(e.message),
    );
  }, [call, ask, n]);
  React.useEffect(() => hush, [at]);
  const close = React.useCallback(() => onClose(!!end || at > 0), [onClose, end, at]);

  if (error && !round)
    return (
      <Frame name={t('Lesson')} at={0} of={1} onClose={close} foot={<><span /><button type="button" className="lu-btn lu-go" onClick={again}>{t('Try again')}</button></>}>
        <h2 tabIndex={-1}>{t('This could not be opened')}</h2>
        <p role="alert">{error}</p>
      </Frame>
    );
  if (!round) return <Frame name={t('Lesson')} at={0} of={1} onClose={close}><p role="status">{t('Opening…')}</p></Frame>;
  const { steps, marks } = round;
  const total = round.kind === 'level' ? LADDER : steps.length;
  if (end) return <End round={round} end={end} onClose={close} onCards={onCards} onLesson={onLesson} />;

  const step = steps[at]!;
  const mark = 'q' in step ? marks[step.q] : undefined;
  const ready = 'q' in step ? !!mark && !mark.again : step.k === 'talk' ? !!free[at] : true;
  const answer = async (answer: number | string | string[]) => {
    if (!('q' in step) || busy) return;
    setBusy(true);
    setError('');
    try {
      const m = await call!<LuAnswered>('POST', `${AT}/rounds/${round.id}/answers`, { q: step.q, answer });
      setRound((r) => r && { ...r, marks: { ...r.marks, [step.q]: m }, steps: m.next && !r.steps.some((s) => 'q' in s && s.q === (m.next as Q).q) ? [...r.steps, m.next] : r.steps });
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const next = async () => {
    if (at + 1 < steps.length) return setAt(at + 1);
    setBusy(true);
    setError('');
    try {
      setEnd(await call!<LuFinished>('POST', `${AT}/rounds/${round.id}/finish`));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const names: Partial<Record<LuRound['kind'], string>> = { daily: t('Daily challenge'), listen: t('Listening studio'), level: t('Find my level') };
  const name = round.title || names[round.kind] || t('Lesson');
  return (
    <Frame
      name={name}
      at={at}
      of={total}
      onClose={close}
      foot={
        <>
          {at && round.kind !== 'level' ? <button type="button" className="lu-btn" onClick={() => setAt(at - 1)}><ArrowLeft aria-hidden className="rtl:-scale-x-100" /> {t('Back')}</button> : <span />}
          <button type="button" className="lu-btn lu-go min-w-32" disabled={!ready || busy} onClick={() => void next()} data-testid="lu-next">
            {step.k === 'intro' ? t('Start') : at + 1 >= steps.length ? t('Finish') : t('Continue')}
          </button>
        </>
      }
    >
      <Step step={step} round={round} mark={mark} busy={busy} check={policy.speechCheck} onAnswer={(a) => void answer(a)} onFree={() => setFree((f) => ({ ...f, [at]: true }))} />
      {error ? <p role="alert" className="lu-said" data-is="wrong">{error}</p> : null}
    </Frame>
  );
} // prettier-ignore

function Step({ step, round, mark, busy, check, onAnswer, onFree }: { step: LuStep; round: LuRound; mark?: LuMark; busy: boolean; check: boolean; onAnswer: (a: number | string | string[]) => void; onFree: () => void }) {
  const t = useT();
  const { code } = useLang();
  switch (step.k) {
    case 'intro': {
      const words = round.steps.filter((s) => s.k === 'word').length;
      const sentences = round.steps.reduce((n, s) => n + (s.k === 'sentences' ? s.list.length : 0), 0);
      return (
        <>
          <div className="lu-intro">
            <div>
              <h2 tabIndex={-1} className="text-white">{round.title}</h2>
              <p>{round.aim}</p>
              <p className="flex flex-wrap gap-2 text-label"><span>{t('{count, plural, one {# word} other {# words}}', { count: words })}</span><span aria-hidden>·</span><span>{t('{count, plural, one {# sentence} other {# sentences}}', { count: sentences })}</span></p>
            </div>
            <Art art={round.art} sizes="210px" eager />
          </div>
          <p className="text-text-muted">{t('Words first, then sentences, listening, writing, speaking and a short test. You can stop at any time and go on later.')}</p>
        </>
      );
    }
    case 'word':
      return <WordStep word={step.word} />;
    case 'sentences':
      return (
        <>
          <h2 tabIndex={-1}>{t('Useful sentences')}</h2>
          <p className="text-text-muted">{t('Listen to each one and say it after the voice.')}</p>
          <ul className="grid gap-2.5">
            {step.list.map((s) => (
              <li key={s.id} className="lu-card flex items-center gap-3">
                <Hear text={s.text} hear={s.hear} small />
                <div className="min-w-0 flex-1"><p className="lu-strong" lang={code} dir="auto">{s.text}</p>{s.sound ? <p className="text-label font-normal text-text-muted">{s.sound}</p> : null}<p dir="auto">{s.mean}</p></div>
                <Tone tone={s.tone} />
              </li>
            ))}
          </ul>
          <div><VoiceTag hear={step.list[0]?.hear ?? null} /></div>
        </>
      );
    case 'grammar': {
      const g = step.grammar;
      return (
        <>
          <h2 tabIndex={-1} dir="auto">{g.title}</h2>
          {g.english ? <p className="lu-chip justify-self-start">{t('This explanation is in English. It is not written in your language yet.')}</p> : null}
          <p dir="auto">{g.text}</p>
          <div className="grid gap-3">
            {g.parts.map((p) => (
              <div key={p.title} className="lu-card grid gap-2">
                <p className="lu-strong" dir="auto">{p.title}</p>
                {p.text ? <p className="text-text-muted" dir="auto">{p.text}</p> : null}
                {p.examples.map((x) => (
                  <div key={x.text} className="flex items-center gap-3"><Hear text={x.text} hear={null} small /><p className="min-w-0"><b lang={code} dir="auto">{x.text}</b><br /><span className="text-text-muted">{x.mean}</span></p></div>
                ))}
              </div>
            ))}
          </div>
          {g.watch ? <p className="lu-card" dir="auto"><b>{t('Watch out')}: </b>{g.watch}</p> : null}
        </>
      );
    }
    case 'reading':
      return (
        <>
          <h2 tabIndex={-1} dir="auto">{step.reading.title}</h2>
          <Reading lines={step.reading.lines} />
        </>
      );
    case 'talk':
      return <Talk talk={step.talk} onDone={onFree} />;
    case 'speak':
      return <SpeakStep sentence={step.sentence} check={check} />;
    case 'pick':
      return <Pick key={step.q} step={step} mark={mark} busy={busy} onAnswer={onAnswer} />;
    case 'order':
      return <Order key={step.q} step={step} mark={mark} busy={busy} onAnswer={onAnswer} />;
    case 'write':
      return <Write key={step.q} step={step} mark={mark} busy={busy} onAnswer={onAnswer} />;
  }
} // prettier-ignore

export function Tone({ tone }: { tone: string }) {
  const t = useT();
  return tone === 'any' ? null : <span className="lu-chip shrink-0">{tone === 'formal' ? t('Formal') : t('Informal')}</span>;
} // prettier-ignore

function WordStep({ word }: { word: LuWordView }) {
  const t = useT();
  const { code } = useLang();
  return (
    <>
      <h2 tabIndex={-1}>{t('New word')}</h2>
      <div className="lu-card grid gap-4 md:p-6">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="lu-big" lang={code} dir="auto">{word.text}</p>
            <p className="text-text-muted">{word.ipa} {word.sound ? <>{t('sounds like')} <b>{word.sound}</b></> : null}</p>
          </div>
          <Hear text={word.text} hear={word.hear} />
          <Hear text={word.text} hear={word.hear} slow />
        </div>
        <p className="lu-strong" dir="auto">{word.mean}</p>
        <WordFacts word={word} />
        <div className="flex flex-wrap items-center gap-2"><SaveWord id={word.id} /><Report id={word.id} /></div>
      </div>
      {word.sound ? <p className="text-label font-normal text-text-muted">{t('The spelling of the sound is only a help. Trust the voice more.')}</p> : null}
    </>
  );
} // prettier-ignore

export function WordFacts({ word }: { word: LuWordView }) {
  const t = useT();
  const { code } = useLang();
  const gender = { m: t('masculine'), f: t('feminine'), n: t('neuter'), mf: t('masculine or feminine') }[word.gender ?? ''];
  const row = (name: string, text: React.ReactNode) => <div><span className="text-text-muted">{name}</span><span dir="auto">{text}</span></div>;
  return (
    <div className="lu-facts">
      {row(t('Kind'), [t(word.type), gender].filter(Boolean).join(', '))}
      {word.tone !== 'any' ? row(t('Tone'), <Tone tone={word.tone} />) : null}
      {word.when ? row(t('When to use'), word.when) : null}
      {word.example ? row(t('Example'), <><b lang={code} dir="auto">{word.example.text}</b><br />{word.example.mean}</>) : null}
      {row(t('Voice'), <VoiceTag hear={word.hear} />)}
    </div>
  );
} // prettier-ignore

export function SaveWord({ id, on = false, small, onChange }: { id: string; on?: boolean; small?: boolean; onChange?: (on: boolean) => void }) {
  const t = useT();
  const { call } = useMine();
  const [saved, setSaved] = React.useState(on);
  const flip = () => {
    const next = !saved;
    setSaved(next);
    call!('POST', `${AT}/saved`, { item: id, on: next }).then(() => onChange?.(next), () => setSaved(!next));
  };
  if (small)
    return <button type="button" className="lu-hear lu-small" style={saved ? { background: 'var(--lu-sun)', color: '#3b2a00' } : undefined} aria-pressed={saved} aria-label={t('Save to My Words')} onClick={flip}><Star aria-hidden className="size-5" /></button>;
  return <button type="button" className="lu-btn" aria-pressed={saved} onClick={flip}>{saved ? <Check aria-hidden /> : <Star aria-hidden />} {saved ? t('Saved in My Words') : t('Save to My Words')}</button>;
} // prettier-ignore

export function Report({ id }: { id: string }) {
  const t = useT();
  const { call } = useMine();
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState('');
  const [said, setSaid] = React.useState('');
  if (said) return <p role="status" className="text-label font-normal text-text-muted">{said}</p>;
  if (!open) return <button type="button" className="flex min-h-11 items-center gap-1.5 px-2 text-label font-normal text-text-muted" onClick={() => setOpen(true)}><Flag aria-hidden className="size-4" /> {t('Found a mistake?')}</button>;
  return (
    <form className="grid w-full gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim().length > 2) call!('POST', `${AT}/reports`, { entry: id, text: text.trim() }).then(() => setSaid(t('Thank you. Somebody will look at it.')), (x: Error) => setSaid(x.message)); }}>
      <input className="lu-in" style={{ fontSize: '1rem', fontWeight: 450 }} aria-label={t('What is wrong?')} placeholder={t('What is wrong?')} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
      <button className="lu-btn justify-self-start" disabled={text.trim().length < 3}>{t('Send')}</button>
    </form>
  );
} // prettier-ignore

/** Meanings are hidden until somebody asks, so they really read. */
function Reading({ lines }: { lines: { who?: string; text: string; mean: string }[] }) {
  const t = useT();
  const { code } = useLang();
  const [all, setAll] = React.useState(false);
  return (
    <>
      <div className="lu-card grid gap-3">
        {lines.map((l, i) => (
          <div key={i} className="flex items-start gap-3">
            <Hear text={l.text} hear={null} small />
            <p className="min-w-0 flex-1">{l.who ? <><b>{l.who}</b><br /></> : null}<span className="lu-strong" lang={code} dir="auto">{l.text}</span>{all ? <><br /><span className="text-text-muted" dir="auto">{l.mean}</span></> : null}</p>
          </div>
        ))}
      </div>
      <button type="button" className="lu-btn justify-self-start" aria-pressed={all} onClick={() => setAll(!all)}>{all ? t('Hide the meaning') : t('Show the meaning')}</button>
    </>
  );
} // prettier-ignore

function Said({ mark }: { mark: LuMark }) {
  const t = useT();
  const { code } = useLang();
  return (
    <div role="status" className="lu-said" data-is={mark.is === 'wrong' ? 'wrong' : 'right'} data-testid="lu-mark">
      {mark.is === 'right' ? t('Right.') : mark.is === 'near' ? t('Right, but mind the accents.') : mark.again ? t('Not yet. Try once more.') : t('Not quite.')}
      {mark.is !== 'right' && mark.answer ? <p><b lang={code} dir="auto">{mark.answer}</b></p> : null}
      {mark.why && !mark.again ? <p dir="auto">{mark.why}</p> : null}
    </div>
  );
} // prettier-ignore

interface Answering<K> {
  step: Extract<LuStep, { k: K }>;
  mark?: LuMark;
  busy: boolean;
  onAnswer: (a: number | string | string[]) => void;
}
function Pick({ step, mark, busy, onAnswer }: Answering<'pick'>) {
  const t = useT();
  const { code, voice } = useLang();
  const heard = step.ask === 'hear' || step.ask === 'heard-mean';
  const device = useDeviceVoice(voice);
  // Without any voice the question is still possible: then it is read instead.
  const [shown, setShown] = React.useState(false);
  const quiet = heard && (shown || (!step.hear && !device));
  const ask = !quiet ? step.ask : step.ask === 'hear' ? 'say' : 'mean';
  const right = mark && !mark.again ? step.opts.findIndex((o) => luTidy(o) === luTidy(mark.answer)) : -1;
  const target = step.ask === 'hear' || step.ask === 'say';
  return (
    <>
      <h2 tabIndex={-1} dir="auto">{{ mean: t('What does it mean?'), say: t('How do you say it?'), hear: t('Which one do you hear?'), 'heard-mean': t('Listen. What does it mean?'), own: step.text }[ask]}</h2>
      {heard ? (
        <div className="flex flex-wrap items-center gap-3">
          <Hear text={step.text} hear={step.hear} secret /><Hear text={step.text} hear={step.hear} slow secret /><VoiceTag hear={step.hear} />
          {quiet ? <b className="lu-strong text-[1.35rem]" lang={step.ask === 'hear' ? undefined : code} dir="auto">{step.ask === 'hear' ? step.mean : step.text}</b> : !mark ? <button type="button" className="min-h-11 px-2 text-label font-normal text-text-muted underline" onClick={() => setShown(true)}>{t('I can’t listen now')}</button> : null}
        </div>
      ) : step.ask === 'own' ? null : <p className="lu-strong text-[1.35rem]" lang={step.ask === 'mean' ? code : undefined} dir="auto">{step.text}</p>}
      <div className="lu-opts">
        {step.opts.map((o, i) => (
          <button key={i} type="button" disabled={!!mark || busy} lang={target ? code : undefined} dir="auto" data-is={mark ? (i === right ? 'right' : i === mark.given ? 'wrong' : undefined) : undefined} onClick={() => onAnswer(i)}>{o}</button>
        ))}
      </div>
      {mark ? <Said mark={mark} /> : null}
    </>
  );
} // prettier-ignore

function Order({ step, mark, busy, onAnswer }: Answering<'order'>) {
  const t = useT();
  const { code, rtl } = useLang();
  const [put, setPut] = React.useState<number[]>([]);
  const done = !!mark && !mark.again;
  const change = (next: number[]) => {
    setPut(next);
    if (next.length === step.tiles.length) onAnswer(next.map((i) => step.tiles[i]!));
  };
  return (
    <>
      <h2 tabIndex={-1}>{t('Build the sentence')}</h2>
      <p className="lu-strong" dir="auto">{step.text}</p>
      <div className="lu-slot" role="group" aria-label={t('Your sentence')} dir={rtl ? 'rtl' : 'ltr'} lang={code}>
        {put.map((i) => <button key={i} type="button" className="lu-tile" disabled={done || busy} style={done ? { opacity: 1 } : undefined} onClick={() => setPut(put.filter((x) => x !== i))}>{step.tiles[i]}</button>)}
      </div>
      <div className="flex flex-wrap gap-2" dir={rtl ? 'rtl' : 'ltr'} lang={code}>
        {step.tiles.map((w, i) => <button key={i} type="button" className="lu-tile" disabled={put.includes(i) || done || busy} onClick={() => change([...put, i])}>{w}</button>)}
      </div>
      {mark && (done || put.length === step.tiles.length) ? <Said mark={mark} /> : null}
      {mark?.again && put.length === step.tiles.length ? <p className="text-text-muted">{t('Press a word above to take it back.')}</p> : null}
    </>
  );
} // prettier-ignore

function Write({ step, mark, busy, onAnswer }: Answering<'write'>) {
  const t = useT();
  const lang = useLang();
  const [text, setText] = React.useState('');
  const field = React.useRef<HTMLInputElement>(null);
  const done = !!mark && !mark.again;
  const add = (c: string) => {
    const f = field.current!;
    f.setRangeText(c, f.selectionStart ?? text.length, f.selectionEnd ?? text.length, 'end');
    setText(f.value);
    f.focus();
  };
  return (
    <form className="contents" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !done && !busy) onAnswer(text.trim()); }}>
      <h2 tabIndex={-1}>{t('Write it in {language}', { language: t(lang.name) })}</h2>
      <p className="lu-strong" dir="auto">{step.text}</p>
      <input ref={field} className="lu-in" value={text} onChange={(e) => setText(e.target.value)} readOnly={done} lang={lang.code} dir={lang.rtl ? 'rtl' : 'auto'} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} maxLength={300} aria-label={t('Your answer')} placeholder={t('Type here')} />
      {done ? null : (
        <div className="flex flex-wrap gap-2">
          {[...new Set([...lang.keys].filter((c) => c.trim()))].map((c) => <button key={c} type="button" className="lu-tile" onClick={() => add(c)}>{c}</button>)}
          <button className="lu-btn lu-go" disabled={!text.trim() || busy}>{t('Check')}</button>
        </div>
      )}
      {mark ? <Said mark={mark} /> : null}
    </form>
  );
} // prettier-ignore

function Talk({ talk, onDone }: { talk: LuTalkView; onDone: () => void }) {
  const t = useT();
  const lang = useLang();
  const [me, setMe] = React.useState<0 | 1 | null>(null);
  const [turn, setTurn] = React.useState(0);
  const [slip, setSlip] = React.useState('');
  const last = React.useRef<HTMLDivElement>(null);
  const { lines } = talk;
  /** Over the other one's lines, to the next one that is mine. */
  const on = (from: number, who: 0 | 1) => {
    let i = from;
    while (i < lines.length && lines[i]!.who !== who) i++;
    setTurn(i);
    setSlip('');
    if (i >= lines.length) onDone();
  };
  React.useEffect(() => {
    if (turn) last.current?.scrollIntoView({ block: 'nearest' });
  }, [turn]);
  if (me === null)
    return (
      <>
        <h2 tabIndex={-1} dir="auto">{talk.title}</h2>
        <p dir="auto">{talk.scene}</p>
        <p className="lu-strong">{t('Who do you want to be?')}</p>
        <div className="lu-two">
          {talk.roles.map((r, i) => (
            <button key={r} type="button" className="lu-card lu-open" onClick={() => { setMe(i as 0 | 1); on(0, i as 0 | 1); }}>
              <Art art={i ? 'briefcase' : talk.art} sizes="90px" />
              <span><b className="lu-strong">{r}</b><br /><span className="text-text-muted">{lines[0]!.who === i ? t('You start') : t('You answer')}</span></span>
            </button>
          ))}
        </div>
        <p className="text-label font-normal text-text-muted">{t('A written scene, checked like every lesson. It is not an AI chat.')}</p>
      </>
    );
  const mine = lines[turn];
  return (
    <>
      <h2 tabIndex={-1} dir="auto">{talk.title}</h2>
      <div className="grid gap-2.5">
        {lines.slice(0, turn).map((l, i) => (
          <div key={i} className="lu-line" data-me={l.who === me ? 'yes' : 'no'}>
            <div className="flex items-center gap-3"><p className="flex-1"><small className="opacity-80">{talk.roles[l.who]}</small><br /><b lang={lang.code} dir="auto">{l.text}</b></p><Hear text={l.text} hear={null} small /></div>
            <small className="opacity-90" dir="auto">{l.mean}</small>
          </div>
        ))}
      </div>
      <div ref={last} className="grid gap-2.5">
        {mine ? (
          <>
            <p className="lu-strong" dir="auto">{t('Your turn:')} {mine.mean}</p>
            <div className="lu-opts">{mine.opts.map((o) => <button key={o} type="button" lang={lang.code} dir="auto" data-is={slip === o ? 'wrong' : undefined} onClick={() => (o === mine.text ? on(turn + 1, me) : setSlip(o))}>{o}</button>)}</div>
            {slip ? <p role="status" className="lu-said" data-is="wrong">{t('That says something else. Try the other one.')}</p> : null}
          </>
        ) : (
          <div className="grid gap-3">
            <p role="status" className="lu-said">{t('You finished the whole scene.')}</p>
            <button type="button" className="lu-btn justify-self-start" onClick={() => { const other = me ? 0 : 1; setMe(other); on(0, other); }}>{t('Now be the other one')}</button>
          </div>
        )}
      </div>
    </>
  );
} // prettier-ignore

export const badgeOf = (id: LuBadgeId) => LU_BADGES.find((b) => b.id === id)!;

function End({ round, end, onClose, onCards, onLesson }: { round: LuRound; end: LuFinished; onClose: () => void; onCards: () => void; onLesson: (key: string) => void }) {
  const t = useT();
  const good = end.passed !== false;
  const title = end.startAt ? t('Your level is found')
    : end.passed === false ? t('Not passed yet')
    : round.kind === 'test' ? t('Test passed')
    : round.kind === 'lesson' ? t('Lesson finished')
    : t('Practice finished'); // prettier-ignore
  return (
    <Frame name={title} at={1} of={1} onClose={onClose} foot={<><span />{end.startAt ? <button type="button" className="lu-btn lu-go" onClick={() => onLesson(end.startAt!.lesson)}>{t('Start there')}</button> : <button type="button" className="lu-btn lu-go" onClick={onClose} data-testid="lu-done">{t('Done')}</button>}</>}>
      {good && !end.repeated ? <Cheer palette="sky" /> : null}
      <div className="lu-end grid gap-4" data-testid="lu-end">
        <Art art={good ? (round.kind === 'lesson' || round.kind === 'test' ? 'gradcap' : 'target') : 'stairs'} sizes="190px" eager />
        <h2 tabIndex={-1}>{title}</h2>
        {end.startAt ? <p>{t('Start with “{unit}”. All lessons before it are open too.', { unit: end.startAt.unit })}</p> : null}
        {end.of && !end.startAt ? <p className="lu-strong">{t('{right} of {of} right', { right: end.right, of: end.of })}</p> : null}
        {end.passed === false ? <p>{t('You need 7 of 10. Look at the lessons once more; the next test has other questions.')}</p> : null}
        <p className="flex flex-wrap justify-center gap-2">
          {end.xp ? <span className="lu-chip lu-good">+{end.xp} XP</span> : end.repeated && good && ['lesson', 'test', 'daily'].includes(round.kind) ? <span className="lu-chip">{t('Repeated: XP counts only once')}</span> : null}
          {end.words ? <span className="lu-chip">{t('{count, plural, one {# new word} other {# new words}} on your cards', { count: end.words })}</span> : null}
        </p>
        {end.badges.map((b) => <p key={b} className="flex items-center gap-3"><Art art={badgeOf(b).art} sizes="64px" className="!w-16" /><span className="text-start"><b>{t('New badge')}: {t(badgeOf(b).label)}</b><br /><span className="text-text-muted">{t(badgeOf(b).text)}</span></span></p>)}
        {round.kind === 'lesson' && end.words ? <p className="text-text-muted">{t('The first cards come back tomorrow, before you forget them.')}</p> : null}
        {round.kind !== 'lesson' && round.kind !== 'level' && end.passed !== false ? <button type="button" className="lu-btn" onClick={onCards}>{t('On to the cards')}</button> : null}
      </div>
    </Frame>
  );
} // prettier-ignore

/** Cards that are due today. A forgotten one comes again before the round ends. */
export function Cards({ base, onClose }: { base: string; onClose: (changed: boolean) => void }) {
  const t = useT();
  const { call } = useMine();
  const lang = useLang();
  const [queue, setQueue] = React.useState<LuCard[] | null>(null);
  const [error, setError] = React.useState('');
  const [back, setBack] = React.useState(false);
  const [did, setDid] = React.useState(0);
  const [xp, setXp] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    call!<LuCard[]>('GET', `${AT}/courses/${lang.code}/cards${query({ day: localDay(), base })}`).then(setQueue, (e: Error) => setError(e.message));
  }, [call, lang.code, base]);
  React.useEffect(() => hush, [did]);
  const close = React.useCallback(() => onClose(did > 0), [onClose, did]);
  const card = queue?.[0];
  const rate = async (r: LuRate) => {
    if (busy || !card) return;
    setBusy(true);
    setError('');
    try {
      const got = await call!<{ xp: number }>('POST', `${AT}/cards/${card.word.id}`, { rate: r, day: localDay() });
      setXp((x) => x + got.xp);
      setQueue((q) => [...q!.slice(1), ...(r === 'forgot' ? [{ ...card, back: { forgot: 0, hard: 1, good: 3, easy: 7 } }] : [])]);
      setBack(false);
      setDid((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const when = (n: number) => n === 0 ? t('again now') : n === 1 ? t('tomorrow') : t('{count, plural, one {# day} other {# days}}', { count: n });
  const label = { forgot: t('Forgot'), hard: t('Hard'), good: t('Good'), easy: t('Easy') };
  return (
    <Frame name={t('Flashcards')} at={did} of={did + (queue?.length ?? 1)} onClose={close} foot={queue && !card ? <><span /><button type="button" className="lu-btn lu-go" onClick={close}>{t('Done')}</button></> : undefined}>
      {error ? <p role="alert" className="lu-said" data-is="wrong">{error}</p> : null}
      {!queue ? (error ? null : <p role="status">{t('Opening…')}</p>) : !card ? (
        <div className="lu-end grid gap-4" data-testid="lu-cards-done">
          <Art art="gradcap" sizes="190px" />
          <h2 tabIndex={-1}>{did ? t('All cards done for today') : t('No cards today')}</h2>
          {xp ? <p className="lu-chip lu-good">+{xp} XP</p> : null}
          <p>{did ? t('Words you found easy come back later, hard ones sooner.') : t('Cards come back the day after a lesson, then less and less often.')}</p>
        </div>
      ) : (
        <>
          <h2 tabIndex={-1}>{t('Do you still know it?')}</h2>
          <button type="button" className="lu-flip" data-back={back ? 'yes' : 'no'} onClick={() => setBack(!back)} data-testid="lu-flip">
            {back ? <><b dir="auto">{card.word.mean}</b><span lang={lang.code} dir="auto">{card.word.text}{card.word.sound ? ` · ${card.word.sound}` : ''}</span></> : <><b lang={lang.code} dir="auto">{card.word.text}</b><span>{t('Press to turn the card')}</span></>}
          </button>
          <div className="flex flex-wrap items-center justify-center gap-3"><Hear text={card.word.text} hear={card.word.hear} /><VoiceTag hear={card.word.hear} /></div>
          {back ? <div className="lu-rate">{LU_RATES.map((r) => <button key={r} type="button" disabled={busy} onClick={() => void rate(r)}>{label[r]}<small className="block font-normal text-text-muted">{when(card.back[r])}</small></button>)}</div> : null}
        </>
      )}
    </Frame>
  );
} // prettier-ignore
