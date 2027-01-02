'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { useInView } from 'motion/react';
import { ArrowRight, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { AnimatedLogo } from '@/components/brand';
import { usePaused } from './home-motion';
import { useStill } from './motion';
import { SiteLink } from './page-film';
import { Photo, Screen, Window } from './phone';
import type { DeskKey, PhotoKey, ScreenKey } from './screens';
import type { World } from './world-features';

interface Scene {
  w: World;
  photo: PhotoKey;
  /** Where the person stands in the photo, so that a narrow window keeps them. */
  at: string;
  /** Under the ring. */
  tag: string;
  title: string;
  line: string;
  /** What a friend would press under it. */
  react: readonly string[];
  desk: DeskKey;
  phone: ScreenKey;
}
/** Each scene: real people in a real moment, then the real screen for that moment. */
export const SCENES: readonly Scene[] = [
  {
    w: 'work',
    photo: 'f-open',
    tag: msg('Morning'),
    react: ['☀️', '👋'],
    at: '76% 50%',
    title: msg('The day opens in one place'),
    line: msg('Your people, your plans and your news, on one page.'),
    desk: 'home',
    phone: 'home',
  },
  {
    w: 'connect',
    photo: 'f-friends',
    tag: msg('Friends'),
    react: ['😂', '💚', '🎉'],
    at: '52% 40%',
    title: msg('Talk to everyone you like'),
    line: msg('Messages, voice and video, with one friend or the whole group.'),
    desk: 'call',
    phone: 'call',
  },
  {
    w: 'work',
    photo: 'f-team',
    tag: msg('Team'),
    react: ['✅', '🙌'],
    at: '48% 50%',
    title: msg('Get it done together'),
    line: msg('Meet, share files, hand out tasks and hear “yes” from the right person.'),
    desk: 'projects',
    phone: 'tasks',
  },
  {
    w: 'connect',
    photo: 'f-creator',
    tag: msg('Create'),
    react: ['🔥', '😍', '📸'],
    at: '42% 50%',
    title: msg('Show what you made'),
    line: msg('Posts, stories and live video for the people who follow you.'),
    desk: 'feed',
    phone: 'feed',
  },
  {
    w: 'business',
    photo: 'f-shop',
    tag: msg('Shop'),
    react: ['🛍️', '💛'],
    at: '56% 50%',
    title: msg('Launch it. Everyone hears.'),
    line: msg('Campaigns, broadcasts and a shop that answers back.'),
    desk: 'campaigns',
    phone: 'campaigns',
  },
  {
    w: 'connect',
    photo: 'f-job',
    tag: msg('Jobs'),
    react: ['🤝', '🎊'],
    at: '50% 50%',
    title: msg('Find the job, meet the person'),
    line: msg('See the pay, apply in the app and talk to who hires.'),
    desk: 'jobs',
    phone: 'jobs',
  },
];
const TRIO: readonly { w: World; name: string; desk: DeskKey }[] = [
  { w: 'work', name: msg('Work'), desk: 'analytics' },
  { w: 'connect', name: msg('Connect'), desk: 'live' },
  { w: 'business', name: msg('Business'), desk: 'broadcasts' },
];
/** Shots: a photo and a screen for every scene, the three worlds together, the end. */
const TRIO_AT = SCENES.length * 2;
const END = TRIO_AT + 1;
const LENGTH = (shot: number) => (shot === TRIO_AT ? 3400 : shot % 2 ? 2000 : 1900);
const SEEN = 'sampconnect.film';

const light = () => {
  const c = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  return !!c?.saveData || /2g/.test(c?.effectiveType ?? '');
};

/**
 * The opening film, about 27 seconds, told like the stories of a chat app: drawn by the browser from photos and real screens, so it is
 * sharp, translated and light. It starts at the end for somebody who saw it in this visit, who asks
 * for less motion or saves data. The heading and the two buttons are in the page from the start.
 */
export function Film() {
  const t = useT();
  const ref = React.useRef<HTMLElement>(null);
  const inView = useInView(ref, { amount: 0.35 });
  const still = useStill();
  const { paused, setPaused } = usePaused();
  const [shot, setShot] = React.useState(0);
  const [near, setNear] = React.useState(1);
  const end = shot >= END;
  React.useEffect(() => {
    try {
      if (sessionStorage.getItem(SEEN) || light()) setShot(END);
    } catch {
      // No storage: the film simply plays again.
    }
  }, []);
  React.useEffect(() => {
    if (still) setShot(END);
  }, [still]);
  React.useEffect(() => {
    setNear((n) => Math.max(n, shot + 3));
    if (shot < END) return;
    try {
      sessionStorage.setItem(SEEN, '1');
    } catch {
      // As above.
    }
  }, [shot]);
  const going = inView && !paused && !still && !end;
  React.useEffect(() => {
    if (!going) return;
    const id = setTimeout(() => setShot((s) => s + 1), LENGTH(shot));
    return () => clearTimeout(id);
  }, [going, shot]);
  const scene = Math.min(SCENES.length, shot >> 1);
  const go = (i: number) => {
    if (still) return;
    setNear((n) => Math.max(n, i * 2 + 3));
    setShot(i * 2);
  };
  return (
    <section
      ref={ref}
      className="fl sc-wall"
      data-end={end || undefined}
      data-going={going || undefined}
      aria-labelledby="hero-title"
    >
      <div className="fl__in">
        <div className="fl__hello">
          {/* The promise is a conversation: three messages, one after the other. */}
          <h1 id="hero-title">
            <span className="sc-say">{t('One Platform.')}</span>{' '}
            <span className="sc-say is-own">{t('Every Connection.')}</span>{' '}
            <span className="sc-say">{t('Endless Possibilities.')}</span>
          </h1>
          <p>
            {t(
              'Your work, your people, your opportunities and your business – all connected in one powerful digital ecosystem.',
            )}
          </p>
          <div className="fl__cta">
            <SiteLink
              href="/signup"
              film={t('Join SampConnect')}
              className="nx-btn nx-btn--main fl__join"
            >
              {t('Get Started')} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
            </SiteLink>
            <a href="#universe" className="nx-btn">
              {t('Explore SampConnect')}
            </a>
          </div>
        </div>
        <div className="fl__app">
          <ol className="fl__rings" aria-label={t('Scenes of the film')}>
            {SCENES.map((s, i) => (
              <li key={s.title}>
                <button
                  type="button"
                  aria-label={`${t(s.tag)}: ${t(s.title)}`}
                  aria-current={!end && scene === i ? 'step' : undefined}
                  data-done={end || scene > i || undefined}
                  onClick={() => go(i)}
                >
                  <svg viewBox="0 0 72 72" aria-hidden>
                    <circle cx="36" cy="36" r="33" />
                    <circle cx="36" cy="36" r="33" pathLength={1} />
                  </svg>
                  <img
                    src={`/site/photos/${s.photo}-s.webp?v=1`}
                    width={72}
                    height={72}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    style={{ objectPosition: s.at }}
                  />
                  <span aria-hidden>{t(s.tag)}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="fl__stage">
            {SCENES.map((s, i) =>
              i * 2 <= near ? (
                <div
                  key={s.photo}
                  className="fl__scene"
                  data-w={s.w}
                  data-at={shot === i * 2 ? 'photo' : shot === i * 2 + 1 ? 'screen' : undefined}
                  aria-hidden
                >
                  <picture className="fl__photo">
                    <source
                      srcSet={`/site/photos/${s.photo}-s.avif?v=1 960w, /site/photos/${s.photo}.avif?v=1 1920w`}
                      sizes="(min-width: 1024px) 60vw, 130vw"
                      type="image/avif"
                    />
                    <img
                      src={`/site/photos/${s.photo}-s.webp?v=1`}
                      width={1920}
                      height={1080}
                      alt=""
                      fetchPriority={i === 0 ? 'high' : undefined}
                      decoding="async"
                      draggable={false}
                      style={{ objectPosition: s.at }}
                    />
                  </picture>
                  <div className="fl__screen">
                    <Window name={s.desk} title={t('SampConnect')} />
                    <div className="sc-phone">
                      <div className="sc-phone__glass">
                        <Screen screen={s.phone} decorative />
                      </div>
                    </div>
                  </div>
                  <div className="fl__words">
                    <p className="fl__title sc-say">{t(s.title)}</p>
                    <p className="fl__line sc-say is-own">{t(s.line)}</p>
                    <p className="fl__react">
                      {s.react.map((e, n) => (
                        <span key={e} style={{ '--i': n } as React.CSSProperties}>
                          {e}
                        </span>
                      ))}
                    </p>
                  </div>
                </div>
              ) : null,
            )}
            {near >= TRIO_AT - 1 ? (
              <div className="fl__trio" data-at={shot === TRIO_AT || undefined} aria-hidden>
                {TRIO.map((x, i) => (
                  <div key={x.w} data-w={x.w} style={{ '--i': i } as React.CSSProperties}>
                    <p className="sc-say">{t(x.name)}</p>
                    <Window name={x.desk} title={t(x.name)} />
                  </div>
                ))}
              </div>
            ) : null}
            {end ? (
              <div className="fl__all" aria-hidden>
                {(['dusk', 'lounge', 'beach', 'students'] as const).map((p) => (
                  <Photo key={p} name={p} />
                ))}
                <div className="fl__logo">
                  <AnimatedLogo mode="intro" tile={false} className="size-full" />
                </div>
              </div>
            ) : null}
          </div>
          <div className="fl__bar">
            <button type="button" aria-pressed={paused} onClick={() => setPaused(!paused)}>
              {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
              <span>{t('Pause motion')}</span>
            </button>
            {end ? (
              still ? null : (
                <button
                  type="button"
                  onClick={() => {
                    setPaused(false);
                    setShot(0);
                  }}
                >
                  <RotateCcw aria-hidden />
                  <span>{t('Watch the film')}</span>
                </button>
              )
            ) : (
              <button type="button" onClick={() => setShot(END)}>
                <SkipForward aria-hidden />
                <span>{t('Skip the film')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
