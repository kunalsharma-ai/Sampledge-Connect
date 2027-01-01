'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowDown, ArrowRight, Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import { LOGO_GEOMETRY } from '@sampledge/design-tokens';
import { useStill } from './motion';
import { SiteLink } from './page-film';
import { Laptop, Phone, Photo } from './phone';
import type { DeskKey, PhotoKey, ScreenKey } from './screens';

/**
 * The opening film: one day on SampConnect, with real people. It starts on eight friends by the
 * water, arm in arm like the two people of the logo. Scrolling pulls the camera back until the
 * photo is a post in the feed on a laptop, with the phone beside it; then the day goes on and
 * both devices show the same moment.
 *
 * With reduced motion, or in a very low window, the same parts stand under each other and
 * nothing is pinned (site.css → Film).
 */
const DAY: readonly {
  part: string;
  icon: typeof Sun;
  title: string;
  body: string;
  desk: DeskKey;
  screen: ScreenKey;
  photo: PhotoKey;
}[] = [
  {
    part: msg('Early'),
    icon: Sunrise,
    title: msg('Wake up to your people'),
    body: msg(
      'Stories from friends, photos from last night and a good morning from your team. Your day starts on one screen.',
    ),
    desk: 'feed',
    screen: 'home',
    photo: 'phone',
  },
  {
    part: msg('Morning'),
    icon: Sun,
    title: msg('Get things moving'),
    body: msg(
      'Private chats, groups and channels share one inbox. Send files, react, and turn a message into a task before it is forgotten.',
    ),
    desk: 'chat',
    screen: 'group',
    photo: 'office',
  },
  {
    part: msg('Noon'),
    icon: Sun,
    title: msg('Look each other in the eye'),
    body: msg(
      'Turn any chat into a voice or video call. Share your screen, take notes, and join from whichever device is near.',
    ),
    desk: 'call',
    screen: 'call',
    photo: 'laptop',
  },
  {
    part: msg('Afternoon'),
    icon: Sun,
    title: msg('Discover a world of connections'),
    body: msg(
      'Find people by name, skill or city. Follow them, connect, and meet in communities built around what you both love.',
    ),
    desk: 'people',
    screen: 'communities',
    photo: 'hikers',
  },
  {
    part: msg('Evening'),
    icon: Sunset,
    title: msg('Settle that rematch'),
    body: msg(
      'Chess in 3D, races, puzzles and quizzes. Play alone, against the computer, or invite a friend from the chat you are already in.',
    ),
    desk: 'chess',
    screen: 'chess-invite',
    photo: 'campfire',
  },
  {
    part: msg('Night'),
    icon: Moon,
    title: msg('End the day somewhere else'),
    body: msg(
      'Open a free e-book, write a page in your notebook, or turn the globe and read about a country you have never seen.',
    ),
    desk: 'globe',
    screen: 'bookshelf',
    photo: 'reading',
  },
];

const DESKS = DAY.map((d) => d.desk);
const PHONES = DAY.map((d) => d.screen);
/** How much scrolling one part of the day takes, in window heights. */
const STEP = 0.9;
/** The photo of the opening: 16 to 9, the heads of the friends at this part of its height. */
const SHOT = { ratio: 16 / 9, heads: 0.45 };
/** Where the same photo stands in the feed on the laptop (desk/feed, 1440 x 900). */
const POST = { x: 273 / 1440, y: 448.8 / 900, w: 666 / 1440, h: 374.7 / 900 };
/** From here the first part of the day is on and the camera stands still. */
const ARRIVED = 0.8;

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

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
  const stage = React.useRef<HTMLDivElement>(null);
  const hero = React.useRef<HTMLDivElement>(null);
  const shot = React.useRef<HTMLDivElement>(null);
  const set = React.useRef<HTMLDivElement>(null);
  const words = React.useRef<HTMLOListElement>(null);
  const [act, setAct] = React.useState(0);

  React.useEffect(() => {
    const [el, st, h, sh, dv, ol] = [film, stage, hero, shot, set, words].map((r) => r.current);
    if (!el || !st || !h || !sh || !dv || !ol) return;
    const image = sh.firstElementChild as HTMLElement;
    if (still) {
      for (const x of [h, sh, dv, image]) x.removeAttribute('style');
      setAct(0);
      return;
    }
    let raf = 0;
    /* The photo at the start: as wide as the window, its people under the opening words. */
    let from = { x: 0, y: 0, w: 1, h: 1 };
    let to = { x: 0, y: 0, w: 1, h: 1 };
    let [W, H] = [1, 1];
    const measure = () => {
      [W, H] = [st.clientWidth, st.clientHeight];
      const tallest = Math.max(
        ...Array.from(ol.children, (li) => (li.firstElementChild as HTMLElement).offsetHeight),
      );
      st.style.setProperty('--words', `${tallest}px`);
      const end = h.offsetTop + h.offsetHeight + 18;
      // Tall enough to reach the floor of the window from under the words.
      const tall = Math.max(W / SHOT.ratio, (window.innerHeight - end) / (1 - SHOT.heads));
      from = {
        w: tall * SHOT.ratio,
        h: tall,
        x: (W - tall * SHOT.ratio) / 2,
        y: Math.max(H - tall, end - SHOT.heads * tall),
      };
      sh.style.setProperty('--iw', `${from.w}px`);
      sh.style.setProperty('--ih', `${from.h}px`);
      dv.style.transform = 'none';
      const glass = dv.querySelector('.sc-laptop__glass')!.getBoundingClientRect();
      const base = st.getBoundingClientRect();
      to = {
        x: glass.left - base.left + glass.width * POST.x,
        y: glass.top - base.top + glass.height * POST.y,
        w: glass.width * POST.w,
        h: glass.height * POST.h,
      };
      dv.style.transform = '';
    };
    const draw = () => {
      raf = 0;
      const top = el.getBoundingClientRect().top;
      // Past the end there is nothing left to move.
      if (-top > el.offsetHeight + H) return;
      const u = clamp(-top / (H * STEP), 0, DAY.length);
      const o = clamp(1 - u / 0.22);
      h.style.opacity = String(o);
      h.style.visibility = o ? 'visible' : 'hidden';
      const raw = clamp(u / ARRIVED);
      const k = raw * raw * (3 - 2 * raw);
      const I = {
        x: mix(from.x, to.x, k),
        y: mix(from.y, to.y, k),
        w: mix(from.w, to.w, k),
        h: mix(from.h, to.h, k),
      };
      image.style.transform = `translate3d(${I.x}px, ${I.y}px, 0) scale(${I.w / from.w}, ${I.h / from.h})`;
      sh.style.visibility = k < 1 ? 'visible' : 'hidden';
      // The room around the photo appears while the camera moves back.
      st.style.setProperty('--room', clamp((raw - 0.35) / 0.5).toFixed(3));
      setAct(u < ARRIVED ? 0 : Math.max(1, Math.round(u)));
    };
    const ask = () => {
      raf ||= requestAnimationFrame(draw);
    };
    const sized = new ResizeObserver(() => {
      measure();
      ask();
    });
    sized.observe(st);
    sized.observe(h);
    for (const li of ol.children) sized.observe(li.firstElementChild!);
    measure();
    draw();
    window.addEventListener('scroll', ask, { passive: true });
    return () => {
      sized.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', ask);
    };
  }, [still]);

  const goTo = (i: number) => {
    const el = film.current;
    if (!el) return;
    window.scrollTo({
      top:
        window.scrollY +
        el.getBoundingClientRect().top +
        el.firstElementChild!.clientHeight * STEP * i,
      behavior: 'smooth',
    });
  };
  const now = Math.max(0, act - 1);

  return (
    <section
      ref={film}
      id="day"
      aria-label={t('One day on SampConnect')}
      className="sc-film"
      style={{ '--parts': DAY.length, '--step': STEP } as React.CSSProperties}
    >
      <div ref={stage} className="sc-film__stage" data-act={act}>
        {/* The light of each moment: two dark colours that go with its photo. */}
        <div className="sc-film__light" aria-hidden>
          {DAY.map((d, i) => (
            <span key={d.part} data-on={i === now || undefined} data-light={d.photo} />
          ))}
        </div>

        <div ref={set} className="sc-film__set">
          <Laptop screens={DESKS} active={now} eager />
          <Phone screens={PHONES} active={now} eager />
        </div>

        <div ref={shot} className="sc-film__shot" aria-hidden>
          <picture>
            <source
              media="(max-width: 767px)"
              srcSet="/site/photos/friends-small.avif?v=1"
              type="image/avif"
            />
            <source srcSet="/site/photos/friends.avif?v=1" type="image/avif" />
            <img
              src="/site/photos/friends.webp?v=1"
              width={1920}
              height={1080}
              alt=""
              fetchPriority="high"
              draggable={false}
            />
          </picture>
        </div>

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
              'Messages, calls, people, games, notebooks, books and learning live together in one app, on your computer and your phone.',
            )}
          </p>
          <div className="sc-film__go">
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

        <ol ref={words} className="sc-film__parts">
          {DAY.map((d, i) => (
            <li
              key={d.part}
              data-on={act === i + 1 || undefined}
              data-past={act > i + 1 || undefined}
            >
              <div>
                <p className="sc-film__part">
                  <d.icon className="size-4" aria-hidden /> {t(d.part)}
                </p>
                <h2 className="sc-film__h2">{t(d.title)}</h2>
                <p className="sc-film__body">{t(d.body)}</p>
              </div>
              <Photo name={d.photo} className="sc-film__photo" />
              <div className="sc-film__own">
                <Laptop screens={[d.desk]} />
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
