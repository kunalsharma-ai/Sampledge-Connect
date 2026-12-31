'use client';
import * as React from 'react';
import { Check, Play, Plus, Repeat, Search } from 'lucide-react';
import { useI18n, useT } from '@sampledge/i18n/react';
import {
  LU_GOALS,
  LU_LEVELS,
  LU_MINUTES,
  LU_REGIONS,
  luPlain,
  type LearnArt,
  type LuCourseView,
  type LuHome,
  type LuLanguage,
  type LuLearning,
  type LuMyWords,
  type LuPrefs,
  type LuRegion,
  type LuRoundKind,
  type LuStart,
} from '@sampledge/contracts';
import { Button, StateView } from '@sampledge/ui';
import { localDay } from '@/lib/games-hub';
import { query, useAsk, useSettled } from '../ask';
import { Art } from '../cover';
import { HubBar } from '../hub-bar';
import { Section, Waiting } from '../kit';
import { useMine } from '../me';
import { Cards, Player, Report, SaveWord, Tone, WordFacts, badgeOf } from './player';
import { Hear, LuLang } from './voice';
import './universe.css';

/** Language Universe (docs/language-universe.md → The screens): five tabs and one player over them. */
const TABS = ['home', 'explore', 'learn', 'practice', 'words'] as const;
type Tab = (typeof TABS)[number];
type Playing = { is: 'round'; ask: LuStart } | { is: 'cards' } | null;
const KEEP = 'sc.learn.languages';
const read = (): { tab: Tab; lang: string } => {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEEP) ?? '{}') as { tab?: Tab; lang?: string };
    return { tab: v.tab && TABS.includes(v.tab) ? v.tab : 'home', lang: v.lang ?? '' };
  } catch {
    return { tab: 'home', lang: '' };
  }
};

interface Uni {
  home: LuHome;
  /** The language that is learned now; '' before the first one. */
  lang: string;
  base: string;
  course: LuCourseView | null;
  go: (t: Tab, lang?: string) => void;
  play: (kind: LuRoundKind, key?: string, lang?: string) => void;
  cards: () => void;
  prefs: (p: Partial<LuPrefs>) => void;
  again: () => void;
}
const Ctx = React.createContext<Uni | null>(null);
const useUni = () => React.useContext(Ctx)!;

export function LanguageUniverse({ onLeave }: { onLeave?: () => void }) {
  const t = useT();
  const { call } = useMine();
  const day = localDay();
  const { data: home, error, again, set } = useAsk<LuHome>(`universe${query({ day })}`);
  const [at, setAt] = React.useState(read);
  const [playing, setPlaying] = React.useState<Playing>(null);
  const page = React.useRef<HTMLDivElement>(null);
  const open = home?.languages.filter((l) => l.open) ?? [];
  const lang = open.some((l) => l.code === at.lang) ? at.lang : (home?.learning[0]?.lang ?? '');
  const language = home?.languages.find((l) => l.code === lang);
  const wanted = home?.prefs.base ?? 'en';
  // Somebody who learns English reads the help in another language, and the other way round.
  const base = language && !language.bases.includes(wanted) ? (language.bases.includes('en') ? 'en' : (language.bases[0] ?? 'en')) : wanted;
  const course = useAsk<LuCourseView>(lang ? `universe/courses/${lang}${query({ base })}` : null);

  React.useEffect(() => {
    try {
      sessionStorage.setItem(KEEP, JSON.stringify(at));
    } catch {
      // Not kept; a refresh starts on the first page.
    }
    if (page.current) page.current.scrollTop = 0;
  }, [at]);
  const closed = React.useCallback(() => {
    setPlaying(null);
    again();
    course.again();
  }, [again, course]);
  React.useEffect(() => {
    if (!onLeave) return;
    const on = () => (playing ? closed() : at.tab === 'home' ? onLeave() : setAt({ ...at, tab: 'home' }));
    window.addEventListener('learn:back', on);
    return () => window.removeEventListener('learn:back', on);
  });

  const uni = home && {
    home,
    lang,
    base,
    course: course.data?.lang.code === lang ? course.data : null,
    go: (tab: Tab, next?: string) => setAt({ tab, lang: next ?? lang }),
    play: (kind: LuRoundKind, key?: string, l = lang) => {
      setAt({ ...at, lang: l });
      setPlaying({ is: 'round', ask: { lang: l, base: l === lang ? base : wanted, kind, ...(key ? { key } : {}), day } });
    },
    cards: () => setPlaying({ is: 'cards' }),
    prefs: (p: Partial<LuPrefs>) => {
      set((h) => ({ ...h, prefs: { ...h.prefs, ...p } }));
      call!('PATCH', '/v1/learning/universe/prefs', p).catch(again);
    },
    again,
  };
  const names = { home: t('Home'), explore: t('Explore'), learn: t('Learn'), practice: t('Practice'), words: t('My Words') };
  const learner = lang ? TABS : (['home', 'explore'] as const);
  const tab: Tab = (learner as readonly Tab[]).includes(at.tab) ? at.tab : 'home';
  const shut = home && !home.policy.on;
  return (
    <div className="lu" data-testid="language-universe">
      {uni && !shut ? <HubBar label={t('Language Universe')} entries={learner.map((id) => ({ id, label: names[id], go: () => uni.go(id) }))} at={tab} /> : null}
      <div ref={page} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-clip" inert={!!playing}>
        {!call ? <StateView state="empty" title={t('Sign in to learn a language')} description={t('Your lessons and words are kept in your account.')} />
        : error ? <StateView state="error" title={t('Language Universe could not be loaded')} description={error} action={<Button onClick={again}>{t('Try again')}</Button>} />
        : !uni ? <div className="lu-page" role="status" aria-label={t('Opening…')}><Waiting className="h-80" /><Waiting className="h-32" n={2} /></div>
        : shut ? <StateView state="empty" title={t('Language Universe is closed at the moment')} description={t('Please come back later.')} />
        : (
          <Ctx.Provider value={uni}>
            <LuLang.Provider value={language ?? null}>
              <div key={tab} className="lu-page lh-page">
                {tab === 'home' ? <Home /> : tab === 'explore' ? <Explore /> : course.error ? <StateView state="error" title={t('The course could not be loaded')} description={course.error} action={<Button onClick={course.again}>{t('Try again')}</Button>} /> : !uni.course ? <Waiting className="h-60" n={2} /> : tab === 'learn' ? <Learn c={uni.course} /> : tab === 'practice' ? <Practice c={uni.course} /> : <Words c={uni.course} />}
              </div>
            </LuLang.Provider>
          </Ctx.Provider>
        )}
      </div>
      {playing && uni && language ? (
        <LuLang.Provider value={language}>
          {playing.is === 'cards' ? <Cards base={base} onClose={closed} /> : (
            <Player key={`${playing.ask.kind}${playing.ask.key ?? ''}`} ask={playing.ask} policy={uni.home.policy} onClose={closed} onCards={() => setPlaying({ is: 'cards' })} onLesson={(key) => uni.play('lesson', key)} />
          )}
        </LuLang.Provider>
      ) : null}
    </div>
  );
} // prettier-ignore

const level = (l: LuLearning) => LU_LEVELS[l.level].label;
/** What a language is told apart by, where the art says nothing about a country. */
const tone = (l: LuLanguage) => ({ '--lu-tone': l.color }) as React.CSSProperties;
const Meter = ({ part, label }: { part: number; label: string }) => (
  <span className="lu-meter block" role="img" aria-label={label}><i style={{ transform: `scaleX(${Math.max(part ? 0.03 : 0, part)})` }} /></span>
); // prettier-ignore

function Home() {
  const t = useT();
  const { language } = useI18n();
  const u = useUni();
  const { home } = u;
  const first = home.languages.filter((l) => l.open);
  const next = home.learning[0];
  const today = home.today;
  const most = Math.max(1, ...home.me.week.map((d) => d.minutes));
  const hello = home.languages.slice(0, 40).filter((l) => ['fr', 'hi', 'es', 'zh', 'ar'].includes(l.code));
  const spots = [{ left: '6%', top: '10%' }, { right: '2%', top: '46%' }, { left: '2%', top: '44%' }, { left: '44%', top: '2%' }, { left: '26%', bottom: '2%' }];
  const minutes = home.me.week.at(-1)!.minutes;
  return (
    <>
      <section className="lu-hero">
        <div className="lu-hero-text">
          <h1 className="font-display font-extrabold text-white">{t('Say hello to the whole world')}</h1>
          <p className="max-w-lg">{t('Ten minutes a day. Listen, speak, read and write a new language, from the first word on.')}</p>
          <div className="flex flex-wrap gap-3">
            {next?.next ? <button type="button" className="lu-btn lu-sun" onClick={() => u.play('lesson', next.next!.key, next.lang)} data-testid="lu-go"><Play aria-hidden /> {t('Continue')}: {next.next.title}</button> : null}
            <button type="button" className={next?.next ? 'lu-btn lu-clear' : 'lu-btn lu-sun'} onClick={() => u.go('explore')}>{first.length ? t('All languages') : t('Choose a language')}</button>
          </div>
        </div>
        <div className="lu-sky" aria-hidden>
          <Art art="flagglobe" sizes="300px" eager className="lu-globe" />
          {hello.map((l, i) => <span key={l.code} className="lu-say" style={spots[i]} dir="auto">{l.hello}</span>)}
        </div>
      </section>
      {home.learning.length ? (
        <Section title={t('Continue learning')} text={t('You can learn more than one language at a time')}>
          <div className="lu-two">
            {home.learning.map((l) => {
              const x = home.languages.find((y) => y.code === l.lang)!;
              return (
                <button key={l.lang} type="button" className="lu-card lu-open" onClick={() => u.go('learn', l.lang)}>
                  <Art art={x.art} sizes="96px" />
                  <span className="grid gap-2"><b className="lu-strong">{t(x.name)}, {level(l)} {x.beta ? <Beta /> : null}</b><span className="text-text-muted">{l.next ? l.next.title : t('All lessons finished')}</span><Meter part={l.done / l.lessons} label={t('{done} of {all} lessons', { done: l.done, all: l.lessons })} /><span className="text-label font-normal text-text-muted">{t('{done} of {all} lessons', { done: l.done, all: l.lessons })}</span></span>
                </button>
              );
            })}
          </div>
        </Section>
      ) : first.length ? (
        <Section title={t('Start with one of these')}><Open list={first} /></Section>
      ) : (
        <Coming list={home.languages.filter((l) => l.soon)} />
      )}
      {today && u.lang === today.lang ? (
        <Section title={t('Today')} text={t('New every day, from what you are learning')}>
          <div className="lu-two">
            {today.word ? <Daily name={t('Word of the day')} x={today.word} /> : null}
            {today.sentence ? <Daily name={t('Sentence of the day')} x={today.sentence} /> : null}
            <button type="button" className="lu-card lu-open" onClick={u.cards} data-testid="lu-cards"><Art art="puzzle" sizes="96px" /><span><b className="lu-strong">{today.cards ? t('{count, plural, one {# card} other {# cards}} to revise', { count: today.cards }) : t('No cards today')}</b><br /><span className="text-text-muted">{t('Two minutes, before you forget them')}</span></span></button>
            <button type="button" className="lu-card lu-open" disabled={today.daily === 'later'} onClick={() => u.play('daily')} data-testid="lu-daily"><Art art="target" sizes="96px" /><span><b className="lu-strong">{t('Daily challenge')}</b><br /><span className="text-text-muted">{today.daily === 'later' ? t('Opens after your first lesson') : today.daily === 'done' ? t('Done for today. You can play it again.') : t('Five questions, once a day')}</span></span></button>
          </div>
        </Section>
      ) : null}
      {home.learning.length ? (
        <Section title={t('My learning journey')} text={t('Only you can see this')}>
          <div className="lu-card lu-stats mb-3.5">
            {([[home.me.streak, t('days in a row')], [home.me.words, t('words learned')], [home.me.xp, 'XP'], [home.me.right === null ? '–' : `${home.me.right}%`, t('right in tests')]] as const).map(([n, name]) => <div key={name}><b>{n}</b><span className="text-text-muted">{name}</span></div>)}
          </div>
          <div className="lu-two">
            <div className="lu-card">
              <p className="lu-strong">{t('Minutes this week')}</p>
              <p className="mb-3 text-text-muted">{minutes >= home.prefs.minutes ? t('Today’s goal is reached') : t('Today: {now} of {goal} minutes', { now: minutes, goal: home.prefs.minutes })}</p>
              <ol className="lu-week">{home.me.week.map((d) => <li key={d.day}><span>{d.minutes}</span><i aria-hidden style={{ height: `${4 + (d.minutes / most) * 72}px` }} /><span>{new Date(`${d.day}T12:00:00`).toLocaleDateString(language, { weekday: 'short' })}</span></li>)}</ol>
            </div>
            <div className="lu-card">
              <p className="lu-strong mb-3">{t('Badges')}</p>
              {home.me.badges.length ? <ul className="flex flex-wrap gap-3">{home.me.badges.map((b) => <li key={b} className="w-24 text-center text-label font-normal" title={t(badgeOf(b).text)}><Art art={badgeOf(b).art} sizes="64px" className="mx-auto !w-16" />{t(badgeOf(b).label)}</li>)}</ul> : <p className="text-text-muted">{t('Your first badge waits at the end of your first lesson.')}</p>}
            </div>
          </div>
        </Section>
      ) : null}
    </>
  );
} // prettier-ignore

function Daily({ name, x }: { name: string; x: { text: string; mean: string; hear: LuHome['today'] extends infer _ ? null | { id: string; kind: 'native' | 'computer'; speaker: string } : never } }) {
  const { code } = React.useContext(LuLang)!;
  return <div className="lu-card flex items-center gap-3"><Hear text={x.text} hear={x.hear} /><div className="min-w-0"><p className="text-text-muted">{name}</p><p className="lu-strong" lang={code} dir="auto">{x.text}</p><p dir="auto">{x.mean}</p></div></div>;
} // prettier-ignore

/** Said wherever a course is shown that nobody checked yet. */
const Beta = () => <span className="lu-chip lu-beta">{useT()('Beta')}</span>;

function Open({ list }: { list: LuHome['languages'] }) {
  const t = useT();
  const u = useUni();
  return (
    <div className="lu-four">
      {list.map((l) => (
        <button key={l.code} type="button" className="lu-lang" style={tone(l)} onClick={() => u.go('learn', l.code)} data-testid={`lu-open-${l.code}`}>
          <Art art={l.art} sizes="150px" />
          {l.beta ? <Beta /> : null}
          <span className="font-bold" dir="auto">{l.hello}</span>
          <b className="text-[1.4rem] font-extrabold leading-tight">{t(l.name)}</b>
          <span>{l.native} · {l.levels.map((x) => LU_LEVELS[x].label).join(', ')}</span>
        </button>
      ))}
    </div>
  );
} // prettier-ignore

/** Written courses that wait for their check: said plainly, so nobody looks for lessons in vain. */
function Coming({ list }: { list: LuHome['languages'] }) {
  const t = useT();
  if (!list.length) return null;
  return (
    <Section title={t('Coming first')} text={t('Written, and waiting for a check by somebody who knows the language. The lessons then open here by themselves.')}>
      <div className="lu-four" data-testid="lu-soon">
        {list.map((l) => (
          <div key={l.code} className="lu-lang" style={tone(l)}>
            <Art art={l.art} sizes="150px" />
            <span className="lu-chip lu-beta">{t('Waits for its check')}</span>
            <span className="font-bold" dir="auto">{l.hello}</span>
            <b className="text-[1.4rem] font-extrabold leading-tight">{t(l.name)}</b>
            <span>{l.native}</span>
          </div>
        ))}
      </div>
    </Section>
  );
} // prettier-ignore

function Picks<T extends string | number>({ name, list, on, onPick }: { name: string; list: { id: T; label: string }[]; on: T; onPick: (id: T) => void }) {
  return <div role="group" aria-label={name}><p className="mb-2 text-text-muted">{name}</p><div className="lu-pick">{list.map((x) => <button key={x.id} type="button" aria-pressed={x.id === on} onClick={() => onPick(x.id)} dir="auto">{x.label}</button>)}</div></div>;
} // prettier-ignore

function Explore() {
  const t = useT();
  const { call } = useMine();
  const u = useUni();
  const { languages, prefs } = u.home;
  const open = languages.filter((l) => l.open);
  const soon = languages.filter((l) => l.soon);
  const rest = languages.filter((l) => !l.open && !l.soon);
  const [find, setFind] = React.useState('');
  const [votes, setVotes] = React.useState<Record<string, boolean>>({});
  const want = luPlain(find);
  const hit = (l: LuLanguage) => !want || luPlain(`${l.name} ${l.native}`).includes(want);
  const bases = languages.filter((l) => l.code === 'en' || open.some((o) => o.bases.includes(l.code)));
  const vote = (code: string, on: boolean) => {
    setVotes({ ...votes, [code]: on });
    call!('POST', '/v1/learning/universe/votes', { lang: code, on }).catch(() => setVotes((v) => ({ ...v, [code]: !on })));
  };
  return (
    <>
      {open.length ? <Section title={t('Which language next?')} text={open.some((l) => l.beta) ? t('Lessons marked Beta are not checked by a teacher yet') : t('These have checked lessons')}><Open list={open} /></Section> : null}
      <Coming list={soon} />
      {open.length ? <Section title={t('About you')} text={t('Meanings and help follow this at once')}>
        <div className="lu-card grid gap-4">
          {bases.length ? <Picks name={t('I speak')} list={bases.map((b) => ({ id: b.code, label: b.native }))} on={prefs.base} onPick={(base) => u.prefs({ base })} /> : null}
          <Picks name={t('I learn for')} list={LU_GOALS.map((g) => ({ id: g, label: t(g) }))} on={prefs.goal} onPick={(goal) => u.prefs({ goal })} />
          <Picks name={t('Minutes a day')} list={LU_MINUTES.map((n) => ({ id: n as number, label: String(n) }))} on={prefs.minutes} onPick={(minutes) => u.prefs({ minutes })} />
        </div>
      </Section> : null}
      <Section title={t('Ask for a language')} text={t('No lessons yet. Your vote tells us what to prepare next')} action={<label className="flex h-11 items-center gap-2 rounded-full border border-border bg-surface px-4"><Search aria-hidden className="size-4" /><input value={find} onChange={(e) => setFind(e.target.value)} aria-label={t('Find a language')} placeholder={t('Find a language')} className="w-40 bg-transparent outline-none" /></label>}>
        {(Object.keys(LU_REGIONS) as LuRegion[]).map((r) => {
          const list = rest.filter((l) => l.region === r && hit(l));
          return list.length ? (
            <div key={r} className="mb-5">
              <h3 className="mb-2 text-label text-text-muted">{t(LU_REGIONS[r])}</h3>
              <ul className="lu-four">
                {list.map((l) => {
                  const on = votes[l.code] ?? l.wanted;
                  return <li key={l.code} className="lu-card flex items-center gap-2 !p-3"><div className="min-w-0 flex-1"><p className="lu-strong" dir="auto">{l.native}</p><p className="text-text-muted">{t(l.name)}</p></div><button type="button" className="lu-hear lu-small" style={on ? { background: '#0b7a4b', color: '#fff' } : undefined} aria-pressed={on} aria-label={t('I want {language}', { language: l.name })} onClick={() => vote(l.code, !on)}>{on ? <Check aria-hidden className="size-5" /> : <Plus aria-hidden className="size-5" />}</button></li>;
                })}
              </ul>
            </div>
          ) : null;
        })}
        {rest.some(hit) ? null : <p className="lu-card">{t('No language with this name.')}</p>}
      </Section>
    </>
  );
} // prettier-ignore

function Learn({ c }: { c: LuCourseView }) {
  const t = useT();
  const u = useUni();
  const fresh = !c.done && c.lessons > 3;
  return (
    <>
      <section className="lu-hero lu-low" style={tone(c.lang)}>
        <div className="lu-hero-text">
          <h1 className="font-display font-extrabold text-white" dir="auto">{c.title}</h1>
          <p dir="auto">{c.aim}</p>
          <p className="flex flex-wrap gap-2"><span className="lu-chip">{t('{count, plural, one {# lesson} other {# lessons}}', { count: c.lessons })}</span><span className="lu-chip">{t('{count, plural, one {# word} other {# words}}', { count: c.words })}</span><span className="lu-chip">{t('{count, plural, one {# sentence} other {# sentences}}', { count: c.sentences })}</span></p>
        </div>
        <Art art={c.lang.art} sizes="180px" eager />
      </section>
      {c.beta ? <p className="lu-card lu-note" data-testid="lu-beta"><Beta /> {t('These lessons were written with the help of AI, and a teacher has not checked them yet. If something is wrong, tap “Found a mistake?” in the lesson.')}</p> : null}
      {fresh ? <div className="lu-card flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1"><b className="lu-strong">{t('Not a beginner?')}</b><br /><span className="text-text-muted">{t('Ten questions find the unit you should start with.')}</span></p><button type="button" className="lu-btn" onClick={() => u.play('level')}>{t('Find my level')}</button></div> : null}
      {c.units.map((x, i) => (
        <Section key={i} title={`${i + 1}. ${x.title}`}>
          <ol className="lu-path">
            {x.lessons.map((l) => (
              <li key={l.key}>
                <button type="button" className="lu-stop" data-state={l.state} disabled={l.state === 'closed'} onClick={() => u.play('lesson', l.key)} data-testid={`lu-lesson-${l.key}`}>
                  <span className="lu-dot"><Art art={l.art} sizes="60px" /></span>
                  <span><b className="lu-strong" dir="auto">{l.title}</b><br /><span className="text-text-muted">{l.state === 'done' ? t('Finished') : l.state === 'closed' ? t('Finish the lessons before it first') : l.test ? t('12 questions') : t('Start here')}</span></span>
                </button>
              </li>
            ))}
          </ol>
        </Section>
      ))}
    </>
  );
} // prettier-ignore

function Tiles({ list, empty }: { list: { key: string; title: string; text?: string; art: LearnArt; met: boolean; go: () => void }[]; empty: string }) {
  const t = useT();
  if (!list.length) return <p className="lu-card text-text-muted">{empty}</p>;
  return (
    <div className="lu-three">
      {list.map((x) => (
        <button key={x.key} type="button" className="lu-card lu-open" disabled={!x.met} style={x.met ? undefined : { opacity: 0.6 }} onClick={x.go}>
          <Art art={x.art} sizes="90px" />
          <span><b className="lu-strong" dir="auto">{x.title}</b><br /><span className="text-text-muted" dir="auto">{x.met ? x.text : t('Opens with its lesson')}</span></span>
        </button>
      ))}
    </div>
  );
} // prettier-ignore

function Practice({ c }: { c: LuCourseView }) {
  const t = useT();
  const u = useUni();
  const [lab, setLab] = React.useState(0);
  const L = c.lab[lab];
  const ready = c.done > 0;
  const four: [LearnArt, string, string, () => void, boolean][] = [
    ['puzzle', t('Flashcards'), t('Before you forget'), u.cards, true],
    ['note', t('Listening studio'), t('What did you hear?'), () => u.play('listen'), ready],
    ['target', t('Daily challenge'), t('Five questions, once a day'), () => u.play('daily'), ready],
    ['stairs', t('Find my level'), t('Ten questions'), () => u.play('level'), true],
  ];
  return (
    <>
      <Section title={t('Practice')} text={ready ? t('With words you already met') : t('Finish your first lesson, then everything opens')}>
        <div className="lu-four">{four.map(([art, name, text, go, on]) => <button key={name} type="button" className="lu-card" disabled={!on} style={on ? undefined : { opacity: 0.6 }} onClick={go}><Art art={art} sizes="92px" className="!w-24" /><b className="lu-strong block">{name}</b><span className="text-text-muted">{text}</span></button>)}</div>
      </Section>
      <Section title={t('Conversation studio')} text={t('Take one role in a real situation')}><Tiles list={c.talks.map((x) => ({ ...x, text: x.scene, go: () => u.play('talk', x.key) }))} empty={t('Conversations are still being prepared.')} /></Section>
      <Section title={t('Grammar Academy')} text={t('Short explanations with examples and questions')}><Tiles list={c.grammar.map((x) => ({ ...x, text: t('Read and practise'), art: 'headgears', go: () => u.play('grammar', x.key) }))} empty={t('Grammar topics are still being prepared.')} /></Section>
      <Section title={t('Reading')}><Tiles list={c.readings.map((x) => ({ ...x, text: t('Read, then answer'), art: 'openbook', go: () => u.play('reading', x.key) }))} empty={t('Readings are still being prepared.')} /></Section>
      {L ? (
        <Section title={t('Translation Lab')} text={t('One meaning, several right answers')}>
          <div className="lu-pick mb-3">{c.lab.map((x, i) => <button key={x.id} type="button" aria-pressed={i === lab} onClick={() => setLab(i)} dir="auto">{x.mean}</button>)}</div>
          <div className="lu-card grid gap-3">
            {L.ways.map((w) => <div key={w.text} className="flex items-center gap-3"><Hear text={w.text} hear={null} small /><div className="min-w-0 flex-1"><p className="lu-strong" lang={c.lang.code} dir="auto">{w.text}</p><p className="text-text-muted" dir="auto">{w.note}</p></div><Tone tone={w.tone} /></div>)}
            {L.note ? <p className="border-t border-border pt-3" dir="auto">{L.note}</p> : null}
            <Report key={L.id} id={L.id} />
          </div>
        </Section>
      ) : null}
    </>
  );
} // prettier-ignore

function Words({ c }: { c: LuCourseView }) {
  const t = useT();
  const u = useUni();
  const [show, setShow] = React.useState<'all' | 'saved' | 'due' | 'known'>('all');
  const [topic, setTopic] = React.useState('');
  const [find, setFind] = React.useState('');
  const [page, setPage] = React.useState(0);
  const [open, setOpen] = React.useState('');
  const q = useSettled(find.trim());
  React.useEffect(() => setPage(0), [show, topic, q]);
  const { data, error, again } = useAsk<LuMyWords>(`universe/courses/${c.lang.code}/words${query({ day: localDay(), base: u.base, show, topic, q, page: page || undefined })}`);
  const n = data?.counts;
  const back = (d: number | null) => d === null ? t('Saved, not learned yet') : d === 0 ? t('Comes back today') : d === 1 ? t('Comes back tomorrow') : t('Comes back in {n} days', { n: d });
  return (
    <Section title={t('My Words')} text={t('Every word you met or saved in {language}', { language: t(c.lang.name) })} action={<button type="button" className="lu-btn lu-go" onClick={u.cards}><Repeat aria-hidden /> {t('Revise')}{n?.due ? ` (${n.due})` : ''}</button>}>
      <div className="mb-3 grid gap-3">
        <div className="lu-pick">{([['all', t('All')], ['saved', t('Saved')], ['due', t('Due today')], ['known', t('Known')]] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)}>{label} {n?.[id] ?? ''}</button>)}</div>
        <div className="flex flex-wrap gap-2">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-surface px-4"><Search aria-hidden className="size-4 shrink-0" /><input value={find} onChange={(e) => setFind(e.target.value)} aria-label={t('Search my words')} placeholder={t('Search my words')} className="min-w-0 flex-1 bg-transparent outline-none" /></label>
          {(data?.topics.length ?? 0) > 1 ? <select value={topic} onChange={(e) => setTopic(e.target.value)} aria-label={t('Topic')} className="h-11 max-w-full rounded-full border border-border bg-surface px-4 text-text"><option value="">{t('All topics')}</option>{data!.topics.map((x) => <option key={x} value={x}>{x.replace(/-/g, ' ')}</option>)}</select> : null}
        </div>
      </div>
      {error ? <StateView state="error" title={t('Your words could not be loaded')} description={error} action={<Button onClick={again}>{t('Try again')}</Button>} /> : !data ? <Waiting className="mb-2 h-20" n={4} /> : !data.items.length ? <p className="lu-card">{n?.all ? t('Nothing here.') : t('Words you learn or save come here. Start with a lesson.')}</p> : (
        <ul className="grid gap-2.5">
          {data.items.map((w) => (
            <li key={w.id} className="lu-card">
              <div className="flex items-center gap-3">
                <Hear text={w.text} hear={w.hear} small />
                <button type="button" className="min-w-0 flex-1 text-start" aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? '' : w.id)}><span className="lu-strong" lang={c.lang.code} dir="auto">{w.text}</span><br /><span dir="auto">{w.mean}</span> <span className="text-label font-normal text-text-muted">· {back(w.due)}</span></button>
                <SaveWord key={`${w.id}${w.saved}`} id={w.id} on={w.saved} small onChange={again} />
              </div>
              {open === w.id ? <div className="mt-3 grid gap-2 border-t border-border pt-3">{w.ipa || w.sound ? <p className="text-text-muted">{w.ipa} {w.sound}</p> : null}<WordFacts word={w} /><Report id={w.id} /></div> : null}
            </li>
          ))}
        </ul>
      )}
      {data && data.total > 40 ? <div className="mt-4 flex items-center justify-center gap-3"><button type="button" className="lu-btn" disabled={!page} onClick={() => setPage(page - 1)}>{t('Back')}</button><span>{page + 1} / {Math.ceil(data.total / 40)}</span><button type="button" className="lu-btn" disabled={(page + 1) * 40 >= data.total} onClick={() => setPage(page + 1)}>{t('More')}</button></div> : null}
    </Section>
  );
} // prettier-ignore
