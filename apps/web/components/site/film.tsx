'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowDown, ArrowRight, Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import { LOGO_GEOMETRY } from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';
import { useStill } from './motion';
import { SiteLink } from './page-film';
import { Phone } from './phone';
import type { ScreenKey } from './screens';

/**
 * The opening film: one unbroken shot of a day. The two dots are the two people of the logo.
 * They wait on the horizon, the gold one becomes the sun and the green one the moon, and the
 * phone that rises between them shows the real app at each hour. Scrolling moves the time.
 *
 * With reduced motion, or in a very low window, the same parts stand under each other and
 * nothing is pinned (site.css → Film).
 */
const DAY: readonly {
  part: string;
  icon: typeof Sun;
  title: string;
  body: string;
  screen: ScreenKey;
}[] = [
  {
    part: msg('Early'),
    icon: Sunrise,
    title: msg('Wake up to your people'),
    body: msg(
      'Stories from friends, a good morning from your team and the news you follow. MySpace puts your day on one screen.',
    ),
    screen: 'home',
  },
  {
    part: msg('Morning'),
    icon: Sun,
    title: msg('Get things moving'),
    body: msg(
      'Private chats, groups and channels share one inbox. Send files, react, and turn a message into a task before it is forgotten.',
    ),
    screen: 'chat',
  },
  {
    part: msg('Noon'),
    icon: Sun,
    title: msg('Look each other in the eye'),
    body: msg(
      'Turn any chat into a voice or video call. Share your screen, take notes together, or show up as your own 3D avatar.',
    ),
    screen: 'call',
  },
  {
    part: msg('Afternoon'),
    icon: Sun,
    title: msg('Discover a world of connections'),
    body: msg(
      'Find people by name, skill or city. Follow them, connect, and meet in communities built around what you both love.',
    ),
    screen: 'people',
  },
  {
    part: msg('Evening'),
    icon: Sunset,
    title: msg('Settle that rematch'),
    body: msg(
      'Chess in 3D, races, puzzles and quizzes. Play alone, against the computer, or invite a friend from the chat you are already in.',
    ),
    screen: 'chess',
  },
  {
    part: msg('Night'),
    icon: Moon,
    title: msg('End the day somewhere else'),
    body: msg(
      'Open a free e-book, write a page in your notebook, or turn the globe and read about a country you have never seen.',
    ),
    screen: 'globe',
  },
];

const SCREENS_IN_ORDER: ScreenKey[] = DAY.map((d) => d.screen);
/** How much scrolling one part of the day takes, in window heights. */
const STEP = 0.9;

/* Where the two dots stand at each part (0 is the opening), in % of the stage. On a wide window
   they travel between the words and the phone, on a phone along the edges: never behind text. */
type Path = readonly (readonly [number, number])[];
const SUN: Record<'wide' | 'small', Path> = {
  wide: [
    [33, 74],
    [51, 46],
    [53, 27],
    [64, 13],
    [89, 24],
    [92, 58],
    [93, 112],
  ],
  small: [
    [13, 71],
    [9, 58],
    [9, 46],
    [50, 68],
    [91, 46],
    [91, 62],
    [91, 110],
  ],
};
const MOON: Record<'wide' | 'small', Path> = {
  wide: [
    [67, 74],
    [70, 104],
    [70, 112],
    [51, 112],
    [51, 108],
    [51, 62],
    [52, 24],
  ],
  small: [
    [87, 71],
    [91, 104],
    [50, 112],
    [9, 112],
    [9, 108],
    [9, 72],
    [9, 48],
  ],
};
const along = (path: Path, u: number): [number, number] => {
  const i = Math.min(Math.floor(u), path.length - 2);
  const f = u - i;
  const k = f * f * (3 - 2 * f);
  const [a, b] = [path[i]!, path[i + 1]!];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
};
const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

/** The line of a hill as a path in a 1200 x 200 box, from a few waves. */
const hill = (base: number, waves: readonly (readonly [number, number, number])[]) => {
  const pts = Array.from({ length: 49 }, (_, i) => {
    const x = i / 48;
    const y = waves.reduce((s, [amp, freq, at]) => s + amp * Math.sin(x * freq + at), base);
    return `${x * 1200} ${y.toFixed(1)}`;
  });
  return `M0 200 L${pts.join(' L')} L1200 200Z`;
};
const HILLS = [
  hill(70, [
    [34, 7, 0.4],
    [12, 17, 1],
  ]),
  hill(84, [
    [40, 5, 2.4],
    [9, 14, 0],
  ]),
  hill(96, [[46, 3.1, 1.2]]),
];

export function Hills({ only, className }: { only?: 'far' | 'near'; className?: string }) {
  return (
    <div className={cn('sc-hills', className)} aria-hidden>
      {HILLS.map((d, i) =>
        only && (only === 'near') !== (i === 2) ? null : (
          <svg
            key={i}
            viewBox="0 0 1200 200"
            preserveAspectRatio="none"
            className={`sc-hill sc-hill--${i}`}
          >
            <path d={d} />
          </svg>
        ),
      )}
    </div>
  );
}

/** One person of the logo, used for each part of the day: together they link arms. */
function Person({ gold }: { gold: boolean }) {
  const { body, head } = LOGO_GEOMETRY.left;
  return (
    <svg viewBox="12 14 68 84" aria-hidden className={gold ? 'sc-person is-gold' : 'sc-person'}>
      <path d={body} fill="none" strokeWidth="11" strokeLinecap="round" />
      <circle {...head} />
    </svg>
  );
}

export function OpeningFilm() {
  const t = useT();
  const still = useStill();
  const film = React.useRef<HTMLElement>(null);
  const phone = React.useRef<HTMLDivElement>(null);
  const hero = React.useRef<HTMLDivElement>(null);
  const sun = React.useRef<HTMLSpanElement>(null);
  const moon = React.useRef<HTMLSpanElement>(null);
  const words = React.useRef<HTMLOListElement>(null);
  const [act, setAct] = React.useState(0);

  React.useEffect(() => {
    if (still) {
      for (const r of [phone, hero, sun, moon]) r.current?.removeAttribute('style');
      setAct(0);
      return;
    }
    let raf = 0;
    /* Where the opening words end, and the tallest words of the day: the phone keeps below them,
       in every language and letter size. */
    let start = 0;
    const measure = () => {
      const stage = film.current?.firstElementChild as HTMLElement | null;
      if (!stage || !hero.current || !words.current) return;
      const tallest = Math.max(
        ...Array.from(words.current.children, (li) => (li as HTMLElement).offsetHeight),
      );
      start = Math.max(
        window.innerHeight * 0.66,
        hero.current.offsetTop + hero.current.offsetHeight + 28,
      );
      stage.style.setProperty('--start', `${start}px`);
      stage.style.setProperty('--words', `${tallest}px`);
    };
    const draw = () => {
      raf = 0;
      const el = film.current;
      if (!el) return;
      const vh = el.firstElementChild!.clientHeight;
      const top = el.getBoundingClientRect().top;
      // Past the end there is nothing left to move.
      if (-top > el.offsetHeight + vh) return;
      const u = clamp(-top / (vh * STEP), 0, DAY.length);
      const small = window.innerWidth < 1024 ? 'small' : 'wide';
      phone.current?.style.setProperty('--rise', clamp((u - 0.25) / 0.55).toFixed(4));
      if (hero.current) {
        const o = clamp(1 - u / 0.28);
        hero.current.style.opacity = String(o);
        hero.current.style.visibility = o ? 'visible' : 'hidden';
      }
      for (const [ref, path] of [
        [sun, SUN[small]],
        [moon, MOON[small]],
      ] as const) {
        // They start beside the top of the phone, wherever that is.
        const low = (start / vh) * 100 + 6;
        const [x, y] = along([[path[0]![0], low], ...path.slice(1)], u);
        if (ref.current)
          ref.current.style.transform = `translate3d(${(x * window.innerWidth) / 100}px, ${(y * vh) / 100}px, 0)`;
      }
      setAct(u < 0.62 ? 0 : Math.max(1, Math.round(u)));
    };
    const ask = () => {
      raf ||= requestAnimationFrame(draw);
    };
    const sized = new ResizeObserver(() => {
      measure();
      ask();
    });
    sized.observe(hero.current!);
    for (const li of words.current!.children) sized.observe(li);
    measure();
    draw();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => {
      sized.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
    };
  }, [still]);

  const goTo = (i: number) => {
    const el = film.current;
    if (!el) return;
    const vh = el.firstElementChild!.clientHeight;
    window.scrollTo({
      top: window.scrollY + el.getBoundingClientRect().top + vh * STEP * i,
      behavior: 'smooth',
    });
  };

  return (
    <section
      ref={film}
      id="day"
      aria-label={t('One day on SampConnect')}
      className="sc-film"
      style={{ '--parts': DAY.length, '--step': STEP } as React.CSSProperties}
    >
      <div className="sc-film__stage" data-act={act}>
        <div className="sc-sky" aria-hidden>
          {DAY.map((d, i) => (
            <span key={d.part} className={`sc-sky__${i + 1}`} data-on={act > i || undefined} />
          ))}
          <span className="sc-sky__stars" />
        </div>
        <span ref={sun} className="sc-dot sc-dot--sun" aria-hidden>
          <i />
        </span>
        <span ref={moon} className="sc-dot sc-dot--moon" aria-hidden>
          <i />
        </span>
        <Hills only="far" />
        <Hills only="near" className="sc-hills--near" />

        <div ref={hero} className="sc-film__hero">
          <p className="sc-film__eyebrow">{t('Welcome to SampConnect')}</p>
          <h1 className="sc-film__h1">
            {/* Each sentence stays whole when there is room for it. */}
            {t('Your network. Your community. Your experience.')
              .split(/(?<=[.。।۔])\s*/)
              .filter(Boolean)
              .map((x, i) => (
                <React.Fragment key={x}>
                  {i ? ' ' : null}
                  <span>{x}</span>
                </React.Fragment>
              ))}
          </h1>
          <p className="sc-film__lead">
            {t(
              'Messages, calls, people, games, notebooks, books and learning live together in one app. Make one free account and the whole day is yours.',
            )}
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <SiteLink
              href="/signup"
              film={t('Create your free account')}
              className="sc-cta sc-cta--main"
            >
              {t('Create your free account')}
              <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
            </SiteLink>
            <a href="#features" className="sc-cta">
              {t('Explore the ecosystem')}
            </a>
          </div>
        </div>

        <div ref={phone} className="sc-film__phone">
          <div className="sc-film__rise">
            <Phone screens={SCREENS_IN_ORDER} active={Math.max(0, act - 1)} eager />
          </div>
        </div>

        <ol ref={words} className="sc-film__parts">
          {DAY.map((d, i) => (
            <li
              key={d.part}
              data-on={act === i + 1 || undefined}
              data-past={act > i + 1 || undefined}
            >
              <p className="sc-film__part">
                <d.icon className="size-4" aria-hidden /> {t(d.part)}
              </p>
              <h2 className="sc-film__h2">{t(d.title)}</h2>
              <p className="sc-film__body">{t(d.body)}</p>
              <div className="sc-film__own">
                <Phone screens={[d.screen]} />
              </div>
            </li>
          ))}
        </ol>

        <div className="sc-film__bar" data-on={act > 0 || undefined}>
          <nav aria-label={t('Parts of the day')}>
            {DAY.map((d, i) => (
              <button
                key={d.part}
                type="button"
                onClick={() => goTo(i + 1)}
                aria-label={t(d.part)}
                title={t(d.part)}
                aria-current={act === i + 1 ? 'step' : undefined}
                data-in={act > i || undefined}
              >
                <Person gold={i % 2 === 1} />
              </button>
            ))}
          </nav>
          <a href="#features" className="sc-film__skip">
            {t('Skip the film')} <ArrowDown className="size-4" aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}
