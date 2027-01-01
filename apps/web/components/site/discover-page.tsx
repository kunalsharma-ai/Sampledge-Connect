'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { ArrowRight } from 'lucide-react';
import { motion, useScroll, useTransform } from 'motion/react';
import { useLoopStep } from '@/components/public/motion-bits';
import { useStill } from './motion';
import { SiteLink } from './page-film';
import { FEATURE_PAGES } from './pages';
import { Laptop, Phone } from './phone';
import type { DeskKey, ScreenKey } from './screens';
import { SitePageFrame } from './site-page';

const FIRST: readonly ScreenKey[] = ['home', 'chat', 'people', 'games', 'solar'];
const FIRST_DESK: readonly DeskKey[] = ['home', 'chat', 'people', 'games', 'solar'];

const REEL: readonly { screen: ScreenKey; title: string; body: string; page: string }[] = [
  {
    screen: 'chat',
    title: msg('Talk'),
    body: msg('Chats that keep up with you.'),
    page: 'communication',
  },
  {
    screen: 'call',
    title: msg('See each other'),
    body: msg('Calls with faces, or with your avatar.'),
    page: 'communication',
  },
  {
    screen: 'people',
    title: msg('Meet'),
    body: msg('Someone new, by name, skill or city.'),
    page: 'networking',
  },
  {
    screen: 'feed',
    title: msg('Share'),
    body: msg('A photo, a thought, a poll.'),
    page: 'networking',
  },
  {
    screen: 'communities',
    title: msg('Belong'),
    body: msg('Communities around one interest.'),
    page: 'communities',
  },
  {
    screen: 'chess',
    title: msg('Play'),
    body: msg('Your move, in three dimensions.'),
    page: 'gaming',
  },
  {
    screen: 'note',
    title: msg('Write'),
    body: msg('A page for every thought.'),
    page: 'digital-notebook',
  },
  {
    screen: 'bookshelf',
    title: msg('Read'),
    body: msg('A library that never closes.'),
    page: 'e-books',
  },
  {
    screen: 'solar',
    title: msg('Explore'),
    body: msg('From your street to Saturn.'),
    page: 'learning',
  },
  {
    screen: 'streaks',
    title: msg('Keep going'),
    body: msg('Small streaks, big habits.'),
    page: 'gaming',
  },
];

function FirstPhone() {
  const { ref, step } = useLoopStep(FIRST.length, 2400, 0);
  return (
    <div ref={ref} className="sc-open__both">
      <Laptop screens={FIRST_DESK} active={step} eager />
      <Phone screens={FIRST} active={step} eager />
    </div>
  );
}

/** "Discover SampConnect": the app as a strip of film that runs as you scroll. */
export function DiscoverPage() {
  const t = useT();
  const still = useStill();
  const ref = React.useRef<HTMLDivElement>(null);
  const strip = React.useRef<HTMLOListElement>(null);
  const [far, setFar] = React.useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const x = useTransform(scrollYProgress, [0, 1], [0, far]);
  React.useEffect(() => {
    const measure = () => {
      const el = strip.current;
      if (!el) return;
      const over = Math.max(0, el.scrollWidth - document.documentElement.clientWidth);
      setFar(document.documentElement.dir === 'rtl' ? over : -over);
    };
    measure();
    const seen = new ResizeObserver(measure);
    if (strip.current) seen.observe(strip.current);
    return () => seen.disconnect();
  }, []);
  /** A link that gets the focus is brought into the window by the page, not by the strip. */
  const show = (i: number) => {
    const el = ref.current;
    if (!el || still) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top: top + ((el.offsetHeight - window.innerHeight) * i) / (REEL.length - 1),
    });
  };
  return (
    <SitePageFrame
      slug="discover"
      title={msg('Discover a world of connections')}
      lead={msg(
        'People to talk to, things to make, places to explore. Scroll, and the real app passes by, screen after screen.',
      )}
      cta={msg('Join SampConnect')}
      art={<FirstPhone />}
      next="communication"
    >
      <section aria-labelledby="reel-title">
        <h2 id="reel-title" className="sr-only">
          {t('The app, screen by screen')}
        </h2>
        <div ref={ref} className="sc-reel" data-still={still || undefined}>
          <div className="sc-reel__stage">
            <motion.ol ref={strip} style={still ? undefined : { x }}>
              {REEL.map((r, i) => (
                <li key={r.screen} data-page={r.page}>
                  <Phone screens={[r.screen]} />
                  <div>
                    <h3>{t(r.title)}</h3>
                    <p>{t(r.body)}</p>
                    <SiteLink
                      href={`/${r.page}`}
                      film={t(FEATURE_PAGES.find((p) => p.slug === r.page)!.name)}
                      onFocus={(e) => e.currentTarget.matches(':focus-visible') && show(i)}
                    >
                      {t(FEATURE_PAGES.find((p) => p.slug === r.page)!.name)}
                      <ArrowRight aria-hidden />
                    </SiteLink>
                  </div>
                </li>
              ))}
            </motion.ol>
          </div>
        </div>
      </section>
      <PageCards />
    </SitePageFrame>
  );
}

/** Every world as a door in its own colours. */
export function PageCards() {
  const t = useT();
  return (
    <section className="sc-sec" aria-labelledby="doors-title">
      <h2 id="doors-title" className="sc-h2">
        {t('Seven doors, one key')}
      </h2>
      <ul className="sc-doors">
        {FEATURE_PAGES.map((p) => (
          <li key={p.slug}>
            <SiteLink href={`/${p.slug}`} film={t(p.name)} data-page={p.slug}>
              <span className="sc-open__bg" aria-hidden />
              <b>{t(p.name)}</b>
              <span>{t(p.line)}</span>
            </SiteLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
